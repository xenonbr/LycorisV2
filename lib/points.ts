import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { PointsConfig, SupporterPointsRecord } from '@/lib/types';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';

const POINTS_CONFIG_CACHE_TTL_MS = 15_000;
const pointsConfigCache = new Map<string, { data: PointsConfig; expiresAt: number }>();

export function invalidatePointsConfigCache(ownerId?: string): void {
  if (ownerId) {
    pointsConfigCache.delete(ownerId.trim());
  } else {
    pointsConfigCache.clear();
  }
}

export const DEFAULT_POINTS_CONFIG: Omit<PointsConfig, 'owner_id'> = {
  currency_name: 'Pétalas',
  currency_symbol: '',
  currency_icon_url: null,
  points_per_brl: 10,
  min_pix_amount: 0,
  bonus_multiplier: 1,
  auto_award_enabled: true,
  checkin_enabled: false,
  checkin_daily_points: 10,
  checkin_streak_days: 7,
  checkin_streak_bonus: 50,
  checkin_repeat_bonus: true,
  checkin_secret_enabled: false,
  checkin_secret_riddle: '',
  checkin_secret_answer: '',
  checkin_secret_bonus: 100,
  checkin_secret_round_id: '',
  checkin_secret_activated_at: null,
};

/** Normaliza resposta do Enigma do Jardim (ignora acentos, maiúsculas e espaços extras) */
export function normalizeSecretAnswer(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Normaliza o nick para agrupar "Tales", "TALES" e "tales " na mesma carteira
export function normalizeSupporterNick(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .slice(0, 80);
}

export function cleanDisplayNick(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  return cleaned || 'Anônimo';
}

export async function getOrCreatePointsConfig(ownerId: string): Promise<PointsConfig> {
  const cleanOwner = (ownerId || 'master').trim();
  const fallback: PointsConfig = { owner_id: cleanOwner, ...DEFAULT_POINTS_CONFIG };
  if (!isSupabaseConfigured || !supabaseAdmin) return fallback;

  const now = Date.now();
  const cached = pointsConfigCache.get(cleanOwner);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const { data } = await supabaseAdmin
    .from('points_config')
    .select('*')
    .eq('owner_id', cleanOwner)
    .maybeSingle();

  if (data) {
    const normalized: PointsConfig = {
      owner_id: data.owner_id,
      currency_name: String(data.currency_name || DEFAULT_POINTS_CONFIG.currency_name),
      currency_symbol: String(data.currency_symbol || DEFAULT_POINTS_CONFIG.currency_symbol),
      currency_icon_url: data.currency_icon_url ? String(data.currency_icon_url) : null,
      points_per_brl: Number(data.points_per_brl ?? DEFAULT_POINTS_CONFIG.points_per_brl),
      min_pix_amount: Number(data.min_pix_amount ?? 0),
      bonus_multiplier: Number(data.bonus_multiplier ?? 1),
      auto_award_enabled: Boolean(data.auto_award_enabled ?? true),
      checkin_enabled: Boolean(data.checkin_enabled ?? false),
      checkin_daily_points: Math.max(0, Math.trunc(Number(data.checkin_daily_points ?? 10))),
      checkin_streak_days: Math.max(2, Math.trunc(Number(data.checkin_streak_days ?? 7))),
      checkin_streak_bonus: Math.max(0, Math.trunc(Number(data.checkin_streak_bonus ?? 50))),
      checkin_repeat_bonus: Boolean(data.checkin_repeat_bonus ?? true),
      checkin_streak_progression_enabled: Boolean(data.checkin_streak_progression_enabled ?? true),
      checkin_streak_step_percent: Math.max(0, Math.min(100, Math.trunc(Number(data.checkin_streak_step_percent ?? 10)))),
      checkin_streak_max_bonus_percent: Math.max(0, Math.min(500, Math.trunc(Number(data.checkin_streak_max_bonus_percent ?? 100)))),
      checkin_secret_enabled: Boolean(data.checkin_secret_enabled ?? false),
      checkin_secret_riddle: String(data.checkin_secret_riddle || ''),
      checkin_secret_answer: String(data.checkin_secret_answer || ''),
      checkin_secret_bonus: Math.max(0, Math.trunc(Number(data.checkin_secret_bonus ?? 100))),
      checkin_secret_round_id: String(data.checkin_secret_round_id || ''),
      checkin_secret_activated_at: data.checkin_secret_activated_at ? String(data.checkin_secret_activated_at) : null,
      updated_at: data.updated_at,
    };
    if (pointsConfigCache.size > 200) pointsConfigCache.clear();
    pointsConfigCache.set(cleanOwner, {
      data: normalized,
      expiresAt: Date.now() + POINTS_CONFIG_CACHE_TTL_MS,
    });
    return normalized;
  }

  const { data: created } = await supabaseAdmin
    .from('points_config')
    .upsert(
      {
        owner_id: cleanOwner,
        ...DEFAULT_POINTS_CONFIG,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'owner_id' }
    )
    .select('*')
    .maybeSingle();

  if (created) {
    const normalizedCreated: PointsConfig = {
      owner_id: created.owner_id,
      currency_name: String(created.currency_name || DEFAULT_POINTS_CONFIG.currency_name),
      currency_symbol: String(created.currency_symbol || DEFAULT_POINTS_CONFIG.currency_symbol),
      points_per_brl: Number(created.points_per_brl ?? DEFAULT_POINTS_CONFIG.points_per_brl),
      min_pix_amount: Number(created.min_pix_amount ?? 0),
      bonus_multiplier: Number(created.bonus_multiplier ?? 1),
      auto_award_enabled: Boolean(created.auto_award_enabled ?? true),
      checkin_enabled: Boolean(created.checkin_enabled ?? false),
      checkin_daily_points: Math.max(0, Math.trunc(Number(created.checkin_daily_points ?? 10))),
      checkin_streak_days: Math.max(2, Math.trunc(Number(created.checkin_streak_days ?? 7))),
      checkin_streak_bonus: Math.max(0, Math.trunc(Number(created.checkin_streak_bonus ?? 50))),
      checkin_repeat_bonus: Boolean(created.checkin_repeat_bonus ?? true),
      checkin_secret_enabled: Boolean(created.checkin_secret_enabled ?? false),
      checkin_secret_riddle: String(created.checkin_secret_riddle || ''),
      checkin_secret_answer: String(created.checkin_secret_answer || ''),
      checkin_secret_bonus: Math.max(0, Math.trunc(Number(created.checkin_secret_bonus ?? 100))),
      checkin_secret_round_id: String(created.checkin_secret_round_id || ''),
      checkin_secret_activated_at: created.checkin_secret_activated_at ? String(created.checkin_secret_activated_at) : null,
      updated_at: created.updated_at,
    };
    pointsConfigCache.set(cleanOwner, {
      data: normalizedCreated,
      expiresAt: Date.now() + POINTS_CONFIG_CACHE_TTL_MS,
    });
    return normalizedCreated;
  }

  return fallback;
}

export function calculatePointsForAmount(amountBrl: number, config: PointsConfig): number {
  const amount = Number(amountBrl);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (config.min_pix_amount > 0 && amount < config.min_pix_amount) return 0;
  const rate = Math.max(0, Number(config.points_per_brl) || 0);
  const mult = Math.max(0.1, Number(config.bonus_multiplier) || 1);
  return Math.max(0, Math.floor(amount * rate * mult));
}

async function getOrCreateSupporterWallet(
  ownerId: string,
  displayNick: string
): Promise<SupporterPointsRecord | null> {
  if (!supabaseAdmin) return null;
  const cleanOwner = (ownerId || 'master').trim();
  const display = cleanDisplayNick(displayNick);
  const normalized = normalizeSupporterNick(display) || 'anonimo';

  const { data: existing } = await supabaseAdmin
    .from('supporter_points')
    .select('*')
    .eq('owner_id', cleanOwner)
    .eq('nick_normalized', normalized)
    .maybeSingle();

  if (existing) return existing as SupporterPointsRecord;

  const { data: inserted, error } = await supabaseAdmin
    .from('supporter_points')
    .insert({
      owner_id: cleanOwner,
      nick_normalized: normalized,
      display_nick: display,
      balance: 0,
      total_earned: 0,
      total_spent: 0,
      total_brl: 0,
      pix_count: 0,
      last_activity_at: new Date().toISOString(),
    })
    .select('*')
    .maybeSingle();

  if (!error && inserted) return inserted as SupporterPointsRecord;

  // Em caso de corrida de concorrência (23505), busca novamente
  const { data: retry } = await supabaseAdmin
    .from('supporter_points')
    .select('*')
    .eq('owner_id', cleanOwner)
    .eq('nick_normalized', normalized)
    .maybeSingle();

  return (retry as SupporterPointsRecord) || null;
}

// Credita pontos automaticamente a partir de um PIX recebido (100% deduplicado por externalEventId)
export async function awardPointsForPix(params: {
  ownerId: string;
  senderNick: string;
  amountBrl: number | null | undefined;
  externalEventId?: string | null;
  reason?: 'pix' | 'backfill';
  note?: string;
  createdAt?: string;
  config?: PointsConfig;
}): Promise<{ awarded: number; skipped?: string }> {
  if (!isSupabaseConfigured || !supabaseAdmin) return { awarded: 0, skipped: 'unconfigured' };

  const cleanOwner = (params.ownerId || 'master').trim();
  const amount = Number(params.amountBrl || 0);
  if (!Number.isFinite(amount) || amount <= 0) return { awarded: 0, skipped: 'zero_amount' };

  const config = params.config || (await getOrCreatePointsConfig(cleanOwner));
  if (params.reason !== 'backfill' && !config.auto_award_enabled) {
    return { awarded: 0, skipped: 'disabled' };
  }

  const basePts = calculatePointsForAmount(amount, config);
  if (basePts <= 0) return { awarded: 0, skipped: 'below_min' };

  const extId = params.externalEventId?.trim() || null;
  if (extId) {
    const { data: already } = await supabaseAdmin
      .from('points_ledger')
      .select('id')
      .eq('owner_id', cleanOwner)
      .eq('external_event_id', extId)
      .maybeSingle();
    if (already) return { awarded: 0, skipped: 'duplicate' };
  }

  const display = cleanDisplayNick(params.senderNick);
  const wallet = await getOrCreateSupporterWallet(cleanOwner, display);
  if (!wallet) return { awarded: 0, skipped: 'wallet_error' };

  // Verifica Bênção Carmesim individual ativa (prevalece sempre o MAIOR multiplicador, sem sobreposição!)
  let pts = basePts;
  let usedPixBlessingMult = 0;
  if (params.reason !== 'backfill') {
    const { data: gState } = await supabaseAdmin
      .from('supporter_grimoire_state')
      .select('pix_boost_until, pix_boost_multiplier')
      .eq('owner_id', cleanOwner)
      .eq('supporter_id', wallet.id)
      .maybeSingle();

    if (gState?.pix_boost_until && Date.parse(gState.pix_boost_until) > Date.now()) {
      const globalMult = Math.max(0.1, Number(config.bonus_multiplier) || 1);
      const individualMult = Math.max(1, Number(gState.pix_boost_multiplier) || 1);
      if (individualMult > globalMult) {
        pts = calculatePointsForAmount(amount, { ...config, bonus_multiplier: individualMult });
        usedPixBlessingMult = individualMult;
      }
    }
  }

  const activityAt = params.createdAt || new Date().toISOString();
  const { error: ledgerErr } = await supabaseAdmin.from('points_ledger').insert({
    owner_id: cleanOwner,
    supporter_id: wallet.id,
    display_nick: display,
    delta: pts,
    reason: params.reason || 'pix',
    note:
      params.note ||
      `PIX de R$ ${amount.toFixed(2).replace('.', ',')}${
        usedPixBlessingMult > 1
          ? ` (Bênção Carmesim ${usedPixBlessingMult}x)`
          : config.bonus_multiplier > 1
          ? ` (${config.bonus_multiplier}x bônus)`
          : ''
      }`,
    amount_brl: Math.round(amount * 100) / 100,
    external_event_id: extId,
    created_at: activityAt,
  });

  if (ledgerErr) {
    // 23505 = já creditado em outra requisição concorrente
    return { awarded: 0, skipped: ledgerErr.code === '23505' ? 'duplicate' : 'ledger_error' };
  }

  const nextBalance = Number(wallet.balance || 0) + pts;
  const nextEarned = Number(wallet.total_earned || 0) + pts;
  const nextBrl = Math.round((Number(wallet.total_brl || 0) + amount) * 100) / 100;
  const nextPixCount = Number(wallet.pix_count || 0) + 1;
  const latestActivity =
    Date.parse(activityAt) > Date.parse(wallet.last_activity_at || '')
      ? activityAt
      : wallet.last_activity_at;

  await supabaseAdmin
    .from('supporter_points')
    .update({
      display_nick: display,
      balance: nextBalance,
      total_earned: nextEarned,
      total_brl: nextBrl,
      pix_count: nextPixCount,
      last_activity_at: latestActivity,
    })
    .eq('id', wallet.id);

  void broadcastPointsUpdate(cleanOwner);
  return { awarded: pts };
}

// Ajuste manual (+ / -) ou futuro resgate da Loja de Pontos (shop_redeem)
export async function adjustSupporterPoints(params: {
  ownerId: string;
  displayNick: string;
  delta: number;
  reason: 'manual_add' | 'manual_remove' | 'shop_redeem' | 'reset';
  note?: string;
}): Promise<{ wallet: SupporterPointsRecord | null; error?: string }> {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { wallet: null, error: 'Supabase não configurado.' };
  }

  const cleanOwner = (params.ownerId || 'master').trim();
  const deltaInt = Math.trunc(Number(params.delta));
  if (!Number.isFinite(deltaInt) || deltaInt === 0) {
    return { wallet: null, error: 'Informe uma quantidade de pontos diferente de zero.' };
  }

  const display = cleanDisplayNick(params.displayNick);
  const wallet = await getOrCreateSupporterWallet(cleanOwner, display);
  if (!wallet) {
    return { wallet: null, error: 'Não foi possível localizar/criar a carteira do apoiador.' };
  }

  const currentBalance = Number(wallet.balance || 0);
  const nextBalance = currentBalance + deltaInt;
  if (nextBalance < 0) {
    return {
      wallet: null,
      error: `Saldo insuficiente: ${display} possui ${currentBalance} pontos.`,
    };
  }

  const nowIso = new Date().toISOString();
  const { error: ledgerErr } = await supabaseAdmin.from('points_ledger').insert({
    owner_id: cleanOwner,
    supporter_id: wallet.id,
    display_nick: display,
    delta: deltaInt,
    reason: params.reason,
    note: (params.note || '').trim().slice(0, 200),
    created_at: nowIso,
  });

  if (ledgerErr) {
    return { wallet: null, error: 'Erro ao registrar movimentação de pontos.' };
  }

  const nextEarned =
    deltaInt > 0 ? Number(wallet.total_earned || 0) + deltaInt : Number(wallet.total_earned || 0);
  const nextSpent =
    deltaInt < 0 ? Number(wallet.total_spent || 0) + Math.abs(deltaInt) : Number(wallet.total_spent || 0);

  const { data: updated, error: updErr } = await supabaseAdmin
    .from('supporter_points')
    .update({
      display_nick: display,
      balance: nextBalance,
      total_earned: nextEarned,
      total_spent: nextSpent,
      last_activity_at: nowIso,
    })
    .eq('id', wallet.id)
    .select('*')
    .maybeSingle();

  if (updErr || !updated) {
    return { wallet: null, error: 'Erro ao atualizar saldo do apoiador.' };
  }

  void broadcastPointsUpdate(cleanOwner);
  return { wallet: updated as SupporterPointsRecord };
}

