"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Backpack,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  Flame,
  Gift,
  Globe,
  HeartHandshake,
  Hourglass,
  Lock,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Swords,
  Ticket,
  User,
  X,
  Zap,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  ActiveCurseBoardItem,
  GRIMOIRE_RELIC_CATALOG,
  GRIMOIRE_RELIC_MAP,
  GrimoireConfig,
  GrimoireCurseRecord,
  GrimoireEventRecord,
  GrimoireRelicKey,
  SupporterDiscountTicket,
  SupporterGrimoireStateRecord,
  applyMerchantDiscount,
  formatGrimoireCountdown,
  formatGrimoireRelicCopy,
  isValidRelicKey,
  stripEmojis,
} from '@/lib/grimoire';
import GrimoireSpellFxOverlay, { SpellFxTrigger } from './GrimoireSpellFxOverlay';
import {
  GrimoireActionIcon,
  GrimoireBookIcon,
  GrimoireEntityPortrait,
  GrimoireRelicIcon,
  GrimoireShieldIcon,
  GrimoireSwordsIcon,
  LycorisFlameIcon,
  LycorisGiftIcon,
  NitroBadgeIcon,
  SalvadorCarmesimIcon,
} from './GrimoireIcons';
import { ActiveEncounterPayload } from './GrimoireEncounterModal';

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
  myEvents?: GrimoireEventRecord[];
  myWalletNick?: string | null;
  inventory: Record<string, number>;
  discountTickets?: SupporterDiscountTicket[];
  state: SupporterGrimoireStateRecord | null;
  incomingCurses: GrimoireCurseRecord[];
  outgoingCurses: GrimoireCurseRecord[];
  activeCursesBoard?: ActiveCurseBoardItem[];
  recentResolvedAgainstMe: GrimoireCurseRecord[];
  actionsUsedToday?: number;
  attacksUsedToday?: number;
  targets: GrimoireTargetItem[];
}

