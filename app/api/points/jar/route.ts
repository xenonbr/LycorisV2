import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { getOrCreatePointsConfig } from '@/lib/points';
import {
  countEligibleLinkedWallets,
  getEffectiveJarName,
  getOrCreateJarConfig,
  maybeRunThrottledJarSweep,
} from '@/lib/pointsJar';
import { broadcastJarEvent, broadcastPointsUpdate } from '@/lib/pointsBroadcast';
import { PointsJarAtRiskWallet } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function buildAdminJarPayload(ownerId: string, currencyName: string) {
  if (!supabaseAdmin) return null;

  const [config, linkedCount, walletsRes, accountsRes, entriesRes, breaksRes] = await Promise.all([
    getOrCreateJarConfig(ownerId),
    countEligibleLinkedWallets(ownerId),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance, last_activity_at, created_at')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .limit(1000),
    supabaseAdmin
      .from('supporter_accounts')
      .select('supporter_id, requested_supporter_id, link_status')
      .eq('owner_id', ownerId),
    supabaseAdmin
      .from('points_jar_entries')
      .select('id, owner_id, source, source_nick, points_added, note, created_at')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(40),
    supabaseAdmin
      .from('points_jar_breaks')
      .select(
        'id, owner_id, trigger_mode, total_pool_before, distributed_total, recipients_count, points_per_recipient, remainder_points, jar_name, created_at'
      )
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  if (!config) return null;

  const protectedIds = new Set<string>();
  for (const acc of accountsRes.data || []) {
    if (acc?.supporter_id) protectedIds.add(String(acc.supporter_id));
    if (acc?.requested_supporter_id && acc?.link_status === 'pending') {
      protectedIds.add(String(acc.requested_supporter_id));
    }
  }

  const nowMs = Date.now();
  const msPerDay = 86_400_000;
  const atRiskWallets: PointsJarAtRiskWallet[] = [];

  for (const w of walletsRes.data || []) {
    const id = String(w.id);
    if (protectedIds.has(id)) continue;
    const lastIso = String(w.last_activity_at || w.created_at);
    const lastMs = Date.parse(lastIso);
    const elapsedDays = Number.isFinite(lastMs)
      ? Math.max(0, Math.floor((nowMs - lastMs) / msPerDay))
      : 0;
    const daysRemaining = Math.max(0, config.inactivity_days - elapsedDays);
    atRiskWallets.push({
      id,
      display_nick: String(w.display_nick || 'Sem nick'),
      balance: Math.max(0, Number(w.balance || 0)),
      last_activity_at: lastIso,
      days_inactive: elapsedDays,
      days_remaining: daysRemaining,
      is_expired: elapsedDays >= config.inactivity_days,
    });
  }

  atRiskWallets.sort((a, b) => {
    if (a.is_expired !== b.is_expired) return a.is_expired ? -1 : 1;
    if (a.days_remaining !== b.days_remaining) return a.days_remaining - b.days_remaining;
    return b.balance - a.balance;
  });

  const expiredWallets = atRiskWallets.filter((w) => w.is_expired);
  const expiredPointsTotal = expiredWallets.reduce((sum, w) => sum + w.balance, 0);
  const estimatedPerUser = linkedCount > 0 ? Math.floor(config.current_points / linkedCount) : 0;

  return {
    config: {
      ...config,
      effective_name: getEffectiveJarName(config.jar_name, currencyName),
    },
    currency_name: currencyName,
    linked_wallets_count: linkedCount,
    estimated_per_user: estimatedPerUser,
    expired_count: expiredWallets.length,
    expired_points_total: expiredPointsTotal,
    at_risk_wallets: atRiskWallets,
    entries: entriesRes.data || [],
    breaks: breaksRes.data || [],
  };
}

export async function GET(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const ownerId = session.accountId;
    const pointsConfig = await getOrCreatePointsConfig(ownerId);
    const currencyName = pointsConfig.currency_name || 'Lycoris';
    const currentCfg = await getOrCreateJarConfig(ownerId);

    if (currentCfg?.enabled) {
      await maybeRunThrottledJarSweep(ownerId, currencyName).catch(() => {});
    }

    const payload = await buildAdminJarPayload(ownerId, currencyName);
    if (!payload) {
      return NextResponse.json({ error: 'Falha ao carregar o Jarro.' }, { status: 500 });
    }
    return NextResponse.json(payload);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar Jarro de Lycoris.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const ownerId = session.accountId;
    const pointsConfig = await getOrCreatePointsConfig(ownerId);
    const currencyName = pointsConfig.currency_name || 'Lycoris';
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    await getOrCreateJarConfig(ownerId);

    if (action === 'save_config') {
      const enabled = Boolean(body.enabled);
      const jarName = typeof body.jar_name === 'string' ? body.jar_name.trim().slice(0, 60) : '';
      const rawDays = Number(body.inactivity_days);
      const inactivityDays = Number.isFinite(rawDays)
        ? Math.min(365, Math.max(1, Math.round(rawDays)))
        : 15;
      const rawTarget = Number(body.break_target_points);
      const breakTargetPoints = Number.isFinite(rawTarget)
        ? Math.min(10_000_000, Math.max(100, Math.round(rawTarget)))
        : 5000;
      const autoBreakEnabled = body.auto_break_enabled !== false;

      const { error } = await supabaseAdmin
        .from('points_jar_config')
        .update({
          enabled,
          jar_name: jarName,
          inactivity_days: inactivityDays,
          break_target_points: breakTargetPoints,
          auto_break_enabled: autoBreakEnabled,
          updated_at: new Date().toISOString(),
        })
        .eq('owner_id', ownerId);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      void broadcastPointsUpdate(ownerId);
      const payload = await buildAdminJarPayload(ownerId, currencyName);
      return NextResponse.json({
        ok: true,
        message: 'Configurações do Jarro salvas com sucesso.',
        ...payload,
      });
    }

    if (action === 'sweep_now') {
      const { data, error } = await supabaseAdmin.rpc('sweep_expired_wallets_to_jar', {
        p_owner_id: ownerId,
        p_currency_name: currencyName,
        p_force: true,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const res = (data || {}) as any;
      const deleted = Number(res.deleted_wallets || 0);
      const added = Number(res.points_added || 0);
      const breakRes = res.auto_break_result;
      const broke = Boolean(breakRes && breakRes.ok);

      if (deleted > 0 || added > 0 || broke) {
        void broadcastPointsUpdate(ownerId);
      }
      if (broke) {
        void broadcastJarEvent(ownerId, { kind: 'break', ...breakRes });
      } else if (added > 0) {
        void broadcastJarEvent(ownerId, {
          kind: 'fill',
          points_added: added,
          current_points: Number(res.new_current_points || 0),
        });
      }

      const payload = await buildAdminJarPayload(ownerId, currencyName);
      const message =
        deleted === 0
          ? 'Nenhuma carteira sem vínculo expirada encontrada agora.'
          : broke
          ? `${deleted} carteira(s) removida(s) (+${added} ${currencyName}) e o Jarro atingiu a meta e quebrou!`
          : `${deleted} carteira(s) expirada(s) removida(s). +${added} ${currencyName} enviados ao Jarro.`;

      return NextResponse.json({
        ok: true,
        result: res,
        message,
        ...payload,
      });
    }

    if (action === 'force_break') {
      const { data, error } = await supabaseAdmin.rpc('break_points_jar', {
        p_owner_id: ownerId,
        p_trigger_mode: 'manual',
        p_currency_name: currencyName,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const res = (data || {}) as any;
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || 'Não foi possível quebrar o Jarro agora.' },
          { status: 400 }
        );
      }

      void broadcastPointsUpdate(ownerId);
      void broadcastJarEvent(ownerId, { kind: 'break', ...res });

      const payload = await buildAdminJarPayload(ownerId, currencyName);
      return NextResponse.json({
        ok: true,
        result: res,
        message: `${res.jar_name} quebrou! +${res.points_per_recipient} ${currencyName} enviados para cada uma das ${res.recipients_count} carteiras vinculadas.`,
        ...payload,
      });
    }

    if (action === 'manual_deposit') {
      const rawPoints = Number(body.points);
      const points = Number.isFinite(rawPoints) ? Math.round(rawPoints) : 0;
      if (points < 1 || points > 1_000_000) {
        return NextResponse.json(
          { error: 'Informe um valor entre 1 e 1.000.000 pontos.' },
          { status: 400 }
        );
      }
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 140) : '';

      const cfg = await getOrCreateJarConfig(ownerId);
      if (!cfg) {
        return NextResponse.json({ error: 'Configuração do Jarro indisponível.' }, { status: 500 });
      }

      const nextPoints = cfg.current_points + points;
      const nextCollected = cfg.total_collected_points + points;

      const { error: updErr } = await supabaseAdmin
        .from('points_jar_config')
        .update({
          current_points: nextPoints,
          total_collected_points: nextCollected,
          updated_at: new Date().toISOString(),
        })
        .eq('owner_id', ownerId);

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }

      await supabaseAdmin.from('points_jar_entries').insert({
        owner_id: ownerId,
        source: 'manual_deposit',
        source_nick: 'Administrador',
        points_added: points,
        note: note || 'Depósito manual do administrador',
      });

      let breakRes: any = null;
      if (cfg.auto_break_enabled && nextPoints >= cfg.break_target_points) {
        const { data: bData } = await supabaseAdmin.rpc('break_points_jar', {
          p_owner_id: ownerId,
          p_trigger_mode: 'auto',
          p_currency_name: currencyName,
        });
        breakRes = bData || null;
      }

      const broke = Boolean(breakRes && breakRes.ok);
      void broadcastPointsUpdate(ownerId);
      if (broke) {
        void broadcastJarEvent(ownerId, { kind: 'break', ...breakRes });
      } else {
        void broadcastJarEvent(ownerId, {
          kind: 'fill',
          points_added: points,
          current_points: nextPoints,
        });
      }

      const payload = await buildAdminJarPayload(ownerId, currencyName);
      return NextResponse.json({
        ok: true,
        result: { points_added: points, auto_break_result: breakRes },
        message: broke
          ? `+${points} ${currencyName} depositados e o Jarro atingiu a meta e quebrou!`
          : `+${points} ${currencyName} depositados no Jarro.`,
        ...payload,
      });
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao processar ação no Jarro.' },
      { status: 500 }
    );
  }
}