// Importa retroativamente todos os PIX já registrados em pix_messages que ainda não geraram pontos
export async function backfillPointsFromPixHistory(
  ownerId: string
): Promise<{ processed: number; creditedCount: number; totalPointsAwarded: number }> {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { processed: 0, creditedCount: 0, totalPointsAwarded: 0 };
  }

  const cleanOwner = (ownerId || 'master').trim();
  const config = await getOrCreatePointsConfig(cleanOwner);

  const { data: messages } = await supabaseAdmin
    .from('pix_messages')
    .select('id, external_id, sender_nick, amount_brl, source, created_at')
    .eq('owner_id', cleanOwner)
    .neq('source', 'test')
    .gt('amount_brl', 0)
    .order('created_at', { ascending: true })
    .limit(2000);

  let creditedCount = 0;
  let totalPointsAwarded = 0;
  const list = messages || [];

  for (const m of list) {
    const eventKey = m.external_id ? `pix_ext:${m.external_id}` : `pix_msg:${m.id}`;
    const res = await awardPointsForPix({
      ownerId: cleanOwner,
      senderNick: m.sender_nick,
      amountBrl: Number(m.amount_brl),
      externalEventId: eventKey,
      reason: 'backfill',
      createdAt: m.created_at,
      config,
    });
    if (res.awarded > 0) {
      creditedCount++;
      totalPointsAwarded += res.awarded;
    }
  }

  return { processed: list.length, creditedCount, totalPointsAwarded };
}

