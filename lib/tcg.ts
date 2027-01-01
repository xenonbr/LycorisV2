import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export type TcgRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type TcgDropMode = 'every_n_days' | 'specific_streak_days' | 'weekdays';
export type TcgPackSource = 'checkin' | 'shop_buy' | 'admin_gift';
export type TcgTradeStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'expired';

export const TCG_RARITIES: TcgRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export const TCG_ASSETS = {
  packClosed: '/icons/grimoire/tcg/tcg_pack_closed.webp',
  packOpen: '/icons/grimoire/tcg/tcg_pack_open.webp',
  cardBack: '/icons/grimoire/tcg/tcg_card_back.webp',
} as const;

export const TCG_WEEKDAY_LABELS: Array<{ value: number; short: string; label: string }> = [
  { value: 0, short: 'Dom', label: 'Domingo' },
  { value: 1, short: 'Seg', label: 'Segunda' },
  { value: 2, short: 'Ter', label: 'Terça' },
  { value: 3, short: 'Qua', label: 'Quarta' },
  { value: 4, short: 'Qui', label: 'Quinta' },
  { value: 5, short: 'Sex', label: 'Sexta' },
  { value: 6, short: 'Sáb', label: 'Sábado' },
];

export interface TcgRarityMeta {
  key: TcgRarity;
  label: string;
  shortLabel: string;
  colorHex: string;
  borderCls: string;
  badgeCls: string;
  glowShadow: string;
  revealDelayMs: number;
  defaultOdds: number;
  defaultDisenchant: number;
  isChameleon?: boolean;
}

export const TCG_RARITY_META: Record<TcgRarity, TcgRarityMeta> = {
  common: {
    key: 'common',
    label: 'Comum',
    shortLabel: 'Comum',
    colorHex: '#94A3B8',
    borderCls: 'border-zinc-500/70',
    badgeCls: 'bg-zinc-900/90 border-zinc-500/60 text-zinc-200',
    glowShadow: '0 0 22px -8px rgba(148, 163, 184, 0.55)',
    revealDelayMs: 0,
    defaultOdds: 55,
    defaultDisenchant: 10,
  },
  uncommon: {
    key: 'uncommon',
    label: 'Incomum',
    shortLabel: 'Incomum',
    colorHex: '#10B981',
    borderCls: 'border-emerald-400/80',
    badgeCls: 'bg-emerald-950/90 border-emerald-400/65 text-emerald-200',
    glowShadow: '0 0 28px -8px rgba(16, 185, 129, 0.7)',
    revealDelayMs: 110,
    defaultOdds: 26,
    defaultDisenchant: 25,
  },
  rare: {
    key: 'rare',
    label: 'Rara',
    shortLabel: 'Rara',
    colorHex: '#38BDF8',
    borderCls: 'border-sky-400/85',
    badgeCls: 'bg-sky-950/90 border-sky-400/70 text-sky-200',
    glowShadow: '0 0 34px -6px rgba(56, 189, 248, 0.85)',
    revealDelayMs: 180,
    defaultOdds: 12,
    defaultDisenchant: 60,
  },
  epic: {
    key: 'epic',
    label: 'Épica',
    shortLabel: 'Épica',
    colorHex: '#A855F7',
    borderCls: 'border-purple-400/90',
    badgeCls: 'bg-purple-950/90 border-purple-400/75 text-purple-100',
    glowShadow: '0 0 42px -6px rgba(168, 85, 247, 0.9)',
    revealDelayMs: 280,
    defaultOdds: 5.5,
    defaultDisenchant: 150,
  },
  legendary: {
    key: 'legendary',
    label: 'Carmesim',
    shortLabel: 'Carmesim',
    colorHex: '#E11D48',
    borderCls: 'border-amber-200/85',
    badgeCls: 'lycoris-legendary-badge border-white/60',
    glowShadow: '0 0 54px -4px rgba(225, 29, 72, 0.85), 0 0 32px -6px rgba(218, 175, 55, 0.75)',
    revealDelayMs: 450,
    defaultOdds: 1.5,
    defaultDisenchant: 400,
    isChameleon: true,
  },
};

