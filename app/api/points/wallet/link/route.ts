import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { normalizeSupporterNick } from '@/lib/points';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'wallet-link', 8, 60_000);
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
      return NextResponse.json({ error: 'Faça login primeiro.' }, { status: 401 });
    }
    if (account.is_blocked) {
      return NextResponse.json({ error: 'Sua conta está bloqueada.' }, { status: 403 });
    }
    if (account.link_status === 'linked' && account.supporter_id) {
      return NextResponse.json(
        { error: 'Sua conta já possui uma carteira vinculada.' },
        { status: 400 }
      );
    }

    const ownerId = shop.owner_id;
    const rawCode = String(body?.link_code || '').trim().toUpperCase();
    const rawSupporterId = String(body?.supporter_id || '').trim();
    const rawNick = String(body?.nick || '').trim().slice(0, 80);
    const nowIso = new Date().toISOString();

    // Fluxo 1: Código de vínculo rápido gerado pelo streamer (vínculo imediato)
    if (rawCode) {
      const { data: codeRow } = await supabaseAdmin
        .from('supporter_link_codes')
        .select('*')
        .eq('owner_id', ownerId)
        .eq('code', rawCode)
        .is('used_at', null)
        .maybeSingle();

      if (!codeRow) {
        return NextResponse.json(
          { error: 'Código de vínculo inválido ou já utilizado.' },
          { status: 400 }
        );
      }

      if (Date.parse(codeRow.expires_at) < Date.now()) {
        return NextResponse.json(
          { error: 'Este código expirou. Solicite um novo ao streamer.' },
          { status: 400 }
        );
      }

      const { data: taken } = await supabaseAdmin
        .from('supporter_accounts')
        .select('id')
        .eq('supporter_id', codeRow.supporter_id)
        .maybeSingle();

      if (taken && taken.id !== account.id) {
        return NextResponse.json(
          { error: 'Esta carteira já está vinculada a outra conta.' },
          { status: 409 }
        );
      }

      // Reserva atomicamente o código antes de vincular (previne race condition)
      const { data: claimedCode } = await supabaseAdmin
        .from('supporter_link_codes')
        .update({ used_by_account_id: account.id, used_at: nowIso })
        .eq('id', codeRow.id)
        .eq('owner_id', ownerId)
        .is('used_at', null)
        .select('id')
        .maybeSingle();

      if (!claimedCode) {
        return NextResponse.json(
          { error: 'Código de vínculo inválido ou já utilizado.' },
          { status: 409 }
        );
      }

      const { error: updErr } = await supabaseAdmin
        .from('supporter_accounts')
        .update({
          supporter_id: codeRow.supporter_id,
          requested_supporter_id: null,
          requested_nick: null,
          link_status: 'linked',
          updated_at: nowIso,
        })
        .eq('id', account.id)
        .eq('owner_id', ownerId);

      if (updErr) {
        await supabaseAdmin
          .from('supporter_link_codes')
          .update({ used_by_account_id: null, used_at: null })
          .eq('id', codeRow.id);
        return NextResponse.json(
          { error: 'Não foi possível vincular a carteira.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        ok: true,
        link_status: 'linked',
        message: 'Carteira vinculada com sucesso! Você já pode enviar pontos e resgatar prêmios.',
      });
    }

    // Fluxo 2: Solicitar vínculo para aprovação em 1 clique no painel do streamer
    if (!rawSupporterId && !rawNick) {
      return NextResponse.json(
        { error: 'Selecione sua carteira no ranking ou informe um código de vínculo.' },
        { status: 400 }
      );
    }

    let targetWallet: { id: string; display_nick: string } | null = null;
    if (rawSupporterId) {
      const { data } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('owner_id', ownerId)
        .eq('id', rawSupporterId)
        .maybeSingle();
      if (data) targetWallet = data;
    } else if (rawNick) {
      const norm = normalizeSupporterNick(rawNick);
      const { data } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('owner_id', ownerId)
        .eq('nick_normalized', norm)
        .maybeSingle();
      if (data) targetWallet = data;
    }

    if (targetWallet) {
      const { data: taken } = await supabaseAdmin
        .from('supporter_accounts')
        .select('id')
        .eq('supporter_id', targetWallet.id)
        .maybeSingle();
      if (taken && taken.id !== account.id) {
        return NextResponse.json(
          { error: `A carteira "${targetWallet.display_nick}" já está vinculada a outra conta.` },
          { status: 409 }
        );
      }
    }

    const { error: reqErr } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        requested_supporter_id: targetWallet?.id || null,
        requested_nick: targetWallet?.display_nick || rawNick,
        link_status: 'pending',
        updated_at: nowIso,
      })
      .eq('id', account.id)
      .eq('owner_id', ownerId);

    if (reqErr) {
      return NextResponse.json({ error: 'Erro ao enviar solicitação de vínculo.' }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      link_status: 'pending',
      message:
        'Pedido de vínculo enviado! Assim que o streamer aprovar no painel, sua carteira será liberada.',
    });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar vínculo.' }, { status: 500 });
  }
}
