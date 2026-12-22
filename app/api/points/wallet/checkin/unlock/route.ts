import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';
import { getOrCreatePointsConfig, normalizeSecretAnswer } from '@/lib/points';

export const dynamic = 'force-dynamic';

// Cooldown server-side de 5s após erro por conta (anti-chute em memória por instância)
const lastWrongGuessByAccount = new Map<string, number>();
const WRONG_GUESS_COOLDOWN_MS = 5000;

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const rawGuess = String(body?.guess || '').trim();

    if (!rawGuess) {
      return NextResponse.json(
        { error: 'Digite a palavra secreta para tentar destravar.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop || !shop.is_active) {
      return NextResponse.json(
        { error: 'Loja indisponível no momento.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ids = extractRequestBanIdentifiers(request, body?.device_fp);
    const ban = await checkActiveShopBan(shop.owner_id, ids);
    if (ban.banned) {
      return NextResponse.json(
        { error: 'Seu acesso a esta loja foi banido pelo administrador.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ownerId = shop.owner_id;
    const account = await resolveAuthenticatedSupporter(request, ownerId);
    if (!account || account.is_blocked || account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Faça login e vincule sua carteira para responder ao Enigma do Jardim.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const supporterId = account.supporter_id;
    const nowMs = Date.now();
    const cooldownKey = `${ownerId}:${supporterId}`;
    const lastWrong = lastWrongGuessByAccount.get(cooldownKey) || 0;
    if (nowMs - lastWrong < WRONG_GUESS_COOLDOWN_MS) {
      const waitSec = Math.ceil((WRONG_GUESS_COOLDOWN_MS - (nowMs - lastWrong)) / 1000);
      return NextResponse.json(
        {
          error: `Aguarde ${waitSec}s antes de tentar novamente.`,
          retry_after_seconds: waitSec,
        },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const cfg = await getOrCreatePointsConfig(ownerId);
    const roundId = String(cfg.checkin_secret_round_id || '').trim();
    const expectedNorm = normalizeSecretAnswer(cfg.checkin_secret_answer || '');

    if (!cfg.checkin_secret_enabled || !roundId || !expectedNorm) {
      return NextResponse.json(
        { error: 'O Enigma do Jardim não está ativo nesta loja no momento.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Verifica se já decifrou esta rodada
    const { data: existingUnlock } = await supabaseAdmin
      .from('checkin_secret_unlocks')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('round_id', roundId)
      .eq('supporter_id', supporterId)
      .maybeSingle();

    if (existingUnlock) {
      return NextResponse.json(
        {
          ok: true,
          already_unlocked: true,
          bonus_awarded: 0,
          message: 'Você já decifrou o Enigma do Jardim desta rodada! Seu check-in está liberado.',
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const guessNorm = normalizeSecretAnswer(rawGuess);
    if (guessNorm !== expectedNorm) {
      lastWrongGuessByAccount.set(cooldownKey, nowMs);
      return NextResponse.json(
        {
          error: 'Palavra incorreta! Leia a charada com atenção ou acompanhe a live/Discord e tente novamente em 5s.',
          retry_after_seconds: 5,
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { data: wallet } = await supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance, total_earned')
      .eq('owner_id', ownerId)
      .eq('id', supporterId)
      .maybeSingle();

    if (!wallet) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    const bonus = Math.max(0, Math.trunc(Number(cfg.checkin_secret_bonus ?? 100)));
    const nowIso = new Date(nowMs).toISOString();

    const { error: insErr } = await supabaseAdmin.from('checkin_secret_unlocks').insert({
      owner_id: ownerId,
      round_id: roundId,
      supporter_id: supporterId,
      display_nick: wallet.display_nick,
      bonus_awarded: bonus,
      unlocked_at: nowIso,
    });

    if (insErr) {
      // Unique violation = race condition (já desbloqueou)
      if (insErr.code === '23505') {
        return NextResponse.json(
          {
            ok: true,
            already_unlocked: true,
            bonus_awarded: 0,
            message: 'Enigma já decifrado! Seu check-in está liberado.',
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    let nextBalance = Number(wallet.balance || 0);
    if (bonus > 0) {
      nextBalance += bonus;
      await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .update({
            balance: nextBalance,
            total_earned: Number(wallet.total_earned || 0) + bonus,
            last_activity_at: nowIso,
          })
          .eq('id', supporterId)
          .eq('owner_id', ownerId),
        supabaseAdmin.from('points_ledger').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          display_nick: wallet.display_nick,
          delta: bonus,
          reason: 'checkin_secret_bonus',
          note: 'Enigma do Jardim — Palavra Secreta decifrada!',
          created_at: nowIso,
        }),
      ]);
    }

    return NextResponse.json(
      {
        ok: true,
        already_unlocked: false,
        bonus_awarded: bonus,
        new_balance: nextBalance,
        message:
          bonus > 0
            ? `🔓 Enigma do Jardim decifrado! Você ganhou +${bonus.toLocaleString('pt-BR')} ${cfg.currency_name} e seu Check-in está liberado!`
            : '🔓 Enigma do Jardim decifrado! Seu Check-in Diário foi liberado!',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Erro ao validar a palavra secreta.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
