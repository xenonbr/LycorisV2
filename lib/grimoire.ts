import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export type GrimoireRelicKey =
  | 'reaper_streak'
  | 'crimson_leech'
  | 'fog_curse'
  | 'blood_seal'
  | 'lycoris_mirror'
  | 'petal_barrier'
  | 'frozen_petal'
  | 'crimson_elixir'
  | 'eclipse_flower';

export type GrimoireRelicCategory = 'curse' | 'defense' | 'buff';

export interface GrimoireRelicCatalogItem {
  key: GrimoireRelicKey;
  name: string;
  shortName: string;
  category: GrimoireRelicCategory;
  emoji: string;
  tagline: string;
  description: string;
  defaultCost: number;
  defaultPower: number;
  powerUnit: string;
  powerMin: number;
  powerMax: number;
  accentHex: string;
  /** Se pode ser comprada na mochila e/ou ativada em si mesmo */
  selfActivatable?: boolean;
  /** Se atua passivamente na mochila (ex: Pétala Congelada) */
  passiveInventory?: boolean;
}

export const GRIMOIRE_RELIC_CATALOG: GrimoireRelicCatalogItem[] = [
  {
    key: 'reaper_streak',
    name: 'Ceifador de Ofensiva',
    shortName: 'Ceifador',
    category: 'curse',
    emoji: '🩸',
    tagline: 'Corta dias da ofensiva do alvo',
    description:
      'Paira sobre o rival e, se não for purificada ou refletida a tempo, ceifa dias da ofensiva ativa dele!',
    defaultCost: 180,
    defaultPower: 2,
    powerUnit: 'dia(s) cortado(s)',
    powerMin: 1,
    powerMax: 365,
    accentHex: '#E11D48',
  },
  {
    key: 'crimson_leech',
    name: 'Sanguessuga Carmesim',
    shortName: 'Sanguessuga',
    category: 'curse',
    emoji: '🦇',
    tagline: 'Drena pontos da carteira rival',
    description:
      'Paira sobre o rival e, ao cair, drena pontos direto da carteira dele para a sua!',
    defaultCost: 120,
    defaultPower: 40,
    powerUnit: 'pontos drenados',
    powerMin: 1,
    powerMax: 10000000,
    accentHex: '#BE123C',
  },
  {
    key: 'fog_curse',
    name: 'Névoa do Esquecimento',
    shortName: 'Névoa',
    category: 'curse',
    emoji: '🕸️',
    tagline: 'Corta pela metade o próximo check-in',
    description:
      'Paira sobre o rival e, ao cair, faz o próximo check-in diário dele render metade dos pontos (-50%).',
    defaultCost: 90,
    defaultPower: 50,
    powerUnit: '% redução',
    powerMin: 50,
    powerMax: 50,
    accentHex: '#9333EA',
  },
  {
    key: 'blood_seal',
    name: 'Selo de Sangue',
    shortName: 'Selo de Sangue',
    category: 'curse',
    emoji: '⛓️',
    tagline: 'Tranca o check-in até pagar pedágio',
    description:
      'Paira sobre o rival e, ao cair, tranca o botão de check-in dele até pagar o pedágio para você ou usar Purificação.',
    defaultCost: 140,
    defaultPower: 30,
    powerUnit: 'pontos de pedágio',
    powerMin: 1,
    powerMax: 10000000,
    accentHex: '#DC2626',
  },
  {
    key: 'lycoris_mirror',
    name: 'Espelho de Lycoris',
    shortName: 'Espelho',
    category: 'defense',
    emoji: '🪞',
    tagline: 'Reflete e REVIDA a maldição no atacante',
    description:
      'Equipe preventivamente para rebater o próximo ataque na hora, OU use durante uma maldição pairando para devolver o golpe direto no atacante!',
    defaultCost: 160,
    defaultPower: 1,
    powerUnit: 'uso',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#38BDF8',
    selfActivatable: true,
  },
  {
    key: 'petal_barrier',
    name: 'Barreira de Pétalas',
    shortName: 'Barreira',
    category: 'defense',
    emoji: '🛡️',
    tagline: 'Purifica maldições + imunidade temporária',
    description:
      'Anula maldições pairando ou Selos de Sangue na hora e cria um escudo que bloqueia novos ataques por várias horas.',
    defaultCost: 100,
    defaultPower: 24,
    powerUnit: 'hora(s) imune',
    powerMin: 1,
    powerMax: 720,
    accentHex: '#10B981',
    selfActivatable: true,
  },
  {
    key: 'frozen_petal',
    name: 'Pétala Congelada',
    shortName: 'Pétala Congelada',
    category: 'defense',
    emoji: '❄️',
    tagline: 'Salva sua ofensiva se esquecer 1 dia',
    description:
      'Fica guardada passivamente na sua mochila. Se você esquecer de fazer check-in por 1 dia, ela é usada automaticamente para não zerar sua sequência!',
    defaultCost: 120,
    defaultPower: 1,
    powerUnit: 'dia salvo',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#60A5FA',
    passiveInventory: true,
  },
  {
    key: 'crimson_elixir',
    name: 'Elixir Carmesim (2x)',
    shortName: 'Elixir 2x',
    category: 'buff',
    emoji: '🧪',
    tagline: 'Dobra os pontos do próximo check-in',
    description:
      'Ative antes de fazer seu próximo check-in diário para receber o DOBRO dos pontos base!',
    defaultCost: 80,
    defaultPower: 2,
    powerUnit: 'x pontos',
    powerMin: 2,
    powerMax: 2,
    accentHex: '#DAAF37',
    selfActivatable: true,
  },
  {
    key: 'eclipse_flower',
    name: 'Flor do Eclipse (+1 Dia)',
    shortName: 'Flor do Eclipse',
    category: 'buff',
    emoji: '✨',
    tagline: 'Avança sua ofensiva ativa em +1 dia',
    description:
      'Impulsiona imediatamente sua ofensiva ativa em +1 dia (limite de 1 uso a cada 7 dias).',
    defaultCost: 220,
    defaultPower: 1,
    powerUnit: 'dia(s) extra',
    powerMin: 1,
    powerMax: 365,
    accentHex: '#F59E0B',
    selfActivatable: true,
  },
];

