"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Zap,
  RefreshCw,
  Search,
  Trash2,
  Download,
  Copy,
  Check,
  KeyRound,
  Settings,
  ChevronDown,
  MessageSquareText,
  Users,
  Coins,
  Flag,
  Sparkles,
} from 'lucide-react';
import { PixIntegrationConfig, PixMessageRecord } from '@/lib/types';
import { api } from './adminApi';

interface PixMessagesTabProps {
  messages: PixMessageRecord[];
  setMessages: React.Dispatch<React.SetStateAction<PixMessageRecord[]>>;
  integration: PixIntegrationConfig | null;
  setIntegration: React.Dispatch<React.SetStateAction<PixIntegrationConfig | null>>;
  showToast: (msg: string) => void;
}

const SOURCE_LABELS: Record<string, { label: string; cls: string }> = {
  livepix: {
    label: 'LivePix',
    cls: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
  },
  wheel_webhook: {
    label: 'LivePix • Roleta',
    cls: 'bg-emerald-950/70 border-gothic-gold/50 text-gothic-gold',
  },
  sync: {
    label: 'Sincronizado',
    cls: 'bg-sky-950/70 border-sky-500/45 text-sky-300',
  },
  test: {
    label: 'Teste',
    cls: 'bg-amber-950/70 border-amber-500/50 text-amber-300',
  },
};

