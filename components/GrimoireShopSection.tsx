"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Backpack,
  BookOpen,
  Clock,
  Flame,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  GRIMOIRE_RELIC_CATALOG,
  GRIMOIRE_RELIC_MAP,
  GrimoireConfig,
  GrimoireCurseRecord,
  GrimoireEventRecord,
  GrimoireRelicKey,
  SupporterGrimoireStateRecord,
  isValidRelicKey,
} from '@/lib/grimoire';

export interface GrimoireTargetItem {
  id: string;
  display_nick: string;
  balance: number;
}

export interface GrimoirePayload {
  enabled: boolean;
  owner_id: string;
  config: GrimoireConfig;
  events: GrimoireEventRecord[];
  inventory: Record<string, number>;
  state: SupporterGrimoireStateRecord | null;
  incomingCurses: GrimoireCurseRecord[];
  outgoingCurses: GrimoireCurseRecord[];
  recentResolvedAgainstMe: GrimoireCurseRecord[];
  attacksUsedToday?: number;
  targets: GrimoireTargetItem[];
}

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const diff = Math.max(0, Date.parse(expiresAtIso) - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function describeCurseEffect(relicKey: string, power: number, currencyName: string): string {
  if (relicKey === 'reaper_streak') return `Cortar -${power} dia(s) da sua ofensiva`;
  if (relicKey === 'crimson_leech') return `Drenar até ${power} ${currencyName} da sua carteira`;
  if (relicKey === 'fog_curse') return `Reduzir em -50% os pontos do seu próximo check-in`;
  if (relicKey === 'blood_seal')
    return `Trancar seu check-in com pedágio de ${power} ${currencyName}`;
  return 'Aplicar maldição';
}

interface PendingCurseBannerProps {
  grimoire: GrimoirePayload | null;
  currencyName: string;
  isLinked: boolean;
  busyAction: string | null;
  onRespondCurse: (curseId: string | null, action: 'reflect' | 'purify' | 'pay_seal') => void;
  onVengeance: (targetId: string) => void;
}

export function PendingCurseAlertBanner({
  grimoire,
  currencyName,
  isLinked,
  busyAction,
  onRespondCurse,
  onVengeance,
}: PendingCurseBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasPending = Boolean(grimoire?.incomingCurses && grimoire.incomingCurses.length > 0);
  const hasSeal = Boolean(grimoire?.state?.blood_seal_active);
  const hasFog = Boolean(grimoire?.state?.fog_active);

  useEffect(() => {
    if (!hasPending) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [hasPending]);

  if (!grimoire?.enabled || !isLinked || (!hasPending && !hasSeal && !hasFog)) {
    return null;
  }

  const mirrorRule = grimoire.config.relics_settings.lycoris_mirror;
  const barrierRule = grimoire.config.relics_settings.petal_barrier;
  const mirrorQty = Number(grimoire.inventory?.lycoris_mirror || 0);
  const barrierQty = Number(grimoire.inventory?.petal_barrier || 0);

  return (
    <div className="space-y-3">
      {/* Maldições Pairando (Janela de Revide Imediato!) */}
      {(grimoire.incomingCurses || []).map((curse) => {
        const meta = isValidRelicKey(curse.relic_key) ? GRIMOIRE_RELIC_MAP[curse.relic_key] : null;
        const countdown = formatCountdown(curse.expires_at, nowMs);
        const reflectBusy = busyAction === `reflect:${curse.id}`;
        const purifyBusy = busyAction === `purify:${curse.id}`;

        return (
          <div
            key={curse.id}
            className="rounded-3xl bg-gradient-to-br from-rose-950/90 via-[#15080d] to-zinc-950/95 border-2 border-rose-500/75 p-4 sm:p-5 shadow-[0_0_50px_-12px_rgba(225,29,72,0.75)] space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-rose-950 border border-rose-500/60 flex items-center justify-center text-2xl shrink-0 animate-pulse">
                  {meta?.emoji || '🩸'}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600/30 border border-rose-400/60 text-rose-100 text-[10px] font-black uppercase tracking-wider">
                      <AlertTriangle className="w-3 h-3" />
                      Maldição Pairando!
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/70 border border-rose-500/45 text-amber-300 text-[11px] font-mono font-bold">
                      <Clock className="w-3 h-3" />
                      Cai em {countdown}
                    </span>
                  </div>
                  <h3 className="font-serif text-base sm:text-lg font-black text-white leading-tight">
                    <span className="text-rose-300">{curse.attacker_nick}</span> lançou{' '}
                    <span className="text-gothic-gold">{meta?.name || curse.relic_key}</span> em
                    você!
                  </h3>
                  <p className="text-xs text-zinc-300">
                    <strong>Efeito se cair:</strong>{' '}
                    {describeCurseEffect(curse.relic_key, curse.power_value, currencyName)}.
                    Defenda-se antes do tempo zerar ou revide agora mesmo!
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mirrorRule?.enabled && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onRespondCurse(curse.id, 'reflect')}
                  className="flex-1 sm:flex-none min-w-[180px] justify-center px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg transition-all"
                >
                  <span>🪞</span>
                  {reflectBusy
                    ? 'Revidando...'
                    : mirrorQty > 0
                    ? `REVIDAR c/ Espelho (Mochila: ${mirrorQty})`
                    : `REVIDAR AGORA (${mirrorRule.cost} ${currencyName})`}
                </button>
              )}
              {barrierRule?.enabled && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onRespondCurse(curse.id, 'purify')}
                  className="flex-1 sm:flex-none min-w-[165px] justify-center px-4 py-2.5 rounded-xl bg-emerald-700/90 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg transition-all"
                >
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  {purifyBusy
                    ? 'Purificando...'
                    : barrierQty > 0
                    ? `Purificar (Mochila: ${barrierQty})`
                    : `Purificar (${barrierRule.cost} ${currencyName})`}
                </button>
              )}
            </div>
          </div>
        );
      })}

      {/* Selo de Sangue Ativo (Tranca Check-in) */}
      {hasSeal && grimoire.state && (
        <div className="rounded-3xl bg-gradient-to-r from-red-950/90 via-zinc-950/95 to-zinc-950/95 border border-red-500/70 p-4 sm:p-5 space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-red-950 border border-red-500/55 flex items-center justify-center text-xl shrink-0">
              ⛓️
            </span>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-serif font-bold text-white">
                Check-in Trancado por Selo de Sangue!
              </p>
              <p className="text-xs text-zinc-300">
                Lançado por{' '}
                <strong className="text-rose-300">
                  {grimoire.state.blood_seal_attacker_nick || 'um rival'}
                </strong>
                . Pague o pedágio de{' '}
                <strong className="text-gothic-gold">
                  {grimoire.state.blood_seal_toll} {currencyName}
                </strong>{' '}
                ou purifique com Barreira de Pétalas para desbloquear seu check-in diário.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onRespondCurse(null, 'pay_seal')}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-black text-xs font-extrabold"
            >
              ⛓️ Pagar Pedágio ({grimoire.state.blood_seal_toll} {currencyName})
            </button>
            {barrierRule?.enabled && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => onRespondCurse(null, 'purify')}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Shield className="w-3.5 h-3.5" />
                {barrierQty > 0
                  ? `Purificar (Mochila: ${barrierQty})`
                  : `Purificar (${barrierRule.cost} ${currencyName})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Névoa do Esquecimento Ativa */}
      {hasFog && !hasSeal && (
        <div className="rounded-2xl bg-purple-950/60 border border-purple-500/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-purple-100">
            🕸️ <strong>Névoa do Esquecimento ativa:</strong> seu próximo check-in diário renderá
            metade dos pontos (-50%).
          </span>
          {barrierRule?.enabled && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onRespondCurse(null, 'purify')}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold"
            >
              {barrierQty > 0
                ? `Purificar (Mochila: ${barrierQty})`
                : `Purificar (${barrierRule.cost} ${currencyName})`}
            </button>
          )}
        </div>
      )}

      {/* Aviso rápido de vingança se sofreu golpe recente (sem maldição pairando agora) */}
      {!hasPending &&
        grimoire.recentResolvedAgainstMe &&
        grimoire.recentResolvedAgainstMe.length > 0 && (
          <div className="rounded-2xl bg-zinc-950/85 border border-rose-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-300">
              ⚔️ Último golpe sofrido:{' '}
              <strong className="text-rose-300">
                {grimoire.recentResolvedAgainstMe[0].attacker_nick}
              </strong>{' '}
              — {grimoire.recentResolvedAgainstMe[0].outcome_summary}
            </span>
            <button
              type="button"
              onClick={() => onVengeance(grimoire.recentResolvedAgainstMe[0].attacker_supporter_id)}
              className="px-3 py-1 rounded-lg bg-lycoris-600/90 hover:bg-lycoris-500 text-white text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Swords className="w-3 h-3" />
              Vingar-se!
            </button>
          </div>
        )}
    </div>
  );
}

interface GrimoireShopSectionProps {
  shopKey: string;
  currencyName: string;
  accentColor: string;
  isAuthenticated: boolean;
  isLinked: boolean;
  mySupporterId: string | null;
  myBalance: number;
  grimoire: GrimoirePayload | null;
  onRefreshAll: () => Promise<void>;
  onOpenWalletModal: () => void;
  preselectedTargetId?: string | null;
  onClearPreselectedTarget?: () => void;
}

export default function GrimoireShopSection({
  shopKey,
  currencyName,
  accentColor,
  isAuthenticated,
  isLinked,
  mySupporterId,
  myBalance,
  grimoire,
  onRefreshAll,
  onOpenWalletModal,
  preselectedTargetId,
  onClearPreselectedTarget,
}: GrimoireShopSectionProps) {
  const [activeTab, setActiveTab] = useState<'curses' | 'defenses' | 'bag' | 'chronicles'>('curses');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal de seleção de alvo para maldição
  const [castingRelic, setCastingRelic] = useState<GrimoireRelicKey | null>(null);
  const [targetSearch, setTargetSearch] = useState('');
  const [selectedTargetId, setSelectedTargetId] = useState('');

  // Feed em tempo real (merge com Realtime)
  const [liveEvents, setLiveEvents] = useState<GrimoireEventRecord[]>([]);

  useEffect(() => {
    if (grimoire?.events) {
      setLiveEvents(grimoire.events);
    }
  }, [grimoire?.events]);

  useEffect(() => {
    const ownerId = grimoire?.owner_id;
    if (!ownerId || !grimoire?.enabled || !supabase) return;

    const channel = supabase
      .channel(`shop-grimoire-events-${ownerId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'grimoire_events',
          filter: `owner_id=eq.${ownerId}`,
        },
        (payload) => {
          const ev = payload.new as GrimoireEventRecord | undefined;
          if (!ev?.id || ev.event_type === 'test') return;
          setLiveEvents((prev) => {
            if (prev.some((p) => p.id === ev.id)) return prev;
            return [ev, ...prev].slice(0, 20);
          });
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [grimoire?.owner_id, grimoire?.enabled]);

  // Se veio de botão "Vingar-se!", abre o seletor já na aba Maldições com o alvo pronto
  useEffect(() => {
    if (!preselectedTargetId || !grimoire?.enabled) return;
    setActiveTab('curses');
    setSelectedTargetId(preselectedTargetId);
    const firstCurse = GRIMOIRE_RELIC_CATALOG.find(
      (r) => r.category === 'curse' && grimoire.config.relics_settings[r.key]?.enabled
    );
    if (firstCurse) {
      setCastingRelic(firstCurse.key);
    }
    onClearPreselectedTarget?.();
  }, [preselectedTargetId, grimoire, onClearPreselectedTarget]);

  // Travar scroll ao abrir modal de seleção de alvo
  useEffect(() => {
    if (!castingRelic) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [castingRelic]);

  const callGrimoireAction = useCallback(
    async (actionKey: string, payload: Record<string, unknown>) => {
      setBusyKey(actionKey);
      setFeedback(null);
      try {
        const res = await fetch('/api/points/wallet/grimoire', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shop_key: shopKey, ...payload }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'Não foi possível completar a ação no Grimório.',
          });
          return false;
        }
        setFeedback({
          type: 'success',
          text: data?.message || 'Feitiço concluído com sucesso!',
        });
        await onRefreshAll();
        return true;
      } catch {
        setFeedback({ type: 'error', text: 'Erro de conexão ao acessar o Grimório.' });
        return false;
      } finally {
        setBusyKey(null);
      }
    },
    [shopKey, onRefreshAll]
  );

  const availableTargets = useMemo(() => {
    const list = (grimoire?.targets || []).filter((t) => t.id !== mySupporterId);
    const q = targetSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) => t.display_nick.toLowerCase().includes(q));
  }, [grimoire?.targets, mySupporterId, targetSearch]);

  if (!grimoire?.enabled) return null;

  const cfg = grimoire.config;
  const inv = grimoire.inventory || {};
  const state = grimoire.state;

  const totalBagCount = Object.values(inv).reduce((a, b) => a + Number(b || 0), 0);
  const barrierActive = Boolean(
    state?.barrier_until && Date.parse(state.barrier_until) > Date.now()
  );

  const curseRelics = GRIMOIRE_RELIC_CATALOG.filter(
    (r) => r.category === 'curse' && cfg.relics_settings[r.key]?.enabled
  );
  const defenseAndBuffRelics = GRIMOIRE_RELIC_CATALOG.filter(
    (r) => r.category !== 'curse' && cfg.relics_settings[r.key]?.enabled
  );

  const handleConfirmCast = async () => {
    if (!castingRelic || !selectedTargetId) return;
    const ok = await callGrimoireAction(`cast:${castingRelic}`, {
      action: 'cast_curse',
      relic_key: castingRelic,
      target_supporter_id: selectedTargetId,
      use_inventory: true,
    });
    if (ok) {
      setCastingRelic(null);
      setTargetSearch('');
    }
  };

  return (
    <section
      id="grimoire-section"
      className="rounded-3xl bg-gradient-to-br from-[#120912]/95 via-zinc-950/92 to-lycoris-950/35 border border-lycoris-500/40 p-4 sm:p-6 backdrop-blur-xl shadow-[0_0_50px_-22px_rgba(225,29,72,0.55)] space-y-4"
    >
      {/* Cabeçalho do Grimório */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            style={{ borderColor: `${accentColor}66` }}
            className="w-11 h-11 rounded-2xl bg-gradient-to-br from-lycoris-900/60 to-purple-950/60 border flex items-center justify-center shrink-0"
          >
            <BookOpen className="w-5 h-5 text-gothic-gold" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-black text-white flex flex-wrap items-center gap-2">
              Grimório da Lycoris
              <span className="px-2 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/45 text-lycoris-200 text-[10px] font-sans font-bold uppercase tracking-wider">
                Relíquias & Maldições
              </span>
            </h2>
            <p className="text-xs text-zinc-400">
              Use seus {currencyName} (ou ganhe na ofensiva) para se proteger, turbinar seu
              check-in ou lançar maldições nos rivais!
            </p>
          </div>
        </div>

        {/* Status ativos do jogador */}
        {isLinked && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {barrierActive && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 font-bold">
                🛡️ Imune até{' '}
                {new Date(state!.barrier_until!).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
            {state?.mirror_armed && (
              <span className="px-2.5 py-1 rounded-full bg-sky-950/85 border border-sky-400/55 text-sky-200 font-bold">
                🪞 Espelho Armado
              </span>
            )}
            {state?.elixir_2x_active && (
              <span className="px-2.5 py-1 rounded-full bg-amber-950/85 border border-gothic-gold/55 text-gothic-gold font-bold">
                🧪 Elixir 2x Ativo
              </span>
            )}
            {Number(inv.frozen_petal || 0) > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-blue-950/80 border border-blue-400/50 text-blue-200 font-bold">
                ❄️ {inv.frozen_petal} Pétala(s) Congelada(s)
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300 font-mono">
              ⚔️ {grimoire.attacksUsedToday || 0}/{cfg.daily_attack_limit} hoje
            </span>
          </div>
        )}
      </div>

      {/* Feedback de ação */}
      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/45 text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Abas internas */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 bg-black/50 p-1.5 rounded-2xl border border-zinc-800/90">
        <button
          type="button"
          onClick={() => setActiveTab('curses')}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'curses'
              ? 'bg-lycoris-600 text-white shadow'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Swords className="w-3.5 h-3.5" />
          Maldições ({curseRelics.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('defenses')}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'defenses'
              ? 'bg-sky-600 text-white shadow'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          Defesas & Buffs ({defenseAndBuffRelics.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bag')}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'bag'
              ? 'bg-amber-600 text-black shadow'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Backpack className="w-3.5 h-3.5" />
          Mochila ({totalBagCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('chronicles')}
          className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'chronicles'
              ? 'bg-zinc-800 text-white shadow'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <ScrollText className="w-3.5 h-3.5 text-gothic-gold" />
          Crônicas ({liveEvents.length})
        </button>
      </div>

      {/* ABA 1: MALDIÇÕES */}
      {activeTab === 'curses' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {curseRelics.map((item) => {
            const rule = cfg.relics_settings[item.key];
            const owned = Number(inv[item.key] || 0);
            return (
              <div
                key={item.key}
                className="rounded-2xl bg-black/55 border border-rose-500/30 hover:border-rose-500/60 p-4 flex flex-col justify-between gap-3 transition-all"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="w-10 h-10 rounded-xl bg-rose-950/70 border border-rose-500/45 flex items-center justify-center text-2xl shrink-0">
                      {item.emoji}
                    </span>
                    <div className="text-right">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-zinc-900 border border-gothic-gold/45 text-gothic-gold font-mono text-[11px] font-bold">
                        {rule.cost} {currencyName}
                      </span>
                      {owned > 0 && (
                        <span className="block text-[10px] font-bold text-emerald-300 mt-0.5">
                          Na mochila: {owned}x
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-serif text-sm font-bold text-white">{item.name}</h3>
                    <p className="text-[11px] text-rose-300 font-semibold mt-0.5">
                      Força: {rule.power} {item.powerUnit}
                    </p>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>
                </div>

                <div className="space-y-1.5 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() => {
                      if (!isAuthenticated || !isLinked) {
                        onOpenWalletModal();
                        return;
                      }
                      setSelectedTargetId('');
                      setTargetSearch('');
                      setCastingRelic(item.key);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-700 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    {owned > 0 ? 'Escolher Alvo (Usar da Mochila)' : 'Escolher Alvo & Lançar'}
                  </button>
                  {isLinked && (
                    <button
                      type="button"
                      disabled={Boolean(busyKey) || myBalance < rule.cost}
                      onClick={() =>
                        callGrimoireAction(`buy:${item.key}`, {
                          action: 'buy',
                          relic_key: item.key,
                        })
                      }
                      className="w-full py-1.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-zinc-300 text-[11px] font-semibold"
                    >
                      {busyKey === `buy:${item.key}` ? 'Comprando...' : 'Guardar na Mochila'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ABA 2: DEFESAS & BUFFS */}
      {activeTab === 'defenses' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {defenseAndBuffRelics.map((item) => {
            const rule = cfg.relics_settings[item.key];
            const owned = Number(inv[item.key] || 0);
            const isDef = item.category === 'defense';
            return (
              <div
                key={item.key}
                className={`rounded-2xl bg-black/55 border p-4 flex flex-col justify-between gap-3 transition-all ${
                  isDef
                    ? 'border-sky-500/30 hover:border-sky-400/60'
                    : 'border-gothic-gold/30 hover:border-gothic-gold/60'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-2xl shrink-0">
                      {item.emoji}
                    </span>
                    <div className="text-right">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-zinc-900 border border-gothic-gold/45 text-gothic-gold font-mono text-[11px] font-bold">
                        {rule.cost} {currencyName}
                      </span>
                      {owned > 0 && (
                        <span className="block text-[10px] font-bold text-emerald-300 mt-0.5">
                          Na mochila: {owned}x
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-serif text-sm font-bold text-white">{item.name}</h3>
                    <p className="text-[11px] text-sky-300 font-semibold mt-0.5">{item.tagline}</p>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>
                </div>

                <div className="space-y-1.5 pt-1">
                  {item.passiveInventory ? (
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => {
                        if (!isAuthenticated || !isLinked) {
                          onOpenWalletModal();
                          return;
                        }
                        callGrimoireAction(`buy:${item.key}`, {
                          action: 'buy',
                          relic_key: item.key,
                        });
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      {busyKey === `buy:${item.key}`
                        ? 'Comprando...'
                        : `Comprar Escudo (${rule.cost} ${currencyName})`}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => {
                          if (!isAuthenticated || !isLinked) {
                            onOpenWalletModal();
                            return;
                          }
                          callGrimoireAction(`use:${item.key}`, {
                            action: 'activate_self',
                            relic_key: item.key,
                            use_inventory: true,
                          });
                        }}
                        className={`w-full py-2 px-3 rounded-xl disabled:opacity-50 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
                          isDef
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-gothic-gold hover:brightness-110 text-black'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {busyKey === `use:${item.key}`
                          ? 'Ativando...'
                          : owned > 0
                          ? 'Ativar Agora (Usar da Mochila)'
                          : `Ativar Agora (${rule.cost} ${currencyName})`}
                      </button>
                      {isLinked && (
                        <button
                          type="button"
                          disabled={Boolean(busyKey) || myBalance < rule.cost}
                          onClick={() =>
                            callGrimoireAction(`buy:${item.key}`, {
                              action: 'buy',
                              relic_key: item.key,
                            })
                          }
                          className="w-full py-1.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-zinc-300 text-[11px] font-semibold"
                        >
                          {busyKey === `buy:${item.key}` ? 'Comprando...' : 'Guardar na Mochila'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ABA 3: MINHA MOCHILA */}
      {activeTab === 'bag' && (
        <div className="space-y-3">
          {!isLinked ? (
            <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center space-y-2">
              <p className="text-xs text-zinc-300">
                Entre e vincule sua carteira para ver suas relíquias e maldições guardadas.
              </p>
              <button
                type="button"
                onClick={onOpenWalletModal}
                className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold"
              >
                Acessar Minha Carteira
              </button>
            </div>
          ) : totalBagCount === 0 ? (
            <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center space-y-1">
              <p className="text-sm font-bold text-white">Sua mochila está vazia</p>
              <p className="text-xs text-zinc-400">
                Compre relíquias com {currencyName} ou mantenha sua ofensiva no Check-in Diário para
                ganhar relíquias grátis!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {GRIMOIRE_RELIC_CATALOG.filter((r) => Number(inv[r.key] || 0) > 0).map((item) => {
                const qty = Number(inv[item.key] || 0);
                return (
                  <div
                    key={item.key}
                    className="rounded-2xl bg-black/55 border border-gothic-gold/35 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-2xl shrink-0">
                        {item.emoji}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {item.name} <span className="text-gothic-gold font-mono">x{qty}</span>
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">{item.tagline}</p>
                      </div>
                    </div>

                    {item.passiveInventory ? (
                      <span className="px-2.5 py-1 rounded-lg bg-blue-950/80 border border-blue-500/40 text-blue-200 text-[10px] font-bold shrink-0">
                        Automático
                      </span>
                    ) : item.category === 'curse' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTargetId('');
                          setTargetSearch('');
                          setCastingRelic(item.key);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shrink-0"
                      >
                        Lançar
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          callGrimoireAction(`use:${item.key}`, {
                            action: 'activate_self',
                            relic_key: item.key,
                            use_inventory: true,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0"
                      >
                        Ativar
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Maldições lançadas por mim que ainda estão pairando */}
          {grimoire.outgoingCurses && grimoire.outgoingCurses.length > 0 && (
            <div className="rounded-2xl bg-rose-950/30 border border-rose-500/30 p-3.5 space-y-2">
              <p className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-rose-400" />
                Suas maldições pairando sobre rivais agora:
              </p>
              <div className="space-y-1.5">
                {grimoire.outgoingCurses.map((c) => {
                  const meta = isValidRelicKey(c.relic_key) ? GRIMOIRE_RELIC_MAP[c.relic_key] : null;
                  return (
                    <div
                      key={c.id}
                      className="text-[11px] text-zinc-200 flex items-center justify-between gap-2 bg-black/40 rounded-xl px-3 py-2"
                    >
                      <span>
                        {meta?.emoji} <strong>{meta?.name}</strong> pairando sobre{' '}
                        <strong className="text-gothic-gold">{c.target_nick}</strong>
                      </span>
                      <span className="font-mono text-rose-300 shrink-0">
                        cai{' '}
                        {new Date(c.expires_at).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 4: CRÔNICAS DO JARDIM (RIVALIDADE EM TEMPO REAL) */}
      {activeTab === 'chronicles' && (
        <div className="space-y-2">
          {liveEvents.length === 0 ? (
            <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center text-xs text-zinc-400">
              O jardim está silencioso... Seja o primeiro a ativar uma relíquia ou lançar uma
              maldição!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {liveEvents.slice(0, 12).map((ev) => {
                const meta = isValidRelicKey(ev.relic_key)
                  ? GRIMOIRE_RELIC_MAP[ev.relic_key]
                  : null;
                return (
                  <div
                    key={ev.id}
                    style={{ borderColor: `${ev.accent_color || '#E11D48'}45` }}
                    className="rounded-2xl bg-black/55 border p-3 flex items-start gap-2.5"
                  >
                    <span className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-base shrink-0">
                      {meta?.emoji || '🌹'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white leading-snug">{ev.headline}</p>
                      {ev.detail && (
                        <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">{ev.detail}</p>
                      )}
                      <p className="text-[10px] font-mono text-zinc-500 mt-1">
                        {new Date(ev.created_at).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL DE ESCOLHER ALVO PARA MALDIÇÃO */}
      {castingRelic &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl bg-[#0d0a10] border border-rose-500/55 shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-2xl">{GRIMOIRE_RELIC_MAP[castingRelic].emoji}</span>
                  <div className="min-w-0">
                    <h3 className="font-serif text-base font-bold text-white truncate">
                      Lançar {GRIMOIRE_RELIC_MAP[castingRelic].name}
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      {Number(inv[castingRelic] || 0) > 0
                        ? `Usará 1x da sua mochila (grátis)`
                        : `Custo: ${cfg.relics_settings[castingRelic].cost} ${currencyName}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCastingRelic(null)}
                  className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3">
                <p className="text-xs text-zinc-300 bg-rose-950/40 border border-rose-500/30 rounded-xl p-3">
                  ⏳ A maldição ficará <strong>pairando por {cfg.defense_window_hours}h</strong>{' '}
                  sobre o alvo (seu nick ficará visível!). Se o rival tiver um{' '}
                  <strong>Espelho de Lycoris</strong>, o golpe volta em você!
                </p>

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={targetSearch}
                    onChange={(e) => setTargetSearch(e.target.value)}
                    placeholder="Buscar nick do rival..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-lycoris-500 focus:outline-none"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {availableTargets.length === 0 ? (
                    <p className="text-xs text-zinc-500 text-center py-6">
                      Nenhum participante encontrado.
                    </p>
                  ) : (
                    availableTargets.map((t) => {
                      const active = selectedTargetId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTargetId(t.id)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-rose-950/75 border-rose-400 text-white'
                              : 'bg-zinc-950/90 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <span className="text-xs font-bold truncate">{t.display_nick}</span>
                          <span className="text-[11px] font-mono text-gothic-gold shrink-0">
                            {t.balance.toLocaleString('pt-BR')} {currencyName}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCastingRelic(null)}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={!selectedTargetId || Boolean(busyKey)}
                    onClick={handleConfirmCast}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-700 hover:brightness-110 disabled:opacity-40 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-lg"
                  >
                    <Swords className="w-4 h-4" />
                    {busyKey ? 'Lançando...' : 'Confirmar Maldição!'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
