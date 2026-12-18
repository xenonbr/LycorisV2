import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { generateFriendlyCode, hashSecret } from '@/lib/supporterAuth';
import { normalizeSupporterNick } from '@/lib/points';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';

  const [accountsRes, walletsRes, codesRes, transfersRes, shopRes] = await Promise.all([
    supabaseAdmin
      .from('supporter_accounts')
      .select(
        'id, owner_id, username, display_name, supporter_id, requested_supporter_id, requested_nick, link_status, is_blocked, last_login_at, created_at'
      )
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(200),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .limit(500),
    supabaseAdmin
      .from('supporter_link_codes')
      .select('id, owner_id, supporter_id, code, used_by_account_id, expires_at, used_at, created_at')
      .eq('owner_id', ownerId)
      .is('used_at', null)
      .order('created_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('points_transfers')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(100),
    supabaseAdmin
      .from('points_shop_config')
      .select(
        'transfers_enabled, self_redeem_enabled, allow_self_create_wallet, self_create_wallet_requires_approval, transfer_min_amount, transfer_daily_limit, transfer_fee_percent'
      )
      .eq('owner_id', ownerId)
      .maybeSingle(),
  ]);

  if (accountsRes.error) {
    return NextResponse.json({ error: accountsRes.error.message }, { status: 500 });
  }

  const walletMap = new Map<string, { display_nick: string; balance: number }>();
  for (const w of walletsRes.data || []) {
    walletMap.set(w.id, { display_nick: w.display_nick, balance: Number(w.balance || 0) });
  }

  const accounts = (accountsRes.data || []).map((a) => {
    const linked = a.supporter_id ? walletMap.get(a.supporter_id) : null;
    const requested = a.requested_supporter_id ? walletMap.get(a.requested_supporter_id) : null;
    return {
      ...a,
      linked_nick: linked?.display_nick || null,
      linked_balance: linked ? linked.balance : null,
      requested_balance: requested ? requested.balance : null,
      requested_nick: a.requested_nick || requested?.display_nick || null,
    };
  });

  const activeCodes = (codesRes.data || [])
    .filter((c) => Date.parse(c.expires_at) > Date.now())
    .map((c) => ({
      ...c,
      supporter_nick: walletMap.get(c.supporter_id)?.display_nick || 'Carteira',
    }));

  return NextResponse.json({
    accounts,
    activeCodes,
    transfers: transfersRes.data || [],
    settings: {
      transfers_enabled: shopRes.data?.transfers_enabled !== false,
      self_redeem_enabled: shopRes.data?.self_redeem_enabled !== false,
      allow_self_create_wallet: shopRes.data?.allow_self_create_wallet !== false,
      self_create_wallet_requires_approval: Boolean(
        shopRes.data?.self_create_wallet_requires_approval
      ),
      transfer_min_amount: Number(shopRes.data?.transfer_min_amount ?? 10),
      transfer_daily_limit: Number(shopRes.data?.transfer_daily_limit ?? 5000),
      transfer_fee_percent: Number(shopRes.data?.transfer_fee_percent ?? 0),
    },
  });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';
  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corpo inválido.' }, { status: 400 });
  }

  const action = String(body?.action || '').trim();
  const nowIso = new Date().toISOString();

  // 1) Salvar configurações de Transferências P2P, Auto-Resgate e Nova Carteira
  if (action === 'update_wallet_settings') {
    const transfers_enabled = Boolean(body?.transfers_enabled);
    const self_redeem_enabled = Boolean(body?.self_redeem_enabled);
    const allow_self_create_wallet = body?.allow_self_create_wallet !== false;
    const self_create_wallet_requires_approval = Boolean(
      body?.self_create_wallet_requires_approval
    );
    const transfer_min_amount = Math.max(
      1,
      Math.min(1000000, Math.trunc(Number(body?.transfer_min_amount ?? 10) || 10))
    );
    const transfer_daily_limit = Math.max(
      0,
      Math.min(10000000, Math.trunc(Number(body?.transfer_daily_limit ?? 5000) || 0))
    );
    const transfer_fee_percent = Math.max(
      0,
      Math.min(50, Math.trunc(Number(body?.transfer_fee_percent ?? 0) || 0))
    );

    const { error } = await supabaseAdmin
      .from('points_shop_config')
      .update({
        transfers_enabled,
        self_redeem_enabled,
        allow_self_create_wallet,
        self_create_wallet_requires_approval,
        transfer_min_amount,
        transfer_daily_limit,
        transfer_fee_percent,
        updated_at: nowIso,
      })
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      settings: {
        transfers_enabled,
        self_redeem_enabled,
        allow_self_create_wallet,
        self_create_wallet_requires_approval,
        transfer_min_amount,
        transfer_daily_limit,
        transfer_fee_percent,
      },
    });
  }

  // 2) Aprovar vínculo (1 clique — vincula carteira existente OU cria carteira nova se pedido veio só com nick)
  if (action === 'approve_link') {
    const accountId = String(body?.account_id || '').trim();
    const explicitSupporterId = String(body?.supporter_id || '').trim();
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }

    const { data: acc } = await supabaseAdmin
      .from('supporter_accounts')
      .select('id, requested_supporter_id, requested_nick, display_name, username')
      .eq('id', accountId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (!acc) {
      return NextResponse.json({ error: 'Conta não encontrada.' }, { status: 404 });
    }

    let targetSupporterId = explicitSupporterId || acc.requested_supporter_id;
    if (!targetSupporterId && acc.requested_nick) {
      const cleanNick = String(acc.requested_nick).replace(/\s+/g, ' ').trim();
      const normNick = normalizeSupporterNick(cleanNick);

      const { data: existingW } = await supabaseAdmin
        .from('supporter_points')
        .select('id')
        .eq('owner_id', ownerId)
        .eq('nick_normalized', normNick)
        .maybeSingle();

      if (existingW) {
        targetSupporterId = existingW.id;
      } else if (normNick.length >= 2) {
        const { data: createdW } = await supabaseAdmin
          .from('supporter_points')
          .insert({
            owner_id: ownerId,
            nick_normalized: normNick,
            display_nick: cleanNick,
            balance: 0,
            total_earned: 0,
            total_spent: 0,
            total_brl: 0,
            pix_count: 0,
            last_activity_at: nowIso,
            created_at: nowIso,
          })
          .select('id')
          .single();
        if (createdW) targetSupporterId = createdW.id;
      }
    }

    if (!targetSupporterId) {
      return NextResponse.json(
        { error: 'Selecione a carteira do ranking para vincular a esta conta.' },
        { status: 400 }
      );
    }

    const { data: wallet } = await supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick')
      .eq('id', targetSupporterId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (!wallet) {
      return NextResponse.json({ error: 'Carteira não encontrada nesta loja.' }, { status: 404 });
    }

    const { data: taken } = await supabaseAdmin
      .from('supporter_accounts')
      .select('id, username')
      .eq('supporter_id', wallet.id)
      .maybeSingle();

    if (taken && taken.id !== accountId) {
      return NextResponse.json(
        { error: `Esta carteira já está vinculada à conta @${taken.username}.` },
        { status: 409 }
      );
    }

    const { error } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        supporter_id: wallet.id,
        requested_supporter_id: null,
        requested_nick: null,
        link_status: 'linked',
        updated_at: nowIso,
      })
      .eq('id', accountId)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      message: `Vínculo aprovado! Carteira "${wallet.display_nick}" vinculada.`,
    });
  }

  // 3) Recusar pedido de vínculo
  if (action === 'reject_link') {
    const accountId = String(body?.account_id || '').trim();
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        requested_supporter_id: null,
        requested_nick: null,
        link_status: 'rejected',
        updated_at: nowIso,
      })
      .eq('id', accountId)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, message: 'Pedido de vínculo recusado.' });
  }

  // 4) Desvincular carteira de uma conta
  if (action === 'unlink_account') {
    const accountId = String(body?.account_id || '').trim();
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        supporter_id: null,
        requested_supporter_id: null,
        requested_nick: null,
        link_status: 'unlinked',
        updated_at: nowIso,
      })
      .eq('id', accountId)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, message: 'Carteira desvinculada da conta.' });
  }

  // 5) Bloquear / Desbloquear conta
  if (action === 'toggle_block') {
    const accountId = String(body?.account_id || '').trim();
    const isBlocked = Boolean(body?.is_blocked);
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        is_blocked: isBlocked,
        updated_at: nowIso,
      })
      .eq('id', accountId)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      message: isBlocked ? 'Conta bloqueada.' : 'Conta desbloqueada.',
    });
  }

  // 6) Gerar código de vínculo rápido LYC-XXXX (1 uso, 7 dias)
  if (action === 'generate_link_code') {
    const supporterId = String(body?.supporter_id || '').trim();
    if (!supporterId) {
      return NextResponse.json({ error: 'Selecione uma carteira.' }, { status: 400 });
    }

    const { data: wallet } = await supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick')
      .eq('id', supporterId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (!wallet) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    const { data: taken } = await supabaseAdmin
      .from('supporter_accounts')
      .select('username')
      .eq('supporter_id', wallet.id)
      .maybeSingle();

    if (taken) {
      return NextResponse.json(
        { error: `A carteira "${wallet.display_nick}" já está vinculada a @${taken.username}.` },
        { status: 409 }
      );
    }

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    let createdCode: string | null = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateFriendlyCode('LYC', 8);
      const { data: inserted, error } = await supabaseAdmin
        .from('supporter_link_codes')
        .insert({
          owner_id: ownerId,
          supporter_id: wallet.id,
          code,
          expires_at: expiresAt,
        })
        .select('code')
        .maybeSingle();

      if (!error && inserted?.code) {
        createdCode = inserted.code;
        break;
      }
    }

    if (!createdCode) {
      return NextResponse.json({ error: 'Não foi possível gerar o código.' }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      code: createdCode,
      supporter_nick: wallet.display_nick,
      expires_at: expiresAt,
    });
  }

  // 7) Gerar código temporário de reset de senha (30 minutos, 1 uso)
  if (action === 'generate_reset_code') {
    const accountId = String(body?.account_id || '').trim();
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }

    const code = generateFriendlyCode('RST', 6);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const { data: updated, error } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        reset_code_hash: hashSecret(code),
        reset_code_expires_at: expiresAt,
        updated_at: nowIso,
      })
      .eq('id', accountId)
      .eq('owner_id', ownerId)
      .select('username')
      .maybeSingle();

    if (error || !updated) {
      return NextResponse.json({ error: 'Conta não encontrada.' }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      code,
      username: updated.username,
      expires_at: expiresAt,
    });
  }

  // 8) Estornar transferência P2P
  if (action === 'reverse_transfer') {
    const transferId = String(body?.transfer_id || '').trim();
    if (!transferId) {
      return NextResponse.json({ error: 'ID da transferência é obrigatório.' }, { status: 400 });
    }

    const { data: rpcResult, error: rpcErr } = await supabaseAdmin.rpc(
      'reverse_supporter_transfer',
      {
        p_owner_id: ownerId,
        p_transfer_id: transferId,
      }
    );

    if (rpcErr) {
      return NextResponse.json({ error: rpcErr.message }, { status: 500 });
    }

    const resObj = rpcResult as { ok?: boolean; error?: string } | null;
    if (!resObj?.ok) {
      return NextResponse.json(
        { error: resObj?.error || 'Não foi possível estornar a transferência.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, message: 'Transferência estornada com sucesso!' });
  }

  // 9) Desativar código de vínculo ativo ainda não usado (individual ou todos)
  if (action === 'revoke_link_code') {
    const revokeAll = Boolean(body?.revoke_all);
    const codeId = String(body?.code_id || '').trim();

    if (revokeAll) {
      const { error } = await supabaseAdmin
        .from('supporter_link_codes')
        .delete()
        .eq('owner_id', ownerId)
        .is('used_at', null);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({
        ok: true,
        message: 'Todos os códigos de vínculo não utilizados foram desativados.',
      });
    }

    if (!codeId) {
      return NextResponse.json({ error: 'ID do código é obrigatório.' }, { status: 400 });
    }

    const { data: deleted, error } = await supabaseAdmin
      .from('supporter_link_codes')
      .delete()
      .eq('id', codeId)
      .eq('owner_id', ownerId)
      .is('used_at', null)
      .select('id, code')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!deleted) {
      return NextResponse.json(
        { error: 'Código não encontrado ou já foi utilizado.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      code: deleted.code,
      message: `Código ${deleted.code} desativado com sucesso.`,
    });
  }

  // 10) Deletar conta sem carteira vinculada
  if (action === 'delete_account') {
    const accountId = String(body?.account_id || '').trim();
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }

    const { data: acc, error: fetchErr } = await supabaseAdmin
      .from('supporter_accounts')
      .select('id, username, link_status, supporter_id')
      .eq('id', accountId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (fetchErr || !acc) {
      return NextResponse.json({ error: 'Conta não encontrada.' }, { status: 404 });
    }

    if (acc.link_status === 'linked' || acc.supporter_id) {
      return NextResponse.json(
        {
          error:
            'Não é possível deletar uma conta vinculada a uma carteira. Desvincule a carteira primeiro.',
        },
        { status: 400 }
      );
    }

    const { error: delErr } = await supabaseAdmin
      .from('supporter_accounts')
      .delete()
      .eq('id', accountId)
      .eq('owner_id', ownerId)
      .is('supporter_id', null);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      message: `Conta @${acc.username} deletada com sucesso.`,
    });
  }

  return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
}