// Aplica ganho (+) ou perda (-) de pontos quando um apoiador gira a Wheel of Fortune via PIX
// Isolado por ownerId e 100% deduplicado por external_event_id = "wheel_spin:<spinId>"
export async function applyWheelPointsForSpin(params: {
  ownerId: string;
  donorName: string | null | undefined;
  pointsDelta: number | null | undefined;
  spinId: string;
  wheelTitle?: string;
  sliceLabel?: string;
}): Promise<{ applied: number; skipped?: string }> {
  if (!isSupabaseConfigured || !supabaseAdmin) return { applied: 0, skipped: 'unconfigured' };

  const deltaInt = Math.trunc(Number(params.pointsDelta || 0));
  if (!Number.isFinite(deltaInt) || deltaInt === 0) return { applied: 0, skipped: 'zero' };

  const rawNick = String(params.donorName || '').trim();
  const normalized = normalizeSupporterNick(rawNick);
  if (!rawNick || !normalized || normalized === 'apoio livepix' || normalized === 'anonimo') {
    return { applied: 0, skipped: 'anonymous' };
  }

  const cleanOwner = (params.ownerId || 'master').trim();
  const extKey = `wheel_spin:${params.spinId}`;

  // Deduplicação absoluta por giro
  const { data: already } = await supabaseAdmin
    .from('points_ledger')
    .select('id')
    .eq('owner_id', cleanOwner)
    .eq('external_event_id', extKey)
    .maybeSingle();
  if (already) return { applied: 0, skipped: 'duplicate' };

  const display = cleanDisplayNick(rawNick);
  let wallet: SupporterPointsRecord | null = null;

  if (deltaInt > 0) {
    wallet = await getOrCreateSupporterWallet(cleanOwner, display);
  } else {
    // Em caso de perda, só desconta se o usuário já existir e tiver saldo > 0
    const { data: existing } = await supabaseAdmin
      .from('supporter_points')
      .select('*')
      .eq('owner_id', cleanOwner)
      .eq('nick_normalized', normalized)
      .maybeSingle();
    wallet = (existing as SupporterPointsRecord) || null;
  }

  if (!wallet) return { applied: 0, skipped: 'no_wallet' };

  const currentBalance = Number(wallet.balance || 0);
  const effectiveDelta =
    deltaInt < 0 ? -Math.min(currentBalance, Math.abs(deltaInt)) : deltaInt;
  if (effectiveDelta === 0) return { applied: 0, skipped: 'zero_balance' };

  const nowIso = new Date().toISOString();
  const wheelTag = params.wheelTitle ? `"${params.wheelTitle}"` : 'Wheel of Fortune';
  const note = `Roleta ${wheelTag}: ${params.sliceLabel || 'Prêmio'}`.slice(0, 200);

  const { error: ledgerErr } = await supabaseAdmin.from('points_ledger').insert({
    owner_id: cleanOwner,
    supporter_id: wallet.id,
    display_nick: display,
    delta: effectiveDelta,
    reason: effectiveDelta > 0 ? 'wheel_win' : 'wheel_loss',
    note,
    external_event_id: extKey,
    created_at: nowIso,
  });

  if (ledgerErr) {
    return { applied: 0, skipped: ledgerErr.code === '23505' ? 'duplicate' : 'ledger_error' };
  }

  const nextBalance = currentBalance + effectiveDelta;
  const nextEarned =
    effectiveDelta > 0
      ? Number(wallet.total_earned || 0) + effectiveDelta
      : Number(wallet.total_earned || 0);
  const nextSpent =
    effectiveDelta < 0
      ? Number(wallet.total_spent || 0) + Math.abs(effectiveDelta)
      : Number(wallet.total_spent || 0);

  await supabaseAdmin
    .from('supporter_points')
    .update({
      display_nick: display,
      balance: nextBalance,
      total_earned: nextEarned,
      total_spent: nextSpent,
      last_activity_at: nowIso,
    })
    .eq('id', wallet.id)
    .eq('owner_id', cleanOwner);

  return { applied: effectiveDelta };
}
