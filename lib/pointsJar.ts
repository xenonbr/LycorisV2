import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { broadcastJarEvent, broadcastPointsUpdate } from '@/lib/pointsBroadcast';
import {
  PointsJarBreakRecord,
  PointsJarConfig,
  PublicPointsJarSummary,
} from '@/lib/types';

export const DEFAULT_JAR_CONFIG: Omit<PointsJarConfig, 'owner_id'> = {
  enabled: false,
  jar_name: '',
  inactivity_days: 15,
  break_target_points: 5000,
  auto_break_enabled: true,
  current_points: 0,
  total_collected_points: 0,
  total_recycled_wallets: 0,
  total_breaks: 0,
  last_sweep_at: null,
  last_break_at: null,
};

export function getEffectiveJarName(
  jarName: string | null | undefined,
  currencyName: string
): string {
  const clean = typeof jarName === 'string' ? jarName.trim() : '';
  if (clean) return clean;
  const curr = typeof currencyName === 'string' && currencyName.trim() ? currencyName.trim() : 'Lycoris';
  return `Jarro de ${curr}`;
}

function normalizeJarConfigRow(row: any, ownerId: string): PointsJarConfig {
  return {
    owner_id: String(row?.owner_id || ownerId),
    enabled: Boolean(row?.enabled),
    jar_name: typeof row?.jar_name === 'string' ? row.jar_name : '',
    inactivity_days: Math.min(365, Math.max(1, Number(row?.inactivity_days ?? 15))),
    break_target_points: Math.min(10_000_000, Math.max(100, Number(row?.break_target_points ?? 5000))),
    auto_break_enabled: row?.auto_break_enabled !== false,
    current_points: Math.max(0, Number(row?.current_points ?? 0)),
    total_collected_points: Math.max(0, Number(row?.total_collected_points ?? 0)),
    total_recycled_wallets: Math.max(0, Number(row?.total_recycled_wallets ?? 0)),
    total_breaks: Math.max(0, Number(row?.total_breaks ?? 0)),
    last_sweep_at: row?.last_sweep_at || null,
    last_break_at: row?.last_break_at || null,
    updated_at: row?.updated_at || undefined,
  };
}

export async function getJarConfigReadOnly(ownerId: string): Promise<PointsJarConfig | null> {
  if (!isSupabaseConfigured || !supabaseAdmin) return null;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';

  const { data } = await supabaseAdmin
    .from('points_jar_config')
    .select('*')
    .eq('owner_id', cleanOwner)
    .maybeSingle();

  if (!data) return null;
  return normalizeJarConfigRow(data, cleanOwner);
}

export async function getOrCreateJarConfig(ownerId: string): Promise<PointsJarConfig | null> {
  if (!isSupabaseConfigured || !supabaseAdmin) return null;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';

  await supabaseAdmin
    .from('points_jar_config')
    .upsert({ owner_id: cleanOwner }, { onConflict: 'owner_id', ignoreDuplicates: true });

  const { data } = await supabaseAdmin
    .from('points_jar_config')
    .select('*')
    .eq('owner_id', cleanOwner)
    .maybeSingle();

  if (!data) {
    return {
      owner_id: cleanOwner,
      ...DEFAULT_JAR_CONFIG,
    };
  }
  return normalizeJarConfigRow(data, cleanOwner);
}

export async function countEligibleLinkedWallets(ownerId: string): Promise<number> {
  if (!isSupabaseConfigured || !supabaseAdmin) return 0;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';

  const { data } = await supabaseAdmin
    .from('supporter_accounts')
    .select('supporter_id')
    .eq('owner_id', cleanOwner)
    .eq('link_status', 'linked')
    .eq('is_blocked', false)
    .not('supporter_id', 'is', null);

  const uniqueIds = new Set<string>();
  for (const row of data || []) {
    if (row?.supporter_id) uniqueIds.add(String(row.supporter_id));
  }
  return uniqueIds.size;
}

export interface SweepJarResult {
  ok: boolean;
  skipped?: string;
  deleted_wallets?: number;
  recycled_with_balance?: number;
  points_added?: number;
  new_current_points?: number;
  auto_break_result?: any;
  error?: string;
}

