import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const action = String(body?.action || '').trim();
    if (!shopKey || !action) {
      return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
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
        { error: 'Entre e vincule sua carteira para trocar cartas.' },
        { status: 401 }
      );
    }

    // Expira trocas antigas antes de processar
    try {
      await supabaseAdmin.rpc('expire_tcg_trades', { p_owner_id: shop.owner_id });
    } catch {
      // ignora erro transitório
    }

    if (action === 'create') {
      const targetId = String(body?.target_id || '').trim();
      const offerCardId = String(body?.offer_card_id || '').trim();
      const requestCardId = String(body?.request_card_id || '').trim();
      const offerQty = Math.max(1, Math.min(20, Math.round(Number(body?.offer_qty ?? 1) || 1)));
      const requestQty = Math.max(1, Math.min(20, Math.round(Number(body?.request_qty ?? 1) || 1)));
      const note = typeof body?.note === 'string' ? body.note.slice(0, 180) : '';

      if (!targetId || !offerCardId || !requestCardId) {
        return NextResponse.json({ error: 'Preencha parceiro e ambas as cartas.' }, { status: 400 });
      }

      const { data: targetRow } = await supabaseAdmin
        .from('supporter_points')
        .select('id, tcg_album_public')
        .eq('owner_id', shop.owner_id)
        .eq('id', targetId)
        .maybeSingle();

      if (!targetRow) {
        return NextResponse.json({ error: 'Jogador alvo não encontrado nesta loja.' }, { status: 404 });
      }
      if (targetRow.tcg_album_public === false) {
        return NextResponse.json(
          { error: 'Este jogador mantém o álbum privado e não está recebendo propostas de troca.' },
          { status: 400 }
        );
      }

      const { data, error } = await supabaseAdmin.rpc('create_tcg_trade', {
        p_owner_id: shop.owner_id,
        p_proposer_id: account.supporter_id,
        p_target_id: targetId,
        p_offer_card_id: offerCardId,
        p_offer_qty: offerQty,
        p_request_card_id: requestCardId,
        p_request_qty: requestQty,
        p_note: note,
      });

      if (error) {
        return NextResponse.json({ error: error.message || 'Erro ao propor troca.' }, { status: 500 });
      }
      const res = data as { ok?: boolean; error?: string } | null;
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Falha ao propor troca.' }, { status: 400 });
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'accept' || action === 'reject' || action === 'cancel') {
      const tradeId = String(body?.trade_id || '').trim();
      if (!tradeId) {
        return NextResponse.json({ error: 'Troca não informada.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin.rpc('respond_tcg_trade', {
        p_owner_id: shop.owner_id,
        p_actor_id: account.supporter_id,
        p_trade_id: tradeId,
        p_action: action,
      });

      if (error) {
        return NextResponse.json({ error: error.message || 'Erro ao responder troca.' }, { status: 500 });
      }
      const res = data as { ok?: boolean; error?: string } | null;
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Falha ao processar troca.' }, { status: 400 });
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({ error: 'Ação de troca desconhecida.' }, { status: 400 });
  } catch (err) {
    console.error('Erro em POST /api/points/wallet/tcg/trades:', err);
    return NextResponse.json({ error: 'Erro interno nas trocas TCG.' }, { status: 500 });
  }
}
