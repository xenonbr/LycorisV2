"use client";

import React, { useEffect, useState } from 'react';
import {
  Zap,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Plug,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PixIntegrationConfig } from '@/lib/types';
import { api } from './adminApi';

interface SettingsTabProps {
  pixIntegration: PixIntegrationConfig | null;
  setPixIntegration: React.Dispatch<React.SetStateAction<PixIntegrationConfig | null>>;
  onReload: () => Promise<void> | void;
  showToast: (msg: string) => void;
}

export default function SettingsTab({
  pixIntegration,
  setPixIntegration,
  onReload,
  showToast,
}: SettingsTabProps) {
  const [clientId, setClientId] = useState(pixIntegration?.livepix_client_id || '');
  const [clientSecret, setClientSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    if (pixIntegration?.livepix_client_id && !clientId) {
      setClientId(pixIntegration.livepix_client_id);
    }
  }, [pixIntegration?.livepix_client_id, clientId]);

  const isConnected = Boolean(
    pixIntegration?.livepix_client_id && pixIntegration?.livepix_has_secret
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = pixIntegration?.webhook_token
    ? `${origin}/api/pix-messages/webhook?owner=${encodeURIComponent(
        pixIntegration.owner_id
      )}&token=${pixIntegration.webhook_token}`
    : '';

  const handleCopyWebhook = async () => {
    if (!webhookUrl) return;
    try {
      await navigator.clipboard.writeText(webhookUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = webhookUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedWebhook(true);
    showToast('URL Webhook LivePix copiada!');
    setTimeout(() => setCopiedWebhook(false), 2400);
  };

  const handleSaveLivePix = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_config',
          livepix_client_id: clientId.trim(),
          ...(clientSecret.trim() ? { livepix_client_secret: clientSecret.trim() } : {}),
        }),
      });
      if (res.ok) {
        setClientSecret('');
        showToast('Conexão LivePix salva! Já vale para Wheel of Fortune e Mensagens PIX.');
        const refreshRes = await api('/api/pix-messages');
        if (refreshRes.ok) {
          const data = await refreshRes.json();
          if (data?.integration) setPixIntegration(data.integration);
        }
        await onReload();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data?.error || 'Erro ao salvar credenciais LivePix.');
      }
    } catch {
      showToast('Erro de conexão ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearSecret = async () => {
    if (!confirm('Desconectar as credenciais da API LivePix desta conta?')) return;
    setSaving(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_config',
          livepix_client_id: '',
          clear_secret: true,
        }),
      });
      if (res.ok) {
        setClientId('');
        setClientSecret('');
        showToast('Credenciais LivePix removidas.');
        await onReload();
      }
    } catch {
      showToast('Erro ao remover credenciais.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestLivePix = async () => {
    setTesting(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          `Conexão OK! ${data.fetched ?? 0} mensagens verificadas (${data.imported ?? 0} novas).`
        );
        await onReload();
      } else {
        showToast(data?.error || 'Falha ao testar conexão LivePix.');
      }
    } catch {
      showToast('Erro de rede ao testar LivePix.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho explicativo */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gothic-gold">
            <Plug className="w-4 h-4" />
            <span>Central de Conexões Externas</span>
          </div>
          <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
            Conecte suas integrações externas em um único lugar. As credenciais salvas aqui são
            compartilhadas automaticamente por todas as funcionalidades que usam API (como{' '}
            <strong className="text-zinc-200">Wheel of Fortune</strong> e{' '}
            <strong className="text-zinc-200">Mensagens PIX</strong>).
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Segredos protegidos no servidor</span>
        </div>
      </div>

      {/* Card 1: Integração LivePix */}
      <form
        onSubmit={handleSaveLivePix}
        className="rounded-2xl bg-zinc-950/90 border border-emerald-900/50 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-950/70 border border-emerald-500/45 flex items-center justify-center text-emerald-400 shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-lg font-bold text-white">LivePix API &amp; Webhook</h2>
                {isConnected ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Conectado
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px] font-bold uppercase">
                    Não conectado
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Alimenta automaticamente <strong>Wheel of Fortune</strong> (valor mínimo + nome do
                apoiador) e <strong>Mensagens PIX</strong> (sincronização e histórico).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testing || !isConnected}
              onClick={handleTestLivePix}
              className="px-3.5 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-40 border border-emerald-500/50 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Testando...' : 'Testar Conexão'}
            </button>
            {isConnected && (
              <button
                type="button"
                disabled={saving}
                onClick={handleClearSecret}
                title="Desconectar LivePix"
                className="p-2 rounded-xl bg-zinc-900 hover:bg-red-950/50 border border-zinc-800 hover:border-red-800 text-zinc-400 hover:text-red-300"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Credenciais OAuth2 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-gothic-gold" />
              LivePix Client ID (ID do cliente)
            </label>
            <input
              type="text"
              placeholder="Ex: 59f8ebec-1148-4284-8182-..."
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              LivePix Client Secret (Segredo do cliente)
            </label>
            <input
              type="password"
              placeholder={
                pixIntegration?.livepix_has_secret
                  ? 'Segredo salvo com segurança (digite apenas para trocar)'
                  : 'Cole aqui o segredo gerado na LivePix'
              }
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Webhook para Mensagens PIX */}
        {webhookUrl && (
          <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-300">
                URL Webhook LivePix (Única para Mensagens PIX e Wheel of Fortune)
              </span>
              <span className="text-[11px] text-zinc-500">
                Cole uma única vez na aba Webhooks da LivePix — aciona tudo automaticamente
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={webhookUrl}
                className="flex-1 px-3 py-2 text-[11px] font-mono rounded-lg bg-black/60 border border-zinc-800 text-zinc-300 truncate"
              />
              <button
                type="button"
                onClick={handleCopyWebhook}
                className="px-3.5 py-2 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-600/60 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedWebhook ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copiar URL
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg transition-all"
          >
            {saving ? 'Salvando...' : 'Salvar Conexão LivePix'}
          </button>
        </div>
      </form>

      {/* Espaço reservado para futuras integrações externas */}
      <div className="rounded-2xl bg-zinc-950/60 border border-dashed border-zinc-800 p-6 flex items-center gap-3 text-zinc-500">
        <Sparkles className="w-5 h-5 text-gothic-gold/60 shrink-0" />
        <p className="text-xs leading-relaxed">
          <strong className="text-zinc-300">Novas integrações em breve:</strong> conforme criarmos
          novos módulos com APIs externas (Twitch, Discord, alertas avançados, etc.), todas as
          conexões ficarão centralizadas aqui.
        </p>
      </div>
    </div>
  );
}
