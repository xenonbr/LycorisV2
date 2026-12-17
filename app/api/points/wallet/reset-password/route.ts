import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { checkRateLimit, tooManyRequests } from '@/lib/auth';
import {
  hashSecret,
  normalizeSupporterUsername,
  resolveShopConfigByKey,
  setSupporterSessionCookie,
  signSupporterSession,
  validateSupporterPassword,
  verifySecret,
} from '@/lib/supporterAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'wallet-reset-password', 6, 60_000);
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

    const usernameNorm = normalizeSupporterUsername(String(body?.username || ''));
    const resetCode = String(body?.reset_code || '')
      .trim()
      .replace(/\s+/g, '')
      .toUpperCase();
    const newPassword = String(body?.new_password || '');

    if (!usernameNorm || !resetCode) {
      return NextResponse.json(
        { error: 'Informe o nome de usuário e o código de redefinição.' },
        { status: 400 }
      );
    }

    const accRl = checkRateLimit(
      request,
      `wallet-reset-user:${shop.owner_id}:${usernameNorm}`,
      5,
      300_000
    );
    if (!accRl.allowed) return tooManyRequests(accRl.retryAfterSec);

    if (resetCode.startsWith('LYC-')) {
      return NextResponse.json(
        {
          error:
            'Esse código (LYC-...) serve apenas para vincular carteira. Para resetar a senha, peça ao streamer para clicar em "Reset Senha" na sua conta (o código começa com RST-).',
        },
        { status: 400 }
      );
    }

    const pwdCheck = validateSupporterPassword(newPassword);
    if (!pwdCheck.valid) {
      return NextResponse.json({ error: pwdCheck.error }, { status: 400 });
    }

    const { data: account } = await supabaseAdmin
      .from('supporter_accounts')
      .select(
        'id, owner_id, username, display_name, password_version, reset_code_hash, reset_code_expires_at, is_blocked'
      )
      .eq('owner_id', shop.owner_id)
      .eq('username_normalized', usernameNorm)
      .maybeSingle();

    if (
      !account ||
      !account.reset_code_hash ||
      !account.reset_code_expires_at ||
      Date.parse(account.reset_code_expires_at) < Date.now() ||
      !verifySecret(resetCode, account.reset_code_hash)
    ) {
      return NextResponse.json(
        { error: 'Código de redefinição inválido ou expirado. Peça um novo ao streamer.' },
        { status: 400 }
      );
    }

    const nextVersion = Number(account.password_version || 1) + 1;
    const nowIso = new Date().toISOString();

    const { error } = await supabaseAdmin
      .from('supporter_accounts')
      .update({
        password_hash: hashSecret(newPassword),
        password_version: nextVersion,
        reset_code_hash: null,
        reset_code_expires_at: null,
        last_login_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', account.id);

    if (error) {
      return NextResponse.json({ error: 'Não foi possível atualizar a senha.' }, { status: 500 });
    }

    const token = signSupporterSession({
      aid: account.id,
      oid: shop.owner_id,
      pv: nextVersion,
    });

    const res = NextResponse.json({
      ok: true,
      message: 'Senha redefinida com sucesso! Você já está conectado.',
    });
    if (!account.is_blocked) {
      setSupporterSessionCookie(res, token);
    }
    return res;
  } catch {
    return NextResponse.json({ error: 'Erro ao redefinir senha.' }, { status: 500 });
  }
}
