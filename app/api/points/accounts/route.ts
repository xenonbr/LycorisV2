import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { generateFriendlyCode, hashSecret } from '@/lib/supporterAuth';
import { normalizeSupporterNick } from '@/lib/points';
import { formatIpTag } from '@/lib/shopBans';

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

  const [accountsRes, walletsRes, codesRes, transfersRes, shopRes, bansRes] = await Promise.all([
    supabaseAdmin
      .from('supporter_accounts')
      .select(
        'id, owner_id, username, display_name, supporter_id, requested_supporter_id, requested_nick, link_status, is_blocked, last_login_at, created_at, created_ip_hash, last_ip_hash, device_token_hash, device_fp_hash'
      )
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(200),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance, is_nitro_booster')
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
    supabaseAdmin
      .from('shop_bans')
      .select(
        'id, owner_id, banned_username, banned_display_name, banned_wallet_nick, purged_balance, ip_hashes, device_token_hash, device_fp_hash, reason, is_active, unbanned_at, created_at'
      )
      .eq('owner_id', ownerId)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(150),
  ]);

  if (accountsRes.error) {
    return NextResponse.json({ error: accountsRes.error.message }, { status: 500 });
  }

  const walletMap = new Map<
    string,
    { display_nick: string; balance: number; is_nitro_booster: boolean }
  >();
  for (const w of walletsRes.data || []) {
    walletMap.set(w.id, {
      display_nick: w.display_nick,
      balance: Number(w.balance || 0),
      is_nitro_booster: Boolean(w.is_nitro_booster),
    });
  }

  // Conta quantas contas nesta loja compartilham o mesmo hash de IP (ajuda o adm a detectar flood)
  const ipHashCounts = new Map<string, number>();
  for (const a of accountsRes.data || []) {
    const primaryIp = a.last_ip_hash || a.created_ip_hash;
    if (primaryIp) {
      ipHashCounts.set(primaryIp, (ipHashCounts.get(primaryIp) || 0) + 1);
    }
  }

  const accounts = (accountsRes.data || []).map((a) => {
    const linked = a.supporter_id ? walletMap.get(a.supporter_id) : null;
    const requested = a.requested_supporter_id ? walletMap.get(a.requested_supporter_id) : null;
    const primaryIp = a.last_ip_hash || a.created_ip_hash || null;
    return {
      id: a.id,
      owner_id: a.owner_id,
      username: a.username,
      display_name: a.display_name,
      supporter_id: a.supporter_id,
      requested_supporter_id: a.requested_supporter_id,
      requested_nick: a.requested_nick || requested?.display_nick || null,
      link_status: a.link_status,
      is_blocked: a.is_blocked,
      last_login_at: a.last_login_at,
      created_at: a.created_at,
      linked_nick: linked?.display_nick || null,
      linked_balance: linked ? linked.balance : null,
      linked_is_nitro_booster: linked ? linked.is_nitro_booster : false,
      requested_balance: requested ? requested.balance : null,
      ip_tag: formatIpTag(primaryIp),
      same_ip_count: primaryIp ? ipHashCounts.get(primaryIp) || 1 : 0,
      has_device_tracking: Boolean(a.device_token_hash || a.device_fp_hash),
    };
  });

  const activeCodes = (codesRes.data || [])
    .filter((c) => Date.parse(c.expires_at) > Date.now())
    .map((c) => ({
      ...c,
      supporter_nick: walletMap.get(c.supporter_id)?.display_nick || 'Carteira',
    }));

  const bans = (bansRes.data || []).map((b) => ({
    id: b.id,
    owner_id: b.owner_id,
    banned_username: b.banned_username,
    banned_display_name: b.banned_display_name,
    banned_wallet_nick: b.banned_wallet_nick,
    purged_balance: Number(b.purged_balance || 0),
    ip_tags: Array.isArray(b.ip_hashes)
      ? Array.from(
          new Set(
            b.ip_hashes
              .map((h: string) => formatIpTag(h))
              .filter((t: string | null): t is string => Boolean(t))
          )
        )
      : [],
    has_device_cookie: Boolean(b.device_token_hash),
    has_fingerprint: Boolean(b.device_fp_hash),
    reason: b.reason || '',
    is_active: Boolean(b.is_active),
    unbanned_at: b.unbanned_at || null,
    created_at: b.created_at,
  }));

  return NextResponse.json({
    accounts,
    activeCodes,
    transfers: transfersRes.data || [],
    bans,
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

  // Helper: encontra carteiras órfãs (0 PIX e não vinculadas a nenhuma outra conta) ligadas ao mesmo nick/pedido
  const findOrphanZeroPixWallets = async (acc: {
    id: string;
    username?: string | null;
    display_name?: string | null;
    requested_nick?: string | null;
    requested_supporter_id?: string | null;
  }): Promise<{ id: string; display_nick: string; balance: number }[]> => {
    const candidateNicks = Array.from(
      new Set(
        [acc.display_name, acc.username, acc.requested_nick]
          .map((n) => normalizeSupporterNick(String(n || '')))
          .filter((n) => n.length >= 2)
      )
    );

    const foundMap = new Map<string, { id: string; display_nick: string; balance: number }>();

    if (candidateNicks.length > 0) {
      const { data: byNick } = await supabaseAdmin!
        .from('supporter_points')
        .select('id, display_nick, balance, pix_count')
        .eq('owner_id', ownerId)
        .eq('pix_count', 0)
        .in('nick_normalized', candidateNicks);
      for (const w of byNick || []) {
        foundMap.set(w.id, {
          id: w.id,
          display_nick: w.display_nick,
          balance: Number(w.balance || 0),
        });
      }
    }

    if (acc.requested_supporter_id) {
      const { data: byReq } = await supabaseAdmin!
        .from('supporter_points')
        .select('id, display_nick, balance, pix_count')
        .eq('owner_id', ownerId)
        .eq('id', acc.requested_supporter_id)
        .eq('pix_count', 0)
        .maybeSingle();
      if (byReq) {
        foundMap.set(byReq.id, {
          id: byReq.id,
          display_nick: byReq.display_nick,
          balance: Number(byReq.balance || 0),
        });
      }
    }

    const candidateIds = Array.from(foundMap.keys());
    if (candidateIds.length === 0) return [];

    // Garante que nenhuma outra conta ativa esteja vinculada a essas carteiras
    const { data: linkedElsewhere } = await supabaseAdmin!
      .from('supporter_accounts')
      .select('supporter_id')
      .eq('owner_id', ownerId)
      .neq('id', acc.id)
      .in('supporter_id', candidateIds);

    const protectedIds = new Set(
      (linkedElsewhere || []).map((r) => r.supporter_id).filter(Boolean)
    );

    return Array.from(foundMap.values()).filter((w) => !protectedIds.has(w.id));
  };

  // 10) Deletar conta sem carteira vinculada (remove também eventual carteira órfã 0 PIX do ranking)
  if (action === 'delete_account') {
    const accountId = String(body?.account_id || '').trim();
    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }

    const { data: acc, error: fetchErr } = await supabaseAdmin
      .from('supporter_accounts')
      .select('id, username, display_name, requested_nick, requested_supporter_id, link_status, supporter_id')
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
            'Não é possível deletar uma conta vinculada a uma carteira. Use "Banir & Expurgar" ou desvincule a carteira primeiro.',
        },
        { status: 400 }
      );
    }

    const orphanWallets = await findOrphanZeroPixWallets(acc);

    const { error: delErr } = await supabaseAdmin
      .from('supporter_accounts')
      .delete()
      .eq('id', accountId)
      .eq('owner_id', ownerId)
      .is('supporter_id', null);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    if (orphanWallets.length > 0) {
      await supabaseAdmin
        .from('supporter_points')
        .delete()
        .eq('owner_id', ownerId)
        .in(
          'id',
          orphanWallets.map((w) => w.id)
        );
    }

    return NextResponse.json({
      ok: true,
      message:
        orphanWallets.length > 0
          ? `Conta @${acc.username} e carteira órfã "${orphanWallets[0].display_nick}" removidas do ranking!`
          : `Conta @${acc.username} deletada com sucesso.`,
    });
  }

  // 11) Banir & Expurgar (deleta conta + carteira vinculada ou órfã 0 PIX + ranking + check-ins/Grimório e bloqueia IP + cookie + fingerprint)
  if (action === 'ban_and_purge') {
    const accountId = String(body?.account_id || '').trim();
    const rawReason = String(body?.reason || '').trim().slice(0, 240);
    const reason = rawReason || 'Banido pelo administrador (anti-flood / conta falsa)';

    if (!accountId) {
      return NextResponse.json({ error: 'ID da conta é obrigatório.' }, { status: 400 });
    }

    const { data: acc, error: fetchErr } = await supabaseAdmin
      .from('supporter_accounts')
      .select(
        'id, owner_id, username, display_name, supporter_id, requested_supporter_id, requested_nick, created_ip_hash, last_ip_hash, device_token_hash, device_fp_hash'
      )
      .eq('id', accountId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (fetchErr || !acc) {
      return NextResponse.json({ error: 'Conta não encontrada.' }, { status: 404 });
    }

    const walletsToPurgeMap = new Map<string, { id: string; display_nick: string; balance: number }>();

    if (acc.supporter_id) {
      const { data: wallet } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, balance')
        .eq('id', acc.supporter_id)
        .eq('owner_id', ownerId)
        .maybeSingle();

      if (wallet) {
        walletsToPurgeMap.set(wallet.id, {
          id: wallet.id,
          display_nick: wallet.display_nick,
          balance: Number(wallet.balance || 0),
        });
      }
    }

    // Também captura eventual carteira órfã 0-PIX (caso o adm tenha desvinculado antes de banir)
    const orphanWallets = await findOrphanZeroPixWallets(acc);
    for (const w of orphanWallets) {
      if (!walletsToPurgeMap.has(w.id)) {
        walletsToPurgeMap.set(w.id, w);
      }
    }

    const walletsToPurge = Array.from(walletsToPurgeMap.values());
    const primaryWallet = walletsToPurge[0] || null;
    const walletNick = primaryWallet?.display_nick || null;
    const purgedBalance = walletsToPurge.reduce((sum, w) => sum + Number(w.balance || 0), 0);

    const ipHashes = Array.from(
      new Set(
        [acc.created_ip_hash, acc.last_ip_hash].filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0
        )
      )
    );

    const { data: banRow, error: banErr } = await supabaseAdmin
      .from('shop_bans')
      .insert({
        owner_id: ownerId,
        banned_username: acc.username,
        banned_display_name: acc.display_name || null,
        banned_wallet_nick: walletNick,
        purged_balance: purgedBalance,
        ip_hashes: ipHashes,
        device_token_hash: acc.device_token_hash || null,
        device_fp_hash: acc.device_fp_hash || null,
        reason,
        is_active: true,
        created_at: nowIso,
      })
      .select('id')
      .single();

    if (banErr || !banRow) {
      return NextResponse.json(
        { error: banErr?.message || 'Não foi possível registrar o banimento.' },
        { status: 500 }
      );
    }

    // Expurga a conta de apoiador
    const { error: delAccErr } = await supabaseAdmin
      .from('supporter_accounts')
      .delete()
      .eq('id', acc.id)
      .eq('owner_id', ownerId);

    if (delAccErr) {
      return NextResponse.json(
        { error: `Banimento registrado, mas erro ao deletar conta: ${delAccErr.message}` },
        { status: 500 }
      );
    }

    // Expurga carteira(s) do ranking + saldo + check-ins + ofensiva + Grimório (ON DELETE CASCADE)
    if (walletsToPurge.length > 0) {
      const { error: delWalletErr } = await supabaseAdmin
        .from('supporter_points')
        .delete()
        .eq('owner_id', ownerId)
        .in(
          'id',
          walletsToPurge.map((w) => w.id)
        );

      if (delWalletErr) {
        return NextResponse.json(
          { error: `Conta banida, mas erro ao expurgar carteira: ${delWalletErr.message}` },
          { status: 500 }
        );
      }

      // Remove também eventos do Grimório feitos pelo nick banido (evita nomes ofensivos nas Crônicas)
      const purgedNicks = Array.from(
        new Set(walletsToPurge.map((w) => w.display_nick).filter(Boolean))
      );
      if (purgedNicks.length > 0) {
        await supabaseAdmin
          .from('grimoire_events')
          .delete()
          .eq('owner_id', ownerId)
          .in('actor_nick', purgedNicks);
      }
    }

    const layers: string[] = [];
    if (ipHashes.length > 0) layers.push('IP');
    if (acc.device_token_hash) layers.push('Cookie');
    if (acc.device_fp_hash) layers.push('Dispositivo');

    return NextResponse.json({
      ok: true,
      ban_id: banRow.id,
      purged_wallet: walletNick,
      purged_balance: purgedBalance,
      message: walletNick
        ? `Conta @${acc.username} e carteira "${walletNick}" (${purgedBalance.toLocaleString('pt-BR')} pts) removidas do ranking e banidas! Bloqueio ativo${layers.length > 0 ? ` (${layers.join(' + ')})` : ''}.`
        : `Conta @${acc.username} expurgada e banida! Bloqueio ativo${layers.length > 0 ? ` (${layers.join(' + ')})` : ''}.`,
    });
  }

  // 12) Desbanir usuário (remove bloqueio de IP + cookie + fingerprint nesta loja)
  if (action === 'unban') {
    const banId = String(body?.ban_id || '').trim();
    if (!banId) {
      return NextResponse.json({ error: 'ID do banimento é obrigatório.' }, { status: 400 });
    }

    const { data: updated, error } = await supabaseAdmin
      .from('shop_bans')
      .update({
        is_active: false,
        unbanned_at: nowIso,
      })
      .eq('id', banId)
      .eq('owner_id', ownerId)
      .eq('is_active', true)
      .select('id, banned_username')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!updated) {
      return NextResponse.json(
        { error: 'Banimento não encontrado ou já foi removido.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Banimento de @${updated.banned_username} removido! IP e dispositivo liberados nesta loja.`,
    });
  }

  return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
}
