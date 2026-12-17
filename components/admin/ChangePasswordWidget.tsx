"use client";

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, KeyRound, Eye, EyeOff, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { api, TOKEN_KEY } from './adminApi';

interface ChangePasswordWidgetProps {
  userLabel: string;
  needsPasswordChange: boolean;
  onPasswordChanged: () => void;
  showToast: (msg: string) => void;
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
}

export default function ChangePasswordWidget({
  userLabel,
  needsPasswordChange,
  onPasswordChanged,
  showToast,
  open: controlledOpen,
  onOpenChange,
}: ChangePasswordWidgetProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };
  const [mounted, setMounted] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleClose = () => {
    setOpen(false);
    setError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.trim().length < 4) {
      setError('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('A confirmação da nova senha não confere.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api('/api/access', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Não foi possível alterar a senha.');
        return;
      }

      if (typeof data.token === 'string' && data.token) {
        try {
          sessionStorage.setItem(TOKEN_KEY, data.token);
        } catch {
          // ignora se storage estiver bloqueado
        }
      }
      onPasswordChanged();
      showToast('Sua senha pessoal foi atualizada com sucesso!');
      handleClose();
    } catch {
      setError('Erro de conexão ao tentar alterar a senha.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Cadeadinho discreto no canto inferior direito (apenas Desktop; no mobile fica na barra superior sem sobrepor botões) */}
      <div className="hidden lg:block fixed bottom-4 right-4 z-40 group">
        <button
          type="button"
          onClick={() => {
            setError('');
            setOpen(true);
          }}
          title={
            needsPasswordChange
              ? 'Alerta: troque sua primeira senha padrão'
              : 'Alterar sua senha de acesso'
          }
          aria-label={
            needsPasswordChange
              ? 'Trocar primeira senha padrão'
              : 'Alterar sua senha de acesso'
          }
          className={`relative w-10 h-10 rounded-full flex items-center justify-center border backdrop-blur-md transition-all duration-300 ${
            needsPasswordChange
              ? 'bg-amber-950/85 hover:bg-amber-900/90 border-amber-400/75 text-amber-300 shadow-[0_0_20px_-2px_rgba(251,191,36,0.65)] opacity-85 hover:opacity-100'
              : 'bg-zinc-950/70 hover:bg-zinc-900 border-zinc-800/90 hover:border-zinc-700 text-zinc-500 hover:text-zinc-200 opacity-45 hover:opacity-100'
          }`}
        >
          {needsPasswordChange && (
            <>
              <span className="pointer-events-none absolute -inset-1 rounded-full border border-amber-400/60 animate-ping opacity-60" />
              <span className="pointer-events-none absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-lycoris-500 ring-2 ring-zinc-950 animate-pulse" />
            </>
          )}
          <Lock
            className={`w-4 h-4 relative z-10 ${
              needsPasswordChange ? 'animate-pulse text-amber-300' : ''
            }`}
          />
        </button>

        {/* Tooltip discreto ao passar o mouse */}
        <div className="pointer-events-none opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0 transition-all duration-150 absolute bottom-12 right-0 px-2.5 py-1.5 rounded-lg bg-zinc-950/95 border border-zinc-800 text-[11px] font-semibold text-zinc-200 shadow-xl whitespace-nowrap">
          {needsPasswordChange ? 'Trocar primeira senha' : 'Alterar minha senha'}
        </div>
      </div>

      {/* Modal de Troca de Senha */}
      {open &&
        mounted &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={needsPasswordChange ? 'Definir sua Nova Senha' : 'Alterar Minha Senha'}
            style={{ zIndex: 9999, isolation: 'isolate' }}
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleClose();
            }}
          >
            <div
              style={{ backgroundColor: '#0d0d12', zIndex: 10000 }}
              className="relative w-full max-w-md rounded-2xl bg-[#0d0d12] border border-rose-500/30 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.98),0_0_50px_-10px_rgba(225,29,72,0.35)] overflow-hidden"
            >
              <div className="p-5 bg-gradient-to-r from-amber-950/35 via-zinc-950 to-lycoris-950/35 border-b border-zinc-800/90 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gothic-gold">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Segurança da Conta • {userLabel}</span>
                  </div>
                  <h3 className="font-serif text-lg font-bold text-white">
                    {needsPasswordChange ? 'Definir sua Nova Senha' : 'Alterar Minha Senha'}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Fechar"
                  className="p-1.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                {needsPasswordChange && (
                  <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 leading-relaxed">
                    Você está utilizando a senha inicial fornecida pelo Administrador Principal. Escolha uma senha pessoal de sua preferência para maior segurança.
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Senha Atual</label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    placeholder="Digite sua senha atual..."
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:outline-none focus:border-gothic-gold"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Nova Senha (mínimo 4 caracteres)
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={60}
                    placeholder="Digite sua nova senha..."
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:outline-none focus:border-gothic-gold"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Confirmar Nova Senha
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={60}
                    placeholder="Repita a nova senha..."
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:outline-none focus:border-gothic-gold"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {showPasswords ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ocultar senhas</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Mostrar senhas</span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800/80">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-gothic-gold hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold shadow-gold-glow inline-flex items-center gap-1.5 transition-all"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Salvando...' : 'Salvar Nova Senha'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
