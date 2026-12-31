import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import {
  resolveAuthenticatedSupporter,
  resolveShopConfigByKey,
  readCookieFromRequest,
  SUPPORTER_COOKIE_NAME,
} from '@/lib/supporterAuth';
import { getOrCreatePointsConfig } from '@/lib/points';
import {
  AdminWalletNotification,
  WalletCheckinState,
  WalletPrizeDeliveryItem,
  WheelSlice,
} from '@/lib/types';

export const dynamic = 'force-dynamic';

function normalizeNickMatch(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getBrazilDateString(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

const UNAUTHENTICATED_PAYLOAD = {
  authenticated: false,
  account: null,
  wallet: null,
  ledger: [],
  redemptions: [],
  prizes: [],
  adminNotifications: [],
  dailyTransferred: 0,
  checkin: null,
};

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const shopKey = (url.searchParams.get('key') || '').trim();
  if (!shopKey) {
    return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
  }

  // Fast-path: visitante deslogado não precisa consultar o Supabase (0 queries, <5ms)
  if (!readCookieFromRequest(request, SUPPORTER_COOKIE_NAME)) {
    return NextResponse.json(UNAUTHENTICATED_PAYLOAD, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const shop = await resolveShopConfigByKey(shopKey);
  if (!shop) {
    return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
  }

  const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
  if (!account) {
    return NextResponse.json(UNAUTHENTICATED_PAYLOAD, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const ownerId = shop.owner_id;
  const pointsCfg = await getOrCreatePointsConfig(ownerId);
  const todayStr = getBrazilDateString();
  const yesterdayStr = shiftIsoDate(todayStr, -1);
  const streakTarget = Math.max(2, Number(pointsCfg.checkin_streak_days ?? 7));
  const repeatBonus = pointsCfg.checkin_repeat_bonus !== false;
  const progEnabled = pointsCfg.checkin_streak_progression_enabled !== false;
  const progStep = Math.max(0, Math.min(100, Number(pointsCfg.checkin_streak_step_percent ?? 10)));
  const progMax = Math.max(0, Math.min(500, Number(pointsCfg.checkin_streak_max_bonus_percent ?? 100)));

  const secretEnabled = Boolean(
    pointsCfg.checkin_secret_enabled &&
      String(pointsCfg.checkin_secret_round_id || '').trim() &&
      String(pointsCfg.checkin_secret_answer || '').trim()
  );
  const secretRoundId = secretEnabled ? String(pointsCfg.checkin_secret_round_id || '').trim() : '';

  let checkin: WalletCheckinState = {
    enabled: Boolean(pointsCfg.checkin_enabled),
    daily_points: Number(pointsCfg.checkin_daily_points ?? 10),
    streak_days: streakTarget,
    streak_bonus: Number(pointsCfg.checkin_streak_bonus ?? 50),
    repeat_bonus: repeatBonus,
    progression_enabled: progEnabled,
    progression_step_percent: progStep,
    progression_max_bonus_percent: progMax,
    streak_buff_days: 0,
    progression_bonus_percent: 0,
    progression_week: 1,
    secret_enabled: secretEnabled,
    secret_riddle: secretEnabled ? String(pointsCfg.checkin_secret_riddle || '') : '',
    secret_bonus: secretEnabled ? Math.max(0, Number(pointsCfg.checkin_secret_bonus ?? 100)) : 0,
    secret_unlocked: false,
    secret_round_id: secretRoundId,
    today: todayStr,
    claimed_today: false,
    current_streak: 0,
    best_streak: 0,
    total_checkins: 0,
    days_until_bonus: streakTarget,
    history_dates: [],
    bonus_dates: [],
  };

  let wallet: {
    id: string;
    display_nick: string;
    balance: number;
    total_earned: number;
    total_spent: number;
    pix_count: number;
    is_nitro_booster: boolean;
    rank: number | null;
  } | null = null;
  let ledger: {
    id: string;
    delta: number;
    reason: string;
    note: string;
    amount_brl?: number | null;
    created_at: string;
  }[] = [];
  let redemptions: {
    id: string;
    item_name: string;
    item_image_url?: string | null;
    price_points: number;
    status: string;
    note?: string | null;
    delivery_code?: string | null;
    source?: string;
    delivered_at?: string | null;
    refunded_at?: string | null;
    created_at: string;
  }[] = [];
  let prizes: WalletPrizeDeliveryItem[] = [];
  let adminNotifications: AdminWalletNotification[] = [];
  let dailyTransferred = 0;

  if (account.link_status === 'linked' && account.supporter_id) {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [
      walletRes,
      allRankRes,
      ledgerRes,
      redemptionsRes,
      dailyRes,
      checkinsRes,
      bonusEarnedRes,
      wheelsRes,
      secretUnlockRes,
      adminNotifsRes,
    ] = await Promise.all([
      supabaseAdmin
        .from('supporter_points')
        .select(
          'id, display_nick, balance, total_earned, total_spent, pix_count, is_nitro_booster, streak_buff_days, archived_prize_ids'
        )
        .eq('id', account.supporter_id)
        .eq('owner_id', ownerId)
        .maybeSingle(),
      supabaseAdmin
        .from('supporter_points')
        .select('id')
        .eq('owner_id', ownerId)
        .order('balance', { ascending: false })
        .order('total_earned', { ascending: false }),
      supabaseAdmin
        .from('points_ledger')
        .select('id, delta, reason, note, amount_brl, created_at')
        .eq('owner_id', ownerId)
        .eq('supporter_id', account.supporter_id)
        .order('created_at', { ascending: false })
        .limit(40),
      supabaseAdmin
        .from('points_shop_redemptions')
        .select(
          'id, item_name, item_image_url, price_points, status, note, delivery_code, source, quantity, spins_count, delivered_at, refunded_at, created_at'
        )
        .eq('owner_id', ownerId)
        .or(`supporter_id.eq.${account.supporter_id},account_id.eq.${account.id}`)
        .order('created_at', { ascending: false })
        .limit(30),
      supabaseAdmin
        .from('points_transfers')
        .select('gross_amount')
        .eq('owner_id', ownerId)
        .eq('from_supporter_id', account.supporter_id)
        .eq('status', 'completed')
        .gte('created_at', since24h),
      supabaseAdmin
        .from('supporter_daily_checkins')
        .select('checkin_date, streak_day, bonus_points')
        .eq('owner_id', ownerId)
        .eq('supporter_id', account.supporter_id)
        .order('checkin_date', { ascending: false })
        .limit(120),
      supabaseAdmin
        .from('supporter_daily_checkins')
        .select('id')
        .eq('owner_id', ownerId)
        .or(`supporter_id.eq.${account.supporter_id},account_id.eq.${account.id}`)
        .gt('bonus_points', 0)
        .limit(1),
      supabaseAdmin
        .from('wheel_configs')
        .select('id, title, slices')
        .eq('created_by_id', ownerId),
      secretEnabled && secretRoundId
        ? supabaseAdmin
            .from('checkin_secret_unlocks')
            .select('id')
            .eq('owner_id', ownerId)
            .eq('round_id', secretRoundId)
            .eq('supporter_id', account.supporter_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from('supporter_admin_notifications')
        .select(
          'id, kind, title, message, points_delta, relic_key, quantity, discount_percent, created_at'
        )
        .eq('owner_id', ownerId)
        .eq('supporter_id', account.supporter_id)
        .is('read_at', null)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    checkin.secret_unlocked = Boolean(secretUnlockRes.data);
    const rawNotifs = adminNotifsRes.data || [];
    const hasTcgPackGift = rawNotifs.some((n) => n.kind === 'tcg_pack_gift');
    const tcgSetMap = new Map<string, { name: string; pack_closed_url: string | null }>();
    let tcgDefaultClosedUrl: string | null = null;
    if (hasTcgPackGift) {
      const [{ data: cfgRow }, { data: setsRows }] = await Promise.all([
        supabaseAdmin
          .from('tcg_configs')
          .select('default_pack_closed_url')
          .eq('owner_id', ownerId)
          .maybeSingle(),
        supabaseAdmin
          .from('tcg_sets')
          .select('id, name, pack_closed_url')
          .eq('owner_id', ownerId),
      ]);
      tcgDefaultClosedUrl = cfgRow?.default_pack_closed_url
        ? String(cfgRow.default_pack_closed_url).trim() || null
        : null;
      for (const s of setsRows || []) {
        tcgSetMap.set(String(s.id), {
          name: String(s.name || ''),
          pack_closed_url: s.pack_closed_url ? String(s.pack_closed_url).trim() || null : null,
        });
      }
    }

    adminNotifications = rawNotifs.map((n) => {
      const rawKey = n.relic_key ? String(n.relic_key) : null;
      let tcgPackImageUrl: string | null = null;
      let tcgSetName: string | null = null;
      if (n.kind === 'tcg_pack_gift') {
        const setId = rawKey && rawKey.startsWith('tcg_set:') ? rawKey.slice('tcg_set:'.length) : null;
        const setMeta = setId ? tcgSetMap.get(setId) : null;
        tcgSetName = setMeta?.name || null;
        tcgPackImageUrl =
          setMeta?.pack_closed_url || tcgDefaultClosedUrl || '/icons/grimoire/tcg/tcg_pack_closed.webp';
      }
      return {
        id: String(n.id),
        kind: n.kind as AdminWalletNotification['kind'],
        title: String(n.title || ''),
        message: String(n.message || ''),
        points_delta: Number(n.points_delta || 0),
        relic_key: rawKey,
        quantity: n.quantity != null ? Number(n.quantity) : 1,
        discount_percent: n.discount_percent != null ? Number(n.discount_percent) : null,
        tcg_pack_image_url: tcgPackImageUrl,
        tcg_set_name: tcgSetName,
        created_at: String(n.created_at),
      };
    });

    if (walletRes.data) {
      const rankIdx = (allRankRes.data || []).findIndex((r) => r.id === walletRes.data!.id);
      wallet = {
        id: walletRes.data.id,
        display_nick: walletRes.data.display_nick,
        balance: Number(walletRes.data.balance || 0),
        total_earned: Number(walletRes.data.total_earned || 0),
        total_spent: Number(walletRes.data.total_spent || 0),
        pix_count: Number(walletRes.data.pix_count || 0),
        is_nitro_booster: Boolean(walletRes.data.is_nitro_booster),
        rank: rankIdx >= 0 ? rankIdx + 1 : null,
      };
    }

    ledger = (ledgerRes.data || []).map((l) => ({
      id: l.id,
      delta: Number(l.delta || 0),
      reason: String(l.reason || ''),
      note: String(l.note || ''),
      amount_brl: l.amount_brl != null ? Number(l.amount_brl) : null,
      created_at: l.created_at,
    }));

    const rawRedemptions = redemptionsRes.data || [];
    redemptions = rawRedemptions.map((r) => ({
      id: r.id,
      item_name: r.item_name,
      item_image_url: r.item_image_url || null,
      price_points: Number(r.price_points || 0),
      status: r.status,
      note: r.note || null,
      delivery_code: r.delivery_code || null,
      source: r.source || 'admin',
      delivered_at: r.delivered_at || null,
      refunded_at: r.refunded_at || null,
      created_at: r.created_at,
    }));

    // Monta lista unificada de Prêmios Recebidos + Etapas de Envio (Roleta + Itens da Loja)
    const prizeItems: WalletPrizeDeliveryItem[] = [];

    // 1) Prêmios de Superganho na Roleta correspondentes ao nick vinculado desta carteira
    const ownerWheels = (wheelsRes.data || []) as {
      id: string;
      title: string;
      slices?: WheelSlice[] | null;
    }[];
    const archivedSet = new Set<string>(
      Array.isArray(walletRes.data?.archived_prize_ids)
        ? walletRes.data!.archived_prize_ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : []
    );

    if (wallet && ownerWheels.length > 0) {
      const targetNorm = normalizeNickMatch(wallet.display_nick);
      const wheelIds = ownerWheels.map((w) => w.id);
      const wheelById = new Map(ownerWheels.map((w) => [w.id, w]));

      const { data: wheelSpins } = await supabaseAdmin
        .from('wheel_spins')
        .select(
          'id, wheel_id, slice_index, slice_label, donor_name, prize_tier, delivery_status, delivery_updated_at, created_at'
        )
        .in('wheel_id', wheelIds)
        .in('prize_tier', ['legendary', 'diamond', 'gold', 'bronze'])
        .order('created_at', { ascending: false })
        .limit(200);

      for (const sp of wheelSpins || []) {
        if (!targetNorm || normalizeNickMatch(sp.donor_name) !== targetNorm) continue;
        const w = wheelById.get(sp.wheel_id);
        const slices: WheelSlice[] = Array.isArray(w?.slices) ? w!.slices! : [];
        let sliceImg: string | null = null;
        const indexedSlice =
          typeof sp.slice_index === 'number' && sp.slice_index >= 0 && sp.slice_index < slices.length
            ? slices[sp.slice_index]
            : null;
        if (
          indexedSlice?.bg_image_url &&
          normalizeNickMatch(indexedSlice.label) === normalizeNickMatch(sp.slice_label)
        ) {
          sliceImg = indexedSlice.bg_image_url;
        } else {
          const matchedByLabel = slices.find(
            (sl) =>
              sl.bg_image_url &&
              normalizeNickMatch(sl.label) === normalizeNickMatch(sp.slice_label)
          );
          sliceImg = matchedByLabel?.bg_image_url || indexedSlice?.bg_image_url || null;
        }

        const st =
          sp.delivery_status === 'preparing' ||
          sp.delivery_status === 'shipped' ||
          sp.delivery_status === 'delivered'
            ? sp.delivery_status
            : 'pending';

        const prizeId = `wheel-${sp.id}`;
        prizeItems.push({
          id: prizeId,
          source: 'wheel',
          prize_name: sp.slice_label || 'Superprêmio da Roleta',
          image_url: sliceImg,
          prize_tier:
            sp.prize_tier === 'legendary' ||
            sp.prize_tier === 'diamond' ||
            sp.prize_tier === 'gold' ||
            sp.prize_tier === 'bronze'
              ? sp.prize_tier
              : 'gold',
          wheel_title: w?.title || 'Roleta de Prêmios',
          delivery_status: st,
          delivery_updated_at: sp.delivery_updated_at || null,
          archived: archivedSet.has(prizeId),
          created_at: sp.created_at,
        });
      }
    }

    // 2) Prêmios físicos/digitais resgatados na Loja de Pontos (exclui tickets de giro de roleta)
    for (const r of rawRedemptions) {
      if (Number(r.spins_count || 0) > 0) continue;
      if (r.status === 'refunded' || r.status === 'cancelled') continue;
      const st: WalletPrizeDeliveryItem['delivery_status'] =
        r.status === 'delivered' ? 'delivered' : 'pending';
      const prizeId = `shop-${r.id}`;
      prizeItems.push({
        id: prizeId,
        source: 'shop',
        prize_name: r.item_name,
        image_url: r.item_image_url || null,
        prize_tier: 'shop',
        delivery_status: st,
        delivery_updated_at: r.delivered_at || null,
        delivery_code: r.delivery_code || null,
        note: r.note || null,
        quantity: Number(r.quantity || 1),
        archived: archivedSet.has(prizeId),
        created_at: r.created_at,
      });
    }

    prizeItems.sort((a, b) => {
      if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
    prizes = prizeItems.slice(0, 60);

    // Datas com presente/drop do Grimório no check-in (fuso oficial America/Sao_Paulo)
    const dropDateSet = new Set<string>();
    if (wallet?.display_nick) {
      const { data: dropEvents } = await supabaseAdmin
        .from('grimoire_events')
        .select('headline, detail, created_at')
        .eq('owner_id', ownerId)
        .eq('event_type', 'drop')
        .eq('actor_nick', wallet.display_nick)
        .or('relic_key.is.null,relic_key.neq.tcg_pack')
        .order('created_at', { ascending: false })
        .limit(120);
      const brDateFmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      for (const ev of dropEvents || []) {
        const text = `${ev.headline || ''} ${ev.detail || ''}`;
        if (!/check-in|ofensiva/i.test(text)) continue;
        const dt = new Date(ev.created_at);
        if (!Number.isNaN(dt.getTime())) {
          dropDateSet.add(brDateFmt.format(dt));
        }
      }
    }

    dailyTransferred = (dailyRes.data || []).reduce(
      (sum, row) => sum + Number(row.gross_amount || 0),
      0
    );

    const rows = (checkinsRes.data || []) as {
      checkin_date: string;
      streak_day: number;
      bonus_points: number;
    }[];
    const hasEarnedBonus = Boolean((bonusEarnedRes.data || []).length > 0);
    const todayRow = rows.find((r) => r.checkin_date === todayStr);
    const yesterdayRow = rows.find((r) => r.checkin_date === yesterdayStr);
    const claimedToday = Boolean(todayRow);
    const currentStreak = todayRow
      ? Number(todayRow.streak_day || 1)
      : yesterdayRow
      ? Number(yesterdayRow.streak_day || 1)
      : 0;
    const bestStreak = rows.reduce((max, r) => Math.max(max, Number(r.streak_day || 0)), 0);

    let daysUntilBonus = streakTarget;
    if (!repeatBonus && hasEarnedBonus) {
      daysUntilBonus = 0;
    } else if (currentStreak > 0) {
      if (repeatBonus) {
        const rem = streakTarget - (currentStreak % streakTarget);
        daysUntilBonus = rem === 0 ? streakTarget : rem;
      } else {
        daysUntilBonus = Math.max(0, streakTarget - currentStreak);
      }
    }

    const rawBuffDays = Number(walletRes.data?.streak_buff_days ?? 0);
    // Se já fez check-in hoje, usa rawBuffDays; se ainda vai fazer hoje, projeta o próximo dia da ofensiva
    const effectiveBuffDays = claimedToday
      ? rawBuffDays
      : currentStreak > 0
      ? rawBuffDays + 1
      : 1;
    const completedCycles =
      progEnabled && progStep > 0 && progMax > 0
        ? Math.floor(Math.max(0, effectiveBuffDays - 1) / streakTarget)
        : 0;
    const progressionBonusPct =
      progEnabled && progStep > 0 && progMax > 0
        ? Math.min(progMax, completedCycles * progStep)
        : 0;

    checkin = {
      ...checkin,
      is_nitro_booster: Boolean(wallet?.is_nitro_booster),
      streak_buff_days: rawBuffDays,
      progression_bonus_percent: progressionBonusPct,
      progression_week: completedCycles + 1,
      claimed_today: claimedToday,
      current_streak: currentStreak,
      best_streak: bestStreak,
      total_checkins: rows.length,
      days_until_bonus: daysUntilBonus,
      has_earned_bonus: hasEarnedBonus,
      history_dates: rows.map((r) => r.checkin_date),
      bonus_dates: rows.filter((r) => Number(r.bonus_points || 0) > 0).map((r) => r.checkin_date),
      drop_dates: Array.from(dropDateSet),
    };
  }

  return NextResponse.json(
    {
      authenticated: true,
      account: {
        id: account.id,
        username: account.username,
        display_name: account.display_name,
        supporter_id: account.supporter_id,
        requested_supporter_id: account.requested_supporter_id,
        requested_nick: account.requested_nick,
        link_status: account.link_status,
        is_blocked: account.is_blocked,
      },
      wallet,
      ledger,
      redemptions,
      prizes,
      adminNotifications,
      dailyTransferred,
      checkin,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
