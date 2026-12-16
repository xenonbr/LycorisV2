import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
    if (!account) {
      return NextResponse.json(
        { error: 'Faça login na sua carteira para fazer o check-in diário.' },
        { status: 401 }
      );
    }
    if (account.is_blocked) {
      return NextResponse.json(
        { error: 'Sua conta está bloqueada pelo streamer.' },
        { status: 403 }
      );
    }
    if (account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Vincule sua carteira antes de fazer check-in diário.' },
        { status: 403 }
      );
    }

    const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('claim_daily_checkin', {
      p_owner_id: shop.owner_id,
      p_account_id: account.id,
    });

    if (rpcErr) {
      return NextResponse.json(
        { error: rpcErr.message || 'Não foi possível registrar seu check-in agora.' },
        { status: 500 }
      );
    }

    const result = rpcRes as {
      ok?: boolean;
      already_claimed?: boolean;
      error?: string;
      checkin_date?: string;
      streak_day?: number;
      base_points?: number;
      bonus_points?: number;
      total_points?: number;
      hit_bonus?: boolean;
      new_balance?: number;
    } | null;

    if (!result?.ok) {
      return NextResponse.json(
        {
          error: result?.error || 'Não foi possível realizar o check-in diário.',
          already_claimed: Boolean(result?.already_claimed),
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      checkin_date: result.checkin_date,
      streak_day: Number(result.streak_day || 1),
      base_points: Number(result.base_points || 0),
      bonus_points: Number(result.bonus_points || 0),
      total_points: Number(result.total_points || 0),
      hit_bonus: Boolean(result.hit_bonus),
      new_balance: Number(result.new_balance || 0),
    });
  } catch {
    return NextResponse.json(
      { error: 'Erro inesperado ao processar o check-in diário.' },
      { status: 500 }
    );
  }
}