function normalizeNick(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

type PersonalEventRole = 'targeted' | 'attack' | 'defense' | 'buff';

interface PersonalEventMeta {
  role: PersonalEventRole;
  badge: string;
  badgeClass: string;
  canCounterattack: boolean;
  rivalNick: string | null;
}

function classifyPersonalEvent(
  ev: GrimoireEventRecord,
  normMyNick: string
): PersonalEventMeta {
  const isActor = Boolean(normMyNick) && normalizeNick(ev.actor_nick) === normMyNick;
  const isTarget = Boolean(normMyNick) && normalizeNick(ev.target_nick) === normMyNick;
  const isAnonymousShadow = normalizeNick(ev.actor_nick) === 'sombra anonima';

  if (isTarget && !isActor && ['cast', 'applied', 'reflected'].includes(ev.event_type)) {
    return {
      role: 'targeted',
      badge: ev.event_type === 'reflected' ? 'Revide em você' : 'Contra você',
      badgeClass: 'bg-rose-950/90 border-rose-500/60 text-rose-200',
      canCounterattack: Boolean(ev.actor_nick) && !isAnonymousShadow,
      rivalNick: isAnonymousShadow ? null : ev.actor_nick || null,
    };
  }

  if (isActor && ev.event_type === 'lens_recon') {
    return {
      role: 'attack',
      badge: 'Visão Privada',
      badgeClass: 'bg-rose-950/90 border-rose-400/60 text-rose-200',
      canCounterattack: false,
      rivalNick: ev.target_nick || null,
    };
  }

  if (isActor && ['cast', 'applied'].includes(ev.event_type)) {
    return {
      role: 'attack',
      badge: ev.event_type === 'applied' ? 'Seu golpe caiu' : 'Seu ataque',
      badgeClass: 'bg-amber-950/80 border-amber-500/50 text-amber-200',
      canCounterattack: false,
      rivalNick: ev.target_nick || null,
    };
  }

  if (isActor && ev.event_type === 'blocked') {
    return {
      role: 'attack',
      badge: 'Bloqueado',
      badgeClass: 'bg-zinc-900 border-zinc-700 text-zinc-300',
      canCounterattack: false,
      rivalNick: ev.target_nick || null,
    };
  }

  if (
    (isActor && ['reflected', 'purified', 'seal_broken', 'freeze_saved'].includes(ev.event_type)) ||
    (isTarget && ['blocked', 'purified', 'freeze_saved'].includes(ev.event_type)) ||
    (isActor &&
      ev.event_type === 'buff' &&
      ['petal_barrier', 'lycoris_mirror', 'crimson_cloak', 'shadow_veil', 'freeze_saved'].includes(
        ev.relic_key
      ))
  ) {
    return {
      role: 'defense',
      badge:
        ev.event_type === 'reflected'
          ? 'Seu revide'
          : ev.event_type === 'freeze_saved'
          ? 'Congelado / Salvo'
          : ev.event_type === 'purified'
          ? isTarget
            ? 'Salvo por aliado'
            : 'Purificado'
          : 'Defesa',
      badgeClass: 'bg-sky-950/85 border-sky-500/50 text-sky-200',
      canCounterattack: false,
      rivalNick: isActor ? ev.target_nick || null : ev.actor_nick || null,
    };
  }

  return {
    role: 'buff',
    badge:
      ev.event_type === 'encounter'
        ? 'Chamado do Jardim'
        : ev.event_type === 'drop'
        ? 'Relíquia ganha'
        : 'Buff / Efeito',
    badgeClass: 'bg-amber-950/75 border-gothic-gold/50 text-gothic-gold',
    canCounterattack: false,
    rivalNick: null,
  };
}

interface LensReconReport {
  target_supporter_id: string;
  target_nick: string;
  scanned_at: string;
  defenses: {
    barrier_until: string | null;
    mirror_armed: boolean;
    mirror_until: string | null;
    shadow_veil_armed: boolean;
    metamorphosis_armed?: boolean;
  };
  target_cooldown_until: string | null;
  can_be_attacked_now: boolean;
  pending_curses: Array<{
    id: string;
    relic_key: string;
    name: string;
    expires_at: string;
  }>;
  buffs: {
    elixir_2x_active: boolean;
    pix_boost_until: string | null;
    pix_boost_multiplier: number;
    fog_active: boolean;
    blood_seal_active: boolean;
    active_discount_percent: number;
  };
  actions_used_today: number;
  daily_action_limit: number;
  inventory: Array<{ relic_key: string; name: string; quantity: number }>;
  total_bag_items: number;
  discount_tickets_count: number;
}

function GrimoireRelicCarousel({
  items,
  resetKey,
  label,
}: {
  items: React.ReactNode[];
  resetKey: string;
  label: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const total = items.length;

  const syncScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el || total <= 1) {
      setActiveIndex(0);
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
    if (maxScroll <= 4) {
      setActiveIndex(0);
      return;
    }
    const firstChild = el.firstElementChild as HTMLElement | null;
    const step = firstChild ? firstChild.offsetWidth + 12 : el.clientWidth * 0.84;
    if (step <= 0) return;
    if (el.scrollLeft >= maxScroll - 4) {
      setActiveIndex(total - 1);
      return;
    }
    const idx = Math.min(total - 1, Math.max(0, Math.round(el.scrollLeft / step)));
    setActiveIndex(idx);
  }, [total]);

  useEffect(() => {
    const el = trackRef.current;
    setActiveIndex(0);
    if (el) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    }
    const raf = requestAnimationFrame(() => syncScrollState());
    return () => cancelAnimationFrame(raf);
  }, [resetKey, syncScrollState]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    syncScrollState();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncScrollState()) : null;
    ro?.observe(el);
    window.addEventListener('resize', syncScrollState);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncScrollState);
    };
  }, [total, syncScrollState]);

  const scrollStep = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el || total <= 1) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 4) return;
    const firstChild = el.firstElementChild as HTMLElement | null;
    const step = firstChild ? firstChild.offsetWidth + 12 : el.clientWidth * 0.84;
    const targetLeft = Math.min(maxScroll, Math.max(0, el.scrollLeft + direction * step));
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  };

  const scrollToIndex = (nextIdx: number) => {
    const el = trackRef.current;
    if (!el || total === 0) return;
    const clamped = Math.min(total - 1, Math.max(0, nextIdx));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const child = el.children[clamped] as HTMLElement | undefined;
    if (child) {
      const targetLeft = Math.min(maxScroll, Math.max(0, child.offsetLeft - el.offsetLeft));
      el.scrollTo({ left: targetLeft, behavior: 'smooth' });
      setActiveIndex(clamped);
    }
  };

  if (total === 0) return null;

  return (
    <div className="space-y-3" aria-label={label}>
      <div className="relative group/carousel">
        {total > 1 && (
          <>
            <div className="hidden sm:flex items-center absolute -left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none">
              <button
                type="button"
                onClick={() => scrollStep(-1)}
                disabled={!canScrollPrev}
                aria-label="Habilidade anterior"
                className="pointer-events-auto flex items-center justify-center w-9 h-9 rounded-full bg-zinc-950/95 backdrop-blur-sm hover:bg-zinc-900 disabled:opacity-30 border border-gothic-gold/45 text-gothic-gold shadow-xl transition-opacity"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>
            <div className="hidden sm:flex items-center absolute -right-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none">
              <button
                type="button"
                onClick={() => scrollStep(1)}
                disabled={!canScrollNext}
                aria-label="Próxima habilidade"
                className="pointer-events-auto flex items-center justify-center w-9 h-9 rounded-full bg-zinc-950/95 backdrop-blur-sm hover:bg-zinc-900 disabled:opacity-30 border border-gothic-gold/45 text-gothic-gold shadow-xl transition-opacity"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </>
        )}

        <div
          ref={trackRef}
          onScroll={syncScrollState}
          className="flex gap-3 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-1 px-0.5 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
        >
          {items.map((node, i) => (
            <div
              key={i}
              className="w-[84%] sm:w-[48%] lg:w-[32.2%] shrink-0 snap-start flex [&>*]:w-full"
            >
              {node}
            </div>
          ))}
        </div>
      </div>

      {total > 1 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {items.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => scrollToIndex(i)}
                aria-label={`Ir para item ${i + 1} de ${total}`}
                className={`h-2 rounded-full transition-all ${
                  i === activeIndex
                    ? 'w-6 bg-gradient-to-r from-lycoris-500 to-gothic-gold'
                    : 'w-2 bg-zinc-700 hover:bg-zinc-500'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollStep(-1)}
              disabled={!canScrollPrev}
              aria-label="Anterior"
              className="sm:hidden w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 disabled:opacity-35 inline-flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono font-bold text-zinc-400 px-1.5">
              {activeIndex + 1} / {total}
            </span>
            <button
              type="button"
              onClick={() => scrollStep(1)}
              disabled={!canScrollNext}
              aria-label="Próximo"
              className="sm:hidden w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 disabled:opacity-35 inline-flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  return formatGrimoireCountdown(expiresAtIso, nowMs);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePtBrNumber(raw: string): number {
  const digits = raw.replace(/\./g, '').replace(/,/g, '.');
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

function extractChroniclePointsBadge(
  ev: GrimoireEventRecord,
  currencyName: string
): { label: string; positive: boolean } | null {
  const combined = `${ev.headline || ''} ${ev.detail || ''}`;
  const numPattern = '(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)';
  const currencyEsc = escapeRegExp(currencyName);
  const unitPattern = `(?:${currencyEsc}|pts|pontos|moedas|pétalas|petalas|lírios|lirios)`;

  // 1) Prioriza valores assinados com unidade de moeda (ex.: "+1000 pts", "+1.000 Lycoris")
  const signedCurrencyPattern = new RegExp(
    `([+-])\\s*(${numPattern})\\s*${unitPattern}(?![a-zà-ÿ0-9])`,
    'i'
  );
  const signedCurrencyMatch = combined.match(signedCurrencyPattern);
  if (signedCurrencyMatch) {
    const sign = signedCurrencyMatch[1];
    const value = parsePtBrNumber(signedCurrencyMatch[2]);
    if (value > 0) {
      return {
        label: `${sign}${value.toLocaleString('pt-BR')} ${currencyName}`,
        positive: sign === '+',
      };
    }
  }

  // 2) Fallback: valor assinado que não seja dia(s), hora(s), %, multiplicador etc.
  const signedFallbackPattern = new RegExp(
    `([+-])\\s*(${numPattern})(?!\\d|\\.\\d)(?!\\s*(?:dia|hora|min|seg|h(?![a-zà-ÿ0-9])|%|x(?![a-zà-ÿ0-9])))`,
    'i'
  );
  const signedFallbackMatch = combined.match(signedFallbackPattern);
  if (signedFallbackMatch) {
    const sign = signedFallbackMatch[1];
    const value = parsePtBrNumber(signedFallbackMatch[2]);
    if (value > 0) {
      return {
        label: `${sign}${value.toLocaleString('pt-BR')} ${currencyName}`,
        positive: sign === '+',
      };
    }
  }

  // 3) Verbos de ganho/perda
  const verbPatterns: Array<{ regex: RegExp; positive: boolean }> = [
    {
      regex: new RegExp(
        `(?:ganhou|recebeu|rendeu|conquistou|resgatou|recuperou|devolveu|reembolsou)\\s+(${numPattern})\\s*${currencyEsc}?`,
        'i'
      ),
      positive: true,
    },
    {
      regex: new RegExp(
        `(?:perdeu|drenou|roubou|sugou|pagou|gastou|cedeu|tributou|cobrou)\\s+(?:até\\s+)?(${numPattern})\\s*${currencyEsc}?`,
        'i'
      ),
      positive: false,
    },
  ];
  for (const vp of verbPatterns) {
    const m = combined.match(vp.regex);
    if (m) {
      const value = parsePtBrNumber(m[1]);
      if (value > 0) {
        return {
          label: `${vp.positive ? '+' : '-'}${value.toLocaleString('pt-BR')} ${currencyName}`,
          positive: vp.positive,
        };
      }
    }
  }
  return null;
}

function renderHighlightedChronicleText(
  text: string,
  highlightNames: Array<string | null | undefined>
): React.ReactNode {
  const cleanText = stripEmojis(text);
  if (!cleanText) return null;
  const cleanNames = Array.from(
    new Set(
      highlightNames
        .map((n) => (typeof n === 'string' ? n.trim() : ''))
        .filter((n) => n.length >= 2 && n.toLowerCase() !== 'sombra anônima' && n.toLowerCase() !== 'sombra anonima')
    )
  ).sort((a, b) => b.length - a.length);

  const parts: string[] = [];
  if (cleanNames.length > 0) {
    parts.push(...cleanNames.map(escapeRegExp));
  }
  parts.push('[+-]\\s*(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)|\\d{1,3}(?:\\.\\d{3})+');

  const regex = new RegExp(`(${parts.join('|')})`, 'gi');
  const tokens = cleanText.split(regex);
  if (tokens.length <= 1) return cleanText;

  const lowerNames = new Set(cleanNames.map((n) => n.toLowerCase()));
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (lowerNames.has(tok.toLowerCase())) {
      return (
        <span key={i} className="text-gothic-gold font-extrabold">
          {tok}
        </span>
      );
    }
    if (/^\+\s*\d/.test(tok)) {
      return (
        <span key={i} className="font-mono font-extrabold text-emerald-300">
          {tok}
        </span>
      );
    }
    if (/^-\s*\d/.test(tok)) {
      return (
        <span key={i} className="font-mono font-extrabold text-rose-300">
          {tok}
        </span>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function describeCurseEffect(relicKey: string, power: number, currencyName: string): string {
  if (relicKey === 'reaper_streak') return `Cortar -${power} dia(s) da sua ofensiva`;
  if (relicKey === 'crimson_leech') return `Drenar até ${power} ${currencyName} da sua carteira`;
  if (relicKey === 'fog_curse') return `Reduzir em -50% os pontos do seu próximo check-in`;
  if (relicKey === 'blood_seal')
    return `Trancar seu check-in com pedágio de ${power} ${currencyName}`;
  if (relicKey === 'sleight_of_hand') return `Furtar 1 relíquia aleatória da sua mochila`;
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
  const activeDiscountPct = Number(grimoire.state?.active_discount_percent || 0);
  const mirrorCost = applyMerchantDiscount(mirrorRule?.cost ?? 0, activeDiscountPct);
  const barrierCost = applyMerchantDiscount(barrierRule?.cost ?? 0, activeDiscountPct);
  const dailyLimit = Number(grimoire.config.daily_attack_limit || 0);
  const actionsUsedToday = Number(grimoire.actionsUsedToday ?? grimoire.attacksUsedToday ?? 0);
  const actionsLimitReached = dailyLimit > 0 && actionsUsedToday >= dailyLimit;
  const lastHit = grimoire.recentResolvedAgainstMe?.[0] || null;
  const canVengeanceLastHit = Boolean(
    lastHit &&
      lastHit.attacker_supporter_id &&
      !(lastHit.is_anonymous && lastHit.status !== 'reflected')
  );

  return (
    <div className="space-y-3">
      {/* Maldições Pairando (Janela de Revide Imediato!) */}
      {(grimoire.incomingCurses || []).map((curse) => {
        const meta = isValidRelicKey(curse.relic_key) ? GRIMOIRE_RELIC_MAP[curse.relic_key] : null;
        const countdown = formatCountdown(curse.expires_at, nowMs);
        const reflectBusy = busyAction === `reflect:${curse.id}`;
        const purifyBusy = busyAction === `purify:${curse.id}`;
        const isAnon = Boolean(curse.is_anonymous);

        return (
          <div
            key={curse.id}
            className="rounded-3xl bg-gradient-to-br from-rose-950/90 via-[#15080d] to-zinc-950/95 border-2 border-rose-500/75 p-4 sm:p-5 shadow-[0_0_50px_-12px_rgba(225,29,72,0.75)] space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-rose-950 border border-rose-500/60 flex items-center justify-center overflow-hidden shrink-0 animate-pulse">
                  <GrimoireRelicIcon
                    relicKey={isAnon ? 'shadow_veil' : curse.relic_key}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600/30 border border-rose-400/60 text-rose-100 text-[10px] font-black uppercase tracking-wider">
                      <AlertTriangle className="w-3 h-3" />
                      Maldição Pairando!
                    </span>
                    {isAnon && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-950/90 border border-purple-400/60 text-purple-200 text-[10px] font-black uppercase tracking-wider">
                        <GrimoireRelicIcon
                          relicKey="shadow_veil"
                          className="w-3.5 h-3.5 rounded-full object-cover"
                        />
                        Véu das Sombras
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/70 border border-rose-500/45 text-amber-300 text-[11px] font-mono font-bold">
                      <Clock className="w-3 h-3" />
                      Cai em {countdown}
                    </span>
                  </div>
                  <h3 className="font-serif text-base sm:text-lg font-black text-white leading-tight">
                    <span className={isAnon ? 'text-purple-300' : 'text-rose-300'}>
                      {isAnon ? 'Sombra Anônima' : curse.attacker_nick}
                    </span>{' '}
                    lançou{' '}
                    <span className="text-gothic-gold">{meta?.name || curse.relic_key}</span> em
                    você!
                  </h3>
                  <p className="text-xs text-zinc-300">
                    <strong>Efeito se cair:</strong>{' '}
                    {describeCurseEffect(curse.relic_key, curse.power_value, currencyName)}.{' '}
                    {isAnon
                      ? 'Revidar com Espelho de Lycoris rasga o Véu e revela quem te atacou!'
                      : 'Defenda-se antes do tempo zerar ou revide agora mesmo!'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mirrorRule?.enabled && (
                <button
                  type="button"
                  disabled={Boolean(busyAction) || actionsLimitReached}
                  onClick={() => onRespondCurse(curse.id, 'reflect')}
                  title={
                    actionsLimitReached
                      ? `Limite diário de ações atingido (${actionsUsedToday}/${dailyLimit}). Renova à 00h BRT ou use Luar Carmesim.`
                      : undefined
                  }
                  className="flex-1 sm:flex-none min-w-[180px] justify-center px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg transition-all"
                >
                  <GrimoireRelicIcon
                    relicKey="lycoris_mirror"
                    className="w-4 h-4 rounded object-cover shrink-0"
                  />
                  {reflectBusy
                    ? 'Revidando...'
                    : actionsLimitReached
                    ? `Sem ações hoje (${actionsUsedToday}/${dailyLimit})`
                    : mirrorQty > 0
                    ? `REVIDAR c/ Espelho (Mochila: ${mirrorQty})`
                    : activeDiscountPct > 0
                    ? `REVIDAR (${mirrorCost} ${currencyName} • -${activeDiscountPct}%)`
                    : `REVIDAR AGORA (${mirrorRule.cost} ${currencyName})`}
                </button>
              )}
              {barrierRule?.enabled && (
                <button
                  type="button"
                  disabled={Boolean(busyAction) || actionsLimitReached}
                  onClick={() => onRespondCurse(curse.id, 'purify')}
                  title={
                    actionsLimitReached
                      ? `Limite diário de ações atingido (${actionsUsedToday}/${dailyLimit}). Renova à 00h BRT ou use Luar Carmesim.`
                      : undefined
                  }
                  className="flex-1 sm:flex-none min-w-[165px] justify-center px-4 py-2.5 rounded-xl bg-emerald-700/90 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg transition-all"
                >
                  <GrimoireRelicIcon
                    relicKey="petal_barrier"
                    className="w-4 h-4 rounded object-cover shrink-0"
                  />
                  {purifyBusy
                    ? 'Purificando...'
                    : actionsLimitReached
                    ? `Sem ações (${actionsUsedToday}/${dailyLimit})`
                    : barrierQty > 0
                    ? `Purificar (Mochila: ${barrierQty})`
                    : activeDiscountPct > 0
                    ? `Purificar (${barrierCost} ${currencyName} • -${activeDiscountPct}%)`
                    : `Purificar (${barrierRule.cost} ${currencyName})`}
                </button>
              )}
            </div>
            {actionsLimitReached && (
              <p className="text-[11px] text-amber-200/90 bg-amber-950/50 border border-amber-500/35 rounded-xl px-3 py-2">
                Você atingiu seu limite diário de ações ({actionsUsedToday}/{dailyLimit}). Revidar e
                Purificar ficam disponíveis novamente à 00h BRT ou ao usar <strong>Luar Carmesim</strong>.
              </p>
            )}
          </div>
        );
      })}

      {/* Selo de Sangue Ativo (Tranca Check-in) */}
      {hasSeal && grimoire.state && (
        <div className="rounded-3xl bg-gradient-to-r from-red-950/90 via-zinc-950/95 to-zinc-950/95 border border-red-500/70 p-4 sm:p-5 space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl bg-red-950 border border-red-500/55 overflow-hidden flex items-center justify-center shrink-0">
              <GrimoireRelicIcon relicKey="blood_seal" className="w-full h-full object-cover" />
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
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-black text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <GrimoireRelicIcon relicKey="blood_seal" className="w-4 h-4 rounded object-cover shrink-0" />
              <span>
                Pagar Pedágio ({grimoire.state.blood_seal_toll} {currencyName})
              </span>
            </button>
            {barrierRule?.enabled && (
              <button
                type="button"
                disabled={Boolean(busyAction) || actionsLimitReached}
                onClick={() => onRespondCurse(null, 'purify')}
                title={
                  actionsLimitReached
                    ? `Limite diário atingido (${actionsUsedToday}/${dailyLimit}). Use Luar Carmesim ou pague o pedágio.`
                    : undefined
                }
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <GrimoireRelicIcon
                  relicKey="petal_barrier"
                  className="w-4 h-4 rounded object-cover shrink-0"
                />
                {actionsLimitReached
                  ? `Purificar indisponível (${actionsUsedToday}/${dailyLimit})`
                  : barrierQty > 0
                  ? `Purificar (Mochila: ${barrierQty})`
                  : activeDiscountPct > 0
                  ? `Purificar (${barrierCost} ${currencyName} • -${activeDiscountPct}%)`
                  : `Purificar (${barrierRule.cost} ${currencyName})`}
              </button>
            )}
          </div>
          {actionsLimitReached && (
            <p className="text-[11px] text-amber-200/90">
              Limite diário atingido ({actionsUsedToday}/{dailyLimit}): pagar o pedágio continua
              livre; purificar renova à 00h BRT ou com <strong>Luar Carmesim</strong>.
            </p>
          )}
        </div>
      )}

      {/* Névoa do Esquecimento Ativa */}
      {hasFog && !hasSeal && (
        <div className="rounded-2xl bg-purple-950/60 border border-purple-500/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-purple-100 inline-flex items-center gap-2">
            <GrimoireRelicIcon
              relicKey="fog_curse"
              className="w-6 h-6 rounded-lg object-cover shrink-0 ring-1 ring-purple-400/50"
            />
            <span>
              <strong>Névoa do Esquecimento ativa:</strong> seu próximo check-in diário renderá
              metade dos pontos (-50%).
            </span>
          </span>
          {barrierRule?.enabled && (
            <button
              type="button"
              disabled={Boolean(busyAction) || actionsLimitReached}
              onClick={() => onRespondCurse(null, 'purify')}
              title={
                actionsLimitReached
                  ? `Limite diário atingido (${actionsUsedToday}/${dailyLimit}). Renova à 00h BRT ou use Luar Carmesim.`
                  : undefined
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-[11px] font-bold"
            >
              {actionsLimitReached
                ? `Sem ações hoje (${actionsUsedToday}/${dailyLimit})`
                : barrierQty > 0
                ? `Purificar (Mochila: ${barrierQty})`
                : activeDiscountPct > 0
                ? `Purificar (${barrierCost} ${currencyName} • -${activeDiscountPct}%)`
                : `Purificar (${barrierRule.cost} ${currencyName})`}
            </button>
          )}
        </div>
      )}

      {/* Aviso rápido de vingança se sofreu golpe recente (sem maldição pairando agora) */}
      {!hasPending && lastHit && (
        <div className="rounded-2xl bg-zinc-950/85 border border-rose-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-zinc-300 inline-flex items-center gap-1.5 flex-wrap">
            <GrimoireSwordsIcon className="w-4 h-4 shrink-0" />
            <span>
              Último golpe sofrido:{' '}
              <strong className="text-rose-300">
                {lastHit.is_anonymous && lastHit.status !== 'reflected'
                  ? 'Sombra Anônima'
                  : lastHit.attacker_nick}
              </strong>{' '}
              — {stripEmojis(lastHit.outcome_summary)}
            </span>
          </span>
          {canVengeanceLastHit && (
            <button
              type="button"
              onClick={() => onVengeance(lastHit.attacker_supporter_id)}
              className="px-3 py-1 rounded-lg bg-lycoris-600/90 hover:bg-lycoris-500 text-white text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Swords className="w-3 h-3 text-white" />
              Vingar-se!
            </button>
          )}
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
  isNitroBooster?: boolean;
  mySupporterId: string | null;
  myWalletNick?: string | null;
  myBalance: number;
  grimoire: GrimoirePayload | null;
  onRefreshAll: () => Promise<void>;
  onOpenWalletModal: () => void;
  preselectedTargetId?: string | null;
  onClearPreselectedTarget?: () => void;
  onTriggerSpellFx?: (fx: Omit<SpellFxTrigger, 'id'>) => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
  pendingEncounter?: ActiveEncounterPayload | null;
  onOpenEncounterModal?: () => void;
  onCheckEncounter?: () => void;
}

export default function GrimoireShopSection({
  shopKey,
  currencyName,
  accentColor,
  isAuthenticated,
  isLinked,
  isNitroBooster = false,
  mySupporterId,
  myWalletNick,
  myBalance,
  grimoire,
  onRefreshAll,
  onOpenWalletModal,
  preselectedTargetId,
  onClearPreselectedTarget,
  onTriggerSpellFx,
  onNotify,
  pendingEncounter,
  onOpenEncounterModal,
  onCheckEncounter,
}: GrimoireShopSectionProps) {
  const [activeTab, setActiveTab] = useState<
    'curses' | 'defenses' | 'buffs' | 'bag' | 'under_attack' | 'chronicles'
  >('curses');
  const [expanded, setExpanded] = useState<boolean>(false);
  const expandStorageKey = `lycoris_grimoire_expanded:${shopKey}`;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(expandStorageKey);
      if (saved === '1') setExpanded(true);
      else if (saved === '0') setExpanded(false);
    } catch {
      // ignora modo privado restrito
    }
  }, [expandStorageKey]);

  const toggleExpanded = useCallback(
    (next?: boolean) => {
      setExpanded((prev) => {
        const val = typeof next === 'boolean' ? next : !prev;
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(expandStorageKey, val ? '1' : '0');
          } catch {
            // ignora
          }
        }
        return val;
      });
    },
    [expandStorageKey]
  );

  const [chroniclesScope, setChroniclesScope] = useState<'personal' | 'garden'>('garden');
  const [personalFilter, setPersonalFilter] = useState<'all' | 'targeted' | 'mine'>('all');
  const [personalVisibleCount, setPersonalVisibleCount] = useState(5);
  const [gardenVisibleCount, setGardenVisibleCount] = useState(5);
  useEffect(() => {
    setPersonalVisibleCount(5);
  }, [personalFilter]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [localSpellFx, setLocalSpellFx] = useState<SpellFxTrigger | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fireFx = useCallback(
    (fx: Omit<SpellFxTrigger, 'id'>) => {
      if (onTriggerSpellFx) {
        onTriggerSpellFx(fx);
      } else {
        setLocalSpellFx({ ...fx, id: Date.now() + Math.floor(Math.random() * 1000) });
      }
    },
    [onTriggerSpellFx]
  );

  // Modal de seleção de alvo para maldição
  const [castingRelic, setCastingRelic] = useState<GrimoireRelicKey | null>(null);
  const [targetSearch, setTargetSearch] = useState('');
  const [selectedTargetId, setSelectedTargetId] = useState('');
  // Modal de metamorfose do Bobo da Corte Carmesim
  const [jesterPickerOpen, setJesterPickerOpen] = useState(false);
  // Modal de Dossiê Tático da Lupa Carmesim
  const [reconModal, setReconModal] = useState<LensReconReport | null>(null);

  useEffect(() => {
    if (!reconModal || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [reconModal]);

  // Feed em tempo real (global + pessoal)
  const [liveEvents, setLiveEvents] = useState<GrimoireEventRecord[]>([]);
  const [liveMyEvents, setLiveMyEvents] = useState<GrimoireEventRecord[]>([]);
  const cursesRefreshTimerRef = useRef<number | null>(null);

  // Controle de última visita às Crônicas Pessoais (para abrir direto em "Minhas Crônicas" se foi alvo)
  const effectiveNick = myWalletNick || grimoire?.myWalletNick || null;
  const normMyNick = useMemo(() => normalizeNick(effectiveNick), [effectiveNick]);
  const seenStorageKey = useMemo(
    () =>
      isLinked && mySupporterId
        ? `lycoris_grimoire_my_chronicles_seen:${shopKey}:${mySupporterId}`
        : null,
    [isLinked, mySupporterId, shopKey]
  );
  const [lastSeenMs, setLastSeenMs] = useState<number>(0);
  const [visitHighlightMs, setVisitHighlightMs] = useState<number | null>(null);
  const [seenLoaded, setSeenLoaded] = useState(false);

  const needsLiveTicker = Boolean(
    reconModal ||
      (grimoire?.activeCursesBoard && grimoire.activeCursesBoard.length > 0) ||
      (grimoire?.outgoingCurses && grimoire.outgoingCurses.length > 0) ||
      (grimoire?.state?.barrier_until && Date.parse(grimoire.state.barrier_until) > nowMs) ||
      (grimoire?.state?.cloak_until && Date.parse(grimoire.state.cloak_until) > nowMs) ||
      (grimoire?.state?.pix_boost_until && Date.parse(grimoire.state.pix_boost_until) > nowMs) ||
      (grimoire?.state?.mirror_armed &&
        grimoire.state.mirror_until &&
        Date.parse(grimoire.state.mirror_until) > nowMs) ||
      Boolean(grimoire?.state?.last_pix_blessing_at) ||
      Boolean(grimoire?.state?.last_eclipse_at) ||
      Boolean(grimoire?.state?.last_cloak_at) ||
      Boolean(grimoire?.state?.last_nullifier_at) ||
      Boolean(grimoire?.state?.last_jester_at) ||
      Boolean(grimoire?.state?.last_total_reset_at) ||
      Boolean(grimoire?.state?.last_moonlight_at)
  );

  useEffect(() => {
    if (!needsLiveTicker) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [needsLiveTicker]);

  // Atualização automática silenciosa assim que qualquer cronômetro ativo/recarga/maldição zerar
  const prevNowRef = useRef<number>(nowMs);
  const lastAutoRefreshRef = useRef<number>(0);
  useEffect(() => {
    const prevNow = prevNowRef.current;
    prevNowRef.current = nowMs;
    if (!grimoire || nowMs <= prevNow) return;

    const st = grimoire.state;
    const c = grimoire.config;
    const deadlines: number[] = [];
    const pushIso = (iso?: string | null) => {
      if (!iso) return;
      const ms = Date.parse(iso);
      if (Number.isFinite(ms)) deadlines.push(ms);
    };
    const pushCooldown = (iso: string | null | undefined, hours: number) => {
      if (!iso || hours <= 0) return;
      const ms = Date.parse(iso);
      if (Number.isFinite(ms)) deadlines.push(ms + hours * 3600_000);
    };

    if (st) {
      pushIso(st.barrier_until);
      pushIso(st.cloak_until);
      pushIso(st.pix_boost_until);
      if (st.mirror_armed) pushIso(st.mirror_until);
      pushCooldown(st.last_pix_blessing_at, c.pix_blessing_cooldown_hours);
      pushCooldown(st.last_cloak_at, c.crimson_cloak_cooldown_hours);
      pushCooldown(st.last_nullifier_at, c.blood_nullifier_cooldown_hours);
      pushCooldown(st.last_jester_at, c.crimson_jester_cooldown_hours);
      pushCooldown(st.last_total_reset_at, c.total_reset_cooldown_hours);
      pushCooldown(st.last_moonlight_at, c.crimson_moonlight_cooldown_hours);
      pushCooldown(st.last_metamorphosis_at, c.crimson_metamorphosis_cooldown_hours);
      pushCooldown(st.last_eclipse_at, 7 * 24);
    }
    for (const cur of grimoire.outgoingCurses || []) pushIso(cur.expires_at);
    for (const cur of grimoire.activeCursesBoard || []) pushIso(cur.expires_at);

    const justExpired = deadlines.some((d) => d > prevNow && d <= nowMs);
    if (justExpired && nowMs - lastAutoRefreshRef.current > 3000) {
      lastAutoRefreshRef.current = nowMs;
      onRefreshAll().catch(() => {});
    }
  }, [nowMs, grimoire, onRefreshAll]);

  useEffect(() => {
    if (!seenStorageKey || typeof window === 'undefined') {
      setLastSeenMs(0);
      setSeenLoaded(false);
      return;
    }
    try {
      const raw = window.localStorage.getItem(seenStorageKey);
      const parsed = raw ? Number(raw) : 0;
      setLastSeenMs(Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
    } catch {
      setLastSeenMs(0);
    }
    setSeenLoaded(true);
  }, [seenStorageKey]);

  useEffect(() => {
    if (grimoire?.events) {
      setLiveEvents(grimoire.events);
    }
  }, [grimoire?.events]);

  useEffect(() => {
    if (grimoire?.myEvents) {
      setLiveMyEvents(grimoire.myEvents);
    } else if (!isLinked) {
      setLiveMyEvents([]);
    }
  }, [grimoire?.myEvents, isLinked]);

  useEffect(() => {
    const ownerId = grimoire?.owner_id;
    if (!ownerId || !grimoire?.enabled || !supabase) return;

    const scheduleRefresh = () => {
      if (cursesRefreshTimerRef.current) {
        window.clearTimeout(cursesRefreshTimerRef.current);
      }
      cursesRefreshTimerRef.current = window.setTimeout(() => {
        onRefreshAll().catch(() => {});
      }, 450);
    };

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
          if (
            normMyNick &&
            (normalizeNick(ev.actor_nick) === normMyNick ||
              normalizeNick(ev.target_nick) === normMyNick)
          ) {
            setLiveMyEvents((prev) => {
              if (prev.some((p) => p.id === ev.id)) return prev;
              return [ev, ...prev].slice(0, 35);
            });
          }
          scheduleRefresh();
        }
      )
      .subscribe();

    return () => {
      if (cursesRefreshTimerRef.current) {
        window.clearTimeout(cursesRefreshTimerRef.current);
      }
      supabase?.removeChannel(channel);
    };
  }, [grimoire?.owner_id, grimoire?.enabled, normMyNick, onRefreshAll]);

  // Conta eventos novos CONTRA a carteira logada desde a última visita
  const unreadTargetedCount = useMemo(() => {
    if (!isLinked || !normMyNick || !seenLoaded) return 0;
    return liveMyEvents.filter((ev) => {
      const meta = classifyPersonalEvent(ev, normMyNick);
      if (meta.role !== 'targeted') return false;
      const ts = Date.parse(ev.created_at);
      return Number.isFinite(ts) && ts > lastSeenMs;
    }).length;
  }, [isLinked, normMyNick, seenLoaded, liveMyEvents, lastSeenMs]);

  // Marca Crônicas Pessoais como lidas (guardando o limite anterior p/ destacar cards "NOVO" nesta visita)
  const markPersonalChroniclesSeen = useCallback(() => {
    if (!seenStorageKey || typeof window === 'undefined') return;
    const now = Date.now();
    setVisitHighlightMs((prev) => (prev === null ? lastSeenMs : prev));
    setLastSeenMs(now);
    try {
      window.localStorage.setItem(seenStorageKey, String(now));
    } catch {
      // ignora modo privado restrito
    }
  }, [seenStorageKey, lastSeenMs]);

  const handleOpenChroniclesTab = useCallback(() => {
    setActiveTab('chronicles');
    if (isLinked && unreadTargetedCount > 0) {
      setChroniclesScope('personal');
      setPersonalFilter('all');
      markPersonalChroniclesSeen();
    } else if (isLinked && chroniclesScope === 'personal') {
      markPersonalChroniclesSeen();
    }
  }, [isLinked, unreadTargetedCount, chroniclesScope, markPersonalChroniclesSeen]);

  const handleSelectChroniclesScope = useCallback(
    (scope: 'personal' | 'garden') => {
      setChroniclesScope(scope);
      if (scope === 'personal' && isLinked) {
        markPersonalChroniclesSeen();
      }
    },
    [isLinked, markPersonalChroniclesSeen]
  );

  // Resumo rápido das Crônicas Pessoais
  const personalStats = useMemo(() => {
    let targeted = 0;
    let attacks = 0;
    let defenses = 0;
    for (const ev of liveMyEvents) {
      const meta = classifyPersonalEvent(ev, normMyNick);
      if (meta.role === 'targeted') targeted += 1;
      else if (meta.role === 'attack') attacks += 1;
      else if (meta.role === 'defense') defenses += 1;
    }
    return { targeted, attacks, defenses };
  }, [liveMyEvents, normMyNick]);

  const filteredPersonalEvents = useMemo(() => {
    if (personalFilter === 'all') return liveMyEvents;
    return liveMyEvents.filter((ev) => {
      const meta = classifyPersonalEvent(ev, normMyNick);
      if (personalFilter === 'targeted') return meta.role === 'targeted';
      return meta.role !== 'targeted';
    });
  }, [liveMyEvents, personalFilter, normMyNick]);

  // Atalho "Contra-atacar": abre o modal de maldição já mirando no atacante
  const handleQuickCounterattack = useCallback(
    (rivalNick: string) => {
      if (!isAuthenticated || !isLinked) {
        onOpenWalletModal();
        return;
      }
      if (!grimoire?.enabled) return;
      const firstCurse = GRIMOIRE_RELIC_CATALOG.find(
        (r) => r.category === 'curse' && grimoire.config.relics_settings[r.key]?.enabled
      );
      if (!firstCurse) {
        setFeedback({ type: 'error', text: 'Nenhuma maldição está habilitada nesta loja.' });
        return;
      }
      const normRival = normalizeNick(rivalNick);
      const foundTarget = (grimoire.targets || []).find(
        (t) => t.id !== mySupporterId && normalizeNick(t.display_nick) === normRival
      );
      if (foundTarget) {
        setSelectedTargetId(foundTarget.id);
        setTargetSearch('');
      } else {
        setSelectedTargetId('');
        setTargetSearch(rivalNick);
      }
      setCastingRelic(firstCurse.key);
    },
    [isAuthenticated, isLinked, onOpenWalletModal, grimoire, mySupporterId]
  );

  // Se veio de botão "Vingar-se!", expande o Grimório e abre o seletor já na aba Maldições com o alvo pronto
  useEffect(() => {
    if (!preselectedTargetId || !grimoire?.enabled) return;
    toggleExpanded(true);
    setActiveTab('curses');
    setSelectedTargetId(preselectedTargetId);
    const firstCurse = GRIMOIRE_RELIC_CATALOG.find(
      (r) => r.category === 'curse' && grimoire.config.relics_settings[r.key]?.enabled
    );
    if (firstCurse) {
      setCastingRelic(firstCurse.key);
    }
    onClearPreselectedTarget?.();
  }, [preselectedTargetId, grimoire, onClearPreselectedTarget, toggleExpanded]);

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
          const errMsg = data?.error || 'Não foi possível completar a ação no Grimório.';
          if (onNotify) onNotify('error', errMsg);
          else setFeedback({ type: 'error', text: errMsg });
          return null;
        }
        const okMsg = data?.message || 'Feitiço concluído com sucesso!';
        if (onNotify) onNotify('success', okMsg);
        else setFeedback({ type: 'success', text: okMsg });
        await onRefreshAll();
        onCheckEncounter?.();
        return data as Record<string, unknown>;
      } catch {
        const netMsg = 'Erro de conexão ao acessar o Grimório.';
        if (onNotify) onNotify('error', netMsg);
        else setFeedback({ type: 'error', text: netMsg });
        return null;
      } finally {
        setBusyKey(null);
      }
    },
    [shopKey, onRefreshAll, onNotify, onCheckEncounter]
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
  const discountTickets = grimoire.discountTickets || [];
  const activeBoard = grimoire.activeCursesBoard || [];
  const state = grimoire.state;
  const copyOpts = {
    pixDurationMinutes: cfg.pix_blessing_duration_minutes,
    pixCooldownHours: cfg.pix_blessing_cooldown_hours,
    bloodNullifierCooldownHours: cfg.blood_nullifier_cooldown_hours,
    crimsonCloakCooldownHours: cfg.crimson_cloak_cooldown_hours,
    crimsonJesterCooldownHours: cfg.crimson_jester_cooldown_hours,
    crimsonJesterDropChancePercent: cfg.crimson_jester_drop_chance_percent,
    totalResetCooldownHours: cfg.total_reset_cooldown_hours,
    crimsonMoonlightCooldownHours: cfg.crimson_moonlight_cooldown_hours,
    crimsonMetamorphosisCooldownHours: cfg.crimson_metamorphosis_cooldown_hours,
  };

  const activeResettableCooldownsCount = (() => {
    if (!state) return 0;
    let count = 0;
    const check = (iso: string | null | undefined, hours: number) => {
      if (!iso || hours <= 0) return;
      if (Date.parse(iso) + hours * 3600_000 > nowMs) count++;
    };
    check(state.last_cloak_at, Math.max(0, Number(cfg.crimson_cloak_cooldown_hours ?? 48)));
    check(state.last_nullifier_at, Math.max(0, Number(cfg.blood_nullifier_cooldown_hours ?? 48)));
    check(state.last_jester_at, Math.max(0, Number(cfg.crimson_jester_cooldown_hours ?? 96)));
    check(state.last_eclipse_at, 7 * 24);
    check(state.last_pix_blessing_at, Math.max(0, Number(cfg.pix_blessing_cooldown_hours ?? 24)));
    check(state.last_moonlight_at, Math.max(0, Number(cfg.crimson_moonlight_cooldown_hours ?? 24)));
    check(
      state.last_metamorphosis_at,
      Math.max(0, Number(cfg.crimson_metamorphosis_cooldown_hours ?? 48))
    );
    return count;
  })();

  const activeDiscountPct = Number(state?.active_discount_percent || 0);
  const totalBagCount =
    Object.values(inv).reduce((a, b) => a + Number(b || 0), 0) + discountTickets.length;
  const barrierActive = Boolean(
    state?.barrier_until && Date.parse(state.barrier_until) > nowMs
  );
  const mirrorActive = Boolean(
    state?.mirror_armed && (!state.mirror_until || Date.parse(state.mirror_until) > nowMs)
  );
  const cloakActive = Boolean(
    state?.cloak_until && Date.parse(state.cloak_until) > nowMs
  );
  const pixBoostActive = Boolean(
    state?.pix_boost_until && Date.parse(state.pix_boost_until) > nowMs
  );
  const barrierRule = cfg.relics_settings.petal_barrier;
  const barrierOwned = Number(inv.petal_barrier || 0);
  const barrierDiscountedCost = applyMerchantDiscount(barrierRule?.cost ?? 0, activeDiscountPct);
  const actionsUsedToday = Number(grimoire.actionsUsedToday ?? grimoire.attacksUsedToday ?? 0);
  const actionsLimitReached = isLinked && actionsUsedToday >= cfg.daily_attack_limit;

  const getRelicLiveStatus = (
    key: GrimoireRelicKey
  ): { status: 'active' | 'cooldown'; label: string } | null => {
    if (!isLinked || !state) return null;
    if (key === 'pix_blessing') {
      if (pixBoostActive && state.pix_boost_until) {
        return {
          status: 'active',
          label: `Ativa — ${formatCountdown(state.pix_boost_until, nowMs)}`,
        };
      }
      if (state.last_pix_blessing_at && cfg.pix_blessing_cooldown_hours > 0) {
        const endMs =
          Date.parse(state.last_pix_blessing_at) + cfg.pix_blessing_cooldown_hours * 3600_000;
        if (endMs > nowMs) {
          return {
            status: 'cooldown',
            label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
          };
        }
      }
    }
    if (key === 'crimson_cloak') {
      if (cloakActive && state.cloak_until) {
        return {
          status: 'active',
          label: `Ativa — ${formatCountdown(state.cloak_until, nowMs)}`,
        };
      }
      if (state.last_cloak_at && cfg.crimson_cloak_cooldown_hours > 0) {
        const endMs =
          Date.parse(state.last_cloak_at) + cfg.crimson_cloak_cooldown_hours * 3600_000;
        if (endMs > nowMs) {
          return {
            status: 'cooldown',
            label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
          };
        }
      }
    }
    if (key === 'blood_nullifier' && state.last_nullifier_at && cfg.blood_nullifier_cooldown_hours > 0) {
      const endMs =
        Date.parse(state.last_nullifier_at) + cfg.blood_nullifier_cooldown_hours * 3600_000;
      if (endMs > nowMs) {
        return {
          status: 'cooldown',
          label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
        };
      }
    }
    if (key === 'crimson_jester' && state.last_jester_at && cfg.crimson_jester_cooldown_hours > 0) {
      const endMs =
        Date.parse(state.last_jester_at) + cfg.crimson_jester_cooldown_hours * 3600_000;
      if (endMs > nowMs) {
        return {
          status: 'cooldown',
          label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
        };
      }
    }
    if (key === 'petal_barrier' && barrierActive && state.barrier_until) {
      return {
        status: 'active',
        label: `Ativa — ${formatCountdown(state.barrier_until, nowMs)}`,
      };
    }
    if (key === 'lycoris_mirror' && mirrorActive) {
      return {
        status: 'active',
        label: state.mirror_until
          ? `Ativa — ${formatCountdown(state.mirror_until, nowMs)}`
          : 'Ativa — Armado',
      };
    }
    if (key === 'crimson_elixir' && state.elixir_2x_active) {
      return { status: 'active', label: 'Ativa — Próximo check-in' };
    }
    if (key === 'shadow_veil' && state.shadow_veil_armed) {
      return { status: 'active', label: 'Ativa — Próximo ataque' };
    }
    if (key === 'crimson_metamorphosis') {
      if (state.disguised_as_supporter_id && state.disguised_as_nick) {
        return { status: 'active', label: `Disfarçado de ${state.disguised_as_nick}` };
      }
      if (state.last_metamorphosis_at && cfg.crimson_metamorphosis_cooldown_hours > 0) {
        const endMs =
          Date.parse(state.last_metamorphosis_at) +
          cfg.crimson_metamorphosis_cooldown_hours * 3600_000;
        if (endMs > nowMs) {
          return {
            status: 'cooldown',
            label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
          };
        }
      }
    }
    if (key === 'eclipse_flower' && state.last_eclipse_at) {
      const endMs = Date.parse(state.last_eclipse_at) + 7 * 24 * 3600_000;
      if (endMs > nowMs) {
        return {
          status: 'cooldown',
          label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
        };
      }
    }
    if (key === 'total_reset' && state.last_total_reset_at && cfg.total_reset_cooldown_hours > 0) {
      const endMs = Date.parse(state.last_total_reset_at) + cfg.total_reset_cooldown_hours * 3600_000;
      if (endMs > nowMs) {
        return {
          status: 'cooldown',
          label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
        };
      }
    }
    if (
      key === 'crimson_moonlight' &&
      state.last_moonlight_at &&
      cfg.crimson_moonlight_cooldown_hours > 0
    ) {
      const endMs =
        Date.parse(state.last_moonlight_at) + cfg.crimson_moonlight_cooldown_hours * 3600_000;
      if (endMs > nowMs) {
        return {
          status: 'cooldown',
          label: `Em recarga — ${formatCountdown(new Date(endMs).toISOString(), nowMs)}`,
        };
      }
    }
    return null;
  };

  const curseRelics = GRIMOIRE_RELIC_CATALOG.filter(
    (r) => r.category === 'curse' && cfg.relics_settings[r.key]?.enabled
  );
  const defenseRelics = GRIMOIRE_RELIC_CATALOG.filter(
    (r) => r.category === 'defense' && cfg.relics_settings[r.key]?.enabled
  );
  const buffRelics = GRIMOIRE_RELIC_CATALOG.filter(
    (r) => r.category === 'buff' && cfg.relics_settings[r.key]?.enabled
  );
  // Lista dinâmica (future-proof) para o Bobo da Corte Carmesim
  const jesterTargetRelics = GRIMOIRE_RELIC_CATALOG.filter(
    (r) =>
      r.key !== 'crimson_jester' &&
      r.key !== 'merchant_seal' &&
      r.key !== 'total_reset' &&
      cfg.relics_settings[r.key]?.enabled
  );

  const handleBuyRelic = async (key: GrimoireRelicKey) => {
    const res = await callGrimoireAction(`buy:${key}`, {
      action: 'buy',
      relic_key: key,
    });
    if (res) {
      fireFx({
        relicKey: key,
        title: `${GRIMOIRE_RELIC_MAP[key].name}`,
        subtitle: String(res.message || 'Guardado na mochila!'),
      });
    }
  };

  const handleActivateSelf = async (key: GrimoireRelicKey) => {
    if (key === 'crimson_jester') {
      setJesterPickerOpen(true);
      return;
    }
    const res = await callGrimoireAction(`use:${key}`, {
      action: 'activate_self',
      relic_key: key,
      use_inventory: true,
    });
    if (res) {
      fireFx({
        relicKey: key,
        title:
          key === 'crimson_moonlight'
            ? 'O Luar Carmesim brilha sobre você novamente!'
            : `${GRIMOIRE_RELIC_MAP[key].name} Ativado!`,
        subtitle: String(res.message || ''),
      });
    }
  };

  const handleConfirmJester = async (targetRelicKey: GrimoireRelicKey) => {
    const res = await callGrimoireAction(`use:crimson_jester:${targetRelicKey}`, {
      action: 'activate_self',
      relic_key: 'crimson_jester',
      target_relic_key: targetRelicKey,
      use_inventory: true,
    });
    if (res) {
      setJesterPickerOpen(false);
      fireFx({
        relicKey: 'crimson_jester',
        title: 'Metamorfose do Bobo da Corte!',
        subtitle: String(res.message || ''),
      });
    }
  };

  const handleActivateTicket = async (ticket: SupporterDiscountTicket) => {
    const res = await callGrimoireAction(`ticket:${ticket.id}`, {
      action: 'activate_ticket',
      ticket_id: ticket.id,
    });
    if (res) {
      fireFx({
        relicKey: 'merchant_seal',
        title: `Selo do Mercador (-${ticket.discount_percent}% OFF)`,
        subtitle: String(res.message || 'Desconto ativado na sua próxima ação no Grimório!'),
      });
    }
  };

  const handleSaveAlly = async (curse: ActiveCurseBoardItem) => {
    if (!isAuthenticated || !isLinked) {
      onOpenWalletModal();
      return;
    }
    const res = await callGrimoireAction(`save:${curse.id}`, {
      action: 'save_ally',
      curse_id: curse.id,
      use_inventory: true,
    });
    if (res) {
      fireFx({
        relicKey: 'petal_barrier',
        variant: 'ally_save',
        title: `Aliado Salvo: ${curse.target_nick}!`,
        subtitle: String(res.message || 'Você purificou a maldição com sua Barreira de Pétalas!'),
      });
    }
  };

  const handleConfirmCast = async () => {
    if (!castingRelic || !selectedTargetId) return;
    const relic = castingRelic;
    if (relic === 'crimson_metamorphosis') {
      const res = await callGrimoireAction('use:crimson_metamorphosis', {
        action: 'activate_self',
        relic_key: 'crimson_metamorphosis',
        disguise_target_id: selectedTargetId,
        use_inventory: true,
      });
      if (res) {
        fireFx({
          relicKey: 'crimson_metamorphosis',
          title: 'Metamorfose Carmesim!',
          subtitle: String(
            res.message || 'Seu próximo ataque ofensivo será atribuído ao alvo escolhido!'
          ),
        });
        setCastingRelic(null);
        setTargetSearch('');
      }
      return;
    }
    const res = await callGrimoireAction(`cast:${relic}`, {
      action: 'cast_curse',
      relic_key: relic,
      target_supporter_id: selectedTargetId,
      use_inventory: true,
    });
    if (res) {
      const outcome = String(res.outcome || '');
      if (outcome === 'reflected') {
        fireFx({
          relicKey: 'lycoris_mirror',
          variant: res.veil_shattered ? 'veil_shatter' : 'default',
          title: res.veil_shattered ? 'Véu Rasgado & Refletido!' : 'Espelho de Lycoris!',
          subtitle: String(res.message || 'Seu feitiço voltou contra você!'),
        });
      } else if (outcome === 'blocked') {
        fireFx({
          relicKey: 'petal_barrier',
          title: 'Ataque Bloqueado!',
          subtitle: String(res.message || 'A Barreira de Pétalas protegeu o alvo.'),
        });
      } else if (outcome === 'empty_bag') {
        fireFx({
          relicKey: 'sleight_of_hand',
          variant: 'empty_bag',
          title: 'Mochila Vazia!',
          subtitle: String(res.message || 'Não havia nada para furtar.'),
        });
      } else if (relic === 'crimson_lens' && res.recon_report) {
        const report = res.recon_report as LensReconReport;
        fireFx({
          relicKey: 'crimson_lens',
          title: 'Lupa Carmesim!',
          subtitle: String(res.message || `Dossiê tático de ${report.target_nick} revelado!`),
        });
        window.setTimeout(() => {
          setReconModal(report);
        }, 1850);
      } else {
        fireFx({
          relicKey: relic,
          title:
            relic === 'sleight_of_hand'
              ? 'Mãos Leves!'
              : `${GRIMOIRE_RELIC_MAP[relic].name} Lançado!`,
          subtitle: String(res.message || ''),
        });
      }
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
      <div className="space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div
                style={{ borderColor: `${accentColor}77` }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-lycoris-900/70 to-purple-950/70 border overflow-hidden shadow-[0_0_24px_-6px_rgba(225,29,72,0.7)] shrink-0"
              >
                <GrimoireBookIcon className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0">
                <h2 className="font-serif text-base sm:text-xl font-black text-white leading-tight flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span>Grimório da Lycoris</span>
                  <span className="px-2 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/45 text-lycoris-200 text-[9px] sm:text-[10px] font-sans font-bold uppercase tracking-wider whitespace-nowrap">
                    Relíquias &amp; Maldições
                  </span>
                </h2>
                <p className="hidden sm:block text-xs text-zinc-400 mt-0.5">
                  Use seus {currencyName} (ou ganhe na ofensiva) para se proteger, turbinar seu
                  check-in/PIX ou lançar maldições nos rivais!
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleExpanded()}
              aria-expanded={expanded}
              className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-lycoris-500/45 text-zinc-100 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {expanded ? (
                <>
                  <ChevronUp className="w-4 h-4 text-gothic-gold" />
                  <span>Ocultar</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4 text-gothic-gold" />
                  <span>Expandir</span>
                  {activeBoard.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black leading-none animate-pulse">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      {activeBoard.length}
                    </span>
                  )}
                </>
              )}
            </button>
          </div>

          <p className="sm:hidden text-xs text-zinc-400 leading-relaxed">
            Use seus {currencyName} (ou ganhe na ofensiva) para se proteger, turbinar seu
            check-in/PIX ou lançar maldições nos rivais!
          </p>
        </div>

        {/* Status ativos do jogador */}
        {isLinked && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {pixBoostActive && state?.pix_boost_until && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-rose-950/90 border border-rose-400/60 text-rose-100 font-bold font-mono animate-pulse inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="pix_blessing"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-rose-400/60"
                />
                <span>
                  PIX {state.pix_boost_multiplier || 2}x •{' '}
                  {formatCountdown(state.pix_boost_until, nowMs)}
                </span>
              </span>
            )}
            {barrierActive && state?.barrier_until && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 font-bold font-mono inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="petal_barrier"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-emerald-400/55"
                />
                <span>Imune • {formatGrimoireCountdown(state.barrier_until, nowMs)}</span>
              </span>
            )}
            {mirrorActive && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-sky-950/85 border border-sky-400/55 text-sky-200 font-bold font-mono inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="lycoris_mirror"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-sky-400/60"
                />
                <span>
                  Espelho
                  {state?.mirror_until
                    ? ` • ${formatGrimoireCountdown(state.mirror_until, nowMs)}`
                    : ' Armado'}
                </span>
              </span>
            )}
            {cloakActive && state?.cloak_until && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-violet-950/90 border border-violet-400/65 text-violet-100 font-bold font-mono inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="crimson_cloak"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-violet-400/60"
                />
                <span>Invisível • {formatGrimoireCountdown(state.cloak_until, nowMs)}</span>
              </span>
            )}
            {state?.shadow_veil_armed && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-purple-950/90 border border-purple-400/60 text-purple-200 font-bold inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="shadow_veil"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-purple-400/60"
                />
                <span>Véu Armado</span>
              </span>
            )}
            {state?.disguised_as_nick && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-rose-950/90 border border-rose-400/65 text-rose-100 font-bold inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="crimson_metamorphosis"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-rose-400/60"
                />
                <span>Disfarce: {state.disguised_as_nick}</span>
              </span>
            )}
            {activeDiscountPct > 0 && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-amber-950/90 border border-gothic-gold/70 text-gothic-gold font-extrabold inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="merchant_seal"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-gothic-gold/65"
                />
                <span>-{activeDiscountPct}% OFF Ativo</span>
              </span>
            )}
            {state?.elixir_2x_active && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-emerald-950/85 border border-emerald-400/55 text-emerald-200 font-bold inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="crimson_elixir"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-emerald-400/60"
                />
                {isNitroBooster ? (
                  <>
                    <span>Elixir +</span>
                    <NitroBadgeIcon className="w-3.5 h-3.5" />
                    <span>Nitro = 4x!</span>
                  </>
                ) : (
                  <span>Elixir 2x Ativo</span>
                )}
              </span>
            )}
            {Number(inv.frozen_petal || 0) > 0 && (
              <span className="pl-1.5 pr-2.5 py-1 rounded-full bg-blue-950/80 border border-blue-400/50 text-blue-200 font-bold inline-flex items-center gap-1.5">
                <GrimoireRelicIcon
                  relicKey="frozen_petal"
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-blue-400/60"
                />
                <span>{inv.frozen_petal} Pétala(s) Congelada(s)</span>
              </span>
            )}
            <span
              title="Ataques, ativações proativas de defesas/buffs, Salvar Aliado e Bobo da Corte compartilham este limite diário (renova à 00h BRT)."
              className={`px-2.5 py-1 rounded-full border font-mono font-bold inline-flex items-center gap-1.5 ${
                actionsLimitReached
                  ? 'bg-rose-950/85 border-rose-500/60 text-rose-200'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-200'
              }`}
            >
              <GrimoireActionIcon className="w-4 h-4 shrink-0" />
              <span>
                {actionsUsedToday}/{cfg.daily_attack_limit} ações hoje
              </span>
            </span>
          </div>
        )}

        {/* Aviso de Limite Diário Atingido */}
        {actionsLimitReached && (
          <div className="rounded-2xl bg-rose-950/45 border border-rose-500/45 px-3.5 py-2.5 text-xs text-rose-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>
              <strong>Limite diário de ações atingido ({actionsUsedToday}/{cfg.daily_attack_limit})</strong>{' '}
              — renova automaticamente à 00h (Brasília). <strong>Comprar para a mochila</strong>,{' '}
              <strong>Véu das Sombras</strong> e <strong>reagir sob ataque</strong> continuam
              liberados!
            </span>
          </div>
        )}

        {/* Chamado do Grimório Pendente (caso o usuário tenha fechado o modal sem responder) */}
        {isLinked && pendingEncounter && onOpenEncounterModal && (
          <div className="rounded-2xl bg-gradient-to-r from-lycoris-950/90 via-purple-950/60 to-amber-950/50 border border-gothic-gold/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_0_24px_-8px_rgba(218,175,55,0.6)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl overflow-hidden border border-gothic-gold/60 shrink-0 bg-black">
                <GrimoireEntityPortrait
                  entityKey={pendingEncounter.entity_key}
                  alt={pendingEncounter.entity_name}
                  className="w-full h-full object-cover"
                />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-gothic-gold truncate flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Chamado do Grimório Pendente</span>
                </p>
                <p className="text-[11px] text-zinc-200 truncate">
                  {pendingEncounter.entity_name}: {pendingEncounter.title}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenEncounterModal}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 text-white text-xs font-extrabold shrink-0 shadow"
            >
              Responder agora
            </button>
          </div>
        )}
      </div>

      {expanded && (
        <div className="space-y-4">
          {/* Feedback de ação (fallback se sem onNotify) */}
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

          {/* Abas internas (3 categorias de itens + Mochila + Sob Ataque + Crônicas) */}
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
              <Swords className="w-3.5 h-3.5 shrink-0" />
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
              <Shield className="w-3.5 h-3.5 shrink-0" />
              Defesas ({defenseRelics.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('buffs')}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'buffs'
                  ? 'bg-amber-500 text-black shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              Buffs ({buffRelics.length})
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
              <Backpack className="w-3.5 h-3.5 shrink-0" />
              Mochila ({totalBagCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('under_attack')}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'under_attack'
                  ? 'bg-emerald-600 text-white shadow'
                  : activeBoard.length > 0
                  ? 'bg-rose-950/60 border border-rose-500/50 text-rose-100 hover:bg-rose-950/85'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
              Sob Ataque ({activeBoard.length})
              {activeBoard.length > 0 && activeTab !== 'under_attack' && (
                <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping" />
              )}
            </button>
            <button
              type="button"
              onClick={handleOpenChroniclesTab}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all relative ${
                activeTab === 'chronicles'
                  ? 'bg-zinc-800 text-white shadow'
                  : unreadTargetedCount > 0
                  ? 'bg-rose-950/55 border border-rose-500/50 text-rose-100 hover:bg-rose-950/80'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
              Crônicas ({liveEvents.length})
              {unreadTargetedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black leading-none animate-pulse">
                  {unreadTargetedCount}
                </span>
              )}
            </button>
          </div>

          {/* ABA 1: MALDIÇÕES (Carrossel horizontal responsivo) */}
          {activeTab === 'curses' && (
            <GrimoireRelicCarousel
              resetKey="curses"
              label="Carrossel de Maldições"
              items={curseRelics.map((item) => {
                const rule = cfg.relics_settings[item.key];
                const copy = formatGrimoireRelicCopy(item.key, rule.power, currencyName, copyOpts);
                const owned = Number(inv[item.key] || 0);
                const finalCost = applyMerchantDiscount(rule.cost, activeDiscountPct);
                const hasDiscount = activeDiscountPct > 0 && finalCost < rule.cost;
                const liveStatus = getRelicLiveStatus(item.key);
                return (
                  <div
                    key={item.key}
                    className="rounded-2xl bg-black/55 border border-rose-500/30 hover:border-rose-500/60 p-4 flex flex-col justify-between gap-3 transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="w-12 h-12 rounded-xl bg-rose-950/70 border border-rose-500/45 flex items-center justify-center overflow-hidden shrink-0">
                          <GrimoireRelicIcon
                            relicKey={item.key}
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <div className="text-right">
                          {hasDiscount ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="text-[10px] font-mono text-zinc-500 line-through">
                                {rule.cost} {currencyName}
                              </span>
                              <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-400/60 text-emerald-200 font-mono text-[11px] font-extrabold">
                                {finalCost} {currencyName} (-{activeDiscountPct}%)
                              </span>
                            </div>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-zinc-900 border border-gothic-gold/45 text-gothic-gold font-mono text-[11px] font-bold">
                              {rule.cost} {currencyName}
                            </span>
                          )}
                          {owned > 0 && (
                            <span className="block text-[10px] font-bold text-emerald-300 mt-0.5">
                              Na mochila: {owned}x
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-serif text-sm font-bold text-white">{copy.name}</h3>
                          {item.instantCurse && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-950/85 border border-amber-500/50 text-amber-200 text-[9px] font-extrabold uppercase inline-flex items-center gap-0.5">
                              <Zap className="w-2.5 h-2.5 shrink-0" />
                              {item.key === 'crimson_lens'
                                ? 'Secreta'
                                : item.key === 'crimson_metamorphosis'
                                ? 'Disfarce'
                                : 'Instantâneo'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-rose-300 font-semibold mt-0.5">
                          {item.instantCurse
                            ? copy.tagline
                            : `Força: ${rule.power} ${item.powerUnit}`}
                        </p>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">{copy.description}</p>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {liveStatus ? (
                        <button
                          type="button"
                          disabled
                          className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-zinc-900/90 border-amber-500/45 text-amber-200"
                        >
                          <Hourglass className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-mono">{liveStatus.label}</span>
                        </button>
                      ) : actionsLimitReached && item.key !== 'crimson_metamorphosis' ? (
                        <button
                          type="button"
                          disabled
                          title="Limite diário de ações atingido (renova à 00h BRT)."
                          className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-rose-950/50 border-rose-500/40 text-rose-200/80"
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Limite diário (00h)</span>
                        </button>
                      ) : (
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
                          {item.key === 'crimson_lens' ? (
                            <Eye className="w-4 h-4 shrink-0" />
                          ) : (
                            <GrimoireSwordsIcon className="w-4 h-4 shrink-0" />
                          )}
                          {item.key === 'crimson_metamorphosis'
                            ? owned > 0
                              ? 'Escolher Disfarce (Usar da Mochila)'
                              : 'Escolher Disfarce'
                            : owned > 0
                            ? 'Escolher Alvo (Usar da Mochila)'
                            : item.key === 'crimson_lens'
                            ? 'Escolher Alvo & Investigar'
                            : item.key === 'blood_nullifier'
                            ? 'Escolher Alvo & Anular'
                            : item.instantCurse
                            ? 'Escolher Alvo & Furtar'
                            : 'Escolher Alvo & Lançar'}
                        </button>
                      )}
                      {isLinked && (
                        <button
                          type="button"
                          disabled={Boolean(busyKey) || myBalance < finalCost}
                          onClick={() => handleBuyRelic(item.key)}
                          className="w-full py-1.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 disabled:opacity-40 text-zinc-300 text-[11px] font-semibold"
                        >
                          {busyKey === `buy:${item.key}` ? 'Comprando...' : 'Guardar na Mochila'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            />
          )}

          {/* ABA 2 & 3: DEFESAS ou BUFFS (Carrossel horizontal responsivo) */}
          {(activeTab === 'defenses' || activeTab === 'buffs') && (
            <GrimoireRelicCarousel
              resetKey={activeTab}
              label={activeTab === 'defenses' ? 'Carrossel de Defesas' : 'Carrossel de Buffs'}
              items={(activeTab === 'defenses' ? defenseRelics : buffRelics).map((item) => {
                const rule = cfg.relics_settings[item.key];
                const copy = formatGrimoireRelicCopy(item.key, rule.power, currencyName, copyOpts);
                const owned = Number(inv[item.key] || 0);
                const isDef = item.category === 'defense';
                const isExclusiveDrop = item.purchaseable === false;
                const isJester = item.key === 'crimson_jester';
                const isTotalReset = item.key === 'total_reset';
                const isMoonlight = item.key === 'crimson_moonlight';
                const finalCost = applyMerchantDiscount(rule.cost, activeDiscountPct);
                const hasDiscount = !isExclusiveDrop && activeDiscountPct > 0 && finalCost < rule.cost;
                const liveStatus = getRelicLiveStatus(item.key);
                return (
                  <div
                    key={item.key}
                    className={`rounded-2xl bg-black/55 border p-4 flex flex-col justify-between gap-3 transition-all ${
                      liveStatus?.status === 'active'
                        ? 'border-emerald-400/70 shadow-[0_0_24px_-12px_rgba(16,185,129,0.55)]'
                        : isExclusiveDrop
                        ? 'border-gothic-gold/55 hover:border-gothic-gold/80'
                        : isDef
                        ? 'border-sky-500/30 hover:border-sky-400/60'
                        : 'border-gothic-gold/30 hover:border-gothic-gold/60'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center overflow-hidden shrink-0">
                          <GrimoireRelicIcon
                            relicKey={item.key}
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <div className="text-right">
                          {isExclusiveDrop ? (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-amber-950/90 border border-gothic-gold/60 text-gothic-gold text-[10px] font-extrabold uppercase">
                              {isJester ? 'Drop raro Check-in' : 'Exclusivo Drop / ADM'}
                            </span>
                          ) : hasDiscount ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="text-[10px] font-mono text-zinc-500 line-through">
                                {rule.cost} {currencyName}
                              </span>
                              <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-400/60 text-emerald-200 font-mono text-[11px] font-extrabold">
                                {finalCost} {currencyName} (-{activeDiscountPct}%)
                              </span>
                            </div>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-zinc-900 border border-gothic-gold/45 text-gothic-gold font-mono text-[11px] font-bold">
                              {rule.cost} {currencyName}
                            </span>
                          )}
                          {owned > 0 && item.key !== 'merchant_seal' && (
                            <span className="block text-[10px] font-bold text-emerald-300 mt-0.5">
                              Na mochila: {owned}x
                            </span>
                          )}
                          {item.key === 'merchant_seal' && discountTickets.length > 0 && (
                            <span className="block text-[10px] font-bold text-emerald-300 mt-0.5">
                              Na mochila: {discountTickets.length} cupom(ns)
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <h3 className="font-serif text-sm font-bold text-white">{copy.name}</h3>
                        <p
                          className={`text-[11px] font-semibold mt-0.5 ${
                            isDef ? 'text-sky-300' : 'text-amber-300'
                          }`}
                        >
                          {copy.tagline}
                        </p>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">{copy.description}</p>
                      {isMoonlight && isLinked && (
                        <p
                          className={`text-[10px] font-bold rounded-lg px-2.5 py-1.5 flex items-center gap-1.5 border ${
                            actionsUsedToday > 0
                              ? 'text-rose-200 bg-rose-950/55 border-rose-500/45'
                              : 'text-zinc-400 bg-zinc-900/70 border-zinc-700/70'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {actionsUsedToday > 0
                              ? `${actionsUsedToday} ${
                                  actionsUsedToday === 1
                                    ? 'ação gasta hoje pronta para restaurar'
                                    : 'ações gastas hoje prontas para restaurar'
                                } (sem gastar movimento)`
                              : 'Todas as ações diárias já estão cheias.'}
                          </span>
                        </p>
                      )}
                      {isTotalReset && isLinked && (
                        <p
                          className={`text-[10px] font-bold rounded-lg px-2.5 py-1.5 flex items-center gap-1.5 border ${
                            activeResettableCooldownsCount > 0
                              ? 'text-gothic-gold bg-amber-950/55 border-gothic-gold/45'
                              : 'text-zinc-400 bg-zinc-900/70 border-zinc-700/70'
                          }`}
                        >
                          <Hourglass className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {activeResettableCooldownsCount > 0
                              ? `${activeResettableCooldownsCount} ${
                                  activeResettableCooldownsCount === 1
                                    ? 'habilidade em recarga pronta para zerar'
                                    : 'habilidades em recarga prontas para zerar'
                                }`
                              : 'Nenhuma habilidade em recarga no momento.'}
                          </span>
                        </p>
                      )}
                      {item.key === 'crimson_elixir' && isNitroBooster && (
                        <p className="text-[10px] font-bold text-purple-200 bg-purple-950/60 border border-purple-500/45 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                          <NitroBadgeIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Seu bônus Nitro 2x acumula com o Elixir → <strong>4x nos pontos base</strong>{' '}
                            do próximo check-in!
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {isJester ? (
                        liveStatus ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-zinc-900/90 border-amber-500/45 text-amber-200"
                          >
                            <Hourglass className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono">{liveStatus.label}</span>
                          </button>
                        ) : owned > 0 && actionsLimitReached ? (
                          <button
                            type="button"
                            disabled
                            title="Limite diário de ações atingido (renova à 00h BRT)."
                            className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-rose-950/50 border-rose-500/40 text-rose-200/80"
                          >
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>Limite diário (00h)</span>
                          </button>
                        ) : owned > 0 ? (
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleActivateSelf('crimson_jester')}
                            className="w-full py-2 px-3 rounded-xl bg-gothic-gold hover:brightness-110 disabled:opacity-50 text-black text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Escolher Habilidade ({owned}x na mochila)
                          </button>
                        ) : (
                          <div className="w-full py-2 px-3 rounded-xl bg-amber-950/45 border border-gothic-gold/40 text-gothic-gold text-[11px] font-bold text-center">
                            Drop raro no Check-in ({cfg.crimson_jester_drop_chance_percent}%) ou presente do Streamer
                          </div>
                        )
                      ) : isMoonlight ? (
                        liveStatus ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-zinc-900/90 border-amber-500/45 text-amber-200"
                          >
                            <Hourglass className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono">{liveStatus.label}</span>
                          </button>
                        ) : owned > 0 && actionsUsedToday === 0 ? (
                          <button
                            type="button"
                            disabled
                            title="Você ainda não gastou nenhuma ação diária hoje."
                            className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-zinc-900/80 border-zinc-700 text-zinc-400"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Ações já cheias</span>
                          </button>
                        ) : owned > 0 ? (
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleActivateSelf('crimson_moonlight')}
                            className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-red-700 via-rose-600 to-amber-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Ativar Luar ({owned}x na mochila)
                          </button>
                        ) : (
                          <div className="w-full py-2 px-3 rounded-xl bg-amber-950/45 border border-gothic-gold/40 text-gothic-gold text-[11px] font-bold text-center">
                            Drop no Baú do Check-in ou presente do Streamer
                          </div>
                        )
                      ) : isExclusiveDrop ? (
                        <div className="w-full py-2 px-3 rounded-xl bg-amber-950/45 border border-gothic-gold/40 text-gothic-gold text-[11px] font-bold text-center">
                          {activeDiscountPct > 0
                            ? `Ativo — -${activeDiscountPct}% OFF na próxima ação`
                            : 'Drop aleatório no Check-in ou presente do Streamer'}
                        </div>
                      ) : item.passiveInventory ? (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => {
                            if (!isAuthenticated || !isLinked) {
                              onOpenWalletModal();
                              return;
                            }
                            handleBuyRelic(item.key);
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                        >
                          <GrimoireShieldIcon className="w-4 h-4 shrink-0" />
                          {busyKey === `buy:${item.key}`
                            ? 'Comprando...'
                            : `Comprar Escudo (${finalCost} ${currencyName})`}
                        </button>
                      ) : (
                        <>
                          {liveStatus ? (
                            <button
                              type="button"
                              disabled
                              className={`w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed ${
                                liveStatus.status === 'active'
                                  ? 'bg-emerald-950/85 border-emerald-400/65 text-emerald-200'
                                  : 'bg-zinc-900/90 border-amber-500/45 text-amber-200'
                              }`}
                            >
                              {liveStatus.status === 'active' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Hourglass className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="font-mono">{liveStatus.label}</span>
                            </button>
                          ) : actionsLimitReached && item.key !== 'shadow_veil' ? (
                            <button
                              type="button"
                              disabled
                              title="Limite diário de ações atingido (renova à 00h BRT)."
                              className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-rose-950/50 border-rose-500/40 text-rose-200/80"
                            >
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>Limite diário (00h)</span>
                            </button>
                          ) : isTotalReset && isLinked && activeResettableCooldownsCount === 0 ? (
                            <button
                              type="button"
                              disabled
                              title="Use apenas quando tiver pelo menos 1 habilidade em recarga."
                              className="w-full py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border cursor-not-allowed bg-zinc-900/90 border-zinc-700 text-zinc-400"
                            >
                              <Hourglass className="w-3.5 h-3.5 shrink-0" />
                              <span>Nenhuma recarga ativa</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => {
                                if (!isAuthenticated || !isLinked) {
                                  onOpenWalletModal();
                                  return;
                                }
                                handleActivateSelf(item.key);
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
                                : `Ativar Agora (${finalCost} ${currencyName})`}
                            </button>
                          )}
                          {isLinked && (
                            <button
                              type="button"
                              disabled={Boolean(busyKey) || myBalance < finalCost}
                              onClick={() => handleBuyRelic(item.key)}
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
            />
          )}

      {/* ABA 3: MINHA MOCHILA (Dividida em Cupons, Ofensivos e Defensivos & Buffs) */}
      {activeTab === 'bag' && (
        <div className="space-y-4">
          {!isLinked ? (
            <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center space-y-2">
              <p className="text-xs text-zinc-300">
                Entre e vincule sua carteira para ver suas relíquias, cupons e maldições guardadas.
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
                ganhar relíquias e Selos do Mercador grátis!
              </p>
            </div>
          ) : (
            (() => {
              const ownedOffensive = GRIMOIRE_RELIC_CATALOG.filter(
                (r) => r.category === 'curse' && Number(inv[r.key] || 0) > 0
              );
              const ownedDefensive = GRIMOIRE_RELIC_CATALOG.filter(
                (r) => r.category === 'defense' && Number(inv[r.key] || 0) > 0
              );
              const ownedBuffs = GRIMOIRE_RELIC_CATALOG.filter(
                (r) => r.category === 'buff' && Number(inv[r.key] || 0) > 0
              );
              const renderBagCard = (item: (typeof GRIMOIRE_RELIC_CATALOG)[number]) => {
                const qty = Number(inv[item.key] || 0);
                const rule = cfg.relics_settings[item.key];
                const copy = formatGrimoireRelicCopy(
                  item.key,
                  rule?.power,
                  currencyName,
                  copyOpts
                );
                const liveStatus = getRelicLiveStatus(item.key);
                const isCurse = item.category === 'curse';
                const isBuff = item.category === 'buff';
                return (
                  <div
                    key={item.key}
                    className={`rounded-2xl bg-black/55 border p-3.5 flex items-center justify-between gap-2.5 ${
                      liveStatus?.status === 'active'
                        ? 'border-emerald-400/65'
                        : isCurse
                        ? 'border-rose-500/35'
                        : isBuff
                        ? 'border-gothic-gold/40'
                        : 'border-sky-500/35'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center overflow-hidden shrink-0">
                        <GrimoireRelicIcon
                          relicKey={item.key}
                          className="w-full h-full object-cover"
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {copy.name} <span className="text-gothic-gold font-mono">x{qty}</span>
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {liveStatus ? liveStatus.label : copy.tagline}
                        </p>
                      </div>
                    </div>

                    {item.passiveInventory ? (
                      <span className="px-2.5 py-1 rounded-lg bg-blue-950/80 border border-blue-500/40 text-blue-200 text-[10px] font-bold shrink-0">
                        Automático
                      </span>
                    ) : liveStatus ? (
                      <span
                        className={`px-2.5 py-1 rounded-xl border text-[10px] font-extrabold font-mono inline-flex items-center gap-1 shrink-0 ${
                          liveStatus.status === 'active'
                            ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                            : 'bg-zinc-900 border-amber-500/45 text-amber-200'
                        }`}
                      >
                        {liveStatus.status === 'active' ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : (
                          <Hourglass className="w-3 h-3 shrink-0" />
                        )}
                        <span>{liveStatus.label}</span>
                      </span>
                    ) : actionsLimitReached &&
                      item.key !== 'shadow_veil' &&
                      item.key !== 'crimson_moonlight' ? (
                      <button
                        type="button"
                        disabled
                        title="Limite diário de ações atingido (renova à 00h BRT)."
                        className="px-2.5 py-1.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200/80 text-[10px] font-bold shrink-0 cursor-not-allowed"
                      >
                        Limite (00h)
                      </button>
                    ) : isCurse ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTargetId('');
                          setTargetSearch('');
                          setCastingRelic(item.key);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shrink-0"
                      >
                        {item.key === 'crimson_lens'
                          ? 'Investigar'
                          : item.key === 'blood_nullifier'
                          ? 'Anular'
                          : item.instantCurse
                          ? 'Furtar'
                          : 'Lançar'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          Boolean(busyKey) ||
                          (item.key === 'total_reset' && activeResettableCooldownsCount === 0) ||
                          (item.key === 'crimson_moonlight' && actionsUsedToday === 0)
                        }
                        title={
                          item.key === 'total_reset' && activeResettableCooldownsCount === 0
                            ? 'Nenhuma habilidade em recarga no momento.'
                            : item.key === 'crimson_moonlight' && actionsUsedToday === 0
                            ? 'Você ainda não gastou nenhuma ação diária hoje.'
                            : undefined
                        }
                        onClick={() => handleActivateSelf(item.key)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                          isBuff
                            ? 'bg-gothic-gold hover:brightness-110 text-black'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {item.key === 'crimson_jester'
                          ? 'Transformar'
                          : item.key === 'total_reset' && activeResettableCooldownsCount === 0
                          ? 'Sem recarga'
                          : item.key === 'crimson_moonlight' && actionsUsedToday === 0
                          ? 'Ações cheias'
                          : 'Ativar'}
                      </button>
                    )}
                  </div>
                );
              };

              return (
                <div className="space-y-4">
                  {/* Cupons Selo do Mercador */}
                  {discountTickets.length > 0 && (
                    <div className="rounded-2xl bg-amber-950/30 border border-gothic-gold/45 p-3.5 space-y-2.5">
                      <p className="text-xs font-extrabold text-gothic-gold flex items-center gap-1.5">
                        <Ticket className="w-4 h-4 shrink-0" />
                        Selos do Mercador ({discountTickets.length})
                        <span className="text-[11px] font-normal text-zinc-300">
                          — Ative para aplicar desconto na próxima compra ou feitiço pago!
                        </span>
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {discountTickets.map((ticket) => (
                          <div
                            key={ticket.id}
                            className="rounded-xl bg-black/60 border border-gothic-gold/40 p-3 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-9 h-9 rounded-lg overflow-hidden border border-gothic-gold/45 shrink-0">
                                <GrimoireRelicIcon
                                  relicKey="merchant_seal"
                                  className="w-full h-full object-cover"
                                />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-gothic-gold">
                                  -{ticket.discount_percent}% OFF
                                </p>
                                <p className="text-[10px] text-zinc-400 truncate inline-flex items-center gap-1">
                                  {ticket.source === 'admin_gift' ? (
                                    <>
                                      <LycorisGiftIcon className="w-3 h-3 shrink-0" />
                                      <span>Presente do Streamer</span>
                                    </>
                                  ) : ticket.source === 'stolen' ? (
                                    <>
                                      <GrimoireRelicIcon
                                        relicKey="sleight_of_hand"
                                        className="w-3 h-3 rounded-sm object-cover shrink-0"
                                      />
                                      <span>Furtado com Mãos Leves</span>
                                    </>
                                  ) : (
                                    <>
                                      <LycorisFlameIcon className="w-3 h-3 shrink-0" />
                                      <span>Drop do Check-in Diário</span>
                                    </>
                                  )}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(busyKey) || activeDiscountPct > 0}
                              onClick={() => handleActivateTicket(ticket)}
                              title={
                                activeDiscountPct > 0
                                  ? 'Você já tem um desconto ativo. Use-o primeiro!'
                                  : 'Ativar este desconto agora'
                              }
                              className="px-3 py-1.5 rounded-xl bg-gothic-gold hover:brightness-110 disabled:opacity-40 text-black text-xs font-extrabold shrink-0"
                            >
                              {busyKey === `ticket:${ticket.id}`
                                ? 'Ativando...'
                                : activeDiscountPct > 0
                                ? 'Em uso'
                                : 'Ativar'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Grupo 1: Maldições */}
                  {ownedOffensive.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold text-rose-300 flex items-center gap-1.5 uppercase tracking-wider">
                        <Swords className="w-3.5 h-3.5 text-lycoris-500" />
                        Maldições ({ownedOffensive.reduce((s, r) => s + Number(inv[r.key] || 0), 0)})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {ownedOffensive.map(renderBagCard)}
                      </div>
                    </div>
                  )}

                  {/* Grupo 2: Defesas */}
                  {ownedDefensive.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5 uppercase tracking-wider">
                        <Shield className="w-3.5 h-3.5 text-sky-400" />
                        Defesas ({ownedDefensive.reduce((s, r) => s + Number(inv[r.key] || 0), 0)})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {ownedDefensive.map(renderBagCard)}
                      </div>
                    </div>
                  )}

                  {/* Grupo 3: Buffs */}
                  {ownedBuffs.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5 uppercase tracking-wider">
                        <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
                        Buffs ({ownedBuffs.reduce((s, r) => s + Number(inv[r.key] || 0), 0)})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {ownedBuffs.map(renderBagCard)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}

          {/* Maldições lançadas por mim que ainda estão pairando */}
          {grimoire.outgoingCurses && grimoire.outgoingCurses.length > 0 && (
            <div className="rounded-2xl bg-rose-950/30 border border-rose-500/30 p-3.5 space-y-2">
              <p className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                <LycorisFlameIcon className="w-4 h-4" />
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
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded overflow-hidden shrink-0">
                          <GrimoireRelicIcon
                            relicKey={c.relic_key}
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <span className="truncate">
                          <strong>{meta?.name}</strong> pairando sobre{' '}
                          <strong className="text-gothic-gold">{c.target_nick}</strong>
                          {c.is_anonymous && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-500/50 text-purple-200 text-[9px] font-bold">
                              Anônimo
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="font-mono text-rose-300 shrink-0">
                        cai em {formatGrimoireCountdown(c.expires_at, nowMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 4: AMIGOS SOB ATAQUE (TEMPO REAL) */}
      {activeTab === 'under_attack' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-rose-100 flex items-center gap-1.5">
              <HeartHandshake className="w-4 h-4 text-emerald-400 shrink-0" />
              Aliados sob ataque agora ({activeBoard.length})
              <span className="text-[11px] font-normal text-zinc-400 hidden sm:inline">
                — Use sua Barreira de Pétalas para purificar a maldição de um amigo!
              </span>
            </p>
            <span className="px-2 py-0.5 rounded-full bg-rose-600/25 border border-rose-400/45 text-[10px] font-bold text-rose-200 uppercase tracking-wider">
              Tempo Real
            </span>
          </div>

          {activeBoard.length === 0 ? (
            <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center space-y-1">
              <p className="text-sm font-bold text-white">Tudo calmo no jardim!</p>
              <p className="text-xs text-zinc-400">
                Ninguém está sob ataque no momento. Quando algum participante receber uma maldição
                pairando, ela aparecerá aqui ao vivo.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {activeBoard.map((c) => {
                const meta = isValidRelicKey(c.relic_key) ? GRIMOIRE_RELIC_MAP[c.relic_key] : null;
                const isMeTarget = Boolean(mySupporterId && c.target_supporter_id === mySupporterId);
                const saveBusy = busyKey === `save:${c.id}`;
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl bg-black/55 border border-rose-500/40 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-11 h-11 rounded-xl bg-rose-950/70 border border-rose-500/45 overflow-hidden shrink-0">
                        <GrimoireRelicIcon
                          relicKey={c.is_anonymous ? 'shadow_veil' : c.relic_key}
                          className="w-full h-full object-cover"
                        />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white break-words">{c.target_nick}</span>
                          <span className="text-[11px] text-zinc-400">
                            por{' '}
                            <strong className={c.is_anonymous ? 'text-purple-300' : 'text-rose-300'}>
                              {c.is_anonymous ? 'Sombra Anônima' : c.attacker_nick}
                            </strong>
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-amber-300 flex items-center gap-1.5 flex-wrap">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{meta?.name || c.relic_key}</span>
                          <span className="opacity-60">•</span>
                          <span>cai em {formatCountdown(c.expires_at, nowMs)}</span>
                        </p>
                      </div>
                    </div>

                    {isMeTarget ? (
                      <span className="w-full sm:w-auto text-center px-3 py-1.5 rounded-xl bg-rose-950/90 border border-rose-400/50 text-rose-200 text-[11px] font-bold shrink-0">
                        Responda no topo!
                      </span>
                    ) : barrierRule?.enabled && actionsLimitReached ? (
                      <button
                        type="button"
                        disabled
                        title="Limite diário de ações atingido (renova à 00h BRT)."
                        className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200/80 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-not-allowed"
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>Limite diário (00h)</span>
                      </button>
                    ) : barrierRule?.enabled ? (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleSaveAlly(c)}
                        className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow shrink-0 transition-colors"
                      >
                        <SalvadorCarmesimIcon className="w-5 h-5" />
                        <span>
                          {saveBusy
                            ? 'Salvando...'
                            : barrierOwned > 0
                            ? `Salvar (Mochila: ${barrierOwned})`
                            : activeDiscountPct > 0
                            ? `Salvar (${barrierDiscountedCost} ${currencyName} • -${activeDiscountPct}%)`
                            : `Salvar (${barrierRule.cost} ${currencyName})`}
                        </span>
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 4: CRÔNICAS (PESSOAIS & JARDIM EM TEMPO REAL) */}
      {activeTab === 'chronicles' && (
        <div className="space-y-3">
          {/* Seletor de escopo: Minhas Crônicas vs Jardim */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 bg-black/60 p-1 rounded-xl border border-zinc-800">
              <button
                type="button"
                onClick={() => handleSelectChroniclesScope('personal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                  chroniclesScope === 'personal'
                    ? 'bg-lycoris-600 text-white shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                Minhas Crônicas{isLinked ? ` (${liveMyEvents.length})` : ''}
                {unreadTargetedCount > 0 && chroniclesScope !== 'personal' && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none animate-pulse">
                    {unreadTargetedCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleSelectChroniclesScope('garden')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                  chroniclesScope === 'garden'
                    ? 'bg-zinc-800 text-white shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-gothic-gold" />
                Jardim ({liveEvents.length})
              </button>
            </div>

            {chroniclesScope === 'personal' && isLinked && liveMyEvents.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {(
                  [
                    { key: 'all', label: `Tudo (${liveMyEvents.length})` },
                    { key: 'targeted', label: `Contra mim (${personalStats.targeted})` },
                    {
                      key: 'mine',
                      label: `Meus atos (${liveMyEvents.length - personalStats.targeted})`,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPersonalFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                      personalFilter === opt.key
                        ? 'bg-lycoris-950/85 border-lycoris-500/70 text-white'
                        : 'bg-zinc-950/80 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SUB-ABA: MINHAS CRÔNICAS */}
          {chroniclesScope === 'personal' && (
            <>
              {!isAuthenticated || !isLinked ? (
                <div className="rounded-2xl bg-black/55 border border-lycoris-500/35 p-6 text-center space-y-3">
                  <p className="text-xs text-zinc-300">
                    Entre na sua conta e vincule sua carteira para ver o histórico exclusivo de
                    tudo o que aconteceu com você no Grimório (quem te atacou, revides, defesas e
                    buffs).
                  </p>
                  <button
                    type="button"
                    onClick={onOpenWalletModal}
                    className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <User className="w-3.5 h-3.5" />
                    Entrar / Vincular Carteira
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Mini-placar pessoal */}
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center">
                    <div className="min-w-0 overflow-hidden flex flex-col items-center justify-between gap-1 rounded-xl bg-rose-950/35 border border-rose-500/35 px-1.5 sm:px-2.5 py-2">
                      <p className="text-[10px] leading-tight text-center text-rose-300/90 font-semibold inline-flex items-center justify-center gap-1 whitespace-normal break-words">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>Contra você</span>
                      </p>
                      <p className="text-base font-black font-mono text-white">
                        {personalStats.targeted}
                      </p>
                    </div>
                    <div className="min-w-0 overflow-hidden flex flex-col items-center justify-between gap-1 rounded-xl bg-amber-950/30 border border-amber-500/30 px-1.5 sm:px-2.5 py-2">
                      <p className="text-[10px] leading-tight text-center text-amber-200/90 font-semibold inline-flex items-center justify-center gap-1 whitespace-normal break-words">
                        <GrimoireSwordsIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Lançados</span>
                      </p>
                      <p className="text-base font-black font-mono text-white">
                        {personalStats.attacks}
                      </p>
                    </div>
                    <div className="min-w-0 overflow-hidden flex flex-col items-center justify-between gap-1 rounded-xl bg-sky-950/30 border border-sky-500/30 px-1.5 sm:px-2.5 py-2">
                      <p className="text-[10px] leading-tight text-center text-sky-200/90 font-semibold inline-flex items-center justify-center gap-1 whitespace-normal break-words">
                        <GrimoireShieldIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Defesas / Revides</span>
                      </p>
                      <p className="text-base font-black font-mono text-white">
                        {personalStats.defenses}
                      </p>
                    </div>
                  </div>

                  {filteredPersonalEvents.length === 0 ? (
                    <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center text-xs text-zinc-400">
                      {personalFilter === 'targeted'
                        ? 'Ninguém ousou te atacar ainda... sua carteira está em paz!'
                        : liveMyEvents.length === 0
                        ? 'Sua crônica pessoal ainda está vazia. Lance uma maldição ou equipe uma defesa para começar!'
                        : 'Nenhum registro encontrado neste filtro.'}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {filteredPersonalEvents.slice(0, personalVisibleCount).map((ev) => {
                        const pMeta = classifyPersonalEvent(ev, normMyNick);
                        const evTs = Date.parse(ev.created_at);
                        const isNewThisVisit =
                          pMeta.role === 'targeted' &&
                          visitHighlightMs !== null &&
                          Number.isFinite(evTs) &&
                          evTs > visitHighlightMs;
                        const ptsBadge = extractChroniclePointsBadge(ev, currencyName);
                        const showActorChip = Boolean(ev.actor_nick?.trim());
                        const showTargetChip =
                          Boolean(ev.target_nick?.trim()) &&
                          ev.event_type !== 'encounter' &&
                          normalizeNick(ev.target_nick) !== normalizeNick(ev.actor_nick);
                        const hlNames = [
                          ev.actor_nick,
                          ev.event_type !== 'encounter' ? ev.target_nick : null,
                        ];

                        return (
                          <div
                            key={ev.id}
                            style={{
                              borderColor:
                                pMeta.role === 'targeted'
                                  ? 'rgba(244, 63, 94, 0.55)'
                                  : `${ev.accent_color || '#E11D48'}45`,
                            }}
                            className={`rounded-2xl border p-3 flex items-start gap-2.5 ${
                              pMeta.role === 'targeted'
                                ? 'bg-gradient-to-br from-rose-950/45 via-black/70 to-black/65'
                                : 'bg-black/55'
                            }`}
                          >
                            <span className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                              {ev.event_type === 'encounter' ? (
                                <GrimoireEntityPortrait
                                  entityKey={ev.relic_key}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <GrimoireRelicIcon
                                  relicKey={ev.relic_key}
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${pMeta.badgeClass}`}
                                >
                                  {pMeta.badge}
                                </span>
                                {isNewThisVisit && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black uppercase tracking-wider">
                                    NOVO
                                  </span>
                                )}
                                {ptsBadge && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-black ${
                                      ptsBadge.positive
                                        ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-300'
                                        : 'bg-rose-950/90 border-rose-400/60 text-rose-300'
                                    }`}
                                  >
                                    {ptsBadge.label}
                                  </span>
                                )}
                              </div>
                              {(showActorChip || showTargetChip) && (
                                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                                  {showActorChip && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-950/75 border border-gothic-gold/50 text-gothic-gold font-extrabold max-w-[180px] truncate">
                                      {ev.actor_nick}
                                    </span>
                                  )}
                                  {showTargetChip && (
                                    <>
                                      <span className="text-zinc-500 font-bold">→</span>
                                      <span className="px-2 py-0.5 rounded-md bg-rose-950/70 border border-rose-500/45 text-rose-200 font-extrabold max-w-[180px] truncate">
                                        {ev.target_nick}
                                      </span>
                                    </>
                                  )}
                                </div>
                              )}
                              <p className="text-xs font-bold text-white leading-snug">
                                {renderHighlightedChronicleText(ev.headline, hlNames)}
                              </p>
                              {ev.detail && (
                                <p className="text-[11px] text-zinc-300 leading-snug">
                                  {renderHighlightedChronicleText(ev.detail, hlNames)}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                <p className="text-[10px] font-mono text-zinc-500">
                                  {new Date(ev.created_at).toLocaleString('pt-BR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </p>
                                {pMeta.canCounterattack &&
                                  pMeta.rivalNick &&
                                  curseRelics.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleQuickCounterattack(pMeta.rivalNick!)}
                                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-lycoris-600 to-rose-700 hover:brightness-110 text-white text-[10px] font-extrabold inline-flex items-center gap-1 shadow transition-all"
                                    >
                                      <Swords className="w-3 h-3 text-white" />
                                      Contra-atacar {pMeta.rivalNick}
                                    </button>
                                  )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      </div>
                      {(filteredPersonalEvents.length > personalVisibleCount ||
                        personalVisibleCount > 5) && (
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          {filteredPersonalEvents.length > personalVisibleCount && (
                            <button
                              type="button"
                              onClick={() => setPersonalVisibleCount((c) => c + 5)}
                              className="px-4 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-lycoris-500/40 text-xs font-bold text-white transition-colors"
                            >
                              Ver mais (+5) — {filteredPersonalEvents.length - personalVisibleCount} restante
                              {filteredPersonalEvents.length - personalVisibleCount === 1 ? '' : 's'}
                            </button>
                          )}
                          {personalVisibleCount > 5 && (
                            <button
                              type="button"
                              onClick={() => setPersonalVisibleCount(5)}
                              className="px-3.5 py-1.5 rounded-full bg-black/60 hover:bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-300 transition-colors"
                            >
                              Mostrar menos
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* SUB-ABA: CRÔNICAS DO JARDIM (GLOBAL) */}
          {chroniclesScope === 'garden' && (
            <>
              {liveEvents.length === 0 ? (
                <div className="rounded-2xl bg-black/50 border border-zinc-800 p-6 text-center text-xs text-zinc-400">
                  O jardim está silencioso... Seja o primeiro a ativar uma relíquia ou lançar uma
                  maldição!
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {liveEvents.slice(0, gardenVisibleCount).map((ev) => {
                      const involvesMe =
                        Boolean(normMyNick) &&
                        (normalizeNick(ev.actor_nick) === normMyNick ||
                          normalizeNick(ev.target_nick) === normMyNick);
                      const ptsBadge = extractChroniclePointsBadge(ev, currencyName);
                      const showActorChip = Boolean(ev.actor_nick?.trim());
                      const showTargetChip =
                        Boolean(ev.target_nick?.trim()) &&
                        ev.event_type !== 'encounter' &&
                        normalizeNick(ev.target_nick) !== normalizeNick(ev.actor_nick);
                      const hlNames = [
                        ev.actor_nick,
                        ev.event_type !== 'encounter' ? ev.target_nick : null,
                      ];

                      return (
                        <div
                          key={ev.id}
                          style={{ borderColor: `${ev.accent_color || '#E11D48'}45` }}
                          className={`rounded-2xl border p-3 flex items-start gap-2.5 ${
                            involvesMe ? 'bg-lycoris-950/30' : 'bg-black/55'
                          }`}
                        >
                          <span className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                            {ev.event_type === 'encounter' ? (
                              <GrimoireEntityPortrait
                                entityKey={ev.relic_key}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <GrimoireRelicIcon
                                relicKey={ev.relic_key}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1 min-w-0">
                                {showActorChip && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-950/75 border border-gothic-gold/50 text-gothic-gold text-[11px] font-extrabold max-w-[160px] truncate">
                                    {ev.actor_nick}
                                  </span>
                                )}
                                {showTargetChip && (
                                  <>
                                    <span className="text-zinc-500 text-[11px] font-bold">→</span>
                                    <span className="px-2 py-0.5 rounded-md bg-rose-950/70 border border-rose-500/45 text-rose-200 text-[11px] font-extrabold max-w-[160px] truncate">
                                      {ev.target_nick}
                                    </span>
                                  </>
                                )}
                                {involvesMe && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-lycoris-600/30 border border-lycoris-500/50 text-lycoris-200 text-[9px] font-bold shrink-0">
                                    Você
                                  </span>
                                )}
                              </div>
                              {ptsBadge && (
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-black shrink-0 ${
                                    ptsBadge.positive
                                      ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-300'
                                      : 'bg-rose-950/90 border-rose-400/60 text-rose-300'
                                  }`}
                                >
                                  {ptsBadge.label}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-white leading-snug">
                              {renderHighlightedChronicleText(ev.headline, hlNames)}
                            </p>
                            {ev.detail && (
                              <p className="text-[11px] text-zinc-300 leading-snug">
                                {renderHighlightedChronicleText(ev.detail, hlNames)}
                              </p>
                            )}
                            <p className="text-[10px] font-mono text-zinc-500">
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
                  {(liveEvents.length > gardenVisibleCount || gardenVisibleCount > 5) && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {liveEvents.length > gardenVisibleCount && (
                        <button
                          type="button"
                          onClick={() => setGardenVisibleCount((c) => c + 5)}
                          className="px-4 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-lycoris-500/40 text-xs font-bold text-white transition-colors"
                        >
                          Ver mais (+5) — {liveEvents.length - gardenVisibleCount} restante
                          {liveEvents.length - gardenVisibleCount === 1 ? '' : 's'}
                        </button>
                      )}
                      {gardenVisibleCount > 5 && (
                        <button
                          type="button"
                          onClick={() => setGardenVisibleCount(5)}
                          className="px-3.5 py-1.5 rounded-full bg-black/60 hover:bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-300 transition-colors"
                        >
                          Mostrar menos
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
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
                  <span className="w-10 h-10 rounded-xl overflow-hidden border border-rose-500/50 shrink-0">
                    <GrimoireRelicIcon
                      relicKey={castingRelic}
                      className="w-full h-full object-cover"
                    />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-serif text-base font-bold text-white truncate">
                      {GRIMOIRE_RELIC_MAP[castingRelic].instantCurse ? 'Usar ' : 'Lançar '}
                      {GRIMOIRE_RELIC_MAP[castingRelic].name}
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      {Number(inv[castingRelic] || 0) > 0
                        ? `Usará 1x da sua mochila (grátis)`
                        : activeDiscountPct > 0
                        ? `Custo: ${applyMerchantDiscount(
                            cfg.relics_settings[castingRelic].cost,
                            activeDiscountPct
                          )} ${currencyName} (-${activeDiscountPct}% OFF)`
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
                {/* Seletor rápido de qual maldição lançar (útil ao contra-atacar direto das Crônicas) */}
                {castingRelic !== 'crimson_metamorphosis' &&
                  curseRelics.filter((c) => c.key !== 'crimson_metamorphosis').length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {curseRelics
                        .filter((c) => c.key !== 'crimson_metamorphosis')
                        .map((c) => {
                          const active = castingRelic === c.key;
                          const cOwned = Number(inv[c.key] || 0);
                          const cRule = cfg.relics_settings[c.key];
                          const cFinal = applyMerchantDiscount(cRule.cost, activeDiscountPct);
                          return (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => setCastingRelic(c.key)}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 transition-all ${
                                active
                                  ? 'bg-rose-950/85 border-rose-400 text-white shadow'
                                  : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-600'
                              }`}
                            >
                              <span className="w-4 h-4 rounded overflow-hidden shrink-0">
                                <GrimoireRelicIcon
                                  relicKey={c.key}
                                  className="w-full h-full object-cover"
                                />
                              </span>
                              <span>{c.name.split(' ')[0]}</span>
                              <span className="text-[10px] font-mono text-gothic-gold">
                                {cOwned > 0 ? `(${cOwned}x)` : `${cFinal}`}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  )}

                {cloakActive && castingRelic !== 'crimson_metamorphosis' && (
                  <div className="text-xs text-violet-100 bg-violet-950/70 border border-violet-400/60 rounded-xl p-2.5 font-semibold flex items-start gap-2">
                    <GrimoireRelicIcon
                      relicKey="crimson_cloak"
                      className="w-4 h-4 rounded-sm object-cover shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>Atenção — Manto da Invisibilidade ativo!</strong> Se você lançar este
                      ataque, seu Manto será <strong>dissipado imediatamente</strong> e seu
                      saldo/alvo voltarão a ficar visíveis.
                    </span>
                  </div>
                )}

                {state?.shadow_veil_armed && castingRelic !== 'crimson_metamorphosis' && (
                  <div className="text-xs text-purple-200 bg-purple-950/60 border border-purple-400/50 rounded-xl p-2.5 font-semibold flex items-start gap-2">
                    <GrimoireRelicIcon
                      relicKey="shadow_veil"
                      className="w-4 h-4 rounded-sm object-cover shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>Véu das Sombras ativo!</strong> Este ataque sairá como{' '}
                      <span className="text-white">Sombra Anônima</span>. (Atenção: se o alvo
                      refletir com Espelho de Lycoris, o Véu é rasgado!)
                    </span>
                  </div>
                )}

                {state?.disguised_as_nick && castingRelic !== 'crimson_metamorphosis' && (
                  <div className="text-xs text-rose-100 bg-rose-950/65 border border-rose-400/55 rounded-xl p-2.5 font-semibold flex items-start gap-2">
                    <GrimoireRelicIcon
                      relicKey="crimson_metamorphosis"
                      className="w-4 h-4 rounded-sm object-cover shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>Metamorfose armada como {state.disguised_as_nick}!</strong>{' '}
                      {castingRelic === 'crimson_lens'
                        ? 'A Lupa Carmesim é secreta e NÃO consome seu disfarce.'
                        : `Seu ataque será atribuído a ${state.disguised_as_nick} (se o alvo usar Espelho de Lycoris, a fraude é revelada e volta em você!).`}
                    </span>
                  </div>
                )}

                {castingRelic === 'crimson_metamorphosis' ? (
                  <p className="text-xs text-rose-100 bg-rose-950/55 border border-rose-400/50 rounded-xl p-3 flex items-start gap-2">
                    <GrimoireRelicIcon
                      relicKey="crimson_metamorphosis"
                      className="w-4 h-4 rounded-sm object-cover shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>Disfarce Estratégico — Metamorfose Carmesim!</strong> Escolha um
                      jogador para assumir a identidade dele. Seu próximo ataque ofensivo (Maldição,
                      Mãos Leves ou Anulador) será atribuído a ele — a Lupa Carmesim não gasta o
                      disfarce. <strong>Não consome ação diária</strong>, mas se o alvo usar o{' '}
                      <strong>Espelho de Lycoris</strong>, o disfarce se estilhaça e o golpe volta
                      em você!
                    </span>
                  </p>
                ) : castingRelic === 'crimson_lens' ? (
                  <p className="text-xs text-rose-100 bg-rose-950/55 border border-rose-400/50 rounded-xl p-3 flex items-start gap-2">
                    <GrimoireRelicIcon
                      relicKey="crimson_lens"
                      className="w-4 h-4 rounded-sm object-cover shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>Inspeção 100% Secreta — Lupa Carmesim!</strong> Atravessa Barreira e
                      Espelho sem acioná-los nem avisar o alvo. Revela defesas ativas (com
                      cronômetro), itens exatos na mochila, cooldown de ataque e buffs!
                    </span>
                  </p>
                ) : castingRelic === 'blood_nullifier' ? (
                  <p className="text-xs text-rose-100 bg-rose-950/55 border border-rose-500/50 rounded-xl p-3 flex items-start gap-2">
                    <GrimoireRelicIcon
                      relicKey="blood_nullifier"
                      className="w-4 h-4 rounded-sm object-cover shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>Uso Instantâneo — Anulador Sanguinário!</strong> Estilhaça na hora{' '}
                      <strong>Barreira de Pétalas</strong> e <strong>Espelho de Lycoris</strong>{' '}
                      ativos do alvo (ignorando inclusive o reflexo do Espelho!) sem ativar cooldown
                      de alvo. Se o alvo não tiver defesas ativas, o lançamento é cancelado sem
                      gastar pontos!
                    </span>
                  </p>
                ) : GRIMOIRE_RELIC_MAP[castingRelic].instantCurse ? (
                  <p className="text-xs text-amber-100 bg-amber-950/45 border border-amber-500/40 rounded-xl p-3 flex items-start gap-2">
                    <Zap className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <span>
                      <strong>Uso Instantâneo!</strong> Rouba 1 item aleatório (relíquia ou Selo do
                      Mercador) da mochila do alvo na hora. Se o alvo estiver com{' '}
                      <strong>Barreira</strong> ou <strong>Espelho</strong>, a defesa age
                      imediatamente — e se a mochila dele estiver vazia, você perde o uso/pontos!
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-zinc-300 bg-rose-950/40 border border-rose-500/30 rounded-xl p-3 flex items-start gap-2">
                    <Hourglass className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <span>
                      A maldição ficará <strong>pairando por {cfg.defense_window_hours}h</strong>{' '}
                      sobre o alvo{' '}
                      {state?.disguised_as_nick
                        ? `(disfarçado de ${state.disguised_as_nick}!).`
                        : state?.shadow_veil_armed
                        ? '(oculto pelo Véu das Sombras!).'
                        : '(seu nick ficará visível!).'}{' '}
                      Se o rival tiver um <strong>Espelho de Lycoris</strong>, o golpe volta em
                      você!
                    </span>
                  </p>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={targetSearch}
                    onChange={(e) => setTargetSearch(e.target.value)}
                    placeholder={
                      castingRelic === 'crimson_metamorphosis'
                        ? 'Buscar jogador para imitar...'
                        : 'Buscar nick do rival...'
                    }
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
                      const blockedByDisguise =
                        castingRelic !== 'crimson_metamorphosis' &&
                        castingRelic !== 'crimson_lens' &&
                        Boolean(state?.disguised_as_supporter_id) &&
                        state?.disguised_as_supporter_id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={blockedByDisguise}
                          onClick={() => setSelectedTargetId(t.id)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            blockedByDisguise
                              ? 'bg-zinc-950/60 border-zinc-800/60 text-zinc-600 cursor-not-allowed'
                              : active
                              ? 'bg-rose-950/75 border-rose-400 text-white'
                              : 'bg-zinc-950/90 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <span className="text-xs font-bold truncate inline-flex items-center gap-1.5">
                            <span>{t.display_nick}</span>
                            {blockedByDisguise && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-500/40 text-[9px] text-rose-300 font-bold shrink-0">
                                Disfarce ativo
                              </span>
                            )}
                          </span>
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
                    {castingRelic === 'crimson_lens' ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <Swords className="w-4 h-4" />
                    )}
                    {busyKey
                      ? 'Executando...'
                      : castingRelic === 'crimson_metamorphosis'
                      ? 'Confirmar Disfarce!'
                      : castingRelic === 'crimson_lens'
                      ? 'Confirmar Inspeção!'
                      : castingRelic === 'blood_nullifier'
                      ? 'Confirmar Anulação!'
                      : GRIMOIRE_RELIC_MAP[castingRelic].instantCurse
                      ? 'Confirmar Furto!'
                      : 'Confirmar Maldição!'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL DINÂMICO DO BOBO DA CORTE CARMESIM (CORINGA) */}
      {jesterPickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl bg-[#0d0a10] border border-gothic-gold/60 shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl overflow-hidden border border-gothic-gold/55 shrink-0">
                    <GrimoireRelicIcon
                      relicKey="crimson_jester"
                      className="w-full h-full object-cover"
                    />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-serif text-base font-bold text-white truncate">
                      Bobo da Corte Carmesim
                    </h3>
                    <p className="text-[11px] text-amber-200">
                      Escolha qualquer habilidade ativa para transformar (+1 na sua mochila)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setJesterPickerOpen(false)}
                  className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
                {(
                  [
                    { key: 'curse', label: 'Maldições', cls: 'text-rose-300', border: 'border-rose-500/35 hover:border-rose-400' },
                    { key: 'defense', label: 'Defesas', cls: 'text-sky-300', border: 'border-sky-500/35 hover:border-sky-400' },
                    { key: 'buff', label: 'Buffs', cls: 'text-amber-300', border: 'border-gothic-gold/35 hover:border-gothic-gold' },
                  ] as const
                ).map((group) => {
                  const items = jesterTargetRelics.filter((r) => r.category === group.key);
                  if (items.length === 0) return null;
                  return (
                    <div key={group.key} className="space-y-2">
                      <p className={`text-[11px] font-extrabold uppercase tracking-wider ${group.cls}`}>
                        {group.label}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {items.map((r) => {
                          const rCopy = formatGrimoireRelicCopy(
                            r.key,
                            cfg.relics_settings[r.key]?.power,
                            currencyName,
                            copyOpts
                          );
                          return (
                            <button
                              key={r.key}
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => handleConfirmJester(r.key)}
                              className={`p-2.5 rounded-2xl bg-black/60 border text-left flex items-center gap-2.5 transition-all disabled:opacity-40 ${group.border}`}
                            >
                              <span className="w-9 h-9 rounded-lg overflow-hidden border border-zinc-700 shrink-0">
                                <GrimoireRelicIcon
                                  relicKey={r.key}
                                  className="w-full h-full object-cover"
                                />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">{rCopy.name}</p>
                                <p className="text-[10px] text-zinc-400 truncate">{rCopy.tagline}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Dossiê Tático Carmesim (Lupa Carmesim — 100% secreto) */}
      {reconModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[170] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setReconModal(null)}
          >
            <div
              className="w-full max-w-lg max-h-[88vh] rounded-3xl bg-zinc-950 border border-rose-500/55 shadow-[0_0_55px_-12px_rgba(225,29,72,0.65)] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 sm:p-5 border-b border-zinc-800/90 bg-gradient-to-r from-rose-950/60 via-zinc-950 to-amber-950/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-2xl overflow-hidden border border-rose-400/60 shrink-0">
                    <GrimoireRelicIcon relicKey="crimson_lens" className="w-full h-full object-cover" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-widest text-rose-300 flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      Dossiê Tático Privado
                    </p>
                    <h3 className="font-serif text-base sm:text-lg font-bold text-white truncate">
                      {reconModal.target_nick}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReconModal(null)}
                  aria-label="Fechar dossiê"
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
                {/* Status de Vulnerabilidade / Cooldown */}
                <div className="rounded-2xl bg-black/60 border border-zinc-800 p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                      Vulnerabilidade a Ataques
                    </p>
                    <p
                      className={`text-sm font-extrabold mt-0.5 ${
                        reconModal.can_be_attacked_now ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {reconModal.can_be_attacked_now ? 'Livre para ataque' : 'Protegido no momento'}
                    </p>
                  </div>
                  <div className="text-right">
                    {reconModal.target_cooldown_until &&
                    Date.parse(reconModal.target_cooldown_until) > nowMs ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-200 font-mono text-[11px] font-bold">
                        <Hourglass className="w-3.5 h-3.5 shrink-0" />
                        Descanso: {formatGrimoireCountdown(reconModal.target_cooldown_until, nowMs)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/75 border border-emerald-500/45 text-emerald-200 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Sem descanso
                      </span>
                    )}
                    <p className="text-[10px] font-mono text-zinc-400 mt-1">
                      Ações hoje: {reconModal.actions_used_today}/{reconModal.daily_action_limit}
                    </p>
                  </div>
                </div>

                {/* Defesas Ativas */}
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                    <GrimoireShieldIcon className="w-4 h-4 shrink-0" />
                    Defesas Ativas
                  </p>
                  {(() => {
                    const barrierOn = Boolean(
                      reconModal.defenses.barrier_until &&
                        Date.parse(reconModal.defenses.barrier_until) > nowMs
                    );
                    const mirrorOn = Boolean(
                      reconModal.defenses.mirror_armed &&
                        (!reconModal.defenses.mirror_until ||
                          Date.parse(reconModal.defenses.mirror_until) > nowMs)
                    );
                    const veilOn = Boolean(reconModal.defenses.shadow_veil_armed);
                    const metaOn = Boolean(reconModal.defenses.metamorphosis_armed);
                    if (!barrierOn && !mirrorOn && !veilOn && !metaOn) {
                      return (
                        <p className="rounded-xl bg-emerald-950/35 border border-emerald-500/35 px-3 py-2 text-emerald-200 font-semibold">
                          Nenhuma defesa ativa detectada! Alvo desprotegido.
                        </p>
                      );
                    }
                    return (
                      <div className="flex flex-wrap gap-2">
                        {barrierOn && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-950/75 border border-emerald-400/55 text-emerald-200 font-bold">
                            <GrimoireRelicIcon relicKey="petal_barrier" className="w-4 h-4 rounded object-cover" />
                            <span>
                              Barreira ·{' '}
                              <span className="font-mono">
                                {formatGrimoireCountdown(reconModal.defenses.barrier_until!, nowMs)}
                              </span>
                            </span>
                          </span>
                        )}
                        {mirrorOn && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-950/75 border border-sky-400/55 text-sky-200 font-bold">
                            <GrimoireRelicIcon relicKey="lycoris_mirror" className="w-4 h-4 rounded object-cover" />
                            <span>
                              Espelho{' '}
                              {reconModal.defenses.mirror_until ? (
                                <span className="font-mono">
                                  · {formatGrimoireCountdown(reconModal.defenses.mirror_until, nowMs)}
                                </span>
                              ) : (
                                'armado'
                              )}
                            </span>
                          </span>
                        )}
                        {veilOn && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-950/75 border border-indigo-400/55 text-indigo-200 font-bold">
                            <GrimoireRelicIcon relicKey="shadow_veil" className="w-4 h-4 rounded object-cover" />
                            Véu das Sombras armado
                          </span>
                        )}
                        {metaOn && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-950/75 border border-rose-400/55 text-rose-200 font-bold">
                            <GrimoireRelicIcon
                              relicKey="crimson_metamorphosis"
                              className="w-4 h-4 rounded object-cover"
                            />
                            Metamorfose armada
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Maldições Pairando sobre o Alvo */}
                {reconModal.pending_curses.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                      <GrimoireSwordsIcon className="w-4 h-4 shrink-0" />
                      Maldições já Pairando ({reconModal.pending_curses.length})
                    </p>
                    <div className="space-y-1.5">
                      {reconModal.pending_curses.map((pc) => (
                        <div
                          key={pc.id}
                          className="rounded-xl bg-rose-950/40 border border-rose-500/35 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="inline-flex items-center gap-2 font-semibold text-rose-100">
                            <GrimoireRelicIcon relicKey={pc.relic_key} className="w-5 h-5 rounded object-cover" />
                            {pc.name}
                          </span>
                          <span className="font-mono text-[11px] text-rose-300">
                            cai em {formatGrimoireCountdown(pc.expires_at, nowMs)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Buffs & Debuffs Ativos */}
                {(reconModal.buffs.elixir_2x_active ||
                  (reconModal.buffs.pix_boost_until &&
                    Date.parse(reconModal.buffs.pix_boost_until) > nowMs) ||
                  reconModal.buffs.fog_active ||
                  reconModal.buffs.blood_seal_active ||
                  reconModal.buffs.active_discount_percent > 0) && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-gothic-gold flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      Efeitos &amp; Buffs Ativos
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {reconModal.buffs.elixir_2x_active && (
                        <span className="px-2 py-1 rounded-lg bg-amber-950/65 border border-gothic-gold/45 text-gothic-gold text-[11px] font-bold">
                          Elixir 2x ativo
                        </span>
                      )}
                      {reconModal.buffs.pix_boost_until &&
                        Date.parse(reconModal.buffs.pix_boost_until) > nowMs && (
                          <span className="px-2 py-1 rounded-lg bg-rose-950/65 border border-rose-400/50 text-rose-200 text-[11px] font-bold font-mono">
                            PIX {reconModal.buffs.pix_boost_multiplier}x ·{' '}
                            {formatGrimoireCountdown(reconModal.buffs.pix_boost_until, nowMs)}
                          </span>
                        )}
                      {reconModal.buffs.fog_active && (
                        <span className="px-2 py-1 rounded-lg bg-purple-950/65 border border-purple-400/50 text-purple-200 text-[11px] font-bold">
                          Névoa (-50% check-in)
                        </span>
                      )}
                      {reconModal.buffs.blood_seal_active && (
                        <span className="px-2 py-1 rounded-lg bg-red-950/75 border border-red-500/55 text-red-200 text-[11px] font-bold">
                          Selo de Sangue ativo
                        </span>
                      )}
                      {reconModal.buffs.active_discount_percent > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-emerald-950/65 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold">
                          Cupom -{reconModal.buffs.active_discount_percent}% OFF
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Itens na Mochila */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
                      <Backpack className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
                      Mochila do Alvo ({reconModal.total_bag_items}{' '}
                      {reconModal.total_bag_items === 1 ? 'item' : 'itens'})
                    </p>
                    {reconModal.discount_tickets_count > 0 && (
                      <span className="text-[10px] font-bold text-gothic-gold">
                        +{reconModal.discount_tickets_count} cupom(ns) Mercador
                      </span>
                    )}
                  </div>
                  {reconModal.inventory.length === 0 ? (
                    <p className="rounded-xl bg-zinc-900/70 border border-zinc-800 px-3 py-2.5 text-zinc-400 text-center italic">
                      Mochila vazia (não vale usar Mãos Leves agora).
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {reconModal.inventory.map((it) => (
                        <div
                          key={it.relic_key}
                          className="rounded-xl bg-black/65 border border-zinc-800 px-2.5 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <GrimoireRelicIcon
                              relicKey={it.relic_key}
                              className="w-6 h-6 rounded-md object-cover shrink-0"
                            />
                            <span className="truncate font-semibold text-zinc-100 text-[11px]">
                              {it.name}
                            </span>
                          </div>
                          <span className="font-mono font-black text-gothic-gold shrink-0">
                            {it.quantity}x
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <p className="text-[10px] text-zinc-500 text-center pt-1">
                  Salvo em segredo apenas nas suas &ldquo;Minhas Crônicas&rdquo;. O alvo não foi notificado.
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}

      {!onTriggerSpellFx && (
        <GrimoireSpellFxOverlay fx={localSpellFx} onDone={() => setLocalSpellFx(null)} />
      )}
    </section>
  );
}
