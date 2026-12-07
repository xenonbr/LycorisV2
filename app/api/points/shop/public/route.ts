import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { getOrCreatePointsConfig } from '@/lib/points';

export const dynamic = 'force-dynamic';

function normalizeLookup(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^@+/, '')
    .trim();
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const shopKey = (url.searchParams.get('key') || '').trim();
  const nickQuery = (url.searchParams.get('nick') || '').trim();

  if (!shopKey) {
    return NextResponse.json({ error: 'Chave da loja é obrigatória.' }, { status: 400 });
  }

  const { data: shopConfig } = await supabaseAdmin
    .from('points_shop_config')
    .select('*')
    .eq('shop_key', shopKey)
    .maybeSingle();

  if (!shopConfig) {
    return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
  }

  const ownerId = shopConfig.owner_id;

  // Todas as consultas estritamente isoladas pelo owner_id desta loja
  const [pointsConfig, itemsRes, supportersRes, wheelsRes] = await Promise.all([
    getOrCreatePointsConfig(ownerId),
    supabaseAdmin
      .from('points_shop_items')
      .select('id, name, description, price_points, image_url, badge_label, stock, is_active, sort_order')
      .eq('owner_id', ownerId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, normalized_nick, balance, total_earned, total_spent, pix_count')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .order('total_earned', { ascending: false })
      .limit(500),
    supabaseAdmin
      .from('wheel_configs')
      .select('id, title')
      .eq('created_by_id', ownerId),
  ]);

  const allSupporters = supportersRes.data || [];

  // Ranking Top 20 público (sem expor IDs sensíveis)
  const ranking = shopConfig.show_ranking
    ? allSupporters.slice(0, 20).map((s, idx) => ({
        rank: idx + 1,
        display_nick: s.display_nick,
        balance: Number(s.balance || 0),
        total_earned: Number(s.total_earned || 0),
        pix_count: Number(s.pix_count || 0),
      }))
    : [];

  // Consulta de pontos por nick (opcional)
  let lookupResult: {
    found: boolean;
    query: string;
    matches: {
      rank: number;
      display_nick: string;
      balance: number;
      total_earned: number;
      total_spent: number;
      pix_count: number;
    }[];
  } | null = null;

  if (nickQuery) {
    const normQ = normalizeLookup(nickQuery);
    const matches: {
      rank: number;
      display_nick: string;
      balance: number;
      total_earned: number;
      total_spent: number;
      pix_count: number;
    }[] = [];

    allSupporters.forEach((s, idx) => {
      const normName = normalizeLookup(s.display_nick || s.normalized_nick || '');
      if (normQ && (normName === normQ || normName.includes(normQ))) {
        matches.push({
          rank: idx + 1,
          display_nick: s.display_nick,
          balance: Number(s.balance || 0),
          total_earned: Number(s.total_earned || 0),
          total_spent: Number(s.total_spent || 0),
          pix_count: Number(s.pix_count || 0),
        });
      }
    });

    // Prioriza match exato primeiro
    matches.sort((a, b) => {
      const aExact = normalizeLookup(a.display_nick) === normQ ? 0 : 1;
      const bExact = normalizeLookup(b.display_nick) === normQ ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.rank - b.rank;
    });

    lookupResult = {
      found: matches.length > 0,
      query: nickQuery,
      matches: matches.slice(0, 5),
    };
  }

  // Últimos ganhadores de Superprêmios (Diamond, Ouro, Bronze) APENAS das roletas deste owner_id
  let superWins: {
    id: string;
    donor_name: string;
    slice_label: string;
    prize_tier: 'diamond' | 'gold' | 'bronze';
    wheel_title: string;
    created_at: string;
  }[] = [];

  if (shopConfig.show_super_wins) {
    const ownerWheels = wheelsRes.data || [];
    const wheelMap = new Map<string, string>(
      ownerWheels.map((w: { id: string; title: string }) => [w.id, w.title])
    );
    const wheelIds = ownerWheels.map((w: { id: string }) => w.id);

    if (wheelIds.length > 0) {
      const { data: spins } = await supabaseAdmin
        .from('wheel_spins')
        .select('id, wheel_id, donor_name, slice_label, prize_tier, created_at')
        .in('wheel_id', wheelIds)
        .in('prize_tier', ['diamond', 'gold', 'bronze'])
        .order('created_at', { ascending: false })
        .limit(20);

      superWins = (spins || []).map((sp) => ({
        id: sp.id,
        donor_name: sp.donor_name || 'Giro na Live',
        slice_label: sp.slice_label,
        prize_tier: sp.prize_tier as 'diamond' | 'gold' | 'bronze',
        wheel_title: wheelMap.get(sp.wheel_id) || 'Wheel of Fortune',
        created_at: sp.created_at,
      }));
    }
  }

  return NextResponse.json({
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
    },
    currency: {
      currency_name: pointsConfig.currency_name,
      currency_symbol: pointsConfig.currency_symbol,
      currency_icon_url: pointsConfig.currency_icon_url || null,
      points_per_brl: pointsConfig.points_per_brl,
    },
    items: itemsRes.data || [],
    ranking,
    superWins,
    lookup: lookupResult,
    stats: {
      totalSupporters: allSupporters.length,
    },
  });
}
