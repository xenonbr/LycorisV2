"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  BookOpen,
  Calendar,
  Clock,
  Eye,
  EyeOff,
  Ghost,
  Hourglass,
  Layers,
  Link2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ScrollText,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { SupporterPointsRecord } from '@/lib/types';
import {
  GRIMOIRE_RELIC_CATALOG,
  GRIMOIRE_RELIC_MAP,
  GrimoireConfig,
  GrimoireCurseRecord,
  GrimoireEventRecord,
  GrimoireRelicKey,
  formatGrimoireCountdown,
  formatGrimoireRelicCopy,
  isValidRelicKey,
  normalizeGrimoireConfig,
  stripEmojis,
} from '@/lib/grimoire';
import {
  GrimoireActionIcon,
  GrimoireBookIcon,
  GrimoireDiceIcon,
  GrimoireEntityPortrait,
  GrimoireRelicIcon,
  GrimoireShieldIcon,
  GrimoireSwordsIcon,
  LycorisGiftIcon,
} from '@/components/GrimoireIcons';
import { GRIMOIRE_ENCOUNTER_CATALOG, scaleEncounterPoints } from '@/lib/grimoireEvents';
import GrimoireLootboxOverlay, { type LootboxDropPayload } from '@/components/GrimoireLootboxOverlay';
import GrimoireTcgAdminTab from './GrimoireTcgAdminTab';
import { api } from './adminApi';

interface AdminGrimoireEventRecord extends GrimoireEventRecord {
  real_actor_nick?: string | null;
  disguised_as_nick?: string | null;
  is_secret?: boolean;
}

export type GrimoireAdminSubTab = 'rules' | 'relics' | 'gift' | 'chronicles' | 'backpacks' | 'tcg';
type RelicCategoryFilter = 'all' | 'curse' | 'defense' | 'buff';
type ChronicleTypeFilter = 'all' | 'attacks' | 'defenses' | 'buffs' | 'drops' | 'encounters' | 'secrets';

interface AdminBackpackEntry {
  supporter_id: string;
  display_nick: string;
  balance: number;
  inventory: Record<string, number>;
  discountTickets: {
    id: string;
    discount_percent: number;
    source: string;
    created_at: string;
  }[];
  state: {
    barrier_until: string | null;
    mirror_armed: boolean;
    mirror_until: string | null;
    cloak_until?: string | null;
    elixir_2x_active: boolean;
    fog_active: boolean;
    blood_seal_active: boolean;
    pix_boost_until: string | null;
    pix_boost_multiplier: number;
    shadow_veil_armed: boolean;
    disguised_as_nick?: string | null;
    active_discount_percent: number;
  } | null;
  actionsUsedToday?: number;
  totalItems: number;
}