export default function PixMessagesTab({
  messages,
  setMessages,
  integration,
  setIntegration,
  showToast,
}: PixMessagesTabProps) {
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [clientId, setClientId] = useState(integration?.livepix_client_id || '');
  const [clientSecret, setClientSecret] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    if (integration?.livepix_client_id && !clientId) {
      setClientId(integration.livepix_client_id);
    }
  }, [integration?.livepix_client_id, clientId]);

  const refreshMessages = useCallback(async () => {
    try {
      const res = await api('/api/pix-messages');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.messages)) setMessages(data.messages);
        if (data?.integration) setIntegration(data.integration);
      }
    } catch {
      // ignora oscilação momentânea
    }
  }, [setMessages, setIntegration]);

  // Atualização automática a cada 5s enquanto a aba está aberta
  useEffect(() => {
    const interval = window.setInterval(refreshMessages, 5000);
    return () => window.clearInterval(interval);
  }, [refreshMessages]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          data.imported > 0
            ? `${data.imported} nova(s) mensagem(ns) sincronizada(s) da LivePix!`
            : `LivePix sincronizada (${data.fetched ?? 0} verificadas, tudo em dia).`
        );
        await refreshMessages();
      } else {
        showToast(data?.error || 'Não foi possível sincronizar com a LivePix.');
        setConfigOpen(true);
      }
    } catch {
      showToast('Erro de conexão ao sincronizar.');
    } finally {
      setSyncing(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' }),
      });
      if (res.ok) {
        showToast('Mensagem PIX de teste registrada!');
        await refreshMessages();
      }
    } catch {
      showToast('Erro ao registrar teste.');
    } finally {
      setTesting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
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
        showToast('Credenciais LivePix salvas!');
        await refreshMessages();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data?.error || 'Erro ao salvar configuração.');
      }
    } catch {
      showToast('Erro de conexão.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await api(`/api/pix-messages?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== id));
        showToast('Mensagem removida.');
      }
    } catch {
      showToast('Erro ao remover mensagem.');
    }
  };

  const handleClearAll = async () => {
    if (!confirm('Limpar todo o histórico de Mensagens PIX registradas?')) return;
    try {
      const res = await api('/api/pix-messages?all=1', { method: 'DELETE' });
      if (res.ok) {
        setMessages([]);
        showToast('Histórico limpo.');
      }
    } catch {
      showToast('Erro ao limpar histórico.');
    }
  };

  const handleExportCsv = () => {
    const header = 'Nickname,ValorBRL,Mensagem,Origem,DataHora\n';
    const rows = messages
      .map((m) => {
        const nick = `"${String(m.sender_nick || '').replace(/"/g, '""')}"`;
        const val = m.amount_brl != null ? Number(m.amount_brl).toFixed(2) : '';
        const msg = `"${String(m.message || '').replace(/"/g, '""')}"`;
        const src = `"${m.source}"`;
        const dt = `"${new Date(m.created_at).toLocaleString('pt-BR')}"`;
        return `${nick},${val},${msg},${src},${dt}`;
      })
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mensagens-pix-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exportado!');
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = integration?.webhook_token
    ? `${origin}/api/pix-messages/webhook?owner=${encodeURIComponent(integration.owner_id)}&token=${integration.webhook_token}`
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
    showToast('URL Webhook de Mensagens PIX copiada!');
    setTimeout(() => setCopiedWebhook(false), 2400);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.sender_nick.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q)
    );
  }, [messages, search]);

  const stats = useMemo(() => {
    const totalAmount = messages.reduce(
      (sum, m) => sum + (m.amount_brl != null ? Number(m.amount_brl) : 0),
      0
    );
    const uniqueSenders = new Set(
      messages.map((m) => m.sender_nick.trim().toLowerCase()).filter(Boolean)
    ).size;
    return { totalAmount, uniqueSenders };
  }, [messages]);

  return (
    <div className="space-y-6">
      {/* Estatísticas Rápidas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Mensagens Registradas
            </span>
            <p className="font-serif text-2xl font-bold text-white mt-1">{messages.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <MessageSquareText className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Total em Apoios
            </span>
            <p className="font-serif text-2xl font-bold text-gothic-gold mt-1">
              R$ {stats.totalAmount.toFixed(2).replace('.', ',')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Apoiadores Únicos
            </span>
            <p className="font-serif text-2xl font-bold text-white mt-1">{stats.uniqueSenders}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-lycoris-950/70 border border-lycoris-600/40 flex items-center justify-center text-lycoris-400">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Barra de Ações + Configuração LivePix */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Sincronizando...' : 'Sincronizar LivePix Agora'}
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
              Simular Mensagem
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={messages.length === 0}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-gothic-gold" />
              Exportar CSV
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfigOpen((o) => !o)}
            className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5 text-emerald-400" />
            Conexão LivePix
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${configOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {integration?.inherited_from_wheel && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-950/35 border border-emerald-700/40 text-xs text-emerald-200 flex items-center gap-2">
            <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Credenciais LivePix detectadas automaticamente da sua <strong>Wheel of Fortune</strong>!
              Todo Pix recebido na roleta também fica salvo aqui automaticamente.
            </span>
          </div>
        )}

        {configOpen && (
          <form
            onSubmit={handleSaveConfig}
            className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-3.5 lycoris-expand-panel"
          >
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                URL Webhook dedicada (opcional se você já usa o webhook da Wheel of Fortune)
              </label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={webhookUrl}
                  className="flex-1 px-3 py-1.5 text-[11px] font-mono rounded-lg bg-black/60 border border-zinc-800 text-zinc-300 truncate"
                />
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="px-3 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-600/60 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedWebhook ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copiar
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-800">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-gothic-gold" /> LivePix Client ID
                </label>
                <input
                  type="text"
                  placeholder="ID do cliente da LivePix"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white placeholder-zinc-600"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  LivePix Client Secret
                </label>
                <input
                  type="password"
                  placeholder={
                    integration?.livepix_has_secret
                      ? 'Segredo salvo (digite para substituir)'
                      : 'Segredo do cliente da LivePix'
                  }
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white placeholder-zinc-600"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-2 rounded-lg bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {savingConfig ? 'Salvando...' : 'Salvar Credenciais LivePix'}
              </button>
            </div>
          </form>
        )}

        {/* Busca + Limpar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nickname ou texto da mensagem..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
            />
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-red-950/50 border border-zinc-800 hover:border-red-800/70 text-zinc-400 hover:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Limpar tudo
            </button>
          )}
        </div>
      </div>

      {/* Feed de Mensagens PIX */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-10 text-center space-y-2">
            <Zap className="w-9 h-9 text-emerald-500/50 mx-auto" />
            <p className="font-serif text-base font-bold text-zinc-300">
              {search
                ? 'Nenhuma mensagem encontrada para esta busca'
                : 'Nenhuma Mensagem PIX registrada ainda'}
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Clique em <strong>Sincronizar LivePix Agora</strong> para importar suas mensagens
              recentes da LivePix ou envie um Pix conectado pelo Webhook.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const badge = SOURCE_LABELS[item.source] || SOURCE_LABELS.livepix;
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 hover:border-emerald-500/35 p-4 transition-all space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-serif text-sm font-bold text-white">
                      {item.sender_nick}
                    </span>
                    {item.amount_brl != null && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-xs font-bold font-mono">
                        R$ {Number(item.amount_brl).toFixed(2).replace('.', ',')}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    {item.flagged && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-950/80 border border-red-600/60 text-red-300 text-[10px] font-bold">
                        <Flag className="w-2.5 h-2.5" /> Sinalizada
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-zinc-500">
                      {new Date(item.created_at).toLocaleString('pt-BR')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="Remover mensagem"
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400 hover:border-red-900"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {item.message ? (
                  <p className="text-sm text-zinc-200 leading-relaxed bg-black/40 border border-zinc-800/70 rounded-xl px-3.5 py-2.5 whitespace-pre-wrap break-words">
                    {item.message}
                  </p>
                ) : (
                  <p className="text-xs italic text-zinc-500">
                    (Apoio enviado sem mensagem de texto)
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
