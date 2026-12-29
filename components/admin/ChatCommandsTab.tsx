"use client";

import React, { useCallback, useEffect, useState } from 'react';
import {
  Terminal,
  Send,
  RefreshCw,
  Radio,
  Plug,
  Clock,
  Sparkles,
  Trophy,
  CheckCircle2,
  History,
  Power,
  AlertTriangle,
} from 'lucide-react';
import {
  TikTokCommandsConfig,
  TikTokIntegrationConfig,
  TikTokOverlayEvent,
} from '@/lib/types';
import { api } from './adminApi';

interface ChatCommandsTabProps {
  onOpenSettings?: () => void;
  showToast: (msg: string) => void;
}

const DEFAULT_CMDS: TikTokCommandsConfig = {
  points_cmd: '!pontos',
  rank_cmd: '!rank',
  cooldown_sec: 15,
  display_sec: 10,
  wake_rank_overlay: true,
  show_user_card: true,
};

export default function ChatCommandsTab({
  onOpenSettings,
  showToast,
}: ChatCommandsTabProps) {
  const [config, setConfig] = useState<TikTokIntegrationConfig | null>(null);
  const [cmds, setCmds] = useState<TikTokCommandsConfig>(DEFAULT_CMDS);
  const [tiktokUsername, setTiktokUsername] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [events, setEvents] = useState<TikTokOverlayEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingMode, setTestingMode] = useState<'points' | 'rank' | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api('/api/tiktok');
      if (res.ok) {
        const data = await res.json();
        if (data?.integration) {
          setConfig(data.integration);
          setTiktokUsername(data.integration.tiktok_username || '');
          if (data.integration.commands_config) {
            setCmds(data.integration.commands_config);
          }
        }
        if (Array.isArray(data?.recentEvents)) {
          setEvents(data.recentEvents);
        }
      }
    } catch {
      // ignora erro temporário
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api('/api/tiktok', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_config',
          tiktok_username: tiktokUsername,
          commands_config: cmds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.integration) {
        setConfig(data.integration);
        setTiktokUsername(data.integration.tiktok_username || '');
        if (data.integration.commands_config) setCmds(data.integration.commands_config);
        showToast('Comandos de Chat salvos com sucesso!');
      } else {
        showToast(data?.error || 'Erro ao salvar comandos.');
      }
    } catch {
      showToast('Erro de conexão ao salvar comandos.');
    } finally {
      setSaving(false);
    }
  };

  const handleConnect = async () => {
    const clean = tiktokUsername.trim().replace(/^@+/, '');
    if (!clean) {
      showToast('Digite seu @usuário do TikTok para conectar.');
      return;
    }
    setConnecting(true);
    try {
      const res = await api('/api/tiktok', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'connect',
          tiktok_username: clean,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.integration) setConfig(data.integration);
      if (res.ok) {
        showToast(`Conectado ao chat da live de @${clean}!`);
      } else {
        showToast(data?.error || 'Não foi possível conectar na live agora.');
      }
    } catch {
      showToast('Erro de rede ao conectar na live TikTok.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setConnecting(true);
    try {
      const res = await api('/api/tiktok', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.integration) setConfig(data.integration);
      if (res.ok) {
        showToast('Desconectado da live do TikTok.');
      } else {
        showToast(data?.error || 'Erro ao desconectar.');
      }
    } catch {
      showToast('Erro de rede ao desconectar.');
    } finally {
      setConnecting(false);
    }
  };

  const handleTest = async (mode: 'points' | 'rank') => {
    setTestingMode(mode);
    try {
      const res = await api('/api/tiktok', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test_command', mode }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          mode === 'points'
            ? `Teste ${cmds.points_cmd} enviado! Confira o Overlay de Rank de Pontos no OBS.`
            : `Teste ${cmds.rank_cmd} enviado! O Overlay de Rank foi acordado no OBS.`
        );
        await loadData(true);
      } else {
        showToast(data?.error || 'Erro ao testar comando.');
      }
    } catch {
      showToast('Erro de rede ao testar comando.');
    } finally {
      setTestingMode(null);
    }
  };

  const connStatus = config?.is_connected
    ? 'connected'
    : config?.connection_status || 'disconnected';
  const isConnected = connStatus === 'connected';
  const canConnect =
    Boolean(tiktokUsername.trim()) &&
    Boolean(config?.central_worker_enabled || config?.worker_url);

  const statusBadge =
    connStatus === 'connected' ? (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold uppercase">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        Ao vivo {config?.tiktok_username ? `(@${config.tiktok_username})` : ''}
      </span>
    ) : connStatus === 'connecting' ? (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-950/85 border border-sky-500/50 text-sky-300 text-[10px] font-bold uppercase">
        <RefreshCw className="w-3 h-3 animate-spin" />
        Conectando...
      </span>
    ) : connStatus === 'reconnecting' ? (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/85 border border-amber-500/50 text-amber-300 text-[10px] font-bold uppercase">
        <RefreshCw className="w-3 h-3 animate-spin" />
        Reconectando...
      </span>
    ) : connStatus === 'error' ? (
      <span className="px-2.5 py-0.5 rounded-full bg-red-950/80 border border-red-500/45 text-red-300 text-[10px] font-bold uppercase">
        Erro
      </span>
    ) : (
      <span className="px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px] font-bold uppercase">
        Offline
      </span>
    );

  return (
    <div className="space-y-6">
      {/* Banner de conexão simples estilo TikFinity (apenas @handle) */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-950/90 to-cyan-950/80 border border-pink-500/45 flex items-center justify-center text-pink-300 shrink-0">
              <Terminal className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-lg font-bold text-white">Comandos de Chat</h2>
                {statusBadge}
              </div>
              <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
                Informe apenas seu <strong className="text-pink-300">@usuário</strong> do TikTok e
                conecte durante a live para liberar{' '}
                <strong className="text-pink-300 font-mono">{cmds.points_cmd}</strong> e{' '}
                <strong className="text-cyan-300 font-mono">{cmds.rank_cmd}</strong> no OBS.
              </p>
            </div>
          </div>

          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-pink-500/50 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Plug className="w-3.5 h-3.5 text-pink-400" />
              Avançado
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-pink-400">
              @
            </span>
            <input
              type="text"
              placeholder="seu_usuario_tiktok"
              value={tiktokUsername}
              onChange={(e) => setTiktokUsername(e.target.value.replace(/^@+/, ''))}
              className="w-full pl-7 pr-3.5 py-2.5 text-xs font-mono rounded-xl bg-black/60 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-pink-500"
            />
          </div>
          {isConnected ? (
            <button
              type="button"
              disabled={connecting}
              onClick={handleDisconnect}
              className="px-4 py-2.5 rounded-xl bg-red-950/75 hover:bg-red-900/75 disabled:opacity-45 border border-red-500/50 text-red-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Power className="w-3.5 h-3.5" />
              {connecting ? 'Desconectando...' : 'Desconectar'}
            </button>
          ) : (
            <button
              type="button"
              disabled={connecting || !canConnect}
              onClick={handleConnect}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-md shrink-0"
            >
              <Power className="w-3.5 h-3.5" />
              {connecting ? 'Conectando...' : 'Conectar na Live'}
            </button>
          )}
        </div>

        {connStatus === 'reconnecting' && (
          <div className="rounded-xl bg-amber-950/35 border border-amber-500/45 px-3.5 py-2 flex items-center gap-2 text-xs text-amber-200">
            <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
            <span>
              {config?.last_error ||
                'Conexão oscilou — tentando reconectar automaticamente em segundos...'}
            </span>
          </div>
        )}

        {connStatus !== 'reconnecting' && config?.last_error && (
          <div className="rounded-xl bg-red-950/30 border border-red-500/40 px-3.5 py-2 flex items-start gap-2 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{config.last_error}</span>
          </div>
        )}

        {!loading && config && !config.central_worker_enabled && !config.worker_url && (
          <p className="text-[11px] text-amber-300/90">
            Servidor central TikTok ainda não configurado na Vercel (`TIKTOK_WORKER_URL` /
            `TIKTOK_WORKER_SECRET`). Clique em <strong>Avançado</strong> caso queira usar um
            Micro-Worker próprio ou webhook do TikFinity.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Coluna Esquerda: Configuração dos Comandos */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 rounded-2xl bg-zinc-950/90 border border-pink-500/30 p-6 space-y-5 h-fit"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-gothic-gold" />
              Gatilhos e Comportamento no Overlay
            </h3>
            {loading && <span className="text-[11px] text-zinc-500">Carregando...</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-2">
              <label className="block text-xs font-bold text-pink-300">
                Comando de Pontos
              </label>
              <input
                type="text"
                maxLength={24}
                value={cmds.points_cmd}
                onChange={(e) => setCmds((c) => ({ ...c, points_cmd: e.target.value }))}
                placeholder="!pontos"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-zinc-950 border border-zinc-800 text-pink-200 focus:outline-none focus:border-pink-500"
              />
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Mostra o saldo e a posição no ranking de quem digitou (também aceita{' '}
                <code className="text-zinc-300">!saldo</code> e{' '}
                <code className="text-zinc-300">{cmds.points_cmd} nick</code>).
              </p>
            </div>

            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-2">
              <label className="block text-xs font-bold text-cyan-300">
                Comando de Rank
              </label>
              <input
                type="text"
                maxLength={24}
                value={cmds.rank_cmd}
                onChange={(e) => setCmds((c) => ({ ...c, rank_cmd: e.target.value }))}
                placeholder="!rank"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-zinc-950 border border-zinc-800 text-cyan-200 focus:outline-none focus:border-cyan-500"
              />
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Acorda o <strong>Overlay de Rank de Pontos</strong> na tela do OBS (também aceita{' '}
                <code className="text-zinc-300">!top</code>).
              </p>
            </div>
          </div>

          {/* Temporização e Anti-Spam */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-gothic-gold" />
                Cooldown anti-spam (segundos)
              </label>
              <input
                type="number"
                min={0}
                max={300}
                value={cmds.cooldown_sec}
                onChange={(e) =>
                  setCmds((c) => ({ ...c, cooldown_sec: Number(e.target.value) || 0 }))
                }
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-zinc-900 border border-zinc-800 text-gothic-gold focus:outline-none focus:border-gothic-gold"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Intervalo mínimo entre comandos para o chat não flodar o overlay.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-gothic-gold" />
                Tempo visível na tela (segundos)
              </label>
              <input
                type="number"
                min={3}
                max={120}
                value={cmds.display_sec}
                onChange={(e) =>
                  setCmds((c) => ({ ...c, display_sec: Number(e.target.value) || 10 }))
                }
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-zinc-900 border border-zinc-800 text-gothic-gold focus:outline-none focus:border-gothic-gold"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Por quantos segundos o overlay fica acordado quando alguém chama o comando.
              </p>
            </div>
          </div>

          {/* Toggles */}
          <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-4 space-y-2.5 text-xs text-zinc-300">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cmds.wake_rank_overlay}
                onChange={(e) =>
                  setCmds((c) => ({ ...c, wake_rank_overlay: e.target.checked }))
                }
                className="w-4 h-4 accent-pink-500 rounded cursor-pointer"
              />
              <span>
                Acordar automaticamente o <strong>Overlay de Rank de Pontos</strong> ao receber comando
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cmds.show_user_card}
                onChange={(e) =>
                  setCmds((c) => ({ ...c, show_user_card: e.target.checked }))
                }
                className="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
              />
              <span>
                Exibir banner destacado com o saldo e posição de quem digitou{' '}
                <strong className="font-mono text-pink-300">{cmds.points_cmd}</strong>
              </span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-pink-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-bold shadow-lg inline-flex items-center gap-1.5 transition-all"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Comandos'}
            </button>
          </div>
        </form>

        {/* Coluna Direita: Testes OBS + Histórico */}
        <div className="lg:col-span-5 space-y-6">
          {/* Card: Testar Comandos no OBS */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3.5">
            <div>
              <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-cyan-400" />
                Simular Comandos no OBS
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Dispara um evento de teste direto no seu <strong>Overlay de Rank de Pontos</strong>{' '}
                sem precisar estar ao vivo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={testingMode !== null}
                onClick={() => handleTest('points')}
                className="py-2.5 px-3.5 rounded-xl bg-pink-950/60 hover:bg-pink-900/70 disabled:opacity-40 border border-pink-500/50 text-pink-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-pink-400" />
                {testingMode === 'points' ? 'Enviando...' : `Testar ${cmds.points_cmd}`}
              </button>

              <button
                type="button"
                disabled={testingMode !== null}
                onClick={() => handleTest('rank')}
                className="py-2.5 px-3.5 rounded-xl bg-cyan-950/60 hover:bg-cyan-900/70 disabled:opacity-40 border border-cyan-500/50 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trophy className="w-3.5 h-3.5 text-cyan-400" />
                {testingMode === 'rank' ? 'Enviando...' : `Testar ${cmds.rank_cmd}`}
              </button>
            </div>
          </div>

          {/* Card: Histórico de Comandos Recentes */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-gothic-gold" />
                Últimos Comandos ({events.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setRefreshing(true);
                  loadData(true);
                }}
                className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
            </div>

            {events.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">
                Nenhum comando processado ainda. Use os botões de teste acima ou conecte sua live do
                TikTok!
              </p>
            ) : (
              <div className="rounded-xl bg-black/45 border border-zinc-800/80 divide-y divide-zinc-800/60 max-h-72 overflow-y-auto">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-pink-950/80 border border-pink-500/40 font-mono text-[10px] font-bold text-pink-200 shrink-0">
                        {ev.command}
                      </span>
                      <span className="font-semibold text-zinc-100 truncate">
                        {ev.tiktok_nickname || ev.tiktok_user}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[11px]">
                      {ev.event_type === 'points_lookup' && (
                        <span className="font-mono text-gothic-gold font-bold">
                          {ev.points_balance != null
                            ? `${ev.points_balance} pts${ev.points_rank ? ` (#${ev.points_rank})` : ''}`
                            : 'sem pts'}
                        </span>
                      )}
                      <span className="text-zinc-500 text-[10px]">
                        {new Date(ev.created_at).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
