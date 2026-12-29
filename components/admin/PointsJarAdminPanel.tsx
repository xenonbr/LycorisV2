"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Compass,
  FlaskConical,
  History,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  PointsJarAtRiskWallet,
  PointsJarBreakRecord,
  PointsJarConfig,
  PointsJarEntry,
} from '@/lib/types';
import {
  LycorisJarGraphic,
  JarAnimationPhase,
  requestJarMotionPermission,
  useIosMotionPermissionNeeded,
} from '@/components/LycorisJarVisual';
import { api } from './adminApi';

interface JarAdminPayload {
  config: PointsJarConfig & { effective_name: string };
  currency_name: string;
  linked_wallets_count: number;
  estimated_per_user: number;
  expired_count: number;
  expired_points_total: number;
  at_risk_wallets: PointsJarAtRiskWallet[];
  entries: PointsJarEntry[];
  breaks: PointsJarBreakRecord[];
}

export default function PointsJarAdminPanel({
  currencyName,
  currencyIconUrl,
  onNotify,
  onPointsChanged,
}: {
  currencyName: string;
  currencyIconUrl?: string | null;
  onNotify?: (type: 'success' | 'error', text: string) => void;
  onPointsChanged?: () => void;
}) {
  const [data, setData] = useState<JarAdminPayload | null>(null);
  const iosMotionNeeded = useIosMotionPermissionNeeded();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [breaking, setBreaking] = useState(false);
  const [depositing, setDepositing] = useState(false);

  // Campos de formulário
  const [enabled, setEnabled] = useState(false);
  const [jarName, setJarName] = useState('');
  const [inactivityDays, setInactivityDays] = useState('15');
  const [breakTarget, setBreakTarget] = useState('5000');
  const [autoBreak, setAutoBreak] = useState(true);

  // Depósito manual
  const [depositPoints, setDepositPoints] = useState('');
  const [depositNote, setDepositNote] = useState('');

  // Filtro de prévia de carteiras em risco
  const [walletFilter, setWalletFilter] = useState<'all' | 'expired' | 'with_balance'>('all');

  // Animação de preview
  const [animPhase, setAnimPhase] = useState<JarAnimationPhase>('idle');
  const [animKey, setAnimKey] = useState(0);

  const syncForm = (payload: JarAdminPayload) => {
    setData(payload);
    setEnabled(Boolean(payload.config.enabled));
    setJarName(payload.config.jar_name || '');
    setInactivityDays(String(payload.config.inactivity_days ?? 15));
    setBreakTarget(String(payload.config.break_target_points ?? 5000));
    setAutoBreak(payload.config.auto_break_enabled !== false);
  };

  const loadJar = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api('/api/points/jar');
      const json = await res.json().catch(() => null);
      if (res.ok && json?.config) {
        syncForm(json);
      } else if (!silent) {
        onNotify?.('error', json?.error || 'Não foi possível carregar o Jarro.');
      }
    } catch {
      if (!silent) onNotify?.('error', 'Erro de conexão ao carregar o Jarro.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadJar();
  }, [loadJar]);

  const triggerPreviewAnim = (phase: 'filling' | 'breaking') => {
    setAnimKey((k) => k + 1);
    setAnimPhase(phase);
    window.setTimeout(() => setAnimPhase('idle'), phase === 'breaking' ? 1900 : 2100);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api('/api/points/jar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_config',
          enabled,
          jar_name: jarName,
          inactivity_days: Number(inactivityDays),
          break_target_points: Number(breakTarget),
          auto_break_enabled: autoBreak,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.config) {
        syncForm(json);
        onNotify?.('success', json.message || 'Configurações do Jarro salvas!');
      } else {
        onNotify?.('error', json?.error || 'Erro ao salvar configurações.');
      }
    } catch {
      onNotify?.('error', 'Erro de rede ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  const handleSweepNow = async () => {
    if (!data) return;
    const msg =
      data.expired_count > 0
        ? `Remover ${data.expired_count} carteira(s) sem vínculo expirada(s) (${data.config.inactivity_days}+ dias) e enviar +${data.expired_points_total.toLocaleString('pt-BR')} ${currencyName} para o Jarro?`
        : 'Executar varredura de carteiras sem vínculo expiradas agora?';
    if (!confirm(msg)) return;
    setSweeping(true);
    try {
      const res = await api('/api/points/jar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sweep_now' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.config) {
        syncForm(json);
        const broke = Boolean(json?.result?.auto_break_result?.ok);
        if (broke) triggerPreviewAnim('breaking');
        else if (Number(json?.result?.points_added || 0) > 0) triggerPreviewAnim('filling');
        onNotify?.('success', json.message || 'Varredura concluída!');
        onPointsChanged?.();
      } else {
        onNotify?.('error', json?.error || 'Falha ao executar varredura.');
      }
    } catch {
      onNotify?.('error', 'Erro de rede durante a varredura.');
    } finally {
      setSweeping(false);
    }
  };

  const handleForceBreak = async () => {
    if (!data) return;
    if (data.config.current_points <= 0) {
      onNotify?.('error', 'O Jarro está vazio no momento.');
      return;
    }
    if (data.linked_wallets_count <= 0) {
      onNotify?.('error', 'Nenhuma carteira vinculada ativa para receber a divisão.');
      return;
    }
    if (
      !confirm(
        `Forçar a quebra de "${data.config.effective_name}" agora? Serão distribuídos ~${data.estimated_per_user.toLocaleString('pt-BR')} ${currencyName} para cada uma das ${data.linked_wallets_count} carteiras vinculadas.`
      )
    ) {
      return;
    }
    setBreaking(true);
    try {
      const res = await api('/api/points/jar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'force_break' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.config) {
        syncForm(json);
        triggerPreviewAnim('breaking');
        onNotify?.('success', json.message || 'Jarro quebrado com sucesso!');
        onPointsChanged?.();
      } else {
        onNotify?.('error', json?.error || 'Não foi possível quebrar o Jarro.');
      }
    } catch {
      onNotify?.('error', 'Erro de rede ao quebrar o Jarro.');
    } finally {
      setBreaking(false);
    }
  };

  const handleManualDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pts = Math.round(Number(depositPoints));
    if (!Number.isFinite(pts) || pts < 1) {
      onNotify?.('error', 'Informe uma quantidade válida de pontos.');
      return;
    }
    setDepositing(true);
    try {
      const res = await api('/api/points/jar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'manual_deposit',
          points: pts,
          note: depositNote,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.config) {
        syncForm(json);
        setDepositPoints('');
        setDepositNote('');
        const broke = Boolean(json?.result?.auto_break_result?.ok);
        triggerPreviewAnim(broke ? 'breaking' : 'filling');
        onNotify?.('success', json.message || 'Depósito realizado!');
        if (broke) onPointsChanged?.();
      } else {
        onNotify?.('error', json?.error || 'Erro ao depositar no Jarro.');
      }
    } catch {
      onNotify?.('error', 'Erro de rede ao depositar no Jarro.');
    } finally {
      setDepositing(false);
    }
  };

  const filteredWallets = useMemo(() => {
    const list = data?.at_risk_wallets || [];
    if (walletFilter === 'expired') return list.filter((w) => w.is_expired);
    if (walletFilter === 'with_balance') return list.filter((w) => w.balance > 0);
    return list;
  }, [data?.at_risk_wallets, walletFilter]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
        Carregando Jarro de {currencyName}...
      </div>
    );
  }

  const effectiveName = data?.config?.effective_name || `Jarro de ${currencyName}`;
  const currentPoints = data?.config?.current_points ?? 0;
  const targetPoints = data?.config?.break_target_points ?? 5000;
  const fillPct = targetPoints > 0 ? Math.min(100, Math.round((currentPoints / targetPoints) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Jarro ao vivo + KPIs */}
      <div className="rounded-3xl bg-gradient-to-br from-[#170911]/95 via-zinc-950/95 to-zinc-950/90 border border-lycoris-500/40 p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-xl font-black text-white flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-lycoris-400" />
                <span>{effectiveName}</span>
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase ${
                  data?.config.enabled
                    ? 'bg-emerald-950/85 border-emerald-500/50 text-emerald-300'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                }`}
              >
                {data?.config.enabled ? 'Ativo na Loja' : 'Desativado (Seguro)'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
              Carteiras sem vínculo e inativas (protegendo pedidos pendentes) são recicladas para
              encher este jarro. Ao quebrar, todo o saldo é dividido igualmente entre as carteiras
              vinculadas ativas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadJar(false)}
            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-4 flex flex-col items-center gap-2.5">
            <LycorisJarGraphic
              fillPercent={fillPct}
              animationPhase={animPhase}
              currencyIconUrl={currencyIconUrl}
              size="md"
              animKey={animKey}
            />
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => triggerPreviewAnim('filling')}
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200"
              >
                Testar enchimento
              </button>
              <button
                type="button"
                onClick={() => triggerPreviewAnim('breaking')}
                className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/45 text-[11px] font-semibold text-rose-200"
              >
                Testar quebra
              </button>
              {iosMotionNeeded && (
                <button
                  type="button"
                  onClick={() => {
                    void requestJarMotionPermission();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
                >
                  <Compass className="w-3 h-3 text-lycoris-300" />
                  <span>Ativar sensor</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl bg-black/55 border border-lycoris-500/35 p-3">
                <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                  Saldo / Meta
                </p>
                <p className="text-lg font-mono font-black text-white mt-0.5">
                  {currentPoints.toLocaleString('pt-BR')}
                </p>
                <p className="text-[10px] text-gothic-gold font-mono">
                  {fillPct}% de {targetPoints.toLocaleString('pt-BR')}
                </p>
              </div>
              <div className="rounded-2xl bg-black/55 border border-emerald-500/35 p-3">
                <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                  Vinculadas
                </p>
                <p className="text-lg font-mono font-black text-emerald-300 mt-0.5">
                  {data?.linked_wallets_count ?? 0}
                </p>
                <p className="text-[10px] text-zinc-400 font-mono">
                  ~{(data?.estimated_per_user ?? 0).toLocaleString('pt-BR')}/pessoa
                </p>
              </div>
              <div className="rounded-2xl bg-black/55 border border-amber-500/35 p-3">
                <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                  Expiradas agora
                </p>
                <p className="text-lg font-mono font-black text-amber-300 mt-0.5">
                  {data?.expired_count ?? 0}
                </p>
                <p className="text-[10px] text-zinc-400 font-mono">
                  +{(data?.expired_points_total ?? 0).toLocaleString('pt-BR')} pts
                </p>
              </div>
              <div className="rounded-2xl bg-black/55 border border-zinc-800 p-3">
                <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                  Quebras totais
                </p>
                <p className="text-lg font-mono font-black text-white mt-0.5">
                  {data?.config.total_breaks ?? 0}
                </p>
                <p className="text-[10px] text-zinc-400 font-mono">
                  {data?.config.total_recycled_wallets ?? 0} recicladas
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={sweeping}
                onClick={handleSweepNow}
                className="px-4 py-2.5 rounded-xl bg-amber-950/75 hover:bg-amber-900/75 disabled:opacity-45 border border-gothic-gold/55 text-gothic-gold text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>{sweeping ? 'Varrendo...' : 'Varrer expiradas agora'}</span>
              </button>
              <button
                type="button"
                disabled={breaking || currentPoints <= 0 || (data?.linked_wallets_count ?? 0) <= 0}
                onClick={handleForceBreak}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-700 hover:brightness-110 disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-all"
              >
                <Sparkles className="w-4 h-4" />
                <span>{breaking ? 'Quebrando...' : 'Forçar quebra agora'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Formulário de configuração + Depósito manual */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-7 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-bold text-white">Regras do Jarro</h3>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-rose-600 rounded"
              />
              <span>Ativar reciclagem e botão na loja</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Nome exibido na loja (em branco usa &ldquo;Jarro de {currencyName}&rdquo;)
              </label>
              <input
                type="text"
                maxLength={60}
                value={jarName}
                onChange={(e) => setJarName(e.target.value)}
                placeholder={`Jarro de ${currencyName}`}
                className="w-full px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Dias sem vínculo / atividade
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={inactivityDays}
                onChange={(e) => setInactivityDays(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Meta para quebrar ({currencyName})
              </label>
              <input
                type="number"
                min={100}
                max={10000000}
                value={breakTarget}
                onChange={(e) => setBreakTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBreak}
                  onChange={(e) => setAutoBreak(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
                <span>Quebrar ao bater meta</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
            <span className="text-[11px] text-zinc-400">
              Desmarque &ldquo;Quebrar ao bater meta&rdquo; se quiser segurar o jarro cheio para estourar em live.
            </span>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Regras'}
            </button>
          </div>
        </form>

        <form
          onSubmit={handleManualDeposit}
          className="lg:col-span-5 rounded-2xl bg-zinc-950/90 border border-gothic-gold/30 p-5 space-y-3.5 h-fit"
        >
          <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-gothic-gold" />
            Depositar bônus manual
          </h3>
          <p className="text-[11px] text-zinc-400">
            Adicione pontos extras direto no Jarro para turbinar o evento ou completar a meta em live.
          </p>
          <input
            type="number"
            min={1}
            max={1000000}
            value={depositPoints}
            onChange={(e) => setDepositPoints(e.target.value)}
            placeholder={`Quantidade de ${currencyName} (ex.: 500)`}
            className="w-full px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
          />
          <input
            type="text"
            maxLength={140}
            value={depositNote}
            onChange={(e) => setDepositNote(e.target.value)}
            placeholder="Nota interna opcional (ex.: bônus de meta da live)"
            className="w-full px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
          />
          <button
            type="submit"
            disabled={depositing || !depositPoints.trim()}
            className="w-full py-2.5 rounded-xl bg-gothic-gold hover:brightness-110 disabled:opacity-45 text-zinc-950 text-xs font-extrabold transition-all"
          >
            {depositing ? 'Depositando...' : `Depositar no ${effectiveName}`}
          </button>
        </form>
      </div>

      {/* Prévia das carteiras sem vínculo em risco */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              Carteiras sem vínculo monitoradas ({data?.at_risk_wallets.length ?? 0})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Pedidos de vínculo pendentes são protegidos automaticamente e não aparecem aqui.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/50 border border-zinc-800">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'expired', label: `Expiradas (${data?.expired_count ?? 0})` },
                { id: 'with_balance', label: 'Com saldo' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setWalletFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  walletFilter === f.id
                    ? 'bg-lycoris-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredWallets.length === 0 ? (
          <p className="text-xs text-zinc-500 text-center py-6">
            Nenhuma carteira sem vínculo neste filtro.
          </p>
        ) : (
          <>
            <div className="md:hidden space-y-2 max-h-80 overflow-y-auto pr-1">
              {filteredWallets.map((w) => (
                <div
                  key={w.id}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 text-xs ${
                    w.is_expired
                      ? 'bg-rose-950/25 border-rose-500/45'
                      : 'bg-black/45 border-zinc-800'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{w.display_nick}</p>
                    <p className="text-[10px] text-zinc-400">
                      {w.is_expired
                        ? `Expirada há ${w.days_inactive - (data?.config.inactivity_days ?? 15)}d`
                        : `Faltam ${w.days_remaining} dia(s)`}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-gothic-gold shrink-0">
                    {w.balance.toLocaleString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>

            <div className="hidden md:block rounded-xl bg-black/45 border border-zinc-800 overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-400">
                    <th className="px-3.5 py-2 font-bold">Nick</th>
                    <th className="px-3.5 py-2 font-bold text-right">Saldo</th>
                    <th className="px-3.5 py-2 font-bold">Última movimentação</th>
                    <th className="px-3.5 py-2 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {filteredWallets.map((w) => (
                    <tr key={w.id} className="hover:bg-zinc-900/40">
                      <td className="px-3.5 py-2 font-semibold text-white">{w.display_nick}</td>
                      <td className="px-3.5 py-2 text-right font-mono font-bold text-gothic-gold">
                        {w.balance.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-3.5 py-2 text-zinc-400 font-mono text-[11px]">
                        {new Date(w.last_activity_at).toLocaleDateString('pt-BR')} ({w.days_inactive}d atrás)
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        {w.is_expired ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-950/80 border border-rose-500/50 text-[10px] font-bold text-rose-200">
                            Expirada
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-300">
                            Faltam {w.days_remaining}d
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Auditoria: Entradas (com nicks reais no admin) + Histórico de Quebras */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3">
          <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
            <History className="w-4 h-4 text-rose-400" />
            Entradas no Jarro (Admin)
          </h3>
          {(data?.entries?.length ?? 0) === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">Nenhuma entrada registrada ainda.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {(data?.entries || []).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl bg-black/50 border border-zinc-800/90 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">
                      {entry.source === 'manual_deposit'
                        ? entry.note || 'Depósito manual'
                        : entry.source === 'grimoire_encounter'
                        ? entry.source_nick || 'Jogador do Grimório'
                        : entry.source_nick || 'Carteira reciclada'}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {entry.source === 'manual_deposit'
                        ? 'Bônus manual'
                        : entry.source === 'grimoire_encounter'
                        ? entry.note || 'Evento do Grimório'
                        : 'Expirada sem vínculo'}{' '}
                      •{' '}
                      {new Date(entry.created_at).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-rose-300 shrink-0">
                    +{entry.points_added.toLocaleString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3">
          <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-gothic-gold" />
            Histórico de Quebras
          </h3>
          {(data?.breaks?.length ?? 0) === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">O jarro ainda não quebrou.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {(data?.breaks || []).map((br) => (
                <div
                  key={br.id}
                  className="rounded-xl bg-black/50 border border-zinc-800/90 px-3 py-2.5 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-gothic-gold">
                      +{br.points_per_recipient.toLocaleString('pt-BR')} / pessoa
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-bold text-zinc-300">
                      {br.trigger_mode === 'auto' ? 'Automática' : 'Forçada'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
                    <span>
                      {br.distributed_total.toLocaleString('pt-BR')} distribuídos ({br.recipients_count}{' '}
                      vinculadas) • resto {br.remainder_points}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="w-2.5 h-2.5" />
                      {new Date(br.created_at).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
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
  );
}
