import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const shop = await resolveShopConfigByKey(String(body?.shop_key || ''));
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
    if (!account) {
      return NextResponse.json({ error: 'Faça login na sua carteira primeiro.' }, { status: 401 });
    }
    if (account.is_blocked) {
      return NextResponse.json({ error: 'Sua conta está bloqueada pelo streamer.' }, { status: 403 });
    }
    if (account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Vincule sua carteira antes de resgatar prêmios.' },
        { status: 403 }
      );
    }

    const itemId = String(body?.item_id || '').trim();
    const note = String(body?.note || '').trim().slice(0, 160);
    if (!itemId) {
      return NextResponse.json({ error: 'Item inválido.' }, { status: 400 });
    }

    const { data: rpcResult, error: rpcErr } = await supabaseAdmin.rpc(
      'execute_self_service_redemption',
      {
        p_owner_id: shop.owner_id,
        p_account_id: account.id,
        p_item_id: itemId,
        p_note: note,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { error: 'Não foi possível concluir o resgate.', details: rpcErr.message },
        { status: 500 }
      );
    }

    const result = rpcResult as {
      ok?: boolean;
      error?: string;
      redemption_id?: string;
      item_id?: string;
      item_name?: string;
      price_points?: number;
      new_balance?: number;
      new_stock?: number | null;
    } | null;

    if (!result?.ok) {
      return NextResponse.json(
        { error: result?.error || 'Não foi possível concluir o resgate.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      redemption: result,
      message: `Resgate de "${result.item_name}" registrado! O streamer já recebeu seu pedido para entrega.`,
    });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar resgate.' }, { status: 500 });
  }
}
