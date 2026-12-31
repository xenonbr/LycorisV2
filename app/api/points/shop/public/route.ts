import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { getOrCreatePointsConfig } from '@/lib/points';
import { syncLivePixForOwner } from '@/lib/livepixSync';
import { getStreakRankForOwner } from '@/lib/streakRank';
import { resolveShopConfigByKey } from '@/lib/supporterAuth';
import { getPublicJarSummary } from '@/lib/pointsJar';
import { getTcgConfigReadOnly } from '@/lib/tcg';

export const dynamic = 'force-dynamic';

function normalizeLookup(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^@+/, '')
    .trim();
}

type WheelSliceLike = {
  label?: string | null;
  bg_image_url?: string | null;
  image_url?: string | null;
};

function getSliceImg(sl?: WheelSliceLike | null): string | null {
  if (!sl) return null;
  const raw = sl.bg_image_url || sl.image_url;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function resolveSliceImageUrl(
  wheelSlices: WheelSliceLike[] | undefined | null,
  sliceLabel?: string | null,
  sliceIndex?: number | null
): string | null {
  if (!Array.isArray(wheelSlices) || wheelSlices.length === 0) return null;
  const normLabel = normalizeLookup(String(sliceLabel || ''));
  const compactLabel = normLabel.replace(/[^a-z0-9]/g, '');

  if (normLabel) {
    const byLabel = wheelSlices.find(
      (sl) => getSliceImg(sl) && normalizeLookup(String(sl.label || '')) === normLabel
    );
    const url = getSliceImg(byLabel);
    if (url) return url;
  }

  if (
    typeof sliceIndex === 'number' &&
    Number.isInteger(sliceIndex) &&
    sliceIndex >= 0 &&
    sliceIndex < wheelSlices.length
  ) {
    const byIdx = getSliceImg(wheelSlices[sliceIndex]);
    if (byIdx) return byIdx;
  }

  if (compactLabel.length >= 3) {
    const byCompact = wheelSlices.find((sl) => {
      if (!getSliceImg(sl)) return false;
      const c = normalizeLookup(String(sl.label || '')).replace(/[^a-z0-9]/g, '');
      return c === compactLabel;
    });
    const url = getSliceImg(byCompact);
    if (url) return url;
  }

  return null;
}

function buildLookupResult(
  allSupporters: {
    id?: string;
    display_nick: string;
    nick_normalized?: string | null;
    balance: number | null;
    total_earned: number | null;
    total_spent: number | null;
    pix_count: number | null;
  }[],
  nickQuery: string,
  cloakedSet: Set<string> = new Set()
) {
  if (!nickQuery) return null;
  const normQ = normalizeLookup(nickQuery);
  const matches: {
    rank: number;
    display_nick: string;
    balance: number;
    total_earned: number;
    total_spent: number;
    pix_count: number;
    balance_hidden?: boolean;
  }[] = [];

  let visibleRank = 0;
  allSupporters.forEach((s) => {
    const isHidden = Boolean(s.id && cloakedSet.has(String(s.id)));
    if (!isHidden) visibleRank += 1;
    const normName = normalizeLookup(s.display_nick || s.nick_normalized || '');
    if (normQ && (normName === normQ || normName.includes(normQ))) {
      matches.push({
        rank: isHidden ? 0 : visibleRank,
        display_nick: s.display_nick,
        balance: isHidden ? 0 : Number(s.balance || 0),
        total_earned: isHidden ? 0 : Number(s.total_earned || 0),
        total_spent: isHidden ? 0 : Number(s.total_spent || 0),
        pix_count: isHidden ? 0 : Number(s.pix_count || 0),
        balance_hidden: isHidden,
      });
    }
  });

  matches.sort((a, b) => {
    const aExact = normalizeLookup(a.display_nick) === normQ ? 0 : 1;
    const bExact = normalizeLookup(b.display_nick) === normQ ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return (a.rank || 999999) - (b.rank || 999999);
  });

  return {
    found: matches.length > 0,
    query: nickQuery,
    matches: matches.slice(0, 5),
  };
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const rawShopKey = (url.searchParams.get('key') || '').trim();
  const nickQuery = (url.searchParams.get('nick') || '').trim();
  const spinsOnly = url.searchParams.get('spins_only') === '1';
  const rankOnly = url.searchParams.get('rank_only') === '1';

  const isFresh = url.searchParams.get('fresh') === '1';
  const publicCacheHeaders =
    !nickQuery && !isFresh
      ? { 'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10' }
      : { 'Cache-Control': 'no-store' };

  if (!rawShopKey) {
    return NextResponse.json({ error: 'Chave da loja é obrigatória.' }, { status: 400 });
  }

  const shopConfig = await resolveShopConfigByKey(rawShopKey);

  if (!shopConfig) {
    return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
  }

  // Quando a loja está offline/rascunho, nunca expõe catálogo, ranking, carteiras, roletas ou owner_id
  if (!shopConfig.is_active) {
    return NextResponse.json(
      {
        shop: {
          shop_key: shopConfig.shop_key,
          shop_title: shopConfig.shop_title,
          shop_subtitle: shopConfig.shop_subtitle,
          redeem_instructions: '',
          banner_url: shopConfig.banner_url,
          accent_color: shopConfig.accent_color,
          is_active: false,
          show_ranking: false,
          show_super_wins: false,
          show_wheel_showcase: false,
          show_feedbacks: false,
          featured_wheel_id: null,
          transfers_enabled: false,
          self_redeem_enabled: false,
          transfer_min_amount: 10,
          transfer_daily_limit: 0,
          transfer_fee_percent: 0,
        },
        currency: {
          currency_name: 'Pontos',
          currency_symbol: '',
          currency_icon_url: null,
          points_per_brl: 10,
        },
        checkin: {
          enabled: false,
          daily_points: 0,
          streak_days: 7,
          streak_bonus: 0,
          repeat_bonus: false,
        },
        items: [],
        feedbacks: [],
        ranking: [],
        cloakedRanking: [],
        streakRanking: [],
        streakActiveCount: 0,
        walletDirectory: [],
        superWins: [],
        wheels: [],
        recentSpins: [],
        lookup: null,
        stats: { totalSupporters: 0 },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const ownerId = shopConfig.owner_id;

  // Modo leve para polling de fallback da roleta ao vivo na loja (sem carregar 500 apoiadores/itens)
  if (spinsOnly) {
    const { data: ownerWheels } = await supabaseAdmin
      .from('wheel_configs')
      .select('id, title, accent_color, slices, livepix_enabled, livepix_min_amount, created_at')
      .eq('created_by_id', ownerId)
      .order('created_at', { ascending: false });

    const wheels = (ownerWheels || []).map((w) => ({
      id: w.id,
      title: w.title,
      accent_color: w.accent_color || '#E11D48',
      slices: Array.isArray(w.slices) ? w.slices : [],
      livepix_enabled: Boolean(w.livepix_enabled),
      livepix_min_amount: Number(w.livepix_min_amount ?? 0),
    }));
    const wheelIds = wheels.map((w) => w.id);

    let recentSpins: {
      id: string;
      wheel_id: string;
      slice_index: number;
      slice_label: string;
      slice_color: string;
      trigger_source: 'manual' | 'livepix' | 'test' | 'shop_redeem';
      donor_name?: string | null;
      amount_brl?: number | null;
      prize_tier?: 'bronze' | 'gold' | 'diamond' | 'legendary' | null;
      status: 'queued' | 'completed' | 'cancelled';
      created_at: string;
    }[] = [];

    if (wheelIds.length > 0) {
      const { data: spins } = await supabaseAdmin
        .from('wheel_spins')
        .select(
          'id, wheel_id, slice_index, slice_label, slice_color, trigger_source, donor_name, amount_brl, external_event_id, prize_tier, status, created_at'
        )
        .in('wheel_id', wheelIds)
        .order('created_at', { ascending: false })
        .limit(100);
      recentSpins = (spins || []) as typeof recentSpins;
    }

    return NextResponse.json(
      {
        show_wheel_showcase: shopConfig.show_wheel_showcase !== false,
        featured_wheel_id: shopConfig.featured_wheel_id || null,
        wheels,
        recentSpins,
      },
      { headers: publicCacheHeaders }
    );
  }

  // Modo leve para atualização em tempo real do Rank de Pontos + Consulta de Saldo + Superprêmios
  if (rankOnly) {
    // Auto-sync LivePix com throttle interno de 15s no polling de ranking (mantém 6s nos overlays)
    await syncLivePixForOwner(ownerId, { minIntervalMs: 15_000 }).catch(() => {});

    const [pointsConfig, supportersRes, wheelsRes, streakData] = await Promise.all([
      getOrCreatePointsConfig(ownerId),
      supabaseAdmin
        .from('supporter_points')
        .select(
          'id, display_nick, nick_normalized, balance, total_earned, total_spent, pix_count, is_nitro_booster'
        )
        .eq('owner_id', ownerId)
        .order('balance', { ascending: false })
        .order('total_earned', { ascending: false })
        .limit(500),
      shopConfig.show_super_wins
        ? supabaseAdmin
            .from('wheel_configs')
            .select('id, title, slices')
            .eq('created_by_id', ownerId)
        : Promise.resolve({ data: [] }),
      getStreakRankForOwner(ownerId, { rankLimit: 50, historyLimit: 1 }),
    ]);

    const allSupporters = supportersRes.data || [];
    const nitroById = new Set(
      allSupporters.filter((s) => Boolean(s.is_nitro_booster)).map((s) => s.id)
    );
    const { data: liteCloakedRows } = await supabaseAdmin
      .from('supporter_grimoire_state')
      .select('supporter_id, cloak_until')
      .eq('owner_id', ownerId)
      .gt('cloak_until', new Date().toISOString())
      .order('cloak_until', { ascending: true });
    const liteCloakedSet = new Set((liteCloakedRows || []).map((r) => String(r.supporter_id)));
    const cloakedRanking = shopConfig.show_ranking
      ? (liteCloakedRows || []).map((_, idx) => ({
          rank: 0,
          display_nick: '???',
          balance: 0,
          balance_hidden: true,
          total_earned: 0,
          pix_count: 0,
          is_nitro_booster: false,
          cloak_slot: idx + 1,
        }))
      : [];

    const ranking = shopConfig.show_ranking
      ? allSupporters
          .filter((s) => !liteCloakedSet.has(String(s.id)))
          .slice(0, 20)
          .map((s, idx) => ({
            rank: idx + 1,
            display_nick: s.display_nick,
            balance: Number(s.balance || 0),
            balance_hidden: false,
            total_earned: Number(s.total_earned || 0),
            pix_count: Number(s.pix_count || 0),
            is_nitro_booster: Boolean(s.is_nitro_booster),
          }))
      : [];

    const streakRanking = pointsConfig.checkin_enabled
      ? streakData.activeRanking.map((s, idx) => ({
          rank: idx + 1,
          display_nick: s.display_nick,
          current_streak: s.current_streak,
          best_streak: s.best_streak,
          claimed_today: s.claimed_today,
          is_nitro_booster: nitroById.has(s.supporter_id),
        }))
      : [];

    const lookupResult = buildLookupResult(allSupporters, nickQuery, liteCloakedSet);

    let superWins: {
      id: string;
      donor_name: string;
      slice_label: string;
      slice_image_url: string | null;
      prize_tier: 'legendary' | 'diamond' | 'gold' | 'bronze';
      delivery_status: 'pending' | 'preparing' | 'shipped' | 'delivered';
      delivery_updated_at: string | null;
      wheel_title: string;
      created_at: string;
    }[] = [];

    if (shopConfig.show_super_wins) {
      const ownerWheels = (wheelsRes.data || []) as {
        id: string;
        title: string;
        slices?: WheelSliceLike[] | null;
      }[];
      const wheelMap = new Map<string, { title: string; slices: WheelSliceLike[] }>(
        ownerWheels.map((w) => [
          w.id,
          { title: w.title, slices: Array.isArray(w.slices) ? w.slices : [] },
        ])
      );
      const wheelIds = ownerWheels.map((w) => w.id);
      if (wheelIds.length > 0) {
        const { data: spins } = await supabaseAdmin
          .from('wheel_spins')
          .select(
            'id, wheel_id, donor_name, slice_index, slice_label, prize_tier, delivery_status, delivery_updated_at, external_event_id, created_at'
          )
          .in('wheel_id', wheelIds)
          .in('prize_tier', ['legendary', 'diamond', 'gold', 'bronze'])
          .order('created_at', { ascending: false })
          .limit(80);

        superWins = (spins || []).map((sp) => {
          const wInfo = wheelMap.get(sp.wheel_id);
          return {
            id: sp.id,
            donor_name: sp.donor_name || 'Giro na Live',
            slice_label: sp.slice_label,
            slice_image_url: resolveSliceImageUrl(
              wInfo?.slices,
              sp.slice_label,
              typeof sp.slice_index === 'number' ? sp.slice_index : null
            ),
            prize_tier: sp.prize_tier as 'legendary' | 'diamond' | 'gold' | 'bronze',
            delivery_status:
              (sp.delivery_status as 'pending' | 'preparing' | 'shipped' | 'delivered') ||
              'pending',
            delivery_updated_at: sp.delivery_updated_at || null,
            wheel_title: wInfo?.title || 'Wheel of Fortune',
            created_at: sp.created_at,
          };
        });
      }
    }

    const jarSummary = await getPublicJarSummary(ownerId, pointsConfig.currency_name).catch(
      () => null
    );

    return NextResponse.json(
      {
        currency: {
          currency_name: pointsConfig.currency_name,
          currency_symbol: pointsConfig.currency_symbol,
          currency_icon_url: pointsConfig.currency_icon_url || null,
          points_per_brl: pointsConfig.points_per_brl,
        },
        ranking,
        streakRanking,
        streakActiveCount: pointsConfig.checkin_enabled ? streakData.totalActiveCount : 0,
        superWins,
        jar: jarSummary,
        lookup: lookupResult,
        stats: {
          totalSupporters: allSupporters.length,
        },
      },
      { headers: publicCacheHeaders }
    );
  }

  // Auto-sync LivePix (throttle 6s) na carga inicial para garantir pontos sempre atualizados
  if (shopConfig.show_ranking || nickQuery) {
    await syncLivePixForOwner(ownerId).catch(() => {});
  }

  const brazilDayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const brazilDayStartIso = `${brazilDayStr}T00:00:00-03:00`;

  // Todas as consultas estritamente isoladas pelo owner_id desta loja
  const [
    pointsConfig,
    itemsRes,
    supportersRes,
    wheelsRes,
    feedbacksRes,
    todayRedemptionsRes,
    streakData,
  ] = await Promise.all([
    getOrCreatePointsConfig(ownerId),
    supabaseAdmin
      .from('points_shop_items')
      .select(
        'id, name, description, price_points, image_url, badge_label, stock, daily_limit, variants, reward_type, wheel_id, spin_count, is_active, sort_order, allow_merchant_seal'
      )
      .eq('owner_id', ownerId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('supporter_points')
      .select(
        'id, display_nick, nick_normalized, balance, total_earned, total_spent, pix_count, is_nitro_booster'
      )
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .order('total_earned', { ascending: false })
      .limit(500),
    supabaseAdmin
      .from('wheel_configs')
      .select('id, title, accent_color, slices, livepix_enabled, livepix_min_amount, created_at')
      .eq('created_by_id', ownerId)
      .order('created_at', { ascending: false }),
    shopConfig.show_feedbacks !== false
      ? supabaseAdmin
          .from('points_shop_feedbacks')
          .select('id, winner_nick, prize_name, prize_tier, comment, image_url, created_at')
          .eq('owner_id', ownerId)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
    supabaseAdmin
      .from('points_shop_redemptions')
      .select('item_id, quantity, spins_count')
      .eq('owner_id', ownerId)
      .neq('status', 'cancelled')
      .not('item_id', 'is', null)
      .gte('created_at', brazilDayStartIso),
    getStreakRankForOwner(ownerId, { rankLimit: 50, historyLimit: 1 }),
  ]);

  const allSupporters = supportersRes.data || [];
  const nitroById = new Set(
    allSupporters.filter((s) => Boolean(s.is_nitro_booster)).map((s) => s.id)
  );

  const streakRanking = pointsConfig.checkin_enabled
    ? streakData.activeRanking.map((s, idx) => ({
        rank: idx + 1,
        display_nick: s.display_nick,
        current_streak: s.current_streak,
        best_streak: s.best_streak,
        claimed_today: s.claimed_today,
        is_nitro_booster: nitroById.has(s.supporter_id),
      }))
    : [];

  const { data: fullCloakedRows } = await supabaseAdmin
    .from('supporter_grimoire_state')
    .select('supporter_id, cloak_until')
    .eq('owner_id', ownerId)
    .gt('cloak_until', new Date().toISOString())
    .order('cloak_until', { ascending: true });
  const fullCloakedSet = new Set((fullCloakedRows || []).map((r) => String(r.supporter_id)));

  const cloakedRanking = shopConfig.show_ranking
    ? (fullCloakedRows || []).map((_, idx) => ({
        rank: 0,
        display_nick: '???',
        balance: 0,
        balance_hidden: true,
        total_earned: 0,
        pix_count: 0,
        is_nitro_booster: false,
        cloak_slot: idx + 1,
      }))
    : [];

  // Ranking Top 20 público (renumerado continuamente sem deixar buracos dos invisíveis)
  const ranking = shopConfig.show_ranking
    ? allSupporters
        .filter((s) => !fullCloakedSet.has(String(s.id)))
        .slice(0, 20)
        .map((s, idx) => ({
          rank: idx + 1,
          display_nick: s.display_nick,
          balance: Number(s.balance || 0),
          balance_hidden: false,
          total_earned: Number(s.total_earned || 0),
          pix_count: Number(s.pix_count || 0),
          is_nitro_booster: Boolean(s.is_nitro_booster),
        }))
    : [];

  // Consulta de pontos por nick (opcional, ocultando quem está sob Manto da Invisibilidade)
  const lookupResult = buildLookupResult(allSupporters, nickQuery, fullCloakedSet);

  // Roletas públicas desta conta (sem segredos/tokens)
  const ownerWheels = wheelsRes.data || [];
  const publicWheels = ownerWheels.map((w) => ({
    id: w.id,
    title: w.title,
    accent_color: w.accent_color || '#E11D48',
    slices: Array.isArray(w.slices) ? w.slices : [],
    livepix_enabled: Boolean(w.livepix_enabled),
    livepix_min_amount: Number(w.livepix_min_amount ?? 0),
  }));
  const wheelMap = new Map<string, string>(
    publicWheels.map((w) => [w.id, w.title])
  );
  const wheelSlicesMap = new Map<string, WheelSliceLike[]>(
    publicWheels.map((w) => [w.id, w.slices as WheelSliceLike[]])
  );
  const wheelIds = publicWheels.map((w) => w.id);

  // Últimos ganhadores de Superprêmios + últimos giros recentes (APENAS das roletas deste owner_id)
  let superWins: {
    id: string;
    donor_name: string;
    slice_label: string;
    slice_image_url: string | null;
    prize_tier: 'legendary' | 'diamond' | 'gold' | 'bronze';
    delivery_status: 'pending' | 'preparing' | 'shipped' | 'delivered';
    delivery_updated_at: string | null;
    wheel_title: string;
    created_at: string;
  }[] = [];

  let recentSpins: {
    id: string;
    wheel_id: string;
    slice_index: number;
    slice_label: string;
    slice_color: string;
    trigger_source: 'manual' | 'livepix' | 'test' | 'shop_redeem';
    donor_name?: string | null;
    amount_brl?: number | null;
    prize_tier?: 'bronze' | 'gold' | 'diamond' | 'legendary' | null;
    status: 'queued' | 'completed' | 'cancelled';
    created_at: string;
  }[] = [];

  if (wheelIds.length > 0) {
    const [superSpinsRes, recentSpinsRes] = await Promise.all([
      shopConfig.show_super_wins
        ? supabaseAdmin
            .from('wheel_spins')
            .select(
              'id, wheel_id, donor_name, slice_index, slice_label, prize_tier, delivery_status, delivery_updated_at, external_event_id, created_at'
            )
            .in('wheel_id', wheelIds)
            .in('prize_tier', ['legendary', 'diamond', 'gold', 'bronze'])
            .order('created_at', { ascending: false })
            .limit(80)
        : Promise.resolve({ data: [] }),
      shopConfig.show_wheel_showcase !== false
        ? supabaseAdmin
            .from('wheel_spins')
            .select(
              'id, wheel_id, slice_index, slice_label, slice_color, trigger_source, donor_name, amount_brl, external_event_id, prize_tier, status, created_at'
            )
            .in('wheel_id', wheelIds)
            .order('created_at', { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] }),
    ]);

    superWins = (superSpinsRes.data || []).map((sp) => ({
      id: sp.id,
      donor_name: sp.donor_name || 'Giro na Live',
      slice_label: sp.slice_label,
      slice_image_url: resolveSliceImageUrl(
        wheelSlicesMap.get(sp.wheel_id),
        sp.slice_label,
        typeof sp.slice_index === 'number' ? sp.slice_index : null
      ),
      prize_tier: sp.prize_tier as 'legendary' | 'diamond' | 'gold' | 'bronze',
      delivery_status:
        (sp.delivery_status as 'pending' | 'preparing' | 'shipped' | 'delivered') || 'pending',
      delivery_updated_at: sp.delivery_updated_at || null,
      wheel_title: wheelMap.get(sp.wheel_id) || 'Wheel of Fortune',
      created_at: sp.created_at,
    }));

    recentSpins = (recentSpinsRes.data || []) as typeof recentSpins;
  }

  const walletDirectory = allSupporters.map((s) => ({
    id: s.id,
    display_nick: s.display_nick,
  }));

  // Calcula consumo diário de hoje (BRT) por item
  const dailyUnitsMap = new Map<string, number>();
  const dailySpinsMap = new Map<string, number>();
  for (const r of todayRedemptionsRes.data || []) {
    if (!r.item_id) continue;
    const qty = Math.max(1, Number(r.quantity || 1));
    const sp = Math.max(Number(r.spins_count || 0), qty);
    dailyUnitsMap.set(r.item_id, (dailyUnitsMap.get(r.item_id) || 0) + qty);
    dailySpinsMap.set(r.item_id, (dailySpinsMap.get(r.item_id) || 0) + sp);
  }

  const enrichedItems = (itemsRes.data || []).map((it) => {
    const isWheel = it.reward_type === 'wheel_spin';
    const dailyLimit =
      it.daily_limit !== null && it.daily_limit !== undefined ? Number(it.daily_limit) : null;
    const usedToday = isWheel
      ? dailySpinsMap.get(it.id) || 0
      : dailyUnitsMap.get(it.id) || 0;
    const remainingToday =
      dailyLimit !== null ? Math.max(0, dailyLimit - usedToday) : null;
    const rawVariants = Array.isArray(it.variants) ? it.variants : [];
    return {
      ...it,
      reward_type: isWheel ? 'wheel_spin' : 'item',
      wheel_id: it.wheel_id || null,
      spin_count: Number(it.spin_count || 1),
      allow_merchant_seal: it.allow_merchant_seal !== false,
      wheel_title: it.wheel_id ? wheelMap.get(it.wheel_id) || null : null,
      daily_limit: dailyLimit,
      daily_used_today: usedToday,
      daily_remaining_today: remainingToday,
      variants: isWheel ? [] : rawVariants,
    };
  });

  const brtParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const serverTodayBrt = `${brtParts.find((p) => p.type === 'year')?.value || '2026'}-${
    brtParts.find((p) => p.type === 'month')?.value || '01'
  }-${brtParts.find((p) => p.type === 'day')?.value || '01'}`;

  const [jarSummary, tcgMeta] = await Promise.all([
    getPublicJarSummary(ownerId, pointsConfig.currency_name).catch(() => null),
    getTcgConfigReadOnly(ownerId).catch(() => ({ tableReady: false, config: { is_enabled: false } })),
  ]);

  return NextResponse.json(
    {
      shop: {
        shop_key: shopConfig.shop_key,
        shop_title: shopConfig.shop_title,
        shop_subtitle: shopConfig.shop_subtitle,
        redeem_instructions: shopConfig.redeem_instructions,
        banner_url: shopConfig.banner_url,
        accent_color: shopConfig.accent_color,
        is_active: shopConfig.is_active,
        show_ranking: shopConfig.show_ranking,
        show_super_wins: shopConfig.show_super_wins,
        show_wheel_showcase: shopConfig.show_wheel_showcase !== false,
        show_feedbacks: shopConfig.show_feedbacks !== false,
        featured_wheel_id: shopConfig.featured_wheel_id || null,
        transfers_enabled: shopConfig.transfers_enabled !== false,
        self_redeem_enabled: shopConfig.self_redeem_enabled !== false,
        allow_self_create_wallet: shopConfig.allow_self_create_wallet !== false,
        self_create_wallet_requires_approval: Boolean(
          shopConfig.self_create_wallet_requires_approval
        ),
        transfer_min_amount: Number(shopConfig.transfer_min_amount ?? 10),
        transfer_daily_limit: Number(shopConfig.transfer_daily_limit ?? 5000),
        transfer_fee_percent: Number(shopConfig.transfer_fee_percent ?? 0),
        livepix_url: shopConfig.livepix_url || null,
        livepix_instructions: shopConfig.livepix_instructions || null,
        discord_invite_url: shopConfig.discord_invite_url || null,
        realtime_owner_id: ownerId,
      },
      currency: {
        currency_name: pointsConfig.currency_name,
        currency_symbol: pointsConfig.currency_symbol,
        currency_icon_url: pointsConfig.currency_icon_url || null,
        points_per_brl: pointsConfig.points_per_brl,
        bonus_multiplier: Number(pointsConfig.bonus_multiplier ?? 1),
      },
      checkin: {
        enabled: Boolean(pointsConfig.checkin_enabled),
        daily_points: Number(pointsConfig.checkin_daily_points ?? 10),
        streak_days: Number(pointsConfig.checkin_streak_days ?? 7),
        streak_bonus: Number(pointsConfig.checkin_streak_bonus ?? 50),
        repeat_bonus: pointsConfig.checkin_repeat_bonus !== false,
        progression_enabled: pointsConfig.checkin_streak_progression_enabled !== false,
        progression_step_percent: Number(pointsConfig.checkin_streak_step_percent ?? 10),
        progression_max_bonus_percent: Number(pointsConfig.checkin_streak_max_bonus_percent ?? 100),
        server_today: serverTodayBrt,
      },
      items: enrichedItems,
      feedbacks: feedbacksRes.data || [],
      ranking,
      cloakedRanking,
      streakRanking,
      streakActiveCount: pointsConfig.checkin_enabled ? streakData.totalActiveCount : 0,
      walletDirectory,
      superWins,
      jar: jarSummary,
      tcg: {
        enabled: Boolean(tcgMeta.tableReady && tcgMeta.config.is_enabled),
      },
      wheels: publicWheels,
      recentSpins,
      lookup: lookupResult,
      stats: {
        totalSupporters: allSupporters.length,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
