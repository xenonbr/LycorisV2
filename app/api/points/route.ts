import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { syncLivePixForOwner } from '@/lib/livepixSync';
import {
  adjustSupporterPoints,
  backfillPointsFromPixHistory,
  getOrCreatePointsConfig,
} from '@/lib/points';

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
  const skipSync = new URL(request.url).searchParams.get('nosync') === '1';
  // Mantém saldos atualizados com novos PIX da LivePix (throttle de 6s)
  if (!skipSync) {
    await syncLivePixForOwner(ownerId);
  }

  const config = await getOrCreatePointsConfig(ownerId);

  const [{ data: supporters, error: supErr }, { data: ledger, error: ledErr }] =
    await Promise.all([
      supabaseAdmin
        .from('supporter_points')
        .select('*')
        .eq('owner_id', ownerId)
        .order('balance', { ascending: false })
        .order('total_earned', { ascending: false })
        .limit(500),
      supabaseAdmin
        .from('points_ledger')
        .select('*')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false })
        .limit(150),
    ]);

  if (supErr || ledErr) {
    return NextResponse.json(
      { error: 'Erro ao carregar sistema de pontos.' },
      { status: 500 }
    );
  }

  const list = supporters || [];
  const totalBalance = list.reduce((acc, s) => acc + (Number(s.balance) || 0), 0);
  const totalEarned = list.reduce((acc, s) => acc + (Number(s.total_earned) || 0), 0);
  const totalSpent = list.reduce((acc, s) => acc + (Number(s.total_spent) || 0), 0);

  return NextResponse.json({
    config,
    supporters: list,
    ledger: ledger || [],
    summary: {
      totalBalance,
      totalEarned,
      totalSpent,
      supporterCount: list.length,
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
  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || '').trim();

  if (action === 'update_config') {
    const currency_name =
      String(body?.currency_name || 'Pétalas')
        .trim()
        .slice(0, 32) || 'Pétalas';
    const currency_symbol =
      String(body?.currency_symbol || '🌸')
        .trim()
        .slice(0, 8) || '🌸';
    const rawIconUrl = String(body?.currency_icon_url || '').trim().slice(0, 600);
    const currency_icon_url =
      rawIconUrl &&
      !rawIconUrl.startsWith('//') &&
      (/^https?:\/\//i.test(rawIconUrl) || rawIconUrl.startsWith('/'))
        ? rawIconUrl
        : null;
    const rawRate = Number(body?.points_per_brl);
    const points_per_brl =
      Number.isFinite(rawRate) && rawRate >= 0
        ? Math.min(100000, Math.round(rawRate * 100) / 100)
        : 10;
    const rawMin = Number(body?.min_pix_amount);
    const min_pix_amount =
      Number.isFinite(rawMin) && rawMin >= 0
        ? Math.min(100000, Math.round(rawMin * 100) / 100)
        : 0;
    const rawMult = Number(body?.bonus_multiplier);
    const bonus_multiplier =
      Number.isFinite(rawMult) && rawMult >= 0.5
        ? Math.min(20, Math.round(rawMult * 100) / 100)
        : 1;
    const auto_award_enabled = Boolean(body?.auto_award_enabled ?? true);

    const { data, error } = await supabaseAdmin
      .from('points_config')
      .upsert(
        {
          owner_id: ownerId,
          currency_name,
          currency_symbol,
          currency_icon_url,
          points_per_brl,
          min_pix_amount,
          bonus_multiplier,
          auto_award_enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'owner_id' }
      )
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: 'Não foi possível salvar a configuração de pontos.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ config: data });
  }

  if (action === 'adjust') {
    const displayNick = String(body?.display_nick || '').trim();
    if (!displayNick) {
      return NextResponse.json({ error: 'Informe o nickname do apoiador.' }, { status: 400 });
    }
    const delta = Math.trunc(Number(body?.delta || 0));
    if (!Number.isFinite(delta) || delta === 0) {
      return NextResponse.json(
        { error: 'Informe uma quantidade de pontos válida.' },
        { status: 400 }
      );
    }
    const reason =
      body?.reason === 'shop_redeem'
        ? 'shop_redeem'
        : delta > 0
        ? 'manual_add'
        : 'manual_remove';
    const note = String(body?.note || '').trim().slice(0, 200);

    const result = await adjustSupporterPoints({
      ownerId,
      displayNick,
      delta,
      reason,
      note:
        note ||
        (reason === 'shop_redeem'
          ? 'Resgate na Loja de Pontos'
          : delta > 0
          ? 'Ajuste manual (crédito)'
          : 'Ajuste manual (desconto)'),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ wallet: result.wallet });
  }

  if (action === 'backfill') {
    const result = await backfillPointsFromPixHistory(ownerId);
    return NextResponse.json({ ok: true, ...result });
  }

  if (action === 'sync') {
    const syncRes = await syncLivePixForOwner(ownerId, { force: true, limit: 40 });
    return NextResponse.json({ ok: !syncRes.error, ...syncRes });
  }

  return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'ID não informado.' }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from('supporter_points')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);

  if (error) {
    return NextResponse.json({ error: 'Erro ao remover carteira.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
