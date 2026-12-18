import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';
import {
  hashSecret,
  resolveShopConfigByKey,
  setSupporterSessionCookie,
  signSupporterSession,
  validateSupporterPassword,
  validateSupporterUsername,
} from '@/lib/supporterAuth';
import { normalizeSupporterNick } from '@/lib/points';
import {
  checkActiveShopBan,
  extractRequestBanIdentifiers,
  setDeviceTokenCookie,
} from '@/lib/shopBans';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'wallet-register', 6, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const shopKey = String(body?.shop_key || '').trim();
    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }
    if (!shop.is_active) {
      return NextResponse.json(
        { error: 'Esta loja está offline no momento.' },
        { status: 403 }
      );
    }

    const banIds = extractRequestBanIdentifiers(request, body?.device_fp);
    const banCheck = await checkActiveShopBan(shop.owner_id, banIds);
    if (banCheck.banned) {
      const blockedRes = NextResponse.json(
        {
          error:
            'Seu acesso e a criação de novas contas foram bloqueados nesta loja pelo administrador.',
        },
        { status: 403 }
      );
      setDeviceTokenCookie(blockedRes, banIds.deviceTokenSigned);
      return blockedRes;
    }

    const userCheck = validateSupporterUsername(String(body?.username || ''));
    if (!userCheck.valid) {
      return NextResponse.json({ error: userCheck.error }, { status: 400 });
    }

    const pwdCheck = validateSupporterPassword(String(body?.password || ''));
    if (!pwdCheck.valid) {
      return NextResponse.json({ error: pwdCheck.error }, { status: 400 });
    }

    const ownerId = shop.owner_id;
    const displayName =
      String(body?.display_name || userCheck.username).trim().slice(0, 48) || userCheck.username;
    const rawLinkCode = String(body?.link_code || '').trim().toUpperCase();
    const rawRequestedNick = String(body?.requested_nick || '').trim().slice(0, 80);
    const rawRequestedSupporterId = String(body?.requested_supporter_id || '').trim();
    const wantsCreateNewWallet = Boolean(body?.create_new_wallet);
    const rawWalletNick = String(body?.wallet_nick || displayName || userCheck.username)
      .trim()
      .slice(0, 80);

    // Verifica duplicidade de username nesta loja
    const { data: existingUser } = await supabaseAdmin
      .from('supporter_accounts')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('username_normalized', userCheck.normalized)
      .maybeSingle();

    if (existingUser) {
      return NextResponse.json(
        { error: 'Este nome de usuário já está em uso nesta loja.' },
        { status: 409 }
      );
    }

    let linkedSupporterId: string | null = null;
    let newlyCreatedWalletId: string | null = null;
    let linkCodeId: string | null = null;
    let requestedSupporterId: string | null = null;
    let requestedNick: string | null = null;
    let linkStatus: 'unlinked' | 'pending' | 'linked' = 'unlinked';

    // Opção 0: Criar Nova Carteira (saldo 0) automaticamente para usuários sem PIX ainda
    if (wantsCreateNewWallet) {
      if (shop.allow_self_create_wallet === false) {
        return NextResponse.json(
          { error: 'A criação automática de nova carteira está desativada nesta loja.' },
          { status: 403 }
        );
      }

      const createRl = checkRateLimit(request, `wallet-create-new:${ownerId}`, 3, 24 * 60 * 60_000);
      if (!createRl.allowed) {
        return NextResponse.json(
          {
            error:
              'Limite temporário de criação de novas carteiras atingido neste dispositivo. Tente novamente mais tarde.',
          },
          { status: 429 }
        );
      }

      const cleanWalletNick = rawWalletNick.replace(/\s+/g, ' ').trim();
      const normNick = normalizeSupporterNick(cleanWalletNick);
      if (cleanWalletNick.length < 2 || normNick.length < 2) {
        return NextResponse.json(
          { error: 'Informe um nick válido (mínimo 2 caracteres) para criar sua carteira.' },
          { status: 400 }
        );
      }

      // Garante que não sobrescreve nem duplica carteira já existente (ex: apoiador que já mandou PIX)
      const { data: existingWallet } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('owner_id', ownerId)
        .eq('nick_normalized', normNick)
        .maybeSingle();

      if (existingWallet) {
        return NextResponse.json(
          {
            error: `Já existe uma carteira com o nick "${existingWallet.display_nick}" nesta loja! Use a opção "Por Nick" ou "Código" para vincular sua carteira existente.`,
          },
          { status: 409 }
        );
      }

      if (shop.self_create_wallet_requires_approval) {
        requestedNick = cleanWalletNick;
        linkStatus = 'pending';
      } else {
        const walletNowIso = new Date().toISOString();
        const { data: newWallet, error: walletErr } = await supabaseAdmin
          .from('supporter_points')
          .insert({
            owner_id: ownerId,
            nick_normalized: normNick,
            display_nick: cleanWalletNick,
            balance: 0,
            total_earned: 0,
            total_spent: 0,
            total_brl: 0,
            pix_count: 0,
            last_activity_at: walletNowIso,
            created_at: walletNowIso,
          })
          .select('id')
          .single();

        if (walletErr || !newWallet) {
          return NextResponse.json(
            {
              error:
                walletErr?.code === '23505'
                  ? `Já existe uma carteira com o nick "${cleanWalletNick}" nesta loja! Use "Por Nick" para vincular.`
                  : 'Não foi possível criar sua nova carteira agora.',
            },
            { status: walletErr?.code === '23505' ? 409 : 500 }
          );
        }

        linkedSupporterId = newWallet.id;
        newlyCreatedWalletId = newWallet.id;
        linkStatus = 'linked';
      }
    } else if (rawLinkCode) {
      // Opção A: Vínculo imediato por código LYC-XXXX gerado pelo streamer
      const { data: codeRow } = await supabaseAdmin
        .from('supporter_link_codes')
        .select('*')
        .eq('owner_id', ownerId)
        .eq('code', rawLinkCode)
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
          { error: 'Este código de vínculo expirou. Peça um novo ao streamer.' },
          { status: 400 }
        );
      }

      const { data: alreadyLinked } = await supabaseAdmin
        .from('supporter_accounts')
        .select('id')
        .eq('supporter_id', codeRow.supporter_id)
        .maybeSingle();

      if (alreadyLinked) {
        return NextResponse.json(
          { error: 'Esta carteira já está vinculada a outra conta.' },
          { status: 409 }
        );
      }

      linkedSupporterId = codeRow.supporter_id;
      linkCodeId = codeRow.id;
      linkStatus = 'linked';
    } else if (rawRequestedSupporterId || rawRequestedNick) {
      // Opção B: Solicitação de vínculo para aprovação em 1 clique pelo streamer
      let targetWallet: { id: string; display_nick: string } | null = null;
      if (rawRequestedSupporterId) {
        const { data } = await supabaseAdmin
          .from('supporter_points')
          .select('id, display_nick')
          .eq('owner_id', ownerId)
          .eq('id', rawRequestedSupporterId)
          .maybeSingle();
        if (data) targetWallet = data;
      } else if (rawRequestedNick) {
        const norm = normalizeSupporterNick(rawRequestedNick);
        const { data } = await supabaseAdmin
          .from('supporter_points')
          .select('id, display_nick')
          .eq('owner_id', ownerId)
          .eq('nick_normalized', norm)
          .maybeSingle();
        if (data) targetWallet = data;
      }

      if (targetWallet) {
        const { data: alreadyLinked } = await supabaseAdmin
          .from('supporter_accounts')
          .select('id')
          .eq('supporter_id', targetWallet.id)
          .maybeSingle();
        if (alreadyLinked) {
          return NextResponse.json(
            { error: `A carteira "${targetWallet.display_nick}" já está vinculada a outra conta.` },
            { status: 409 }
          );
        }
        requestedSupporterId = targetWallet.id;
        requestedNick = targetWallet.display_nick;
        linkStatus = 'pending';
      } else if (rawRequestedNick) {
        requestedNick = rawRequestedNick;
        linkStatus = 'pending';
      }
    }

    const nowIso = new Date().toISOString();

    // Reserva atomicamente o código de vínculo antes de criar a conta (evita race condition)
    if (linkCodeId) {
      const { data: claimedCode } = await supabaseAdmin
        .from('supporter_link_codes')
        .update({ used_at: nowIso })
        .eq('id', linkCodeId)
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
    }

    const { data: created, error } = await supabaseAdmin
      .from('supporter_accounts')
      .insert({
        owner_id: ownerId,
        username: userCheck.username,
        username_normalized: userCheck.normalized,
        display_name: displayName,
        password_hash: hashSecret(String(body.password)),
        password_version: 1,
        supporter_id: linkedSupporterId,
        requested_supporter_id: requestedSupporterId,
        requested_nick: requestedNick,
        link_status: linkStatus,
        created_ip_hash: banIds.ipHash,
        last_ip_hash: banIds.ipHash,
        device_token_hash: banIds.deviceTokenHash,
        device_fp_hash: banIds.deviceFpHash,
        last_login_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select(
        'id, owner_id, username, display_name, supporter_id, requested_supporter_id, requested_nick, link_status, is_blocked, password_version, created_at'
      )
      .single();

    if (error || !created) {
      if (linkCodeId) {
        await supabaseAdmin
          .from('supporter_link_codes')
          .update({ used_at: null })
          .eq('id', linkCodeId)
          .is('used_by_account_id', null);
      }
      if (newlyCreatedWalletId) {
        await supabaseAdmin
          .from('supporter_points')
          .delete()
          .eq('id', newlyCreatedWalletId)
          .eq('owner_id', ownerId)
          .eq('balance', 0);
      }
      return NextResponse.json(
        { error: 'Não foi possível criar sua conta. Tente novamente.' },
        { status: error?.code === '23505' ? 409 : 500 }
      );
    }

    if (linkCodeId) {
      await supabaseAdmin
        .from('supporter_link_codes')
        .update({
          used_by_account_id: created.id,
          used_at: nowIso,
        })
        .eq('id', linkCodeId);
    }

    const token = signSupporterSession({
      aid: created.id,
      oid: ownerId,
      pv: created.password_version,
    });

    const res = NextResponse.json(
      {
        ok: true,
        account: {
          id: created.id,
          username: created.username,
          display_name: created.display_name,
          supporter_id: created.supporter_id,
          requested_supporter_id: created.requested_supporter_id,
          requested_nick: created.requested_nick,
          link_status: created.link_status,
          is_blocked: created.is_blocked,
        },
        message:
          newlyCreatedWalletId
            ? 'Conta e nova carteira criadas! Você já pode fazer Check-in Diário e acumular pontos.'
            : linkStatus === 'linked'
            ? 'Conta criada e carteira vinculada com sucesso!'
            : linkStatus === 'pending'
            ? 'Conta criada! Seu pedido de vínculo foi enviado ao streamer para aprovação.'
            : 'Conta criada com sucesso! Agora vincule ou crie sua carteira de pontos.',
      },
      { status: 201 }
    );
    setSupporterSessionCookie(res, token);
    setDeviceTokenCookie(res, banIds.deviceTokenSigned);
    return res;
  } catch {
    return NextResponse.json({ error: 'Erro ao processar cadastro.' }, { status: 500 });
  }
}