export async function maybeRunThrottledJarSweep(
  ownerId: string,
  currencyName: string
): Promise<SweepJarResult> {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { ok: false, skipped: 'unconfigured' };
  }
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  const cleanCurrency = (currencyName || 'Lycoris').trim() || 'Lycoris';

  const { data, error } = await supabaseAdmin.rpc('sweep_expired_wallets_to_jar', {
    p_owner_id: cleanOwner,
    p_currency_name: cleanCurrency,
    p_force: false,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  const res = (data || { ok: true }) as SweepJarResult;
  const added = Number(res.points_added || 0);
  const breakResult = res.auto_break_result;
  const broke = Boolean(breakResult && breakResult.ok);

  if (added > 0 || broke) {
    void broadcastPointsUpdate(cleanOwner);
    if (broke) {
      void broadcastJarEvent(cleanOwner, {
        kind: 'break',
        ...breakResult,
      });
    } else if (added > 0) {
      void broadcastJarEvent(cleanOwner, {
        kind: 'fill',
        points_added: added,
        current_points: Number(res.new_current_points || 0),
      });
    }
  }

  return res;
}

export async function getPublicJarSummary(
  ownerId: string,
  currencyName: string
): Promise<PublicPointsJarSummary | null> {
  if (!isSupabaseConfigured || !supabaseAdmin) return null;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';

  let cfg = await getJarConfigReadOnly(cleanOwner);
  if (!cfg || !cfg.enabled) return null;

  const lastSweepMs = cfg.last_sweep_at ? Date.parse(cfg.last_sweep_at) : NaN;
  const sweepDue = !Number.isFinite(lastSweepMs) || Date.now() - lastSweepMs >= 55 * 60_000;
  if (sweepDue) {
    await maybeRunThrottledJarSweep(cleanOwner, currencyName).catch(() => null);
    cfg = await getJarConfigReadOnly(cleanOwner);
    if (!cfg || !cfg.enabled) return null;
  }

  const [linkedCount, entriesRes, breaksRes] = await Promise.all([
    countEligibleLinkedWallets(cleanOwner),
    supabaseAdmin
      .from('points_jar_entries')
      .select('id, source, points_added, created_at')
      .eq('owner_id', cleanOwner)
      .order('created_at', { ascending: false })
      .limit(12),
    supabaseAdmin
      .from('points_jar_breaks')
      .select(
        'id, trigger_mode, total_pool_before, distributed_total, recipients_count, points_per_recipient, remainder_points, jar_name, created_at'
      )
      .eq('owner_id', cleanOwner)
      .order('created_at', { ascending: false })
      .limit(6),
  ]);

  const effectiveName = getEffectiveJarName(cfg.jar_name, currencyName);
  const fillPercent =
    cfg.break_target_points > 0
      ? Math.min(100, Math.round((cfg.current_points / cfg.break_target_points) * 100))
      : 0;
  const estimatedPerUser = linkedCount > 0 ? Math.floor(cfg.current_points / linkedCount) : 0;

  return {
    enabled: true,
    jar_name: effectiveName,
    current_points: cfg.current_points,
    break_target_points: cfg.break_target_points,
    fill_percent: fillPercent,
    auto_break_enabled: cfg.auto_break_enabled,
    inactivity_days: cfg.inactivity_days,
    linked_wallets_count: linkedCount,
    estimated_per_user: estimatedPerUser,
    total_recycled_wallets: cfg.total_recycled_wallets,
    total_breaks: cfg.total_breaks,
    last_break_at: cfg.last_break_at,
    // Nicks permanecem 100% anônimos no pop-up público
    recent_entries: (entriesRes.data || []).map((e) => ({
      id: String(e.id),
      source: (e.source === 'manual_deposit'
        ? 'manual_deposit'
        : e.source === 'grimoire_encounter'
        ? 'grimoire_encounter'
        : 'expired_wallet') as 'expired_wallet' | 'manual_deposit' | 'grimoire_encounter',
      points_added: Math.max(0, Number(e.points_added || 0)),
      created_at: String(e.created_at),
    })),
    recent_breaks: (breaksRes.data || []) as PointsJarBreakRecord[],
  };
}

export interface DepositJarResult {
  ok: boolean;
  skipped?: string;
  jar_name?: string;
  points_added?: number;
  new_current_points?: number;
  break_target_points?: number;
  auto_break_result?: any;
  error?: string;
}

export async function depositPointsToJar(params: {
  ownerId: string;
  points: number;
  source?: 'expired_wallet' | 'manual_deposit' | 'grimoire_encounter';
  sourceNick?: string | null;
  note?: string;
  currencyName: string;
}): Promise<DepositJarResult> {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { ok: false, skipped: 'unconfigured' };
  }
  const cleanOwner = String(params.ownerId || 'master').trim() || 'master';
  const cleanPoints = Math.round(Number(params.points || 0));
  if (!Number.isFinite(cleanPoints) || cleanPoints <= 0) {
    return { ok: false, skipped: 'invalid_amount' };
  }
  const cleanCurrency = (params.currencyName || 'Lycoris').trim() || 'Lycoris';
  const cleanSource = params.source || 'grimoire_encounter';

  const { data, error } = await supabaseAdmin.rpc('deposit_to_points_jar', {
    p_owner_id: cleanOwner,
    p_points: cleanPoints,
    p_source: cleanSource,
    p_source_nick: params.sourceNick ? String(params.sourceNick).trim().slice(0, 80) : null,
    p_note: params.note ? String(params.note).trim().slice(0, 160) : '',
    p_currency_name: cleanCurrency,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  const res = (data || { ok: false }) as DepositJarResult;
  if (res.ok) {
    const added = Number(res.points_added || cleanPoints);
    const breakResult = res.auto_break_result;
    const broke = Boolean(breakResult && breakResult.ok);

    void broadcastPointsUpdate(cleanOwner);
    if (broke) {
      void broadcastJarEvent(cleanOwner, {
        kind: 'break',
        ...breakResult,
      });
    } else if (added > 0) {
      void broadcastJarEvent(cleanOwner, {
        kind: 'fill',
        points_added: added,
        current_points: Number(res.new_current_points || 0),
      });
    }
  }

  return res;
}
