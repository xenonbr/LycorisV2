import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { cleanDisplayNick, normalizeSupporterNick } from '@/lib/points';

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
        { error: 'Vincule sua carteira antes de transferir pontos.' },
        { status: 403 }
      );
    }

    const amount = Math.trunc(Number(body?.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Informe uma quantidade válida de pontos.' }, { status: 400 });
    }

    const message = String(body?.message || '').trim().slice(0, 120);
    let toSupporterId = String(body?.to_supporter_id || '').trim();
    const rawToNick = String(body?.to_nick || '').trim().slice(0, 80);

    // Resolve destinatário por ID ou por nick (cria carteira se for um nick novo válido na mesma loja)
    if (!toSupporterId && rawToNick) {
      const display = cleanDisplayNick(rawToNick);
      const norm = normalizeSupporterNick(display);
      if (!norm) {
        return NextResponse.json({ error: 'Informe um destinatário válido.' }, { status: 400 });
      }
      const { data: existing } = await supabaseAdmin
        .from('supporter_points')
        .select('id')
        .eq('owner_id', shop.owner_id)
        .eq('nick_normalized', norm)
        .maybeSingle();

      if (existing) {
        toSupporterId = existing.id;
      } else {
        const { data: createdWallet } = await supabaseAdmin
          .from('supporter_points')
          .insert({
            owner_id: shop.owner_id,
            nick_normalized: norm,
            display_nick: display,
            balance: 0,
            total_earned: 0,
            total_spent: 0,
            total_brl: 0,
            pix_count: 0,
            last_activity_at: new Date().toISOString(),
          })
          .select('id')
          .maybeSingle();

        if (createdWallet?.id) {
          toSupporterId = createdWallet.id;
        } else {
          const { data: retry } = await supabaseAdmin
            .from('supporter_points')
            .select('id')
            .eq('owner_id', shop.owner_id)
            .eq('nick_normalized', norm)
            .maybeSingle();
          if (retry?.id) toSupporterId = retry.id;
        }
      }
    }

    if (!toSupporterId) {
      return NextResponse.json({ error: 'Selecione ou informe o destinatário.' }, { status: 400 });
    }

    const { data: rpcResult, error: rpcErr } = await supabaseAdmin.rpc(
      'execute_supporter_transfer',
      {
        p_owner_id: shop.owner_id,
        p_from_account_id: account.id,
        p_to_supporter_id: toSupporterId,
        p_amount: amount,
        p_message: message,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { error: 'Não foi possível concluir a transferência.', details: rpcErr.message },
        { status: 500 }
      );
    }

    const result = rpcResult as {
      ok?: boolean;
      error?: string;
      transfer_id?: string;
      from_nick?: string;
      to_nick?: string;
      gross_amount?: number;
      fee_amount?: number;
      net_amount?: number;
      new_balance?: number;
    } | null;

    if (!result?.ok) {
      return NextResponse.json(
        { error: result?.error || 'Não foi possível concluir a transferência.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      transfer: result,
      message: `Transferência de ${result.net_amount} pontos para ${result.to_nick} concluída!`,
    });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar transferência.' }, { status: 500 });
  }
}