export interface TcgConfig {
  owner_id: string;
  is_enabled: boolean;
  cards_per_pack: number;
  pack_shop_enabled: boolean;
  pack_shop_price: number;
  pack_daily_buy_limit: number;
  drop_enabled: boolean;
  drop_mode: TcgDropMode;
  drop_every_days: number;
  drop_streak_days: number[];
  drop_weekdays: number[];
  rarity_odds: Record<TcgRarity, number>;
  disenchant_values: Record<TcgRarity, number>;
  trades_enabled: boolean;
  daily_trade_limit: number;
  trade_expiry_hours: number;
  only_duplicates_tradeable: boolean;
  allow_disenchant_last_copy: boolean;
  last_slot_rare_boost: boolean;
  default_pack_closed_url?: string | null;
  default_pack_open_url?: string | null;
  updated_at?: string;
}

export interface TcgSet {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  description: string;
  cover_image_url?: string | null;
  pack_closed_url?: string | null;
  pack_open_url?: string | null;
  is_active: boolean;
  allow_shop_buy?: boolean;
  allow_checkin_drop?: boolean;
  /** Preco individual do pacotinho na loja (null = usa o preco padrao global). */
  pack_price?: number | null;
  /** Peso relativo no sorteio da edicao do drop diario (1-10000, padrao 100). */
  checkin_drop_weight?: number;
  sort_order: number;
  created_at?: string;
}

export const TCG_DEFAULT_DROP_WEIGHT = 100;

/** Preco efetivo do pacotinho de uma colecao (individual ou padrao global). */
export function getTcgSetPackPrice(
  set: Pick<TcgSet, 'pack_price'> | null | undefined,
  config: Pick<TcgConfig, 'pack_shop_price'> | null | undefined
): number {
  const own = set?.pack_price;
  if (typeof own === 'number' && Number.isFinite(own) && own >= 0) return Math.round(own);
  return Math.max(0, Math.round(Number(config?.pack_shop_price ?? 150)));
}

export type TcgSetOriginKey =
  | 'paused'
  | 'both'
  | 'drop_only'
  | 'shop_only'
  | 'event_only';

export function getTcgSetOriginMeta(
  set: Pick<TcgSet, 'is_active' | 'allow_shop_buy' | 'allow_checkin_drop'>
): {
  key: TcgSetOriginKey;
  label: string;
  shortLabel: string;
  badgeCls: string;
} {
  if (!set.is_active) {
    return {
      key: 'paused',
      label: 'Pausada',
      shortLabel: 'Pausada',
      badgeCls: 'bg-zinc-900/90 border-zinc-600/60 text-zinc-300',
    };
  }
  const shop = set.allow_shop_buy !== false;
  const checkin = set.allow_checkin_drop !== false;
  if (shop && checkin) {
    return {
      key: 'both',
      label: 'Loja + Drops',
      shortLabel: 'Loja + Drops',
      badgeCls: 'bg-emerald-950/85 border-emerald-500/50 text-emerald-200',
    };
  }
  if (!shop && checkin) {
    return {
      key: 'drop_only',
      label: 'Somente Drops',
      shortLabel: 'Somente Drops',
      badgeCls: 'bg-sky-950/85 border-sky-400/55 text-sky-200',
    };
  }
  if (shop && !checkin) {
    return {
      key: 'shop_only',
      label: 'Somente Loja',
      shortLabel: 'Somente Loja',
      badgeCls: 'bg-amber-950/85 border-amber-400/55 text-amber-200',
    };
  }
  return {
    key: 'event_only',
    label: 'Exclusivo de Eventos',
    shortLabel: 'Exclusivo de Eventos',
    badgeCls: 'bg-purple-950/85 border-purple-400/55 text-purple-200',
  };
}

export interface TcgCard {
  id: string;
  owner_id?: string;
  set_id: string;
  card_number: number;
  name: string;
  rarity: TcgRarity;
  image_url: string | null;
  raw_image_url?: string;
  owned?: boolean;
  flavor_text: string;
  element_tag: string;
  custom_disenchant_value?: number | null;
  max_supply?: number | null;
  supply_count?: number;
  is_active: boolean;
  droppable: boolean;
  created_at?: string;
}

export interface TcgUserPack {
  id: string;
  set_id: string | null;
  cards_count: number;
  source: TcgPackSource;
  created_at: string;
}

export interface TcgUserCard {
  card_id: string;
  quantity: number;
  locked_qty: number;
  first_obtained_at?: string;
}

