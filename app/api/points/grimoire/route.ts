import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import {
  getOrCreateGrimoireConfig,
  isValidRelicKey,
  normalizeGrimoireConfig,
  resolveExpiredCursesForOwner,
  sanitizeRelicsSettings,
  formatGrimoireRelicCopy,
} from '@/lib/grimoire';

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
  await resolveExpiredCursesForOwner(ownerId);

  const [config, { data: pendingCurses }, { data: recentEvents }] = await Promise.all([
    getOrCreateGrimoireConfig(ownerId),
    supabaseAdmin
      .from('grimoire_curses')
      .select('*')
      .eq('owner_id', ownerId)
      .eq('status', 'pending')
      .order('expires_at', { ascending: true })
      .limit(50),
    supabaseAdmin
      .from('grimoire_events')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(40),
  ]);

  return NextResponse.json(
    {
      config,
      pendingCurses: pendingCurses || [],
      recentEvents: recentEvents || [],
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const ownerId = session.accountId || 'master';
    const body = await request.json().catch(() => ({}));
    const current = await getOrCreateGrimoireConfig(ownerId);

    const nextCfg = normalizeGrimoireConfig(ownerId, {
      is_enabled:
        typeof body.is_enabled === 'boolean' ? body.is_enabled : current.is_enabled,
      defense_window_hours:
        body.defense_window_hours !== undefined
          ? Number(body.defense_window_hours)
          : current.defense_window_hours,
      daily_attack_limit:
        body.daily_attack_limit !== undefined
          ? Number(body.daily_attack_limit)
          : current.daily_attack_limit,
      target_cooldown_hours:
        body.target_cooldown_hours !== undefined
          ? Number(body.target_cooldown_hours)
          : current.target_cooldown_hours,
      checkin_drop_enabled:
        typeof body.checkin_drop_enabled === 'boolean'
          ? body.checkin_drop_enabled
          : current.checkin_drop_enabled,
      checkin_drop_mode:
        body.checkin_drop_mode === 'every_n_days' || body.checkin_drop_mode === 'streak_bonus'
          ? body.checkin_drop_mode
          : current.checkin_drop_mode,
      checkin_drop_every_days:
        body.checkin_drop_every_days !== undefined
          ? Number(body.checkin_drop_every_days)
          : current.checkin_drop_every_days,
      pix_blessing_duration_minutes:
        body.pix_blessing_duration_minutes !== undefined
          ? Number(body.pix_blessing_duration_minutes)
          : current.pix_blessing_duration_minutes,
      pix_blessing_cooldown_hours:
        body.pix_blessing_cooldown_hours !== undefined
          ? Number(body.pix_blessing_cooldown_hours)
          : current.pix_blessing_cooldown_hours,
      relics_settings:
        body.relics_settings !== undefined
          ? sanitizeRelicsSettings(body.relics_settings)
          : current.relics_settings,
    });

    const { data, error } = await supabaseAdmin
      .from('grimoire_configs')
      .upsert(
        {
          owner_id: ownerId,
          is_enabled: nextCfg.is_enabled,
          defense_window_hours: nextCfg.defense_window_hours,
          daily_attack_limit: nextCfg.daily_attack_limit,
          target_cooldown_hours: nextCfg.target_cooldown_hours,
          checkin_drop_enabled: nextCfg.checkin_drop_enabled,
          checkin_drop_mode: nextCfg.checkin_drop_mode,
          checkin_drop_every_days: nextCfg.checkin_drop_every_days,
          pix_blessing_duration_minutes: nextCfg.pix_blessing_duration_minutes,
          pix_blessing_cooldown_hours: nextCfg.pix_blessing_cooldown_hours,
          relics_settings: nextCfg.relics_settings,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'owner_id' }
      )
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      { config: normalizeGrimoireConfig(ownerId, data) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Erro ao salvar configurações do Grimório.' },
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
    const ownerId = session.accountId || 'master';
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || '').trim();

    if (action === 'grant_relic') {
      const supporterId = String(body.supporter_id || '').trim();
      const relicKey = String(body.relic_key || '').trim();
      const qty = Math.min(50, Math.max(1, Math.round(Number(body.quantity || 1))));

      if (!supporterId || !isValidRelicKey(relicKey)) {
        return NextResponse.json({ error: 'Apoiador ou relíquia inválida.' }, { status: 400 });
      }

      const { data: supporter } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('id', supporterId)
        .eq('owner_id', ownerId)
        .maybeSingle();

      if (!supporter) {
        return NextResponse.json({ error: 'Apoiador não encontrado nesta loja.' }, { status: 404 });
      }

      const config = await getOrCreateGrimoireConfig(ownerId);

      // Selo do Mercador: cria ticket(s) individuais com a % de desconto escolhida pelo ADM
      if (relicKey === 'merchant_seal') {
        const defaultPct = Number(config.relics_settings.merchant_seal?.power || 25);
        const rawPct =
          body.discount_percent !== undefined ? Number(body.discount_percent) : defaultPct;
        const discountPercent = Math.min(
          95,
          Math.max(1, Math.round(Number.isFinite(rawPct) ? rawPct : defaultPct))
        );

        const rows = Array.from({ length: qty }, () => ({
          owner_id: ownerId,
          supporter_id: supporterId,
          discount_percent: discountPercent,
          source: 'admin_gift',
        }));

        const { error: tktErr } = await supabaseAdmin
          .from('supporter_discount_tickets')
          .insert(rows);

        if (tktErr) return NextResponse.json({ error: tktErr.message }, { status: 500 });

        await supabaseAdmin.from('grimoire_events').insert({
          owner_id: ownerId,
          event_type: 'drop',
          relic_key: 'merchant_seal',
          actor_nick: supporter.display_nick,
          target_nick: null,
          headline: `${supporter.display_nick} recebeu ${qty}x Selo do Mercador (-${discountPercent}% OFF)!`,
          detail: 'Cupom de desconto entregue pelo streamer diretamente na mochila do Grimório.',
          accent_color: '#EAB308',
        });

        return NextResponse.json({ ok: true, quantity: qty, discount_percent: discountPercent });
      }

      const { data: existing } = await supabaseAdmin
        .from('supporter_relic_inventory')
        .select('quantity')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('relic_key', relicKey)
        .maybeSingle();

      const nextQty = Number(existing?.quantity || 0) + qty;
      const { error: upErr } = await supabaseAdmin.from('supporter_relic_inventory').upsert(
        {
          owner_id: ownerId,
          supporter_id: supporterId,
          relic_key: relicKey,
          quantity: nextQty,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'owner_id,supporter_id,relic_key' }
      );

      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

      const relicLabel = formatGrimoireRelicCopy(
        relicKey,
        config.relics_settings[relicKey]?.power,
        undefined,
        {
          pixDurationMinutes: config.pix_blessing_duration_minutes,
          pixCooldownHours: config.pix_blessing_cooldown_hours,
        }
      ).name;
      await supabaseAdmin.from('grimoire_events').insert({
        owner_id: ownerId,
        event_type: 'drop',
        relic_key: relicKey,
        actor_nick: supporter.display_nick,
        target_nick: null,
        headline: `${supporter.display_nick} recebeu ${qty}x ${relicLabel}!`,
        detail: 'Presente entregue pelo streamer diretamente na mochila do Grimório.',
        accent_color: '#DAAF37',
      });

      return NextResponse.json({ ok: true, quantity: nextQty });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro ao executar ação no Grimório.' }, { status: 500 });
  }
}
