import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { syncLivePixForOwner } from '@/lib/livepixSync';
import {
  adjustSupporterPoints,
  backfillPointsFromPixHistory,
  getOrCreatePointsConfig,
  invalidatePointsConfigCache,
} from '@/lib/points';
import { syncShopKeyWithCurrency } from '@/lib/pointsShopKey';
import { getStreakRankForOwner } from '@/lib/streakRank';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';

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

  const [
    { data: supporters, error: supErr },
    { data: ledger, error: ledErr },
    { data: accounts },
    streakRank,
    secretUnlocksRes,
  ] = await Promise.all([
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
    supabaseAdmin
      .from('supporter_accounts')
      .select('supporter_id, requested_supporter_id, username, link_status, is_blocked')
      .eq('owner_id', ownerId)
      .limit(1000),
    getStreakRankForOwner(ownerId, { historyLimit: 100 }),
    config.checkin_secret_round_id
      ? supabaseAdmin
          .from('checkin_secret_unlocks')
          .select('id, supporter_id, display_nick, bonus_awarded, unlocked_at')
          .eq('owner_id', ownerId)
          .eq('round_id', config.checkin_secret_round_id)
          .order('unlocked_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
  ]);

  if (supErr || ledErr) {
    return NextResponse.json(
      { error: 'Erro ao carregar sistema de pontos.' },
      { status: 500 }
    );
  }

  // Precedência: Vinculada (ativa) > Bloqueada (vinculada) > Pendente > Sem vínculo
  const linkBySupporter = new Map<
    string,
    { status: 'linked' | 'blocked' | 'pending'; username: string | null }
  >();
  const rankOrder = { linked: 3, blocked: 2, pending: 1 } as const;

  for (const acc of accounts || []) {
    const uname = acc.username ? String(acc.username).trim() : null;
    if (acc.link_status === 'linked' && acc.supporter_id) {
      const sid = String(acc.supporter_id);
      const nextStatus: 'linked' | 'blocked' = acc.is_blocked ? 'blocked' : 'linked';
      const cur = linkBySupporter.get(sid);
      if (!cur || rankOrder[nextStatus] > rankOrder[cur.status]) {
        linkBySupporter.set(sid, { status: nextStatus, username: uname });
      }
    } else if (acc.link_status === 'pending') {
      const targetSid = acc.requested_supporter_id || acc.supporter_id;
      if (targetSid) {
        const sid = String(targetSid);
        const cur = linkBySupporter.get(sid);
        if (!cur || rankOrder.pending > rankOrder[cur.status]) {
          linkBySupporter.set(sid, { status: 'pending', username: uname });
        }
      }
    }
  }

  let linkedCount = 0;
  let blockedCount = 0;
  let pendingCount = 0;
  let unlinkedCount = 0;

  const list = (supporters || []).map((s) => {
    const info = linkBySupporter.get(String(s.id));
    const status = info ? info.status : ('unlinked' as const);
    if (status === 'linked') linkedCount++;
    else if (status === 'blocked') blockedCount++;
    else if (status === 'pending') pendingCount++;
    else unlinkedCount++;
    return {
      ...s,
      wallet_link_status: status,
      wallet_link_username: info?.username || null,
    };
  });

  const totalBalance = list.reduce((acc, s) => acc + (Number(s.balance) || 0), 0);
  const totalEarned = list.reduce((acc, s) => acc + (Number(s.total_earned) || 0), 0);
  const totalSpent = list.reduce((acc, s) => acc + (Number(s.total_spent) || 0), 0);

  return NextResponse.json({
    config,
    supporters: list,
    ledger: ledger || [],
    streakRank,
    secretUnlocks: secretUnlocksRes.data || [],
    summary: {
      totalBalance,
      totalEarned,
      totalSpent,
      supporterCount: list.length,
      linkedCount,
      blockedCount,
      pendingCount,
      unlinkedCount,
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
      String(body?.currency_symbol || '')
        .trim()
        .slice(0, 8);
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

    const patch: Record<string, unknown> = {
      owner_id: ownerId,
      currency_name,
      currency_symbol,
      currency_icon_url,
      points_per_brl,
      min_pix_amount,
      bonus_multiplier,
      auto_award_enabled,
      updated_at: new Date().toISOString(),
    };

    if (body?.checkin_enabled !== undefined) {
      patch.checkin_enabled = Boolean(body.checkin_enabled);
    }
    if (body?.checkin_daily_points !== undefined) {
      const v = Math.trunc(Number(body.checkin_daily_points));
      patch.checkin_daily_points = Number.isFinite(v) ? Math.max(0, Math.min(100000, v)) : 10;
    }
    if (body?.checkin_streak_days !== undefined) {
      const v = Math.trunc(Number(body.checkin_streak_days));
      patch.checkin_streak_days = Number.isFinite(v) ? Math.max(2, Math.min(365, v)) : 7;
    }
    if (body?.checkin_streak_bonus !== undefined) {
      const v = Math.trunc(Number(body.checkin_streak_bonus));
      patch.checkin_streak_bonus = Number.isFinite(v) ? Math.max(0, Math.min(1000000, v)) : 50;
    }
    if (body?.checkin_repeat_bonus !== undefined) {
      patch.checkin_repeat_bonus = Boolean(body.checkin_repeat_bonus);
    }
    if (body?.checkin_streak_progression_enabled !== undefined) {
      patch.checkin_streak_progression_enabled = Boolean(body.checkin_streak_progression_enabled);
    }
    if (body?.checkin_streak_step_percent !== undefined) {
      const v = Math.trunc(Number(body.checkin_streak_step_percent));
      patch.checkin_streak_step_percent = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 10;
    }
    if (body?.checkin_streak_max_bonus_percent !== undefined) {
      const v = Math.trunc(Number(body.checkin_streak_max_bonus_percent));
      patch.checkin_streak_max_bonus_percent = Number.isFinite(v) ? Math.max(0, Math.min(500, v)) : 100;
    }

    const { data, error } = await supabaseAdmin
      .from('points_config')
      .upsert(patch, { onConflict: 'owner_id' })
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: 'Não foi possível salvar a configuração de pontos.' },
        { status: 500 }
      );
    }

    invalidatePointsConfigCache(ownerId);
    const syncedShopKey = await syncShopKeyWithCurrency(ownerId, currency_name);
    void broadcastPointsUpdate(ownerId);
    return NextResponse.json({
      config: data,
      ...(syncedShopKey ? { shop_key: syncedShopKey } : {}),
    });
  }

  if (action === 'update_checkin_config') {
    const existingCfg = await getOrCreatePointsConfig(ownerId);
    const checkin_enabled = Boolean(body?.checkin_enabled);
    const rawDaily = Math.trunc(Number(body?.checkin_daily_points));
    const checkin_daily_points = Number.isFinite(rawDaily)
      ? Math.max(0, Math.min(100000, rawDaily))
      : 10;
    const rawDays = Math.trunc(Number(body?.checkin_streak_days));
    const checkin_streak_days = Number.isFinite(rawDays)
      ? Math.max(2, Math.min(365, rawDays))
      : 7;
    const rawBonus = Math.trunc(Number(body?.checkin_streak_bonus));
    const checkin_streak_bonus = Number.isFinite(rawBonus)
      ? Math.max(0, Math.min(1000000, rawBonus))
      : 50;
    const checkin_repeat_bonus = body?.checkin_repeat_bonus !== false;
    const checkin_streak_progression_enabled = body?.checkin_streak_progression_enabled !== false;
    const rawStep = Math.trunc(Number(body?.checkin_streak_step_percent ?? 10));
    const checkin_streak_step_percent = Number.isFinite(rawStep)
      ? Math.max(0, Math.min(100, rawStep))
      : 10;
    const rawMax = Math.trunc(Number(body?.checkin_streak_max_bonus_percent ?? 100));
    const checkin_streak_max_bonus_percent = Number.isFinite(rawMax)
      ? Math.max(0, Math.min(500, rawMax))
      : 100;

    // Enigma do Jardim (Trava de Check-in por Palavra Secreta)
    const checkin_secret_enabled =
      body?.checkin_secret_enabled !== undefined
        ? Boolean(body.checkin_secret_enabled)
        : Boolean(existingCfg.checkin_secret_enabled);
    const checkin_secret_riddle =
      body?.checkin_secret_riddle !== undefined
        ? String(body.checkin_secret_riddle || '').trim().slice(0, 600)
        : String(existingCfg.checkin_secret_riddle || '');
    const checkin_secret_answer =
      body?.checkin_secret_answer !== undefined
        ? String(body.checkin_secret_answer || '').trim().slice(0, 120)
        : String(existingCfg.checkin_secret_answer || '');
    const rawSecretBonus = Math.trunc(
      Number(body?.checkin_secret_bonus ?? existingCfg.checkin_secret_bonus ?? 100)
    );
    const checkin_secret_bonus = Number.isFinite(rawSecretBonus)
      ? Math.max(0, Math.min(1000000, rawSecretBonus))
      : 100;

    if (checkin_secret_enabled && !checkin_secret_answer) {
      return NextResponse.json(
        { error: 'Defina uma Palavra Secreta antes de ativar o Enigma do Jardim.' },
        { status: 400 }
      );
    }

    const answerChanged =
      checkin_secret_answer.toLowerCase() !==
      String(existingCfg.checkin_secret_answer || '').trim().toLowerCase();
    const newlyEnabled = checkin_secret_enabled && !existingCfg.checkin_secret_enabled;
    const forceNewRound = Boolean(body?.force_new_secret_round);

    let checkin_secret_round_id = String(existingCfg.checkin_secret_round_id || '').trim();
    let checkin_secret_activated_at = existingCfg.checkin_secret_activated_at || null;

    if (
      checkin_secret_enabled &&
      (!checkin_secret_round_id || answerChanged || newlyEnabled || forceNewRound)
    ) {
      checkin_secret_round_id = `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      checkin_secret_activated_at = new Date().toISOString();
    }

    const { data, error } = await supabaseAdmin
      .from('points_config')
      .update({
        checkin_enabled,
        checkin_daily_points,
        checkin_streak_days,
        checkin_streak_bonus,
        checkin_repeat_bonus,
        checkin_streak_progression_enabled,
        checkin_streak_step_percent,
        checkin_streak_max_bonus_percent,
        checkin_secret_enabled,
        checkin_secret_riddle,
        checkin_secret_answer,
        checkin_secret_bonus,
        checkin_secret_round_id,
        checkin_secret_activated_at,
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: 'Não foi possível salvar a configuração de Check-in Diário.' },
        { status: 500 }
      );
    }

    invalidatePointsConfigCache(ownerId);
    void broadcastPointsUpdate(ownerId);

    const { data: unlocks } = checkin_secret_round_id
      ? await supabaseAdmin
          .from('checkin_secret_unlocks')
          .select('id, supporter_id, display_nick, bonus_awarded, unlocked_at')
          .eq('owner_id', ownerId)
          .eq('round_id', checkin_secret_round_id)
          .order('unlocked_at', { ascending: false })
          .limit(200)
      : { data: [] };

    return NextResponse.json({ ok: true, config: data, secretUnlocks: unlocks || [] });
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
    if (reason !== 'shop_redeem' && result.wallet?.id) {
      await supabaseAdmin.from('supporter_admin_notifications').insert({
        owner_id: ownerId,
        supporter_id: result.wallet.id,
        kind: delta > 0 ? 'points_bonus' : 'points_deduct',
        title: delta > 0 ? 'Bonificação recebida!' : 'Ajuste na sua carteira',
        message:
          note ||
          (delta > 0
            ? 'Crédito enviado pelo administrador/streamer.'
            : 'Desconto aplicado pelo administrador/streamer.'),
        points_delta: delta,
      });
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

  if (action === 'bulk_adjust') {
    const mode = String(body?.mode || 'add') as 'add' | 'remove' | 'set' | 'multiply';
    const rawValue = Number(body?.value);
    const applyToAll = Boolean(body?.apply_to_all);
    const ids: string[] = Array.isArray(body?.ids)
      ? body.ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];
    const note = String(body?.note || '').trim().slice(0, 180);

    if (!['add', 'remove', 'set', 'multiply'].includes(mode)) {
      return NextResponse.json({ error: 'Modo de edição em massa inválido.' }, { status: 400 });
    }
    if (!Number.isFinite(rawValue) || rawValue < 0 || (mode !== 'set' && rawValue === 0)) {
      return NextResponse.json({ error: 'Informe um valor numérico válido.' }, { status: 400 });
    }
    if (!applyToAll && ids.length === 0) {
      return NextResponse.json({ error: 'Selecione ao menos uma carteira.' }, { status: 400 });
    }

    let query = supabaseAdmin
      .from('supporter_points')
      .select('*')
      .eq('owner_id', ownerId);
    if (!applyToAll) {
      query = query.in('id', ids.slice(0, 500));
    }

    const { data: targets, error: fetchErr } = await query;
    if (fetchErr) {
      return NextResponse.json({ error: 'Erro ao buscar carteiras selecionadas.' }, { status: 500 });
    }

    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    const notificationRows: Array<{
      owner_id: string;
      supporter_id: string;
      kind: 'points_bonus' | 'points_deduct';
      title: string;
      message: string;
      points_delta: number;
      created_at: string;
    }> = [];

    for (const w of targets || []) {
      const current = Number(w.balance || 0);
      let nextBalance = current;
      if (mode === 'add') {
        nextBalance = current + Math.trunc(rawValue);
      } else if (mode === 'remove') {
        nextBalance = Math.max(0, current - Math.trunc(rawValue));
      } else if (mode === 'set') {
        nextBalance = Math.max(0, Math.trunc(rawValue));
      } else if (mode === 'multiply') {
        nextBalance = Math.max(0, Math.round(current * rawValue));
      }

      const delta = nextBalance - current;
      if (delta === 0) continue;

      const nextEarned =
        delta > 0 ? Number(w.total_earned || 0) + delta : Number(w.total_earned || 0);
      const nextSpent =
        delta < 0 ? Number(w.total_spent || 0) + Math.abs(delta) : Number(w.total_spent || 0);

      const { error: updErr } = await supabaseAdmin
        .from('supporter_points')
        .update({
          balance: nextBalance,
          total_earned: nextEarned,
          total_spent: nextSpent,
          last_activity_at: nowIso,
        })
        .eq('id', w.id)
        .eq('owner_id', ownerId);

      if (!updErr) {
        updatedCount++;
        const resolvedNote =
          note ||
          (mode === 'add'
            ? `Edição em massa (+${Math.trunc(rawValue)})`
            : mode === 'remove'
            ? `Edição em massa (-${Math.trunc(rawValue)})`
            : mode === 'set'
            ? `Edição em massa (saldo definido para ${nextBalance})`
            : `Edição em massa (×${rawValue})`);

        await supabaseAdmin.from('points_ledger').insert({
          owner_id: ownerId,
          supporter_id: w.id,
          display_nick: w.display_nick,
          delta,
          reason:
            mode === 'set' && nextBalance === 0
              ? 'reset'
              : delta > 0
              ? 'manual_add'
              : 'manual_remove',
          note: resolvedNote,
          created_at: nowIso,
        });

        notificationRows.push({
          owner_id: ownerId,
          supporter_id: w.id,
          kind: delta > 0 ? 'points_bonus' : 'points_deduct',
          title: delta > 0 ? 'Bonificação recebida!' : 'Ajuste na sua carteira',
          message: resolvedNote,
          points_delta: delta,
          created_at: nowIso,
        });
      }
    }

    if (notificationRows.length > 0) {
      await supabaseAdmin.from('supporter_admin_notifications').insert(notificationRows);
    }

    if (updatedCount > 0) {
      void broadcastPointsUpdate(ownerId);
    }
    return NextResponse.json({ ok: true, updatedCount });
  }

  if (action === 'bulk_delete') {
    const ids: string[] = Array.isArray(body?.ids)
      ? body.ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];
    if (ids.length === 0) {
      return NextResponse.json({ error: 'Selecione ao menos uma carteira para excluir.' }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from('supporter_points')
      .delete()
      .eq('owner_id', ownerId)
      .in('id', ids.slice(0, 500));

    if (error) {
      return NextResponse.json({ error: 'Erro ao excluir carteiras selecionadas.' }, { status: 500 });
    }
    void broadcastPointsUpdate(ownerId);
    return NextResponse.json({ ok: true, deletedCount: ids.length });
  }

  if (action === 'toggle_nitro') {
    const supporterId = String(body?.supporter_id || '').trim();
    const isNitro = Boolean(body?.is_nitro_booster);
    if (!supporterId) {
      return NextResponse.json({ error: 'ID da carteira é obrigatório.' }, { status: 400 });
    }
    const { data: updated, error } = await supabaseAdmin
      .from('supporter_points')
      .update({ is_nitro_booster: isNitro })
      .eq('id', supporterId)
      .eq('owner_id', ownerId)
      .select('id, display_nick, is_nitro_booster')
      .maybeSingle();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || 'Carteira não encontrada.' }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      supporter: updated,
      message: isNitro
        ? `Check-in 2x Nitro ativado para ${updated.display_nick}!`
        : `Selo Nitro removido de ${updated.display_nick}.`,
    });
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
  const clearAll = searchParams.get('all') === '1';
  const id = searchParams.get('id');

  if (clearAll) {
    // Isolamento estrito: remove apenas as carteiras e extrato desta conta
    const { error } = await supabaseAdmin
      .from('supporter_points')
      .delete()
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: 'Erro ao apagar todas as carteiras.' }, { status: 500 });
    }
    void broadcastPointsUpdate(ownerId);
    return NextResponse.json({ ok: true, clearedAll: true });
  }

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

  void broadcastPointsUpdate(ownerId);
  return NextResponse.json({ ok: true });
}
