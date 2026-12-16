import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const shopKey = (url.searchParams.get('key') || '').trim();
  const shop = await resolveShopConfigByKey(shopKey);
  if (!shop) {
    return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
  }

  const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
  if (!account) {
    return NextResponse.json({
      authenticated: false,
      account: null,
      wallet: null,
      ledger: [],
      redemptions: [],
      dailyTransferred: 0,
    });
  }

  const ownerId = shop.owner_id;
  let wallet: {
    id: string;
    display_nick: string;
    balance: number;
    total_earned: number;
    total_spent: number;
    pix_count: number;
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
  let dailyTransferred = 0;

  if (account.link_status === 'linked' && account.supporter_id) {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [walletRes, allRankRes, ledgerRes, redemptionsRes, dailyRes] = await Promise.all([
      supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, balance, total_earned, total_spent, pix_count')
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
          'id, item_name, item_image_url, price_points, status, note, delivery_code, source, delivered_at, refunded_at, created_at'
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
    ]);

    if (walletRes.data) {
      const rankIdx = (allRankRes.data || []).findIndex((r) => r.id === walletRes.data!.id);
      wallet = {
        id: walletRes.data.id,
        display_nick: walletRes.data.display_nick,
        balance: Number(walletRes.data.balance || 0),
        total_earned: Number(walletRes.data.total_earned || 0),
        total_spent: Number(walletRes.data.total_spent || 0),
        pix_count: Number(walletRes.data.pix_count || 0),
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

    redemptions = (redemptionsRes.data || []).map((r) => ({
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

    dailyTransferred = (dailyRes.data || []).reduce(
      (sum, row) => sum + Number(row.gross_amount || 0),
      0
    );
  }

  return NextResponse.json({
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
    dailyTransferred,
  });
}