export interface TcgOpenedCard {
  slot: number;
  id: string;
  set_id: string;
  set_name: string;
  card_number: number;
  name: string;
  rarity: TcgRarity;
  image_url: string | null;
  flavor_text: string;
  element_tag: string;
  is_new: boolean;
  quantity_after: number;
  disenchant_value: number;
  max_supply?: number | null;
  supply_count?: number | null;
}

export interface TcgTradeRecord {
  id: string;
  proposer_id: string;
  proposer_nick?: string;
  target_id: string;
  target_nick?: string;
  offer_card_id: string;
  offer_qty: number;
  request_card_id: string;
  request_qty: number;
  status: TcgTradeStatus;
  note: string;
  expires_at: string;
  resolved_at?: string | null;
  created_at: string;
}

export interface TcgSharedCardInfo {
  id: string;
  set_id: string;
  card_number: number;
  name: string;
  rarity: TcgRarity;
  image_url: string | null;
  element_tag: string;
  max_supply?: number | null;
  supply_count?: number;
}

export interface TcgEventRecord {
  id: string;
  event_type: 'drop' | 'trade';
  actor_id?: string | null;
  actor_nick: string;
  target_id?: string | null;
  target_nick?: string | null;
  card_id?: string | null;
  card_number?: number | null;
  card_name?: string | null;
  card_rarity?: TcgRarity | null;
  set_id?: string | null;
  set_name?: string | null;
  quantity: number;
  is_limited: boolean;
  supply_used?: number | null;
  supply_max?: number | null;
  secondary_card_id?: string | null;
  secondary_card_name?: string | null;
  secondary_card_rarity?: TcgRarity | null;
  secondary_qty?: number | null;
  headline: string;
  detail: string;
  created_at: string;
  is_mine?: boolean;
}

export interface TcgCollectorCardEntry {
  card_id: string;
  quantity: number;
  locked_qty: number;
  available: number;
}

export interface TcgCollectorProfile {
  id: string;
  display_nick: string;
  is_me: boolean;
  unique_count: number;
  duplicates_count: number;
  available_count: number;
  cards: TcgCollectorCardEntry[];
}

export function resolveTcgPackImages(
  set?: Pick<TcgSet, 'pack_closed_url' | 'pack_open_url'> | null,
  config?: Pick<TcgConfig, 'default_pack_closed_url' | 'default_pack_open_url'> | null
): { closedUrl: string; openUrl: string; isCustom: boolean } {
  const setClosed = set?.pack_closed_url?.trim() || '';
  const setOpen = set?.pack_open_url?.trim() || '';
  if (setClosed) {
    return {
      closedUrl: setClosed,
      openUrl: setOpen || setClosed,
      isCustom: true,
    };
  }
  const cfgClosed = config?.default_pack_closed_url?.trim() || '';
  const cfgOpen = config?.default_pack_open_url?.trim() || '';
  if (cfgClosed) {
    return {
      closedUrl: cfgClosed,
      openUrl: cfgOpen || cfgClosed,
      isCustom: true,
    };
  }
  return {
    closedUrl: TCG_ASSETS.packClosed,
    openUrl: TCG_ASSETS.packOpen,
    isCustom: false,
  };
}

export interface TcgLimitedBadgeMeta {
  used: number;
  max: number;
  soldOut: boolean;
  isUnique: boolean;
  label: string;
  shortLabel: string;
  badgeCls: string;
}

export function getTcgLimitedBadgeMeta(
  card?: { max_supply?: number | null; supply_count?: number | null } | null
): TcgLimitedBadgeMeta | null {
  const max = Number(card?.max_supply ?? 0);
  if (!Number.isFinite(max) || max <= 0) return null;
  const used = Math.max(0, Math.round(Number(card?.supply_count ?? 0) || 0));
  const soldOut = used >= max;
  const isUnique = max === 1;
  const shortLabel = `${Math.min(used, max)}/${max}`;
  const label = soldOut
    ? isUnique
      ? '1/1 · ÚNICA'
      : `${shortLabel} · ESGOTADA`
    : isUnique
    ? `${shortLabel} · ÚNICA`
    : shortLabel;
  return {
    used,
    max,
    soldOut,
    isUnique,
    label,
    shortLabel,
    badgeCls: soldOut
      ? 'bg-rose-950/90 border-rose-400/75 text-rose-100'
      : isUnique
      ? 'bg-amber-950/90 border-gothic-gold/80 text-gothic-gold'
      : 'bg-amber-950/85 border-amber-400/65 text-amber-200',
  };
}

