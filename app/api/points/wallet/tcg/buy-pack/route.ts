import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const setIdRaw = typeof body?.set_id === 'string' ? body.set_id.trim() : '';
    const setId = setIdRaw || null;
    if (!shopKey) {
      return NextResponse.json({ error: 'Chave da loja obrigatória.' }, { status: 400 });
    }

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop || !shop.is_active) {
      return NextResponse.json({ error: 'Loja indisponível.' }, { status: 404 });
    }

    const ids = extractRequestBanIdentifiers(request, body?.device_fp);
    const ban = await checkActiveShopBan(shop.owner_id, ids);
    if (ban.banned) {
      return NextResponse.json({ error: 'Seu acesso a esta loja foi banido.' }, { status: 403 });
    }

    const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
    if (!account || account.is_blocked || account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Entre e vincule sua carteira para comprar pacotinhos.' },
        { status: 401 }
      );
    }

    const { data, error } = await supabaseAdmin.rpc('buy_tcg_pack', {
      p_owner_id: shop.owner_id,
      p_supporter_id: account.supporter_id,
      p_set_id: setId,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || 'Erro ao comprar pacotinho.' },
        { status: 500 }
      );
    }

    const res = data as { ok?: boolean; error?: string } | null;
    if (!res?.ok) {
      return NextResponse.json(
        { error: res?.error || 'Não foi possível concluir a compra.' },
        { status: 400 }
      );
    }

    void broadcastPointsUpdate(shop.owner_id);
    return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Erro em POST /api/points/wallet/tcg/buy-pack:', err);
    return NextResponse.json({ error: 'Erro interno ao comprar pacotinho.' }, { status: 500 });
  }
}
