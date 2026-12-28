import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { queueShopRedeemWheelSpins } from '@/lib/wheelSpinQueue';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'wallet-redeem', 15, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const shop = await resolveShopConfigByKey(String(body?.shop_key || ''));
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }
    if (!shop.is_active) {
      return NextResponse.json(
        { error: 'Esta loja está offline no momento.' },
        { status: 403 }
      );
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
    const rawQty = Math.trunc(Number(body?.quantity ?? 1));
    const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(50, rawQty)) : 1;
    const variantId =
      typeof body?.variant_id === 'string' && body.variant_id.trim()
        ? body.variant_id.trim().slice(0, 64)
        : null;
    const useDiscount = body?.use_discount !== false;
    const ticketId =
      typeof body?.ticket_id === 'string' && body.ticket_id.trim()
        ? body.ticket_id.trim().slice(0, 64)
        : null;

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
        p_quantity: quantity,
        p_variant_id: variantId,
        p_use_discount: useDiscount,
        p_ticket_id: ticketId,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { error: 'Não foi possível concluir o resgate.' },
        { status: 500 }
      );
    }

    const result = rpcResult as {
      ok?: boolean;
      error?: string;
      redemption_id?: string;
      item_id?: string;
      item_name?: string;
      reward_type?: 'item' | 'wheel_spin';
      wheel_id?: string | null;
      quantity?: number;
      spin_count?: number;
      variant_id?: string | null;
      variant_label?: string | null;
      supporter_nick?: string;
      price_points?: number;
      original_price_points?: number;
      discount_percent?: number;
      new_balance?: number;
      new_stock?: number | null;
      daily_remaining?: number | null;
    } | null;

    if (!result?.ok) {
      return NextResponse.json(
        { error: result?.error || 'Não foi possível concluir o resgate.' },
        { status: 400 }
      );
    }

    const discountSuffix =
      Number(result.discount_percent || 0) > 0
        ? ` (-${Number(result.discount_percent)}% Selo do Mercador aplicado!)`
        : '';

    // Se o item for do tipo "Giro na Roleta", dispara o(s) giro(s) ao vivo automaticamente!
    if (result.reward_type === 'wheel_spin' && result.wheel_id) {
      const spinCount = Math.max(1, Math.min(50, Number(result.spin_count || 1)));
      const spinRes = await queueShopRedeemWheelSpins({
        ownerId: shop.owner_id,
        wheelId: result.wheel_id,
        supporterNick: result.supporter_nick || account.display_name || account.username,
        spinCount,
        redemptionId: result.redemption_id || null,
      });

      if (!spinRes.ok) {
        // Estorna automaticamente caso falhe ao enfileirar o giro (e devolve eventual Selo!)
        if (result.redemption_id) {
          await supabaseAdmin.rpc('cancel_redemption_with_refund', {
            p_owner_id: shop.owner_id,
            p_redemption_id: result.redemption_id,
          });
        }
        return NextResponse.json(
          {
            error:
              spinRes.error ||
              'Falha ao disparar o giro na roleta. Seus pontos (e eventual Selo) foram devolvidos.',
          },
          { status: 500 }
        );
      }

      const countLabel =
        spinRes.inserted.length > 1 ? `${spinRes.inserted.length} giros` : '1 giro';
      void broadcastPointsUpdate(shop.owner_id);
      return NextResponse.json({
        ok: true,
        redemption: result,
        wheelSpin: {
          wheelId: result.wheel_id,
          wheelTitle: spinRes.wheelTitle || 'Roleta',
          spinCount: spinRes.inserted.length,
        },
        message: `${countLabel} na roleta "${spinRes.wheelTitle}" disparado ao vivo!${discountSuffix} Confira o resultado na roleta acima.`,
      });
    }

    void broadcastPointsUpdate(shop.owner_id);
    return NextResponse.json({
      ok: true,
      redemption: result,
      message: `Resgate de "${result.item_name}" registrado!${discountSuffix} O streamer já recebeu seu pedido para entrega.`,
    });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar resgate.' }, { status: 500 });
  }
}