export const GRIMOIRE_RELIC_MAP: Record<GrimoireRelicKey, GrimoireRelicCatalogItem> =
  GRIMOIRE_RELIC_CATALOG.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<GrimoireRelicKey, GrimoireRelicCatalogItem>);

/**
 * Gera nome, subtítulo e descrição dinâmicos refletindo a força (power) e moeda configuradas no painel.
 */
export function formatGrimoireRelicCopy(
  key: GrimoireRelicKey,
  power?: number | null,
  currencyName?: string | null
): { name: string; tagline: string; description: string } {
  const item = GRIMOIRE_RELIC_MAP[key];
  const p = Math.max(
    item.powerMin,
    Math.trunc(Number(power ?? item.defaultPower) || item.defaultPower)
  );
  const unit = (currencyName || 'pontos').trim() || 'pontos';
  const pFmt = p.toLocaleString('pt-BR');

  switch (key) {
    case 'eclipse_flower': {
      const diaLabel = p === 1 ? 'Dia' : 'Dias';
      const diaLower = p === 1 ? 'dia' : 'dias';
      return {
        name: `Flor do Eclipse (+${pFmt} ${diaLabel})`,
        tagline: `Avança sua ofensiva ativa em +${pFmt} ${diaLower}`,
        description: `Impulsiona imediatamente sua ofensiva ativa em +${pFmt} ${diaLower} (limite de 1 uso a cada 7 dias).`,
      };
    }
    case 'petal_barrier': {
      const horaLower = p === 1 ? 'hora' : 'horas';
      return {
        name: item.name,
        tagline: `Purifica maldições + ${pFmt}h de imunidade`,
        description: `Anula maldições pairando ou Selos de Sangue na hora e cria um escudo que bloqueia novos ataques por ${pFmt} ${horaLower}.`,
      };
    }
    case 'reaper_streak': {
      const diaLower = p === 1 ? 'dia' : 'dias';
      return {
        name: item.name,
        tagline: `Corta -${pFmt} ${diaLower} da ofensiva do alvo`,
        description: `Paira sobre o rival e, se não for purificada ou refletida a tempo, ceifa -${pFmt} ${diaLower} da ofensiva ativa dele!`,
      };
    }
    case 'crimson_leech':
      return {
        name: item.name,
        tagline: `Drena até ${pFmt} ${unit} da carteira rival`,
        description: `Paira sobre o rival e, ao cair, drena até ${pFmt} ${unit} direto da carteira dele para a sua!`,
      };
    case 'fog_curse':
      return {
        name: item.name,
        tagline: `Corta -${pFmt}% do próximo check-in`,
        description: `Paira sobre o rival e, ao cair, faz o próximo check-in diário dele render -${pFmt}% dos pontos base.`,
      };
    case 'blood_seal':
      return {
        name: item.name,
        tagline: `Tranca o check-in (pedágio de ${pFmt} ${unit})`,
        description: `Paira sobre o rival e, ao cair, tranca o botão de check-in dele até pagar o pedágio de ${pFmt} ${unit} para você ou usar Purificação.`,
      };
    default:
      return {
        name: item.name,
        tagline: item.tagline,
        description: item.description,
      };
  }
}

