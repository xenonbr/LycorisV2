"use client";

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Upload,
  CheckCircle2,
  AlertCircle,
  HeartHandshake,
} from 'lucide-react';
import { compressImageFile, formatBytes } from '@/components/admin/adminApi';

interface CreatorAffiliationModalProps {
  open: boolean;
  onClose: () => void;
}

const INITIAL_FORM = {
  how_found: '',
  why_join: '',
  will_help_grow: '',
  name: '',
  url: '',
  role: '',
  tagline: '',
  avatar: '',
  banner_url: '',
};

export default function CreatorAffiliationModal({
  open,
  onClose,
}: CreatorAffiliationModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerStats, setBannerStats] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Trava o scroll da página de fundo enquanto o modal estiver aberto e permite fechar com Esc
  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const handleClose = () => {
    setError('');
    if (step === 3) {
      setStep(1);
      setForm(INITIAL_FORM);
      setBannerStats(null);
    }
    onClose();
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (
      form.how_found.trim().length < 2 ||
      form.why_join.trim().length < 3 ||
      form.will_help_grow.trim().length < 2
    ) {
      setError('Responda as 3 perguntas acima para continuar.');
      return;
    }
    setStep(2);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    try {
      const compressed = await compressImageFile(file, 512, 0.85);
      const fd = new FormData();
      fd.append('file', compressed);
      const res = await fetch('/api/supporters/applications/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar logo');
      setForm((prev) => ({ ...prev, avatar: data.url }));
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar imagem da logo');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setBannerStats('Comprimindo banner...');
    setError('');
    try {
      const originalSize = file.size;
      const compressed = await compressImageFile(file, 1280, 0.8);
      const savedPct = Math.max(0, Math.round((1 - compressed.size / originalSize) * 100));
      const fd = new FormData();
      fd.append('file', compressed);
      const res = await fetch('/api/supporters/applications/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar banner');
      setForm((prev) => ({ ...prev, banner_url: data.url }));
      setBannerStats(
        `Comprimido: ${formatBytes(originalSize)} → ${formatBytes(compressed.size)} (WebP, -${savedPct}%)`
      );
    } catch (err: any) {
      setBannerStats(null);
      setError(err.message || 'Erro ao enviar banner');
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/supporters/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Não foi possível enviar sua solicitação.');
        return;
      }
      setStep(3);
    } catch {
      setError('Erro de conexão ao enviar solicitação. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="lycoris-modal-backdrop fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="lycoris-modal-panel relative w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-zinc-950/95 border border-gothic-gold/40 shadow-[0_0_50px_-10px_rgba(218,175,55,0.35)] overflow-hidden">
        {/* Topo */}
        <div className="p-5 sm:px-6 bg-gradient-to-r from-amber-950/40 via-zinc-950 to-lycoris-950/40 border-b border-zinc-800/90 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gothic-gold">
              <HeartHandshake className="w-3.5 h-3.5" />
              <span>Filiação de Criadores • Lycoris Garden</span>
            </div>
            <h3 className="font-serif text-xl sm:text-2xl font-bold text-white">
              {step === 1 && 'Questionário Rápido'}
              {step === 2 && 'Dados do seu Perfil de Apoiador'}
              {step === 3 && 'Solicitação Enviada!'}
            </h3>
            {step !== 3 && (
              <div className="flex items-center gap-2 pt-1">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    step === 1
                      ? 'bg-gothic-gold/20 border-gothic-gold text-gothic-gold'
                      : 'bg-emerald-950/70 border-emerald-600/60 text-emerald-300'
                  }`}
                >
                  1. Questionário
                </span>
                <span className="text-zinc-600 text-xs">→</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    step === 2
                      ? 'bg-gothic-gold/20 border-gothic-gold text-gothic-gold'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                  }`}
                >
                  2. Cadastro de Apoiador
                </span>
              </div>
            )}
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

        {/* Corpo */}
        <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <form onSubmit={handleNextStep} className="space-y-4">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Quer fazer parte dos criadores e parceiros oficiais da Lycoris Garden? Responda essas 3 perguntas rápidas para avaliarmos sua filiação:
              </p>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  1. Como você nos conheceu?
                </label>
                <input
                  type="text"
                  required
                  maxLength={400}
                  placeholder="Ex: Pelo VRChat, TikTok, Discord, indicação de um amigo..."
                  value={form.how_found}
                  onChange={(e) => setForm({ ...form, how_found: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  2. Por que quer participar como filiado?
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={600}
                  placeholder="Conte um pouco sobre seu conteúdo/projeto e por que gostaria de se filiar à Lycoris Garden..."
                  value={form.why_join}
                  onChange={(e) => setForm({ ...form, why_join: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs leading-relaxed focus:outline-none focus:border-gothic-gold resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  3. Ajudará nossa comunidade a crescer?
                </label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {[
                    'Sim, com certeza! Divulgando nas lives/redes e participando dos encontros.',
                    'Sim! Criando conteúdo junto com a comunidade.',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm({ ...form, will_help_grow: preset })}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-gothic-gold/15 border border-zinc-800 hover:border-gothic-gold/50 text-[11px] text-zinc-300 hover:text-gothic-gold transition-colors text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  rows={2}
                  maxLength={500}
                  placeholder="Responda como pretende apoiar e ajudar a comunidade a crescer..."
                  value={form.will_help_grow}
                  onChange={(e) => setForm({ ...form, will_help_grow: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs leading-relaxed focus:outline-none focus:border-gothic-gold resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-gothic-gold hover:bg-amber-400 text-black text-xs font-bold shadow-gold-glow inline-flex items-center gap-2 transition-all"
                >
                  <span>Continuar para o Cadastro</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Agora preencha os dados que vão aparecer no seu card de apoiador caso sua solicitação seja aprovada pela administração:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 font-semibold mb-1">
                    Nome *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Ex: LupratuVR"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 font-semibold mb-1">
                    Link do projeto (URL) *
                  </label>
                  <input
                    type="url"
                    required
                    maxLength={300}
                    placeholder="https://twitch.tv/... ou https://..."
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Título / Papel (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="Ex: Vtuber, Streamer, Criador..."
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Descrição curta (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    placeholder="Ex: Vtuber & Streamer de VRChat"
                    value={form.tagline}
                    onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                  />
                </div>
              </div>

              {/* Imagem / Logo */}
              <div className="space-y-2 pt-1">
                <label className="block text-xs text-zinc-300 font-semibold">
                  Imagem da Logo / Avatar
                </label>
                <div className="flex items-center gap-3">
                  {form.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={form.avatar}
                      alt="Prévia da logo"
                      className="w-11 h-11 rounded-full object-cover border border-gothic-gold/60 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-600 shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                  )}
                  <input
                    type="url"
                    placeholder="Cole a URL da logo ou envie do PC..."
                    value={form.avatar}
                    onChange={(e) => setForm({ ...form, avatar: e.target.value })}
                    className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-lycoris-300 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingLogo ? 'Comprimindo e enviando...' : 'Enviar imagem da logo do PC'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingLogo}
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Banner / Plano de Fundo Desfocado */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-zinc-300 font-semibold">
                    Banner / Plano de Fundo do Card
                  </label>
                  {form.banner_url && (
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, banner_url: '' });
                        setBannerStats(null);
                      }}
                      className="text-[11px] text-red-400 hover:underline"
                    >
                      Remover banner
                    </button>
                  )}
                </div>

                <label className="flex flex-col items-center justify-center gap-1 p-3 rounded-xl border border-dashed border-gothic-gold/50 hover:border-gothic-gold bg-zinc-900/60 hover:bg-zinc-900 cursor-pointer transition-colors text-center">
                  <Upload className="w-4 h-4 text-gothic-gold" />
                  <span className="text-xs font-semibold text-zinc-200">
                    {uploadingBanner
                      ? 'Comprimindo e enviando...'
                      : 'Enviar banner do PC (WebP automático)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingBanner}
                    onChange={handleBannerUpload}
                    className="hidden"
                  />
                </label>

                {bannerStats && (
                  <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{bannerStats}</span>
                  </p>
                )}

                <input
                  type="url"
                  placeholder="Ou cole a URL da imagem do banner..."
                  value={form.banner_url}
                  onChange={(e) => setForm({ ...form, banner_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                />

                {form.banner_url && (
                  <div className="relative h-20 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={form.banner_url}
                      alt="Prévia do banner"
                      className="absolute inset-0 w-full h-full object-cover scale-105 blur-[2.4px] opacity-60"
                    />
                    <span className="relative z-10 text-[11px] font-semibold text-zinc-200 bg-black/65 px-2.5 py-1 rounded-full border border-zinc-700">
                      Prévia do Banner Desfocado
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-3 flex items-center justify-between gap-3 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingLogo || uploadingBanner}
                  className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl bg-gothic-gold hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold shadow-gold-glow inline-flex items-center justify-center gap-2 transition-all"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{submitting ? 'Enviando...' : 'Confirmar Solicitação de Filiação'}</span>
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-950/80 border border-emerald-500/60 mx-auto flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h4 className="font-serif text-xl font-bold text-white">
                  Recebemos sua solicitação, {form.name}!
                </h4>
                <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
                  Suas respostas e os dados do seu perfil foram enviados para o Administrador Mestre da Lycoris Garden. Assim que aprovado, seu card de apoiador será ativado no site!
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-semibold shadow-lycoris-glow transition-all"
              >
                Fechar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