export function isValidTcgRarity(value: string): value is TcgRarity {
  return (TCG_RARITIES as string[]).includes(value);
}

export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function')
  );
}

export function buildDefaultRarityOdds(): Record<TcgRarity, number> {
  return {
    common: 55,
    uncommon: 26,
    rare: 12,
    epic: 5.5,
    legendary: 1.5,
  };
}

export function buildDefaultDisenchantValues(): Record<TcgRarity, number> {
  return {
    common: 10,
    uncommon: 25,
    rare: 60,
    epic: 150,
    legendary: 400,
  };
}

export function normalizeRarityOdds(raw: unknown): Record<TcgRarity, number> {
  const defaults = buildDefaultRarityOdds();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  for (const r of TCG_RARITIES) {
    const n = Number(obj[r]);
    if (Number.isFinite(n) && n >= 0 && n <= 100) {
      defaults[r] = Math.round(n * 100) / 100;
    }
  }
  return defaults;
}

export function normalizeDisenchantValues(raw: unknown): Record<TcgRarity, number> {
  const defaults = buildDefaultDisenchantValues();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  for (const r of TCG_RARITIES) {
    const n = Number(obj[r]);
    if (Number.isFinite(n) && n >= 0 && n <= 1_000_000) {
      defaults[r] = Math.round(n);
    }
  }
  return defaults;
}

export function normalizeIntArray(raw: unknown, min: number, max: number, fallback: number[]): number[] {
  if (!Array.isArray(raw)) return fallback;
  const cleaned = Array.from(
    new Set(
      raw
        .map((v) => Math.round(Number(v)))
        .filter((v) => Number.isFinite(v) && v >= min && v <= max)
    )
  ).sort((a, b) => a - b);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeTcgConfig(ownerId: string, row?: Partial<TcgConfig> | null): TcgConfig {
  const modeRaw = row?.drop_mode;
  const dropMode: TcgDropMode =
    modeRaw === 'specific_streak_days' || modeRaw === 'weekdays' ? modeRaw : 'every_n_days';

  return {
    owner_id: ownerId,
    is_enabled: Boolean(row?.is_enabled ?? false),
    cards_per_pack: Math.min(10, Math.max(1, Math.round(Number(row?.cards_per_pack ?? 3) || 3))),
    pack_shop_enabled: row?.pack_shop_enabled !== false,
    pack_shop_price: Math.min(
      1_000_000,
      Math.max(0, Math.round(Number(row?.pack_shop_price ?? 150)))
    ),
    pack_daily_buy_limit: Math.min(
      100,
      Math.max(0, Math.round(Number(row?.pack_daily_buy_limit ?? 3)))
    ),
    drop_enabled: row?.drop_enabled !== false,
    drop_mode: dropMode,
    drop_every_days: Math.min(365, Math.max(1, Math.round(Number(row?.drop_every_days ?? 2) || 2))),
    drop_streak_days: normalizeIntArray(row?.drop_streak_days, 1, 365, [2, 5, 7, 10, 14]),
    drop_weekdays: normalizeIntArray(row?.drop_weekdays, 0, 6, [2, 4, 0]),
    rarity_odds: normalizeRarityOdds(row?.rarity_odds),
    disenchant_values: normalizeDisenchantValues(row?.disenchant_values),
    trades_enabled: row?.trades_enabled !== false,
    daily_trade_limit: Math.min(
      100,
      Math.max(1, Math.round(Number(row?.daily_trade_limit ?? 5) || 5))
    ),
    trade_expiry_hours: Math.min(
      720,
      Math.max(1, Math.round(Number(row?.trade_expiry_hours ?? 48) || 48))
    ),
    only_duplicates_tradeable: Boolean(row?.only_duplicates_tradeable ?? false),
    allow_disenchant_last_copy: Boolean(row?.allow_disenchant_last_copy ?? false),
    last_slot_rare_boost: row?.last_slot_rare_boost !== false,
    default_pack_closed_url: row?.default_pack_closed_url ? String(row.default_pack_closed_url).trim() || null : null,
    default_pack_open_url: row?.default_pack_open_url ? String(row.default_pack_open_url).trim() || null : null,
    updated_at: row?.updated_at,
  };
}

export function getEffectiveDisenchantValue(
  card: Pick<TcgCard, 'rarity' | 'custom_disenchant_value'>,
  cfg: Pick<TcgConfig, 'disenchant_values'>
): number {
  if (
    typeof card.custom_disenchant_value === 'number' &&
    Number.isFinite(card.custom_disenchant_value) &&
    card.custom_disenchant_value >= 0
  ) {
    return Math.round(card.custom_disenchant_value);
  }
  return Math.max(0, Math.round(Number(cfg.disenchant_values?.[card.rarity] ?? TCG_RARITY_META[card.rarity].defaultDisenchant)));
}

export function getNextTcgDropSummary(cfg: TcgConfig): string {
  if (!cfg.is_enabled || !cfg.drop_enabled) return 'Drop no check-in desativado';
  if (cfg.drop_mode === 'every_n_days') {
    const n = Math.max(1, cfg.drop_every_days);
    return n === 1 ? 'Pacotinho todo dia de check-in' : `Pacotinho a cada ${n} dias de ofensiva`;
  }
  if (cfg.drop_mode === 'specific_streak_days') {
    const days = cfg.drop_streak_days.slice(0, 6).join(', ');
    return `Nos dias de ofensiva: ${days}${cfg.drop_streak_days.length > 6 ? '...' : ''}`;
  }
  const names = cfg.drop_weekdays
    .map((d) => TCG_WEEKDAY_LABELS.find((w) => w.value === d)?.short)
    .filter(Boolean)
    .join(', ');
  return `Nos dias da semana: ${names || 'nenhum'}`;
}

export async function getTcgConfigReadOnly(
  ownerId: string
): Promise<{ tableReady: boolean; config: TcgConfig }> {
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { tableReady: false, config: normalizeTcgConfig(cleanOwner, null) };
  }

  const { data, error } = await supabaseAdmin
    .from('tcg_configs')
    .select('*')
    .eq('owner_id', cleanOwner)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { tableReady: false, config: normalizeTcgConfig(cleanOwner, null) };
    }
    return { tableReady: true, config: normalizeTcgConfig(cleanOwner, null) };
  }

  return {
    tableReady: true,
    config: normalizeTcgConfig(cleanOwner, (data as Partial<TcgConfig> | null) || null),
  };
}