export interface GrimoireRelicRule {
  enabled: boolean;
  cost: number;
  power: number;
  droppable: boolean;
}

export interface GrimoireConfig {
  owner_id: string;
  is_enabled: boolean;
  defense_window_hours: number;
  daily_attack_limit: number;
  target_cooldown_hours: number;
  checkin_drop_enabled: boolean;
  checkin_drop_mode: 'streak_bonus' | 'every_n_days';
  checkin_drop_every_days: number;
  relics_settings: Record<GrimoireRelicKey, GrimoireRelicRule>;
  updated_at?: string;
}

export interface GrimoireCurseRecord {
  id: string;
  owner_id: string;
  relic_key: GrimoireRelicKey;
  attacker_supporter_id: string;
  attacker_nick: string;
  target_supporter_id: string;
  target_nick: string;
  power_value: number;
  status: 'pending' | 'applied' | 'purified' | 'reflected' | 'blocked';
  is_reflected: boolean;
  expires_at: string;
  resolved_at?: string | null;
  outcome_summary?: string | null;
  created_at: string;
}

export interface GrimoireEventRecord {
  id: string;
  owner_id: string;
  event_type:
    | 'cast'
    | 'reflected'
    | 'purified'
    | 'blocked'
    | 'applied'
    | 'buff'
    | 'freeze_saved'
    | 'drop'
    | 'seal_broken'
    | 'test';
  relic_key: string;
  actor_nick: string;
  target_nick?: string | null;
  headline: string;
  detail: string;
  accent_color: string;
  created_at: string;
}

export interface SupporterGrimoireStateRecord {
  barrier_until: string | null;
  mirror_armed: boolean;
  elixir_2x_active: boolean;
  fog_active: boolean;
  blood_seal_active: boolean;
  blood_seal_curse_id: string | null;
  blood_seal_toll: number;
  blood_seal_attacker_nick: string | null;
  last_eclipse_at: string | null;
}

export function isValidRelicKey(raw: string): raw is GrimoireRelicKey {
  return Object.prototype.hasOwnProperty.call(GRIMOIRE_RELIC_MAP, raw);
}

export function buildDefaultRelicsSettings(): Record<GrimoireRelicKey, GrimoireRelicRule> {
  const out = {} as Record<GrimoireRelicKey, GrimoireRelicRule>;
  for (const item of GRIMOIRE_RELIC_CATALOG) {
    out[item.key] = {
      enabled: true,
      cost: item.defaultCost,
      power: item.defaultPower,
      droppable: true,
    };
  }
  return out;
}