function normalizeSupporterQuery(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function filterAndRankSupporters(
  supporters: SupporterPointsRecord[],
  rawQuery: string,
  onlyLinked = false
): SupporterPointsRecord[] {
  const q = normalizeSupporterQuery(rawQuery).replace(/^@/, '');
  const pool = onlyLinked
    ? supporters.filter((s) => s.wallet_link_status === 'linked')
    : supporters;
  if (!q) return pool;

  const ranked: Array<{ s: SupporterPointsRecord; score: number }> = [];
  for (const s of pool) {
    const nickNorm = normalizeSupporterQuery(s.display_nick || '');
    const userNorm = normalizeSupporterQuery(s.wallet_link_username || '').replace(/^@/, '');
    if (nickNorm.startsWith(q)) {
      ranked.push({ s, score: 0 });
    } else if (userNorm && userNorm.startsWith(q)) {
      ranked.push({ s, score: 1 });
    } else if (nickNorm.includes(q)) {
      ranked.push({ s, score: 2 });
    } else if (userNorm && userNorm.includes(q)) {
      ranked.push({ s, score: 3 });
    }
  }
  ranked.sort((a, b) => a.score - b.score || Number(b.s.balance || 0) - Number(a.s.balance || 0));
  return ranked.map((r) => r.s);
}

function formatChronicleTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

interface SearchableSupporterSelectProps {
  supporters: SupporterPointsRecord[];
  value: string;
  onChange: (nextId: string) => void;
  currencyName: string;
  placeholder?: string;
  className?: string;
  allowAllLabel?: string;
}

function SearchableSupporterSelect({
  supporters,
  value,
  onChange,
  currencyName,
  placeholder = 'Buscar por nick ou @usuario...',
  className = '',
  allowAllLabel,
}: SearchableSupporterSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(
    () => supporters.find((s) => s.id === value) || null,
    [supporters, value]
  );

  const filtered = useMemo(
    () => filterAndRankSupporters(supporters, query, false),
    [supporters, query]
  );

  const visibleList = useMemo(() => filtered.slice(0, 60), [filtered]);
  const optionCount = visibleList.length + (allowAllLabel ? 1 : 0);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const selectOption = (idx: number) => {
    if (allowAllLabel) {
      if (idx === 0) {
        onChange('');
        setQuery('');
        setOpen(false);
        return;
      }
      const item = visibleList[idx - 1];
      if (item) {
        onChange(item.id);
        setQuery('');
        setOpen(false);
      }
      return;
    }
    const item = visibleList[idx];
    if (item) {
      onChange(item.id);
      setQuery('');
      setOpen(false);
    }
  };

  const inputValue = open
    ? query
    : selected
    ? `${selected.display_nick} (${Number(selected.balance || 0).toLocaleString('pt-BR')} ${currencyName})`
    : allowAllLabel && !value
    ? allowAllLabel
    : query;

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          value={inputValue}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              (e.currentTarget as HTMLInputElement).blur();
              return;
            }
            if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              setOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIdx((prev) => (optionCount > 0 ? (prev + 1) % optionCount : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((prev) => (optionCount > 0 ? (prev - 1 + optionCount) % optionCount : 0));
            } else if (e.key === 'Enter' && open && optionCount > 0) {
              e.preventDefault();
              selectOption(Math.min(activeIdx, optionCount - 1));
            }
          }}
          placeholder={
            selected
              ? `${selected.display_nick} (${Number(selected.balance || 0).toLocaleString('pt-BR')} ${currencyName})`
              : allowAllLabel || placeholder
          }
          aria-label={placeholder}
          className="w-full pl-8 pr-8 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none truncate"
        />
        {(value || query) && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(true);
            }}
            aria-label="Limpar seleção"
            className="absolute right-2 p-0.5 rounded text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-60 overflow-y-auto rounded-xl bg-zinc-950 border border-zinc-700 shadow-2xl divide-y divide-zinc-800/80">
          {allowAllLabel && (
            <button
              type="button"
              onMouseEnter={() => setActiveIdx(0)}
              onClick={() => selectOption(0)}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                activeIdx === 0 || !value
                  ? 'bg-lycoris-950/60 text-white font-bold'
                  : 'text-zinc-200 hover:bg-zinc-900'
              }`}
            >
              <span>{allowAllLabel}</span>
              <span className="text-[10px] text-zinc-400 shrink-0">Geral</span>
            </button>
          )}
          {visibleList.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-zinc-500 text-center">
              Nenhum apoiador encontrado para &ldquo;{query}&rdquo;
            </div>
          ) : (
            visibleList.map((s, idx) => {
              const optionIdx = allowAllLabel ? idx + 1 : idx;
              const isSelected = s.id === value;
              const isHighlighted = optionIdx === activeIdx;
              const isLinked = s.wallet_link_status === 'linked';
              return (
                <button
                  key={s.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(optionIdx)}
                  onClick={() => selectOption(optionIdx)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-amber-950/55 text-gothic-gold font-bold'
                      : isHighlighted
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                    <span className="truncate">{s.display_nick}</span>
                    {isLinked && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold shrink-0">
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        {s.wallet_link_username ? `@${s.wallet_link_username.replace(/^@/, '')}` : 'Vinculada'}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                    {Number(s.balance || 0).toLocaleString('pt-BR')} {currencyName}
                  </span>
                </button>
              );
            })
          )}
          {filtered.length > 60 && (
            <div className="px-3 py-1.5 text-[10px] text-zinc-500 text-center">
              Mostrando 60 de {filtered.length} — refine o nome ou @usuario para filtrar mais
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface FreeNumberInputProps {
  value: number;
  min?: number;
  max?: number;
  fallback?: number;
  allowDecimal?: boolean;
  onChangeValue: (next: number) => void;
  className?: string;
  placeholder?: string;
}

function FreeNumberInput({
  value,
  min = 0,
  max,
  fallback,
  allowDecimal = false,
  onChangeValue,
  className,
  placeholder,
}: FreeNumberInputProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const cleaned = allowDecimal
      ? raw.replace(',', '.').replace(/[^0-9.]/g, '')
      : raw.replace(/\D+/g, '');
    if (cleaned === '' || cleaned === '.') {
      const fb = fallback !== undefined ? fallback : min;
      setDraft(String(fb));
      onChangeValue(fb);
      return;
    }
    let parsed = allowDecimal
      ? Math.round(Number(cleaned) * 100) / 100
      : Math.trunc(Number(cleaned));
    if (!Number.isFinite(parsed)) parsed = fallback !== undefined ? fallback : min;
    if (parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;
    setDraft(String(parsed));
    onChangeValue(parsed);
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={draft}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const nextRaw = allowDecimal
          ? e.target.value.replace(',', '.').replace(/[^0-9.]/g, '')
          : e.target.value.replace(/\D+/g, '');
        setDraft(nextRaw);
        if (nextRaw !== '' && nextRaw !== '.') {
          const parsed = allowDecimal ? Number(nextRaw) : Math.trunc(Number(nextRaw));
          if (Number.isFinite(parsed)) {
            onChangeValue(parsed);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      className={className}
    />
  );
}

interface GrimoireAdminPanelProps {
  currencyName: string;
  supporters: SupporterPointsRecord[];
  onNotify: (type: 'success' | 'error', text: string) => void;
  initialSubTab?: GrimoireAdminSubTab;
  focusNonce?: number;
}

export default function GrimoireAdminPanel({
  currencyName,
  supporters,
  onNotify,
  initialSubTab,
  focusNonce = 0,
}: GrimoireAdminPanelProps) {
  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const stableNotify = useCallback((type: 'success' | 'error', text: string) => {
    onNotifyRef.current(type, text);
  }, []);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adminSubTab, setAdminSubTab] = useState<GrimoireAdminSubTab>(initialSubTab || 'rules');

  useEffect(() => {
    if (initialSubTab) {
      setAdminSubTab(initialSubTab);
    }
  }, [initialSubTab, focusNonce]);
  const [showEventsCatalog, setShowEventsCatalog] = useState(false);
  const [editingEventKey, setEditingEventKey] = useState<string | null>(null);
  const [forceSupporterId, setForceSupporterId] = useState('');
  const [forceEventKey, setForceEventKey] = useState('random');
  const [forcingEncounter, setForcingEncounter] = useState(false);
  const [config, setConfig] = useState<GrimoireConfig>(() =>
    normalizeGrimoireConfig('master', null)
  );
  const [pendingCurses, setPendingCurses] = useState<GrimoireCurseRecord[]>([]);
  const [recentEvents, setRecentEvents] = useState<AdminGrimoireEventRecord[]>([]);
  const [backpacks, setBackpacks] = useState<AdminBackpackEntry[]>([]);
  const [backpackSearch, setBackpackSearch] = useState('');
  const [onlyWithItems, setOnlyWithItems] = useState(true);
  const [busyBagKey, setBusyBagKey] = useState<string | null>(null);

  // Filtros de Relíquias
  const [relicCatFilter, setRelicCatFilter] = useState<RelicCategoryFilter>('all');
  const [relicSearch, setRelicSearch] = useState('');

  // Presentear relíquia / Selo do Mercador (busca otimizada)
  const [giftSupporterId, setGiftSupporterId] = useState('');
  const [giftSearch, setGiftSearch] = useState('');
  const [giftOnlyLinked, setGiftOnlyLinked] = useState(false);
  const [giftHighlightIdx, setGiftHighlightIdx] = useState(0);
  const [giftCatFilter, setGiftCatFilter] = useState<RelicCategoryFilter>('all');
  const [giftRelicKey, setGiftRelicKey] = useState<GrimoireRelicKey>('frozen_petal');
  const [giftQty, setGiftQty] = useState('1');
  const [giftDiscountPct, setGiftDiscountPct] = useState('25');
  const [gifting, setGifting] = useState(false);

  // Crônicas do Jardim (Visão de Mestre)
  const [chronicleSupporterId, setChronicleSupporterId] = useState('');
  const [chronicleTypeFilter, setChronicleTypeFilter] = useState<ChronicleTypeFilter>('all');
  const [loadingChronicles, setLoadingChronicles] = useState(false);

  const [testLootboxStyle, setTestLootboxStyle] = useState<
    'curse' | 'defense' | 'buff_combo' | 'legendary' | 'points' | 'points_jackpot'
  >('legendary');
  const [testLootboxDrop, setTestLootboxDrop] = useState<LootboxDropPayload | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const chronicleSupporterNick = useMemo(() => {
    if (!chronicleSupporterId) return '';
    return supporters.find((s) => s.id === chronicleSupporterId)?.display_nick || '';
  }, [supporters, chronicleSupporterId]);
  const chronicleSupporterNickRef = useRef('');
  useEffect(() => {
    chronicleSupporterNickRef.current = chronicleSupporterNick;
  }, [chronicleSupporterNick]);

  const adminSubTabRef = useRef<GrimoireAdminSubTab>(adminSubTab);
  useEffect(() => {
    adminSubTabRef.current = adminSubTab;
  }, [adminSubTab]);

  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (adminSubTabRef.current === 'tcg') return;
      setNowMs(Date.now());
    };
    const id = window.setInterval(tick, 1000);
    const onVis = () => {
      if (typeof document !== 'undefined' && !document.hidden && adminSubTabRef.current !== 'tcg') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const loadGrimoire = useCallback(async (isInitial = false, eventsNickOverride?: string) => {
    if (isInitial) {
      setLoading(true);
    } else if (eventsNickOverride !== undefined) {
      setLoadingChronicles(true);
    } else {
      setRefreshing(true);
    }
    try {
      const targetNick =
        eventsNickOverride !== undefined ? eventsNickOverride : chronicleSupporterNickRef.current;
      const qs = targetNick
        ? `?events_nick=${encodeURIComponent(targetNick)}&events_limit=150`
        : '';
      const res = await api(`/api/points/grimoire${qs}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Erro ao carregar Grimório.');
      }
      if (data?.config) {
        const normalized = normalizeGrimoireConfig(data.config.owner_id, data.config);
        setConfig(normalized);
        setGiftDiscountPct(String(normalized.relics_settings.merchant_seal?.power ?? 25));
      }
      setPendingCurses(Array.isArray(data?.pendingCurses) ? data.pendingCurses : []);
      setRecentEvents(Array.isArray(data?.recentEvents) ? data.recentEvents : []);
      setBackpacks(Array.isArray(data?.backpacks) ? data.backpacks : []);
    } catch (e) {
      onNotifyRef.current('error', e instanceof Error ? e.message : 'Erro ao carregar Grimório.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingChronicles(false);
    }
  }, []);

  const handleSetRelicQty = async (
    supporterId: string,
    relicKey: GrimoireRelicKey,
    nextQty: number
  ) => {
    const key = `${supporterId}:${relicKey}`;
    setBusyBagKey(key);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_relic_qty',
          supporter_id: supporterId,
          relic_key: relicKey,
          quantity: Math.max(0, nextQty),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao editar mochila.');
      onNotify(
        'success',
        nextQty <= 0
          ? `${GRIMOIRE_RELIC_MAP[relicKey].name} removido da mochila.`
          : `Quantidade atualizada para ${nextQty}x.`
      );
      await loadGrimoire();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao editar mochila.');
    } finally {
      setBusyBagKey(null);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    setBusyBagKey(`ticket:${ticketId}`);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_discount_ticket',
          ticket_id: ticketId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao revogar cupom.');
      onNotify('success', 'Cupom Selo do Mercador revogado da mochila.');
      await loadGrimoire();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao revogar cupom.');
    } finally {
      setBusyBagKey(null);
    }
  };

  const handleResetDailyActions = async (supporterId: string, displayNick: string) => {
    setBusyBagKey(`reset_actions:${supporterId}`);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_daily_actions',
          supporter_id: supporterId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao zerar ações diárias.');
      onNotify('success', data?.message || `Ações diárias de ${displayNick} zeradas!`);
      await loadGrimoire();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao zerar ações diárias.');
    } finally {
      setBusyBagKey(null);
    }
  };

  const filteredBackpacks = useMemo(() => {
    const q = backpackSearch.trim().toLowerCase();
    return backpacks.filter((bp) => {
      if (onlyWithItems) {
        const hasAnyEffect = Boolean(
          bp.state &&
            (bp.state.barrier_until ||
              bp.state.mirror_armed ||
              bp.state.cloak_until ||
              bp.state.elixir_2x_active ||
              bp.state.pix_boost_until ||
              bp.state.shadow_veil_armed ||
              bp.state.active_discount_percent > 0 ||
              bp.state.fog_active ||
              bp.state.blood_seal_active)
        );
        if (bp.totalItems === 0 && !hasAnyEffect) return false;
      }
      if (!q) return true;
      return bp.display_nick.toLowerCase().includes(q);
    });
  }, [backpacks, backpackSearch, onlyWithItems]);

  const relicCounts = useMemo(() => {
    let curse = 0;
    let defense = 0;
    let buff = 0;
    for (const r of GRIMOIRE_RELIC_CATALOG) {
      if (r.category === 'curse') curse++;
      else if (r.category === 'defense') defense++;
      else buff++;
    }
    return { all: GRIMOIRE_RELIC_CATALOG.length, curse, defense, buff };
  }, []);

  const filteredRelics = useMemo(() => {
    const q = normalizeSupporterQuery(relicSearch);
    return GRIMOIRE_RELIC_CATALOG.filter((item) => {
      if (relicCatFilter !== 'all' && item.category !== relicCatFilter) return false;
      if (!q) return true;
      const rule = config.relics_settings[item.key];
      const copy = formatGrimoireRelicCopy(item.key, rule?.power, currencyName, {
        pixDurationMinutes: config.pix_blessing_duration_minutes,
        pixCooldownHours: config.pix_blessing_cooldown_hours,
        totalResetCooldownHours: config.total_reset_cooldown_hours,
        crimsonMoonlightCooldownHours: config.crimson_moonlight_cooldown_hours,
      });
      return (
        normalizeSupporterQuery(copy.name).includes(q) ||
        normalizeSupporterQuery(copy.description).includes(q) ||
        normalizeSupporterQuery(item.key).includes(q)
      );
    });
  }, [relicCatFilter, relicSearch, config, currencyName]);

  const linkedSupportersCount = useMemo(
    () => supporters.filter((s) => s.wallet_link_status === 'linked').length,
    [supporters]
  );

  const giftFilteredSupporters = useMemo(
    () => filterAndRankSupporters(supporters, giftSearch, giftOnlyLinked),
    [supporters, giftSearch, giftOnlyLinked]
  );

  useEffect(() => {
    setGiftHighlightIdx(0);
  }, [giftSearch, giftOnlyLinked]);

  const giftSelectedSupporter = useMemo(
    () => supporters.find((s) => s.id === giftSupporterId) || null,
    [supporters, giftSupporterId]
  );

  const giftSelectedBackpack = useMemo(
    () => backpacks.find((b) => b.supporter_id === giftSupporterId) || null,
    [backpacks, giftSupporterId]
  );

  const giftSelectedOwnedQty = useMemo(() => {
    if (!giftSelectedBackpack) return 0;
    if (giftRelicKey === 'merchant_seal') {
      return giftSelectedBackpack.discountTickets.length;
    }
    return Number(giftSelectedBackpack.inventory[giftRelicKey] || 0);
  }, [giftSelectedBackpack, giftRelicKey]);

  const giftFilteredRelics = useMemo(() => {
    if (giftCatFilter === 'all') return GRIMOIRE_RELIC_CATALOG;
    return GRIMOIRE_RELIC_CATALOG.filter((r) => r.category === giftCatFilter);
  }, [giftCatFilter]);

  const matchesChronicleType = useCallback((ev: AdminGrimoireEventRecord, filter: ChronicleTypeFilter) => {
    if (filter === 'all') return true;
    const t = ev.event_type;
    if (filter === 'attacks') return t === 'cast' || t === 'applied' || t === 'reflected' || t === 'seal_broken';
    if (filter === 'defenses') return t === 'purified' || t === 'blocked' || t === 'freeze_saved';
    if (filter === 'buffs') return t === 'buff';
    if (filter === 'drops') return t === 'drop';
    if (filter === 'encounters') return t === 'encounter';
    if (filter === 'secrets') return t === 'lens_recon' || Boolean(ev.is_secret);
    return true;
  }, []);

  const chronicleTypeCounts = useMemo(() => {
    const counts: Record<ChronicleTypeFilter, number> = {
      all: recentEvents.length,
      attacks: 0,
      defenses: 0,
      buffs: 0,
      drops: 0,
      encounters: 0,
      secrets: 0,
    };
    for (const ev of recentEvents) {
      if (matchesChronicleType(ev, 'attacks')) counts.attacks++;
      if (matchesChronicleType(ev, 'defenses')) counts.defenses++;
      if (matchesChronicleType(ev, 'buffs')) counts.buffs++;
      if (matchesChronicleType(ev, 'drops')) counts.drops++;
      if (matchesChronicleType(ev, 'encounters')) counts.encounters++;
      if (matchesChronicleType(ev, 'secrets')) counts.secrets++;
    }
    return counts;
  }, [recentEvents, matchesChronicleType]);

  const filteredChronicleEvents = useMemo(
    () => recentEvents.filter((ev) => matchesChronicleType(ev, chronicleTypeFilter)),
    [recentEvents, chronicleTypeFilter, matchesChronicleType]
  );

  const handleChronicleSupporterChange = useCallback(
    (nextId: string) => {
      setChronicleSupporterId(nextId);
      const nextNick = nextId
        ? supporters.find((s) => s.id === nextId)?.display_nick || ''
        : '';
      loadGrimoire(false, nextNick);
    },
    [supporters, loadGrimoire]
  );

  useEffect(() => {
    loadGrimoire(true);
  }, [loadGrimoire]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_enabled: config.is_enabled,
          defense_window_hours: config.defense_window_hours,
          daily_attack_limit: config.daily_attack_limit,
          target_cooldown_hours: config.target_cooldown_hours,
          checkin_drop_enabled: config.checkin_drop_enabled,
          checkin_drop_mode: config.checkin_drop_mode,
          checkin_drop_every_days: config.checkin_drop_every_days,
          checkin_drop_points_enabled: config.checkin_drop_points_enabled,
          checkin_drop_points_chance_percent: config.checkin_drop_points_chance_percent,
          checkin_drop_points_min: config.checkin_drop_points_min,
          checkin_drop_points_max: config.checkin_drop_points_max,
          pix_blessing_duration_minutes: config.pix_blessing_duration_minutes,
          pix_blessing_cooldown_hours: config.pix_blessing_cooldown_hours,
          blood_nullifier_cooldown_hours: config.blood_nullifier_cooldown_hours,
          crimson_cloak_cooldown_hours: config.crimson_cloak_cooldown_hours,
          crimson_jester_cooldown_hours: config.crimson_jester_cooldown_hours,
          crimson_jester_drop_chance_percent: config.crimson_jester_drop_chance_percent,
          total_reset_cooldown_hours: config.total_reset_cooldown_hours,
          crimson_moonlight_cooldown_hours: config.crimson_moonlight_cooldown_hours,
          crimson_metamorphosis_cooldown_hours: config.crimson_metamorphosis_cooldown_hours,
          random_events_enabled: config.random_events_enabled,
          random_events_chance_percent: config.random_events_chance_percent,
          random_events_daily_limit: config.random_events_daily_limit,
          random_events_cooldown_hours: config.random_events_cooldown_hours,
          random_events_points_multiplier: config.random_events_points_multiplier,
          random_events_disabled_keys: config.random_events_disabled_keys,
          random_events_overrides: config.random_events_overrides,
          relics_settings: config.relics_settings,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Erro ao salvar Grimório.');
      }
      if (data?.config) {
        setConfig(normalizeGrimoireConfig(data.config.owner_id, data.config));
      }
      onNotify('success', 'Configurações do Grimório da Lycoris salvas!');
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao salvar Grimório.');
    } finally {
      setSaving(false);
    }
  };

  const handleForceEncounter = async (eventKeyOverride?: string) => {
    if (!forceSupporterId) {
      onNotify('error', 'Selecione um apoiador para enviar o chamado de teste.');
      return;
    }
    setForcingEncounter(true);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'force_encounter',
          supporter_id: forceSupporterId,
          event_key: eventKeyOverride || forceEventKey || 'random',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao forçar chamado.');
      onNotify(
        'success',
        data?.message || 'Chamado enviado! Aparecerá assim que o usuário abrir/recarregar a loja.'
      );
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao forçar chamado.');
    } finally {
      setForcingEncounter(false);
    }
  };

  const handleGift = async () => {
    if (!giftSupporterId) {
      onNotify('error', 'Selecione um apoiador para enviar a relíquia.');
      return;
    }
    setGifting(true);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grant_relic',
          supporter_id: giftSupporterId,
          relic_key: giftRelicKey,
          quantity: Math.max(1, Math.min(50, Number(giftQty) || 1)),
          ...(giftRelicKey === 'merchant_seal'
            ? {
                discount_percent: Math.max(1, Math.min(95, Number(giftDiscountPct) || 25)),
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Erro ao entregar relíquia.');
      }
      onNotify(
        'success',
        giftRelicKey === 'merchant_seal'
          ? `Selo do Mercador (-${data.discount_percent || giftDiscountPct}% OFF) entregue na mochila!`
          : 'Relíquia entregue na mochila do apoiador!'
      );
      loadGrimoire();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao entregar relíquia.');
    } finally {
      setGifting(false);
    }
  };

  const updateRelic = (
    key: GrimoireRelicKey,
    patch: Partial<{ enabled: boolean; cost: number; power: number; droppable: boolean }>
  ) => {
    setConfig((prev) => ({
      ...prev,
      relics_settings: {
        ...prev.relics_settings,
        [key]: {
          ...prev.relics_settings[key],
          ...patch,
        },
      },
    }));
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-zinc-950/80 border border-lycoris-500/30 p-8 text-center text-xs text-zinc-400">
        Carregando Grimório da Lycoris...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho Compacto Fixo + Switch Geral */}
      <div className="rounded-2xl bg-gradient-to-br from-lycoris-950/55 via-zinc-950/90 to-zinc-950/90 border border-lycoris-500/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-lycoris-950 border border-lycoris-500/50 overflow-hidden shadow-md shrink-0">
              <GrimoireBookIcon className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base font-bold text-white truncate">
                Grimório da Lycoris — Relíquias & Maldições
              </h3>
              <p className="text-[11px] text-zinc-400">
                Gerencie regras, eventos, relíquias, presentes, crônicas e mochilas em abas organizadas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 hover:border-zinc-700 flex items-center gap-2 cursor-pointer select-none">
              <span className="text-[11px] font-bold text-zinc-200 whitespace-nowrap">
                {config.is_enabled ? 'Grimório Ativo' : 'Grimório Pausado'}
              </span>
              <input
                type="checkbox"
                checked={config.is_enabled}
                onChange={(e) => setConfig((p) => ({ ...p, is_enabled: e.target.checked }))}
                className="w-4 h-4 accent-lycoris-600 rounded"
              />
            </label>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadGrimoire(false)}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 disabled:opacity-50 text-zinc-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Grimório'}
            </button>
          </div>
        </div>
      </div>

      {/* Barra de Sub-abas do Grimório Admin */}
      <div
        role="tablist"
        aria-label="Seções do Grimório"
        className="grid grid-cols-2 sm:inline-flex gap-1.5 w-full sm:w-auto rounded-2xl bg-zinc-950/90 border border-zinc-800 p-1.5"
      >
        {(
          [
            {
              id: 'rules' as GrimoireAdminSubTab,
              label: 'Regras & Eventos',
              Icon: SlidersHorizontal,
              badge: 0,
              badgeCls: '',
            },
            {
              id: 'relics' as GrimoireAdminSubTab,
              label: 'Relíquias',
              Icon: Sparkles,
              badge: GRIMOIRE_RELIC_CATALOG.length,
              badgeCls: 'bg-zinc-800 text-zinc-300',
            },
            {
              id: 'gift' as GrimoireAdminSubTab,
              label: 'Presentear',
              Icon: LycorisGiftIcon,
              isGothic: true,
              badge: 0,
              badgeCls: '',
            },
            {
              id: 'chronicles' as GrimoireAdminSubTab,
              label: 'Crônicas',
              Icon: ScrollText,
              badge: pendingCurses.length,
              badgeCls: 'bg-amber-500/20 text-amber-300 border border-amber-500/45',
            },
            {
              id: 'backpacks' as GrimoireAdminSubTab,
              label: 'Mochilas',
              Icon: Backpack,
              badge: backpacks.filter((b) => b.totalItems > 0).length,
              badgeCls: 'bg-zinc-800 text-zinc-300',
            },
            {
              id: 'tcg' as GrimoireAdminSubTab,
              label: 'Lycoris TCG',
              Icon: Layers,
              badge: 0,
              badgeCls: '',
            },
          ]
        ).map((tab) => {
          const active = adminSubTab === tab.id;
          const TabIcon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setAdminSubTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-lycoris-700/90 to-lycoris-600/80 text-white border border-lycoris-400/50 shadow-md'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent'
              }`}
            >
              {tab.isGothic ? (
                <LycorisGiftIcon className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <TabIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold leading-none ${
                    active && tab.id !== 'chronicles'
                      ? 'bg-black/35 text-white'
                      : tab.badgeCls
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sub-aba: Regras & Eventos */}
      {adminSubTab === 'rules' && (
      <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-lycoris-950/35 via-zinc-950/90 to-zinc-950/90 border border-lycoris-500/35 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-gothic-gold shrink-0" />
            Regras Globais do Grimório
          </h4>
        </div>

        {/* Regras Globais */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <Hourglass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              Janela Pairando (horas p/ revide)
            </label>
            <FreeNumberInput
              min={1}
              max={720}
              fallback={12}
              value={config.defense_window_hours}
              onChangeValue={(v) => setConfig((p) => ({ ...p, defense_window_hours: v }))}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-lycoris-500 focus:outline-none"
            />
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <GrimoireActionIcon className="w-3.5 h-3.5 shrink-0" />
              Limite de ações diárias no Grimório
            </label>
            <FreeNumberInput
              min={1}
              max={9999}
              fallback={3}
              value={config.daily_attack_limit}
              onChangeValue={(v) => setConfig((p) => ({ ...p, daily_attack_limit: v }))}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-lycoris-500 focus:outline-none"
            />
            <span className="block text-[10px] text-zinc-500 leading-snug">
              Conta ataques, defesas proativas, buffs e salvar aliado (reseta 00h BRT).
            </span>
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <GrimoireShieldIcon className="w-3.5 h-3.5 shrink-0" />
              Descanso da vítima (horas)
            </label>
            <FreeNumberInput
              min={0}
              max={720}
              fallback={0}
              value={config.target_cooldown_hours}
              onChangeValue={(v) => setConfig((p) => ({ ...p, target_cooldown_hours: v }))}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-lycoris-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Regras de Drop Automático no Check-in */}
        <div className="rounded-xl bg-black/45 border border-gothic-gold/30 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-gothic-gold">
                <input
                  type="checkbox"
                  checked={config.checkin_drop_enabled}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, checkin_drop_enabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-amber-500"
                />
                <LycorisGiftIcon className="w-4 h-4" />
                Dar Relíquia Grátis na Ofensiva do Check-in
              </label>

              {config.checkin_drop_enabled && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={config.checkin_drop_mode}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        checkin_drop_mode:
                          e.target.value === 'every_n_days' ? 'every_n_days' : 'streak_bonus',
                      }))
                    }
                    className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white"
                  >
                    <option value="streak_bonus">Ao completar o ciclo de bônus (ex: 7 dias)</option>
                    <option value="every_n_days">A cada X dias de ofensiva</option>
                  </select>

                  {config.checkin_drop_mode === 'every_n_days' && (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-zinc-400">A cada</span>
                      <FreeNumberInput
                        min={1}
                        max={365}
                        fallback={3}
                        value={config.checkin_drop_every_days}
                        onChangeValue={(v) => setConfig((p) => ({ ...p, checkin_drop_every_days: v }))}
                        className="w-20 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-mono text-white text-center focus:border-lycoris-500 focus:outline-none"
                      />
                      <span className="text-zinc-400">dias</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Botão discreto para pré-visualizar animação do Baú */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={testLootboxStyle}
                onChange={(e) =>
                  setTestLootboxStyle(
                    e.target.value as
                      | 'curse'
                      | 'defense'
                      | 'buff_combo'
                      | 'legendary'
                      | 'points'
                      | 'points_jackpot'
                  )
                }
                aria-label="Estilo do baú de teste"
                className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-200 focus:border-gothic-gold focus:outline-none"
              >
                <option value="legendary">Lendário (Bobo da Corte)</option>
                <option value="points_jackpot">Pontos (Jackpot!)</option>
                <option value="points">Pontos (Normal)</option>
                <option value="buff_combo">Buff + Bônus de Pontos</option>
                <option value="defense">Defesa (Esmeralda/Ciano)</option>
                <option value="curse">Maldição (Carmesim)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  const sampleMax = Math.max(1, Number(config.checkin_drop_points_max || 1000));
                  const sampleMin = Math.max(
                    1,
                    Math.min(sampleMax, Number(config.checkin_drop_points_min || 50))
                  );
                  if (testLootboxStyle === 'curse') {
                    setTestLootboxDrop({
                      relicKey: 'reaper_streak',
                      title: 'Ceifador de Ofensiva',
                      subtitle: 'Corta dias da ofensiva do alvo — guardada na sua mochila!',
                      category: 'curse',
                      currencyName,
                      isTest: true,
                    });
                  } else if (testLootboxStyle === 'defense') {
                    setTestLootboxDrop({
                      relicKey: 'lycoris_mirror',
                      title: 'Espelho de Lycoris',
                      subtitle: 'Reflete a próxima maldição de volta ao atacante!',
                      category: 'defense',
                      currencyName,
                      isTest: true,
                    });
                  } else if (testLootboxStyle === 'points') {
                    const pts = Math.max(
                      sampleMin,
                      Math.round((sampleMin + (sampleMax - sampleMin) * 0.3) / 10) * 10
                    );
                    setTestLootboxDrop({
                      relicKey: 'lootbox_points',
                      title: `+${pts.toLocaleString('pt-BR')} ${currencyName}!`,
                      subtitle: 'Tesouro do Baú do Grimório creditado diretamente na sua carteira!',
                      pointsPrize: pts,
                      isJackpot: false,
                      currencyName,
                      isTest: true,
                    });
                  } else if (testLootboxStyle === 'points_jackpot') {
                    const pts = Math.max(
                      sampleMin,
                      Math.round((sampleMax * 0.9) / 10) * 10
                    );
                    setTestLootboxDrop({
                      relicKey: 'lootbox_points',
                      title: `JACKPOT! +${pts.toLocaleString('pt-BR')} ${currencyName}!`,
                      subtitle:
                        'Sorte máxima no Baú do Grimório! Pontos creditados direto na sua carteira.',
                      pointsPrize: pts,
                      isJackpot: true,
                      currencyName,
                      isTest: true,
                    });
                  } else if (testLootboxStyle === 'buff_combo') {
                    setTestLootboxDrop({
                      relicKey: 'merchant_seal',
                      title: 'Selo do Mercador (-25% OFF)!',
                      subtitle: 'Guardado na sua mochila do Grimório para usar na próxima compra!',
                      category: 'buff',
                      discountPercent: 25,
                      bonusPoints: 500,
                      currencyName,
                      isTest: true,
                    });
                  } else {
                    setTestLootboxDrop({
                      relicKey: 'crimson_jester',
                      title: 'Bobo da Corte Carmesim!',
                      subtitle: 'Drop raro de Check-in! Transforme em qualquer habilidade na mochila!',
                      category: 'legendary',
                      bonusPoints: 1000,
                      currencyName,
                      isTest: true,
                    });
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/45 text-[11px] font-bold text-gothic-gold inline-flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                Testar Baú
              </button>
            </div>
          </div>

          {config.checkin_drop_enabled && (
            <div className="pt-2.5 border-t border-zinc-800/80 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-200">
                  <input
                    type="checkbox"
                    checked={config.checkin_drop_points_enabled}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, checkin_drop_points_enabled: e.target.checked }))
                    }
                    className="w-4 h-4 accent-amber-500"
                  />
                  Sortear quantia aleatória de {currencyName} no Baú (em vez de relíquia)
                </label>
                {config.checkin_drop_points_enabled && (
                  <span className="text-[11px] text-zinc-400">
                    {Math.max(0, 100 - config.checkin_drop_points_chance_percent)}% relíquia ·{' '}
                    <strong className="text-gothic-gold">
                      {config.checkin_drop_points_chance_percent}% {currencyName}
                    </strong>{' '}
                    (Jackpot ≥{' '}
                    {Math.ceil(config.checkin_drop_points_max * 0.8).toLocaleString('pt-BR')})
                  </span>
                )}
              </div>

              {config.checkin_drop_points_enabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-lg bg-zinc-950/70 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-zinc-400 font-semibold">Chance (%)</span>
                    <FreeNumberInput
                      min={0}
                      max={100}
                      fallback={25}
                      value={config.checkin_drop_points_chance_percent}
                      onChangeValue={(v) =>
                        setConfig((p) => ({ ...p, checkin_drop_points_chance_percent: v }))
                      }
                      className="w-20 px-2 py-1 rounded-md bg-black border border-zinc-700 text-xs font-mono text-white text-center focus:border-gothic-gold focus:outline-none"
                    />
                  </div>
                  <div className="rounded-lg bg-zinc-950/70 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-zinc-400 font-semibold">Mínimo</span>
                    <FreeNumberInput
                      min={1}
                      max={10000000}
                      fallback={50}
                      value={config.checkin_drop_points_min}
                      onChangeValue={(v) =>
                        setConfig((p) => ({
                          ...p,
                          checkin_drop_points_min: v,
                          checkin_drop_points_max: Math.max(v, p.checkin_drop_points_max),
                        }))
                      }
                      className="w-24 px-2 py-1 rounded-md bg-black border border-zinc-700 text-xs font-mono text-white text-center focus:border-gothic-gold focus:outline-none"
                    />
                  </div>
                  <div className="rounded-lg bg-zinc-950/70 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-zinc-400 font-semibold">Máximo</span>
                    <FreeNumberInput
                      min={1}
                      max={10000000}
                      fallback={1000}
                      value={config.checkin_drop_points_max}
                      onChangeValue={(v) =>
                        setConfig((p) => ({
                          ...p,
                          checkin_drop_points_max: Math.max(p.checkin_drop_points_min, v),
                        }))
                      }
                      className="w-24 px-2 py-1 rounded-md bg-black border border-zinc-700 text-xs font-mono text-white text-center focus:border-gothic-gold focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <p className="text-[10px] text-zinc-500">
                Valor puro (não multiplica por Nitro/Elixir/Ofensiva). Distribuição ponderada:
                valores menores são mais comuns e perto do máximo é raro (brilho camaleão).
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Eventos Aleatórios do Grimório — Chamados do Jardim Carmesim */}
      <div className="rounded-2xl bg-gradient-to-br from-purple-950/35 via-zinc-950/90 to-lycoris-950/35 border border-gothic-gold/35 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-gothic-gold/55 shrink-0 bg-black">
              <GrimoireEntityPortrait
                entityKey="queen_pratus"
                alt="Rainha Carmesim Pratus"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h4 className="font-serif text-sm sm:text-base font-bold text-white">
                Eventos Aleatórios — Chamados do Jardim Carmesim
              </h4>
              <p className="text-[11px] text-zinc-400">
                Encontros interativos com a Rainha Carmesim Pratus, Mercador, Vozes do Espelho e
                demais entidades (20 eventos canônicos prontos).
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/60 border border-zinc-800 cursor-pointer shrink-0">
            <span className="text-xs font-bold text-zinc-200">
              {config.random_events_enabled ? 'Ativado' : 'Desativado'}
            </span>
            <input
              type="checkbox"
              checked={config.random_events_enabled}
              onChange={(e) =>
                setConfig((p) => ({ ...p, random_events_enabled: e.target.checked }))
              }
              className="w-4 h-4 accent-gothic-gold rounded"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <GrimoireDiceIcon className="w-3.5 h-3.5 shrink-0" />
              Chance por interação (%)
            </label>
            <FreeNumberInput
              min={0}
              max={100}
              fallback={25}
              value={config.random_events_chance_percent}
              onChangeValue={(v) => setConfig((p) => ({ ...p, random_events_chance_percent: v }))}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-gothic-gold focus:outline-none"
            />
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              Máx. eventos/dia por pessoa
            </label>
            <FreeNumberInput
              min={1}
              max={50}
              fallback={2}
              value={config.random_events_daily_limit}
              onChangeValue={(v) => setConfig((p) => ({ ...p, random_events_daily_limit: v }))}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-gothic-gold focus:outline-none"
            />
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <Timer className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              Intervalo mínimo (horas)
            </label>
            <FreeNumberInput
              min={0}
              max={168}
              fallback={4}
              value={config.random_events_cooldown_hours}
              onChangeValue={(v) => setConfig((p) => ({ ...p, random_events_cooldown_hours: v }))}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-gothic-gold focus:outline-none"
            />
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <Scale className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
              Escala de {currencyName} (ex: 1 = padrão, 2 = 2x)
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="100"
              value={config.random_events_points_multiplier}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) {
                  setConfig((p) => ({ ...p, random_events_points_multiplier: v }));
                }
              }}
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white focus:border-gothic-gold focus:outline-none"
            />
          </div>
        </div>

        {/* Testar / Forçar Chamado em um Usuário */}
        <div className="rounded-xl bg-black/55 border border-lycoris-500/35 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-gothic-gold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Testar / Forçar Aparição de Evento em um Usuário
            </p>
            <span className="text-[10px] text-zinc-400">
              Ignora chance e cooldown — aparece imediatamente ao abrir/recarregar a loja
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <SearchableSupporterSelect
              supporters={supporters}
              value={forceSupporterId}
              onChange={setForceSupporterId}
              currencyName={currencyName}
              placeholder="Buscar apoiador por nome..."
              className="sm:col-span-5"
            />
            <select
              value={forceEventKey}
              onChange={(e) => setForceEventKey(e.target.value)}
              className="sm:col-span-4 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
            >
              <option value="random">Evento Aleatório</option>
              {GRIMOIRE_ENCOUNTER_CATALOG.map((ev) => (
                <option key={ev.key} value={ev.key}>
                  {ev.title} ({ev.entityName})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={forcingEncounter || !forceSupporterId}
              onClick={() => handleForceEncounter()}
              className="sm:col-span-3 px-3 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-extrabold shadow inline-flex items-center justify-center gap-1.5"
            >
              {forcingEncounter ? (
                'Enviando...'
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Forçar Chamado</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">
              Eventos ativos:{' '}
              <strong className="text-gothic-gold">
                {GRIMOIRE_ENCOUNTER_CATALOG.length -
                  (config.random_events_disabled_keys || []).length}
                /{GRIMOIRE_ENCOUNTER_CATALOG.length}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setShowEventsCatalog((v) => !v)}
              className="px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200"
            >
              {showEventsCatalog
                ? 'Ocultar lista de eventos'
                : 'Ver / editar pontos dos eventos (20)'}
            </button>
          </div>

          {showEventsCatalog && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
              {GRIMOIRE_ENCOUNTER_CATALOG.map((ev) => {
                const disabled = (config.random_events_disabled_keys || []).includes(ev.key);
                const mult = Number(config.random_events_points_multiplier || 1);
                const evOverrides = config.random_events_overrides?.[ev.key] || {};
                const allOutcomes = ev.options.flatMap((opt) =>
                  opt.outcomes
                    .filter((o) => o.pointsDelta !== 0)
                    .map((o) => {
                      const eff =
                        typeof evOverrides[o.key] === 'number'
                          ? evOverrides[o.key]
                          : scaleEncounterPoints(o.pointsDelta, mult);
                      return { optLabel: opt.label, outcome: o, effectivePoints: eff };
                    })
                );
                const gains = allOutcomes.filter((x) => x.effectivePoints > 0).map((x) => x.effectivePoints);
                const losses = allOutcomes.filter((x) => x.effectivePoints < 0).map((x) => x.effectivePoints);
                const hasCustom = Object.keys(evOverrides).length > 0;
                const isEditing = editingEventKey === ev.key;

                return (
                  <div
                    key={ev.key}
                    className={`rounded-xl border p-3 space-y-2 transition-all ${
                      disabled
                        ? 'bg-zinc-950/40 border-zinc-900 opacity-55'
                        : isEditing
                        ? 'bg-black/75 border-gothic-gold/60'
                        : 'bg-black/55 border-zinc-800 hover:border-gothic-gold/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-lg overflow-hidden border border-zinc-800 shrink-0 bg-black">
                          <GrimoireEntityPortrait
                            entityKey={ev.entityKey}
                            alt={ev.entityName}
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{ev.title}</p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {ev.entityName} ·{' '}
                            <span className="uppercase font-semibold text-gothic-gold">
                              {ev.rarity}
                            </span>
                            {hasCustom && (
                              <span className="ml-1.5 text-amber-300 font-bold">• Editado</span>
                            )}
                          </p>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={!disabled}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          setConfig((p) => {
                            const curr = new Set(p.random_events_disabled_keys || []);
                            if (enabled) curr.delete(ev.key);
                            else curr.add(ev.key);
                            return { ...p, random_events_disabled_keys: Array.from(curr) };
                          });
                        }}
                        className="w-4 h-4 accent-gothic-gold rounded shrink-0 mt-0.5 cursor-pointer"
                      />
                    </div>

                    {/* Resumo de pontos + Ações */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono font-bold">
                        {gains.length > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-950/75 border border-emerald-500/40 text-emerald-300">
                            +{Math.min(...gains)}
                            {Math.min(...gains) !== Math.max(...gains) ? ` a +${Math.max(...gains)}` : ''}{' '}
                            {currencyName}
                          </span>
                        )}
                        {losses.length > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-950/75 border border-rose-500/40 text-rose-300">
                            {Math.min(...losses)}
                            {Math.min(...losses) !== Math.max(...losses) ? ` a ${Math.max(...losses)}` : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingEventKey(isEditing ? null : ev.key)}
                          className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-zinc-200"
                        >
                          {isEditing ? 'Fechar' : 'Editar pts'}
                        </button>
                        {forceSupporterId && (
                          <button
                            type="button"
                            disabled={forcingEncounter}
                            onClick={() => handleForceEncounter(ev.key)}
                            title="Forçar este evento para o apoiador selecionado acima"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/80 hover:bg-amber-900 border border-gothic-gold/50 text-[10px] font-bold text-gothic-gold"
                          >
                            <GrimoireActionIcon className="w-3 h-3 shrink-0" />
                            <span>Testar</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Editor inline dos desfechos deste evento */}
                    {isEditing && (
                      <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-zinc-400">
                            Ajuste exato por desfecho (salve o Grimório ao final):
                          </span>
                          {hasCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfig((p) => {
                                  const next = { ...(p.random_events_overrides || {}) };
                                  delete next[ev.key];
                                  return { ...p, random_events_overrides: next };
                                })
                              }
                              className="text-[10px] font-bold text-rose-300 hover:text-rose-200"
                            >
                              Restaurar padrão
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {allOutcomes.map(({ optLabel, outcome, effectivePoints }) => (
                            <div
                              key={outcome.key}
                              className="flex items-center justify-between gap-2 text-[11px] bg-zinc-950/80 rounded-lg px-2.5 py-1.5 border border-zinc-800/80"
                            >
                              <div className="min-w-0">
                                <p className="text-[10px] text-zinc-400 truncate">{optLabel}</p>
                                <p
                                  className={`text-[11px] font-semibold truncate ${
                                    outcome.isPositive ? 'text-emerald-300' : 'text-rose-300'
                                  }`}
                                >
                                  {outcome.isPositive ? 'Ganho' : 'Perda'} ({outcome.weight}%)
                                </p>
                              </div>
                              <input
                                type="number"
                                value={effectivePoints}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw === '' || raw === '-') return;
                                  const parsed = Math.round(Number(raw));
                                  if (!Number.isFinite(parsed)) return;
                                  setConfig((p) => ({
                                    ...p,
                                    random_events_overrides: {
                                      ...(p.random_events_overrides || {}),
                                      [ev.key]: {
                                        ...(p.random_events_overrides?.[ev.key] || {}),
                                        [outcome.key]: parsed,
                                      },
                                    },
                                  }));
                                }}
                                className="w-24 px-2 py-1 rounded-md bg-black border border-zinc-700 text-xs font-mono text-right text-white focus:border-gothic-gold focus:outline-none shrink-0"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      </div>
      )}

      {/* Sub-aba: Catálogo Configurável das Relíquias & Maldições */}
      {adminSubTab === 'relics' && (
      <div className="space-y-4">
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `Todas (${relicCounts.all})` },
                { id: 'curse', label: `Maldições (${relicCounts.curse})` },
                { id: 'defense', label: `Defesas (${relicCounts.defense})` },
                { id: 'buff', label: `Buffs (${relicCounts.buff})` },
              ] as Array<{ id: RelicCategoryFilter; label: string }>
            ).map((chip) => {
              const active = relicCatFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setRelicCatFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                    active
                      ? 'bg-lycoris-600/90 border-lycoris-400 text-white'
                      : 'bg-black/60 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <div className="relative md:w-64 flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={relicSearch}
              onChange={(e) => setRelicSearch(e.target.value)}
              placeholder="Buscar relíquia ou efeito..."
              aria-label="Buscar relíquia ou efeito"
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
            />
            {relicSearch && (
              <button
                type="button"
                onClick={() => setRelicSearch('')}
                aria-label="Limpar busca de relíquias"
                className="absolute right-2.5 p-0.5 rounded text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {filteredRelics.length === 0 && (
          <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
            Nenhuma relíquia encontrada para &ldquo;{relicSearch}&rdquo;.
          </div>
        )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filteredRelics.map((item) => {
          const rule = config.relics_settings[item.key];
          const copy = formatGrimoireRelicCopy(item.key, rule.power, currencyName, {
            pixDurationMinutes: config.pix_blessing_duration_minutes,
            pixCooldownHours: config.pix_blessing_cooldown_hours,
            totalResetCooldownHours: config.total_reset_cooldown_hours,
            crimsonMoonlightCooldownHours: config.crimson_moonlight_cooldown_hours,
          });
          const isFixedPower = item.powerMin === item.powerMax;
          const isDropOnly = item.purchaseable === false;
          const catBadge =
            item.category === 'curse'
              ? { label: 'Maldição', cls: 'bg-rose-950/80 border-rose-500/45 text-rose-200', Icon: Swords }
              : item.category === 'defense'
              ? { label: 'Defesa', cls: 'bg-sky-950/80 border-sky-500/45 text-sky-200', Icon: Shield }
              : { label: 'Buff', cls: 'bg-amber-950/80 border-gothic-gold/50 text-gothic-gold', Icon: Sparkles };
          const CatIcon = catBadge.Icon;

          return (
            <div
              key={item.key}
              className={`rounded-2xl border p-4 space-y-3 transition-all ${
                rule.enabled
                  ? 'bg-zinc-950/90 border-zinc-800'
                  : 'bg-zinc-950/40 border-zinc-900 opacity-60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-black/70 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                    <GrimoireRelicIcon relicKey={item.key} className="w-full h-full object-cover" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{copy.name}</p>
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${catBadge.cls}`}
                      >
                        <CatIcon className="w-2.5 h-2.5" />
                        {catBadge.label}
                      </span>
                      {isDropOnly && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/45 text-amber-200 text-[9px] font-bold">
                          Drop / Presente ADM
                        </span>
                      )}
                      {item.instantCurse && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-500/45 text-purple-200 text-[9px] font-bold">
                          Instantâneo
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => updateRelic(item.key, { enabled: e.target.checked })}
                    className="w-4 h-4 accent-lycoris-600"
                  />
                  Ativa
                </label>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">{copy.description}</p>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-1">
                    Preço ({currencyName})
                  </label>
                  {isDropOnly ? (
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-amber-950/35 border border-amber-500/30 text-[11px] font-semibold text-amber-200/90">
                      Exclusivo Drop / ADM
                    </div>
                  ) : (
                    <FreeNumberInput
                      min={0}
                      max={10000000}
                      fallback={0}
                      value={rule.cost}
                      onChangeValue={(v) => updateRelic(item.key, { cost: v })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-gothic-gold focus:border-gothic-gold focus:outline-none"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-1">
                    Força ({item.powerUnit})
                  </label>
                  {isFixedPower ? (
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900/70 border border-zinc-800 text-xs font-mono text-zinc-400">
                      {item.defaultPower} {item.powerUnit} (fixo)
                    </div>
                  ) : (
                    <FreeNumberInput
                      min={item.powerMin}
                      max={item.powerMax}
                      fallback={item.defaultPower}
                      allowDecimal={Boolean(item.allowDecimalPower)}
                      value={rule.power}
                      onChangeValue={(v) => updateRelic(item.key, { power: v })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                    />
                  )}
                </div>
              </div>

              {/* Controles extras da Bênção Carmesim (duração em minutos + recarga em horas) */}
              {item.key === 'pix_blessing' && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800/70">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-rose-300/80 font-bold mb-1">
                      Duração (minutos)
                    </label>
                    <FreeNumberInput
                      min={1}
                      max={1440}
                      fallback={30}
                      value={config.pix_blessing_duration_minutes}
                      onChangeValue={(v) =>
                        setConfig((prev) => ({ ...prev, pix_blessing_duration_minutes: v }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-rose-500/40 text-xs font-mono text-white focus:border-rose-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                      Recarga (h · 0=livre)
                    </label>
                    <FreeNumberInput
                      min={0}
                      max={720}
                      fallback={24}
                      value={config.pix_blessing_cooldown_hours}
                      onChangeValue={(v) =>
                        setConfig((prev) => ({ ...prev, pix_blessing_cooldown_hours: v }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {item.key === 'blood_nullifier' && (
                <div className="pt-1 border-t border-zinc-800/80">
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                    Recarga individual (horas · padrão 48h = 2 dias)
                  </label>
                  <FreeNumberInput
                    min={0}
                    max={720}
                    fallback={48}
                    value={config.blood_nullifier_cooldown_hours}
                    onChangeValue={(v) =>
                      setConfig((prev) => ({ ...prev, blood_nullifier_cooldown_hours: v }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                  />
                </div>
              )}

              {item.key === 'crimson_cloak' && (
                <div className="pt-1 border-t border-zinc-800/80">
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                    Recarga individual (horas · padrão 48h = 2 dias)
                  </label>
                  <FreeNumberInput
                    min={0}
                    max={720}
                    fallback={48}
                    value={config.crimson_cloak_cooldown_hours}
                    onChangeValue={(v) =>
                      setConfig((prev) => ({ ...prev, crimson_cloak_cooldown_hours: v }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                  />
                </div>
              )}

              {item.key === 'crimson_jester' && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800/80">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                      Chance Drop Check-in (%)
                    </label>
                    <FreeNumberInput
                      min={0}
                      max={100}
                      fallback={5}
                      value={config.crimson_jester_drop_chance_percent}
                      onChangeValue={(v) =>
                        setConfig((prev) => ({ ...prev, crimson_jester_drop_chance_percent: v }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                      Recarga (h · 96h = 4d)
                    </label>
                    <FreeNumberInput
                      min={0}
                      max={720}
                      fallback={96}
                      value={config.crimson_jester_cooldown_hours}
                      onChangeValue={(v) =>
                        setConfig((prev) => ({ ...prev, crimson_jester_cooldown_hours: v }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {item.key === 'total_reset' && (
                <div className="pt-1 border-t border-zinc-800/80">
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                    Recarga individual (horas · padrão 72h = 3 dias)
                  </label>
                  <FreeNumberInput
                    min={0}
                    max={720}
                    fallback={72}
                    value={config.total_reset_cooldown_hours}
                    onChangeValue={(v) =>
                      setConfig((prev) => ({ ...prev, total_reset_cooldown_hours: v }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                  />
                </div>
              )}

              {item.key === 'crimson_moonlight' && (
                <div className="pt-1 border-t border-zinc-800/80">
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                    Recarga individual (horas · padrão 24h = 1 dia)
                  </label>
                  <FreeNumberInput
                    min={0}
                    max={720}
                    fallback={24}
                    value={config.crimson_moonlight_cooldown_hours}
                    onChangeValue={(v) =>
                      setConfig((prev) => ({ ...prev, crimson_moonlight_cooldown_hours: v }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                  />
                </div>
              )}

              {item.key === 'crimson_metamorphosis' && (
                <div className="pt-1 border-t border-zinc-800/80">
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                    Recarga individual (horas · padrão 48h = 2 dias)
                  </label>
                  <FreeNumberInput
                    min={0}
                    max={720}
                    fallback={48}
                    value={config.crimson_metamorphosis_cooldown_hours}
                    onChangeValue={(v) =>
                      setConfig((prev) => ({ ...prev, crimson_metamorphosis_cooldown_hours: v }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-lycoris-500 focus:outline-none"
                  />
                </div>
              )}

              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rule.droppable}
                  onChange={(e) => updateRelic(item.key, { droppable: e.target.checked })}
                  className="w-3.5 h-3.5 accent-amber-500"
                />
                Pode cair como recompensa grátis do Check-in
              </label>
            </div>
          );
        })}
      </div>
      </div>
      )}

      {/* Sub-aba: Presentear Relíquia ou Selo do Mercador (Página dedicada em 2 colunas) */}
      {adminSubTab === 'gift' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Coluna Esquerda: Destinatário com busca otimizada */}
          <div className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <LycorisGiftIcon className="w-5 h-5 shrink-0" />
                  1. Escolher Destinatário
                </h4>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Busque por nick ou @usuario vinculado — 1 toque na lista seleciona o jogador.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-mono font-bold text-zinc-300">
                {giftFilteredSupporters.length} {giftFilteredSupporters.length === 1 ? 'resultado' : 'resultados'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={giftSearch}
                  onChange={(e) => setGiftSearch(e.target.value)}
                  onKeyDown={(e) => {
                    const list = giftFilteredSupporters.slice(0, 80);
                    if (e.key === 'Escape') {
                      setGiftSearch('');
                      setGiftHighlightIdx(0);
                    } else if (e.key === 'ArrowDown' && list.length > 0) {
                      e.preventDefault();
                      setGiftHighlightIdx((prev) => (prev + 1) % list.length);
                    } else if (e.key === 'ArrowUp' && list.length > 0) {
                      e.preventDefault();
                      setGiftHighlightIdx((prev) => (prev - 1 + list.length) % list.length);
                    } else if (e.key === 'Enter' && list.length > 0) {
                      e.preventDefault();
                      const picked = list[Math.min(giftHighlightIdx, list.length - 1)];
                      if (picked) setGiftSupporterId(picked.id);
                    }
                  }}
                  placeholder="Digite o nick ou @usuario..."
                  aria-label="Buscar destinatário por nick ou @usuario"
                  className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
                />
                {giftSearch && (
                  <button
                    type="button"
                    onClick={() => setGiftSearch('')}
                    aria-label="Limpar busca de destinatário"
                    className="absolute right-2.5 p-1 rounded text-zinc-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setGiftOnlyLinked((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                  giftOnlyLinked
                    ? 'bg-emerald-950/75 border-emerald-500/60 text-emerald-200'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Só vinculadas ({linkedSupportersCount})</span>
              </button>
            </div>

            <div className="max-h-[380px] overflow-y-auto rounded-xl border border-zinc-800/90 bg-black/50 divide-y divide-zinc-800/70">
              {giftFilteredSupporters.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-zinc-500">
                  Nenhum participante encontrado
                  {giftSearch ? ` para "${giftSearch}"` : ''}
                  {giftOnlyLinked ? ' com carteira vinculada' : ''}.
                </div>
              ) : (
                giftFilteredSupporters.slice(0, 80).map((s, idx) => {
                  const isSelected = s.id === giftSupporterId;
                  const isHighlighted = idx === giftHighlightIdx;
                  const isLinked = s.wallet_link_status === 'linked';
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onMouseEnter={() => setGiftHighlightIdx(idx)}
                      onClick={() => setGiftSupporterId(s.id)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 transition-colors ${
                        isSelected
                          ? 'bg-amber-950/60 border-l-2 border-l-gothic-gold text-white'
                          : isHighlighted
                          ? 'bg-zinc-900/90 text-zinc-100'
                          : 'text-zinc-200 hover:bg-zinc-900/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-xs font-bold truncate ${
                              isSelected ? 'text-gothic-gold' : 'text-white'
                            }`}
                          >
                            {s.display_nick}
                          </span>
                          {isLinked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold shrink-0">
                              <Link2 className="w-2.5 h-2.5 shrink-0" />
                              {s.wallet_link_username
                                ? `@${s.wallet_link_username.replace(/^@/, '')}`
                                : 'Vinculada'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700/80 text-zinc-400 text-[9px] font-semibold shrink-0">
                              Sem vínculo
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-mono text-zinc-400">
                          Saldo: {Number(s.balance || 0).toLocaleString('pt-BR')} {currencyName}
                        </p>
                      </div>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded-full bg-gothic-gold text-black text-[10px] font-extrabold shrink-0">
                          Selecionado
                        </span>
                      )}
                    </button>
                  );
                })
              )}
              {giftFilteredSupporters.length > 80 && (
                <div className="px-3 py-2 text-[10px] text-zinc-500 text-center">
                  Mostrando 80 de {giftFilteredSupporters.length} — refine o nick ou @usuario
                </div>
              )}
            </div>
          </div>

          {/* Coluna Direita: Relíquia, Quantidade & Envio */}
          <div className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-gothic-gold shrink-0" />
                  2. Escolher Relíquia & Enviar
                </h4>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Toque na relíquia desejada, defina a quantidade e entregue na mochila.
                </p>
              </div>
            </div>

            {/* Chips de filtro de categoria da relíquia */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `Todas (${relicCounts.all})` },
                  { id: 'curse', label: `Maldições (${relicCounts.curse})` },
                  { id: 'defense', label: `Defesas (${relicCounts.defense})` },
                  { id: 'buff', label: `Buffs (${relicCounts.buff})` },
                ] as Array<{ id: RelicCategoryFilter; label: string }>
              ).map((chip) => {
                const active = giftCatFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setGiftCatFilter(chip.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                      active
                        ? 'bg-lycoris-600/90 border-lycoris-400 text-white'
                        : 'bg-black/60 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Grade visual de relíquias */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[250px] overflow-y-auto pr-1">
              {giftFilteredRelics.map((r) => {
                const rCopy = formatGrimoireRelicCopy(
                  r.key,
                  config.relics_settings[r.key]?.power,
                  currencyName,
                  {
                    pixDurationMinutes: config.pix_blessing_duration_minutes,
                    pixCooldownHours: config.pix_blessing_cooldown_hours,
                    totalResetCooldownHours: config.total_reset_cooldown_hours,
                    crimsonMoonlightCooldownHours: config.crimson_moonlight_cooldown_hours,
                  }
                );
                const selected = giftRelicKey === r.key;
                const catText =
                  r.category === 'curse'
                    ? 'text-rose-300'
                    : r.category === 'defense'
                    ? 'text-sky-300'
                    : 'text-amber-300';
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setGiftRelicKey(r.key)}
                    className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-all ${
                      selected
                        ? 'bg-amber-950/55 border-gothic-gold shadow-md'
                        : 'bg-black/55 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <span className="w-8 h-8 rounded-lg overflow-hidden border border-zinc-700/80 shrink-0 bg-black">
                      <GrimoireRelicIcon relicKey={r.key} className="w-full h-full object-cover" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                        {rCopy.name}
                      </p>
                      <p className={`text-[9px] font-bold uppercase tracking-wide ${catText}`}>
                        {r.category === 'curse'
                          ? 'Maldição'
                          : r.category === 'defense'
                          ? 'Defesa'
                          : 'Buff'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Quantidade + botões rápidos */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-zinc-800/80">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-zinc-300">Quantidade:</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={giftQty}
                  onChange={(e) => setGiftQty(e.target.value.replace(/\D+/g, ''))}
                  onBlur={() => {
                    const n = Math.min(50, Math.max(1, Number(giftQty) || 1));
                    setGiftQty(String(n));
                  }}
                  title="Quantidade"
                  className="w-16 px-2 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono font-bold text-white text-center focus:border-gothic-gold focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {['1', '2', '3', '5'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setGiftQty(q)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold transition-colors ${
                      giftQty === q
                        ? 'bg-gothic-gold text-black border-gothic-gold'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {q}x
                  </button>
                ))}
              </div>
            </div>

            {giftRelicKey === 'merchant_seal' && (
              <div className="rounded-xl bg-amber-950/35 border border-gothic-gold/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-200 font-semibold inline-flex items-center gap-1.5">
                  <GrimoireRelicIcon
                    relicKey="merchant_seal"
                    className="w-4 h-4 rounded object-cover shrink-0"
                  />
                  Desconto personalizado deste ticket (% OFF):
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={giftDiscountPct}
                    onChange={(e) => setGiftDiscountPct(e.target.value.replace(/\D+/g, ''))}
                    onBlur={() => {
                      const n = Math.min(95, Math.max(1, Number(giftDiscountPct) || 25));
                      setGiftDiscountPct(String(n));
                    }}
                    className="w-16 px-2 py-1 rounded-lg bg-black border border-gothic-gold/60 text-xs font-mono font-bold text-gothic-gold text-center focus:outline-none"
                  />
                  <span className="text-gothic-gold font-bold">%</span>
                </div>
              </div>
            )}

            {/* Resumo do envio */}
            <div className="rounded-xl bg-black/60 border border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg overflow-hidden border border-gothic-gold/45 shrink-0 bg-black">
                  <GrimoireRelicIcon
                    relicKey={giftRelicKey}
                    className="w-full h-full object-cover"
                  />
                </span>
                <div className="min-w-0">
                  <p className="text-white font-bold truncate">
                    {Math.max(1, Math.min(50, Number(giftQty) || 1))}x{' '}
                    {formatGrimoireRelicCopy(
                      giftRelicKey,
                      config.relics_settings[giftRelicKey]?.power,
                      currencyName,
                      {
                        pixDurationMinutes: config.pix_blessing_duration_minutes,
                        pixCooldownHours: config.pix_blessing_cooldown_hours,
                        totalResetCooldownHours: config.total_reset_cooldown_hours,
                        crimsonMoonlightCooldownHours: config.crimson_moonlight_cooldown_hours,
                      }
                    ).name}
                    {giftRelicKey === 'merchant_seal'
                      ? ` (-${Math.max(1, Math.min(95, Number(giftDiscountPct) || 25))}%)`
                      : ''}
                  </p>
                  {giftSelectedSupporter ? (
                    <p className="text-[11px] text-zinc-400 truncate">
                      Para{' '}
                      <strong className="text-gothic-gold">
                        {giftSelectedSupporter.display_nick}
                      </strong>{' '}
                      · já possui <strong className="text-zinc-200">{giftSelectedOwnedQty}x</strong>{' '}
                      na mochila
                    </p>
                  ) : (
                    <p className="text-[11px] text-rose-300">
                      Selecione um destinatário na lista ao lado.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={gifting || !giftSupporterId}
              onClick={handleGift}
              className="w-full px-4 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-45 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg"
            >
              <LycorisGiftIcon className="w-4 h-4 shrink-0" />
              <span>{gifting ? 'Enviando presente...' : 'Enviar Presente'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-aba: Crônicas do Jardim (Visão de Mestre exclusiva Admin) */}
      {adminSubTab === 'chronicles' && (
        <div className="space-y-4">
          {pendingCurses.length > 0 && (
            <div className="rounded-2xl bg-rose-950/25 border border-rose-500/40 p-4 space-y-2.5">
              <p className="text-xs font-extrabold text-rose-200 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-rose-300 shrink-0" />
                Maldições Pairando Agora ({pendingCurses.length})
              </p>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {pendingCurses.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-black/55 border border-rose-500/30 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      {isValidRelicKey(c.relic_key) && (
                        <span className="w-6 h-6 rounded-md overflow-hidden border border-rose-500/40 shrink-0 bg-black">
                          <GrimoireRelicIcon
                            relicKey={c.relic_key}
                            className="w-full h-full object-cover"
                          />
                        </span>
                      )}
                      <span className="text-zinc-200 inline-flex items-center gap-1.5 flex-wrap">
                        <strong className="text-white">{c.attacker_nick}</strong>
                        {c.disguised_as_nick && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-950/90 border border-rose-400/50 text-rose-200 text-[9px] font-bold">
                            Metamorfose · Real: {c.attacker_nick} (como {c.disguised_as_nick})
                          </span>
                        )}
                        {c.is_anonymous && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-950/90 border border-indigo-400/50 text-indigo-200 text-[9px] font-bold">
                            <Ghost className="w-3 h-3 shrink-0" />
                            Anônimo p/ público
                          </span>
                        )}
                        <span className="text-zinc-500">→</span>
                        <strong className="text-rose-200">{c.target_nick}</strong>
                        <span className="text-zinc-400">
                          (
                          {isValidRelicKey(c.relic_key)
                            ? GRIMOIRE_RELIC_MAP[c.relic_key].name
                            : c.relic_key}
                          )
                        </span>
                      </span>
                    </div>
                    <span className="text-rose-300 font-mono font-bold shrink-0">
                      cai em {formatGrimoireCountdown(c.expires_at, nowMs)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h4 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-gothic-gold shrink-0" />
                  Crônicas do Jardim — Visão de Mestre
                </h4>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Inspecione o histórico geral ou filtre um jogador específico (até 150 eventos),
                  revelando ações secretas da Lupa Carmesim e autores ocultos sob Véu das Sombras.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-full bg-purple-950/60 border border-purple-500/40 text-purple-200 text-[10px] font-bold inline-flex items-center gap-1">
                  <Eye className="w-3 h-3 shrink-0" />
                  Visão de Mestre Ativa
                </span>
              </div>
            </div>

            {/* Barra de filtro por jogador + chips de tipo */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <SearchableSupporterSelect
                  supporters={supporters}
                  value={chronicleSupporterId}
                  onChange={handleChronicleSupporterChange}
                  currencyName={currencyName}
                  allowAllLabel="Todos os jogadores"
                  placeholder="Filtrar por nick ou @usuario..."
                  className="md:col-span-6"
                />
                <div className="md:col-span-6 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                  {loadingChronicles ? (
                    <span className="inline-flex items-center gap-1.5 text-gothic-gold font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Buscando crônicas...
                    </span>
                  ) : (
                    <span>
                      Exibindo{' '}
                      <strong className="text-white">{filteredChronicleEvents.length}</strong> de{' '}
                      <strong className="text-zinc-200">{recentEvents.length}</strong>{' '}
                      {chronicleSupporterNick
                        ? `eventos de ${chronicleSupporterNick}`
                        : 'eventos recentes'}
                    </span>
                  )}
                  {chronicleSupporterId && (
                    <button
                      type="button"
                      onClick={() => handleChronicleSupporterChange('')}
                      className="px-2 py-0.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[10px] font-bold"
                    >
                      Ver todos
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'attacks', label: 'Ataques' },
                    { id: 'defenses', label: 'Defesas' },
                    { id: 'buffs', label: 'Buffs' },
                    { id: 'drops', label: 'Drops & Baú' },
                    { id: 'encounters', label: 'Eventos' },
                    { id: 'secrets', label: 'Secretos' },
                  ] as Array<{ id: ChronicleTypeFilter; label: string }>
                ).map((chip) => {
                  const active = chronicleTypeFilter === chip.id;
                  const count = chronicleTypeCounts[chip.id];
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setChronicleTypeFilter(chip.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 transition-colors ${
                        active
                          ? chip.id === 'secrets'
                            ? 'bg-purple-900/90 border-purple-400 text-purple-100'
                            : 'bg-lycoris-600/90 border-lycoris-400 text-white'
                          : 'bg-black/60 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                      }`}
                    >
                      {chip.id === 'secrets' && <EyeOff className="w-3 h-3 shrink-0" />}
                      <span>
                        {chip.label} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredChronicleEvents.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                {loadingChronicles
                  ? 'Carregando registros...'
                  : 'Nenhum evento encontrado para este filtro.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {filteredChronicleEvents.map((ev) => {
                  const isSecret = ev.event_type === 'lens_recon' || Boolean(ev.is_secret);
                  const hasRealActor = Boolean(ev.real_actor_nick);
                  const formattedTime = formatChronicleTime(ev.created_at);
                  return (
                    <div
                      key={ev.id}
                      className={`rounded-xl border px-3 py-2.5 flex items-start gap-2.5 text-[11px] ${
                        isSecret
                          ? 'bg-purple-950/25 border-purple-500/40'
                          : hasRealActor
                          ? 'bg-indigo-950/20 border-indigo-500/35'
                          : 'bg-black/55 border-zinc-800/90'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-lg overflow-hidden border border-zinc-700/80 shrink-0 bg-black flex items-center justify-center mt-0.5">
                        {isValidRelicKey(ev.relic_key) ? (
                          <GrimoireRelicIcon
                            relicKey={ev.relic_key}
                            className="w-full h-full object-cover"
                          />
                        ) : ev.event_type === 'encounter' ? (
                          <Sparkles className="w-4 h-4 text-gothic-gold" />
                        ) : (
                          <GrimoireBookIcon className="w-full h-full object-cover" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {isSecret && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-400/50 text-purple-200 text-[9px] font-bold shrink-0">
                                <EyeOff className="w-2.5 h-2.5 shrink-0" />
                                Secreto
                              </span>
                            )}
                            {hasRealActor && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${
                                  ev.disguised_as_nick
                                    ? 'bg-rose-950/90 border-rose-400/50 text-rose-200'
                                    : 'bg-indigo-950/90 border-indigo-400/50 text-indigo-200'
                                }`}
                              >
                                <Ghost className="w-2.5 h-2.5 shrink-0" />
                                {ev.disguised_as_nick
                                  ? `Metamorfose · Real: ${ev.real_actor_nick} (como ${ev.disguised_as_nick})`
                                  : `Véu · Real: ${ev.real_actor_nick}`}
                              </span>
                            )}
                            <span className="font-bold text-white break-words">
                              {stripEmojis(ev.headline)}
                            </span>
                          </div>
                          {formattedTime && (
                            <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                              {formattedTime}
                            </span>
                          )}
                        </div>
                        {ev.detail && (
                          <p className="text-zinc-400 leading-relaxed break-words">
                            {stripEmojis(ev.detail)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-aba: Mochilas dos Participantes (Visualização + Edição completa pelo Admin/Mestre) */}
      {adminSubTab === 'backpacks' && (
      <div className="rounded-2xl bg-zinc-950/85 border border-gothic-gold/30 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h4 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Backpack className="w-4 h-4 text-gothic-gold" />
              Mochilas dos Participantes ({filteredBackpacks.length})
            </h4>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Consulte e edite as relíquias, cupons Selo do Mercador e buffs ativos de cada
              apoiador desta loja.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={backpackSearch}
                onChange={(e) => setBackpackSearch(e.target.value)}
                placeholder="Buscar participante..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/70 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyWithItems}
                onChange={(e) => setOnlyWithItems(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500"
              />
              Só com itens/buffs
            </label>
          </div>
        </div>

        {filteredBackpacks.length === 0 ? (
          <p className="text-xs text-zinc-500 text-center py-6">
            {onlyWithItems
              ? 'Nenhum participante com itens ou buffs ativos encontrado neste filtro.'
              : 'Nenhum participante encontrado.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
            {filteredBackpacks.map((bp) => {
              const relicEntries = Object.entries(bp.inventory)
                .filter(([k, q]) => isValidRelicKey(k) && Number(q) > 0)
                .map(([k, q]) => ({ key: k as GrimoireRelicKey, qty: Number(q) }));

              const st = bp.state;
              const activePills: Array<{ relicKey: GrimoireRelicKey; label: string }> = [];
              if (st?.pix_boost_until && new Date(st.pix_boost_until).getTime() > nowMs) {
                activePills.push({
                  relicKey: 'pix_blessing',
                  label: `PIX ${st.pix_boost_multiplier}x • ${formatGrimoireCountdown(st.pix_boost_until, nowMs)}`,
                });
              }
              if (st?.barrier_until && new Date(st.barrier_until).getTime() > nowMs) {
                activePills.push({
                  relicKey: 'petal_barrier',
                  label: `Barreira • ${formatGrimoireCountdown(st.barrier_until, nowMs)}`,
                });
              }
              if (st?.mirror_armed && (!st.mirror_until || new Date(st.mirror_until).getTime() > nowMs)) {
                activePills.push({
                  relicKey: 'lycoris_mirror',
                  label: st.mirror_until
                    ? `Espelho • ${formatGrimoireCountdown(st.mirror_until, nowMs)}`
                    : 'Espelho',
                });
              }
              if (st?.cloak_until && new Date(st.cloak_until).getTime() > nowMs) {
                activePills.push({
                  relicKey: 'crimson_cloak',
                  label: `Manto • ${formatGrimoireCountdown(st.cloak_until, nowMs)}`,
                });
              }
              if (st?.elixir_2x_active) {
                activePills.push({ relicKey: 'crimson_elixir', label: 'Elixir 2x' });
              }
              if (st?.shadow_veil_armed) {
                activePills.push({ relicKey: 'shadow_veil', label: 'Véu' });
              }
              if (st?.disguised_as_nick) {
                activePills.push({
                  relicKey: 'crimson_metamorphosis',
                  label: `Disfarce: ${st.disguised_as_nick}`,
                });
              }
              if (st && st.active_discount_percent > 0) {
                activePills.push({
                  relicKey: 'merchant_seal',
                  label: `-${st.active_discount_percent}% OFF`,
                });
              }
              if (st?.fog_active) {
                activePills.push({ relicKey: 'fog_curse', label: 'Névoa' });
              }
              if (st?.blood_seal_active) {
                activePills.push({ relicKey: 'blood_seal', label: 'Selo de Sangue' });
              }
              const actionsUsed = Number(bp.actionsUsedToday || 0);
              const resettingActions = busyBagKey === `reset_actions:${bp.supporter_id}`;

              return (
                <div
                  key={bp.supporter_id}
                  className="rounded-2xl bg-black/55 border border-zinc-800/90 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/70 pb-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">
                        {bp.display_nick}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          Saldo: {bp.balance.toLocaleString('pt-BR')} {currencyName}
                        </span>
                        <span>•</span>
                        <span>
                          <span className="text-gothic-gold font-bold">{bp.totalItems}</span>{' '}
                          {bp.totalItems === 1 ? 'item' : 'itens'}
                        </span>
                        <span>•</span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            actionsUsed >= config.daily_attack_limit
                              ? 'text-rose-300 font-bold'
                              : 'text-zinc-300'
                          }`}
                        >
                          <GrimoireActionIcon className="w-3 h-3 shrink-0" />
                          {actionsUsed}/{config.daily_attack_limit} ações hoje
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={resettingActions || actionsUsed === 0}
                        onClick={() => handleResetDailyActions(bp.supporter_id, bp.display_nick)}
                        title="Zerar contador de ações diárias deste apoiador"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-200 text-[10px] font-bold"
                      >
                        <RotateCcw className={`w-3 h-3 ${resettingActions ? 'animate-spin' : ''}`} />
                        Zerar ações
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGiftSupporterId(bp.supporter_id);
                          setAdminSubTab('gift');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900/70 border border-gothic-gold/45 text-gothic-gold text-[10px] font-bold"
                      >
                        <LycorisGiftIcon className="w-3 h-3 shrink-0" />
                        Presentear
                      </button>
                    </div>
                  </div>

                  {activePills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activePills.map((p) => (
                        <span
                          key={`${p.relicKey}:${p.label}`}
                          className="pl-1 pr-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <GrimoireRelicIcon
                            relicKey={p.relicKey}
                            className="w-4 h-4 rounded-full object-cover shrink-0"
                          />
                          <span>{p.label}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {bp.discountTickets.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] uppercase tracking-wider font-bold text-gothic-gold">
                        Cupons Selo do Mercador ({bp.discountTickets.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {bp.discountTickets.map((t) => {
                          const busy = busyBagKey === `ticket:${t.id}`;
                          return (
                            <span
                              key={t.id}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-950/45 border border-gothic-gold/45 text-[11px] font-bold text-gothic-gold"
                            >
                              <GrimoireRelicIcon
                                relicKey="merchant_seal"
                                className="w-4 h-4 rounded object-cover"
                              />
                              -{t.discount_percent}% OFF
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteTicket(t.id)}
                                title="Revogar cupom"
                                className="p-0.5 rounded hover:bg-rose-900/70 text-rose-300 disabled:opacity-40"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {relicEntries.length > 0 ? (
                    <div className="space-y-1.5">
                      {relicEntries.map(({ key, qty }) => {
                        const meta = GRIMOIRE_RELIC_MAP[key];
                        const busy = busyBagKey === `${bp.supporter_id}:${key}`;
                        return (
                          <div
                            key={key}
                            className="rounded-xl bg-zinc-950/90 border border-zinc-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-md overflow-hidden border border-zinc-700 shrink-0">
                                <GrimoireRelicIcon
                                  relicKey={key}
                                  className="w-full h-full object-cover"
                                />
                              </span>
                              <span className="truncate font-semibold text-zinc-100">
                                {meta.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetRelicQty(bp.supporter_id, key, qty - 1)}
                                title="Remover 1"
                                className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 inline-flex items-center justify-center disabled:opacity-40"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center font-mono font-extrabold text-gothic-gold">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetRelicQty(bp.supporter_id, key, qty + 1)}
                                title="Adicionar 1"
                                className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 inline-flex items-center justify-center disabled:opacity-40"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetRelicQty(bp.supporter_id, key, 0)}
                                title="Remover tudo desta relíquia"
                                className="w-6 h-6 rounded-md bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-300 inline-flex items-center justify-center disabled:opacity-40 ml-0.5"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : bp.discountTickets.length === 0 ? (
                    <p className="text-[11px] text-zinc-500 italic">Mochila vazia.</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Sub-aba: Lycoris TCG (Álbum, Lotes, Drops Independentes, Trocas e Presentes) */}
      {adminSubTab === 'tcg' && (
        <GrimoireTcgAdminTab
          currencyName={currencyName}
          supporters={supporters}
          onNotify={stableNotify}
        />
      )}

      <GrimoireLootboxOverlay
        drop={testLootboxDrop}
        onClose={() => setTestLootboxDrop(null)}
      />
    </div>
  );
}
