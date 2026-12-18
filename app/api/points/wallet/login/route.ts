import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';
import {
  normalizeSupporterUsername,
  resolveShopConfigByKey,
  setSupporterSessionCookie,
  signSupporterSession,
  verifySecret,
} from '@/lib/supporterAuth';
import {
  checkActiveShopBan,
  extractRequestBanIdentifiers,
  setDeviceTokenCookie,
} from '@/lib/shopBans';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'wallet-login', 12, 60_000);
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

    const ids = extractRequestBanIdentifiers(request, body?.device_fp);
    const ban = await checkActiveShopBan(shop.owner_id, ids);
    if (ban.banned) {
      const bannedRes = NextResponse.json(
        {
          error:
            'Seu acesso a esta loja foi banido pelo administrador por segurança anti-flood.',
        },
        { status: 403 }
      );
      setDeviceTokenCookie(bannedRes, ids.deviceTokenSigned);
      return bannedRes;
    }

    const usernameNorm = normalizeSupporterUsername(String(body?.username || ''));
    const password = String(body?.password || '');
    if (!usernameNorm || !password) {
      return NextResponse.json({ error: 'Informe usuário e senha.' }, { status: 400 });
    }

    const userRl = checkRateLimit(
      request,
      `wallet-login-user:${shop.owner_id}:${usernameNorm}`,
      8,
      60_000
    );
    if (!userRl.allowed) return tooManyRequests(userRl.retryAfterSec);

    const { data: account } = await supabaseAdmin
      .from('supporter_accounts')
      .select(
        'id, owner_id, username, display_name, password_hash, password_version, supporter_id, requested_supporter_id, requested_nick, link_status, is_blocked, created_ip_hash'
      )
      .eq('owner_id', shop.owner_id)
      .eq('username_normalized', usernameNorm)
      .maybeSingle();

    if (!account || !verifySecret(password, account.password_hash)) {
      return NextResponse.json({ error: 'Usuário ou senha incorretos.' }, { status: 401 });
    }

    if (account.is_blocked) {
      return NextResponse.json(
        { error: 'Esta conta foi temporariamente bloqueada pelo streamer.' },
        { status: 403 }
      );
    }

    const updatePatch: Record<string, unknown> = {
      last_login_at: new Date().toISOString(),
      device_token_hash: ids.deviceTokenHash,
    };
    if (ids.ipHash) {
      updatePatch.last_ip_hash = ids.ipHash;
      if (!account.created_ip_hash) {
        updatePatch.created_ip_hash = ids.ipHash;
      }
    }
    if (ids.deviceFpHash) {
      updatePatch.device_fp_hash = ids.deviceFpHash;
    }

    await supabaseAdmin.from('supporter_accounts').update(updatePatch).eq('id', account.id);

    const token = signSupporterSession({
      aid: account.id,
      oid: shop.owner_id,
      pv: account.password_version,
    });

    const res = NextResponse.json({
      ok: true,
      account: {
        id: account.id,
        username: account.username,
        display_name: account.display_name,
        supporter_id: account.supporter_id,
        requested_supporter_id: account.requested_supporter_id,
        requested_nick: account.requested_nick,
        link_status: account.link_status,
        is_blocked: account.is_blocked,
      },
    });
    setSupporterSessionCookie(res, token);
    setDeviceTokenCookie(res, ids.deviceTokenSigned);
    return res;
  } catch {
    return NextResponse.json({ error: 'Erro ao fazer login.' }, { status: 500 });
  }
}