export function sanitizeRelicsSettings(
  raw: unknown
): Record<GrimoireRelicKey, GrimoireRelicRule> {
  const defaults = buildDefaultRelicsSettings();
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const item of GRIMOIRE_RELIC_CATALOG) {
    const entry = obj[item.key];
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      const rawCost = Number(e.cost);
      const rawPower = Number(e.power);
      defaults[item.key] = {
        enabled: e.enabled !== false,
        cost:
          Number.isFinite(rawCost) && rawCost >= 0
            ? Math.min(10000000, Math.round(rawCost))
            : item.defaultCost,
        power: Number.isFinite(rawPower)
          ? Math.min(item.powerMax, Math.max(item.powerMin, Math.round(rawPower)))
          : item.defaultPower,
        droppable: e.droppable !== false,
      };
    }
  }
  return defaults;
}

export function normalizeGrimoireConfig(
  ownerId: string,
  row?: Partial<GrimoireConfig> | null
): GrimoireConfig {
  return {
    owner_id: ownerId,
    is_enabled: Boolean(row?.is_enabled ?? false),
    defense_window_hours: Math.min(
      720,
      Math.max(1, Math.round(Number(row?.defense_window_hours ?? 12)))
    ),
    daily_attack_limit: Math.min(
      9999,
      Math.max(1, Math.round(Number(row?.daily_attack_limit ?? 3)))
    ),
    target_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.target_cooldown_hours ?? 6)))
    ),
    checkin_drop_enabled: row?.checkin_drop_enabled !== false,
    checkin_drop_mode:
      row?.checkin_drop_mode === 'every_n_days' ? 'every_n_days' : 'streak_bonus',
    checkin_drop_every_days: Math.min(
      365,
      Math.max(1, Math.round(Number(row?.checkin_drop_every_days ?? 3)))
    ),
    relics_settings: sanitizeRelicsSettings(row?.relics_settings),
    updated_at: row?.updated_at,
  };
}

export async function getOrCreateGrimoireConfig(ownerId: string): Promise<GrimoireConfig> {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return normalizeGrimoireConfig(ownerId, null);
  }

  const { data } = await supabaseAdmin
    .from('grimoire_configs')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (data) {
    return normalizeGrimoireConfig(ownerId, data as Partial<GrimoireConfig>);
  }

  const defaults = normalizeGrimoireConfig(ownerId, null);
  await supabaseAdmin
    .from('grimoire_configs')
    .upsert(
      {
        owner_id: ownerId,
        is_enabled: defaults.is_enabled,
        defense_window_hours: defaults.defense_window_hours,
        daily_attack_limit: defaults.daily_attack_limit,
        target_cooldown_hours: defaults.target_cooldown_hours,
        checkin_drop_enabled: defaults.checkin_drop_enabled,
        checkin_drop_mode: defaults.checkin_drop_mode,
        checkin_drop_every_days: defaults.checkin_drop_every_days,
        relics_settings: defaults.relics_settings,
      },
      { onConflict: 'owner_id' }
    )
    .select('*')
    .maybeSingle();

  return defaults;
}

const lastCurseResolveByOwner = new Map<string, number>();
const inFlightCurseResolveByOwner = new Map<string, Promise<number>>();
const CURSE_RESOLVE_THROTTLE_MS = 3000;

export async function resolveExpiredCursesForOwner(ownerId: string): Promise<number> {
  if (!isSupabaseConfigured || !supabaseAdmin) return 0;
  const cleanOwner = (ownerId || 'master').trim();
  const now = Date.now();
  const last = lastCurseResolveByOwner.get(cleanOwner) || 0;
  if (now - last < CURSE_RESOLVE_THROTTLE_MS) {
    return inFlightCurseResolveByOwner.get(cleanOwner) ?? 0;
  }

  const existing = inFlightCurseResolveByOwner.get(cleanOwner);
  if (existing) return existing;

  lastCurseResolveByOwner.set(cleanOwner, now);
  const promise = (async () => {
    try {
      const { data } = await supabaseAdmin.rpc('resolve_expired_grimoire_curses', {
        p_owner_id: cleanOwner,
      });
      return Number(data || 0);
    } catch {
      return 0;
    } finally {
      inFlightCurseResolveByOwner.delete(cleanOwner);
    }
  })();

  inFlightCurseResolveByOwner.set(cleanOwner, promise);
  return promise;
}