export async function getOrCreateTcgConfig(
  ownerId: string
): Promise<{ tableReady: boolean; config: TcgConfig }> {
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { tableReady: false, config: normalizeTcgConfig(cleanOwner, null) };
  }

  const { data, error } = await supabaseAdmin
    .from('tcg_configs')
    .select('*')
    .eq('owner_id', cleanOwner)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { tableReady: false, config: normalizeTcgConfig(cleanOwner, null) };
    }
    return { tableReady: true, config: normalizeTcgConfig(cleanOwner, null) };
  }

  if (data) {
    return { tableReady: true, config: normalizeTcgConfig(cleanOwner, data as Partial<TcgConfig>) };
  }

  const defaults = normalizeTcgConfig(cleanOwner, null);
  const { error: upsertErr } = await supabaseAdmin.from('tcg_configs').upsert(
    {
      owner_id: cleanOwner,
      is_enabled: defaults.is_enabled,
      cards_per_pack: defaults.cards_per_pack,
      pack_shop_enabled: defaults.pack_shop_enabled,
      pack_shop_price: defaults.pack_shop_price,
      pack_daily_buy_limit: defaults.pack_daily_buy_limit,
      drop_enabled: defaults.drop_enabled,
      drop_mode: defaults.drop_mode,
      drop_every_days: defaults.drop_every_days,
      drop_streak_days: defaults.drop_streak_days,
      drop_weekdays: defaults.drop_weekdays,
      rarity_odds: defaults.rarity_odds,
      disenchant_values: defaults.disenchant_values,
      trades_enabled: defaults.trades_enabled,
      daily_trade_limit: defaults.daily_trade_limit,
      trade_expiry_hours: defaults.trade_expiry_hours,
      only_duplicates_tradeable: defaults.only_duplicates_tradeable,
      allow_disenchant_last_copy: defaults.allow_disenchant_last_copy,
      last_slot_rare_boost: defaults.last_slot_rare_boost,
    },
    { onConflict: 'owner_id' }
  );

  if (upsertErr && isMissingTableError(upsertErr)) {
    return { tableReady: false, config: defaults };
  }

  return { tableReady: true, config: defaults };
}
