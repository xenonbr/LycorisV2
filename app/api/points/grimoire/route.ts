import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import {
  getOrCreateGrimoireConfig,
  invalidateGrimoireConfigCache,
  isValidRelicKey,
  normalizeGrimoireConfig,
  resolveExpiredCursesForOwner,
  sanitizeRelicsSettings,
  formatGrimoireRelicCopy,
} from '@/lib/grimoire';
import { GRIMOIRE_ENCOUNTER_CATALOG, GRIMOIRE_ENCOUNTER_MAP } from '@/lib/grimoireEvents';
import { getJarConfigReadOnly } from '@/lib/pointsJar';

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

  const url = new URL(request.url);
  const eventsNick = (url.searchParams.get('events_nick') || '').trim();
  const rawLimit = Number(url.searchParams.get('events_limit') || (eventsNick ? 150 : 60));
  const eventsLimit = Math.min(150, Math.max(20, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 60));

  const eventsPromise = eventsNick
    ? Promise.all([
        supabaseAdmin
          .from('grimoire_events')
          .select('*')
          .eq('owner_id', ownerId)
          .eq('actor_nick', eventsNick)
          .or('relic_key.is.null,relic_key.neq.tcg_pack')
          .order('created_at', { ascending: false })
          .limit(eventsLimit),
        supabaseAdmin
          .from('grimoire_events')
          .select('*')
          .eq('owner_id', ownerId)
          .eq('target_nick', eventsNick)
          .or('relic_key.is.null,relic_key.neq.tcg_pack')
          .order('created_at', { ascending: false })
          .limit(eventsLimit),
        supabaseAdmin
          .from('grimoire_events')
          .select('*')
          .eq('owner_id', ownerId)
          .or('relic_key.is.null,relic_key.neq.tcg_pack')
          .order('created_at', { ascending: false })
          .limit(200),
      ])
    : Promise.all([
        supabaseAdmin
          .from('grimoire_events')
          .select('*')
          .eq('owner_id', ownerId)
          .or('relic_key.is.null,relic_key.neq.tcg_pack')
          .order('created_at', { ascending: false })
          .limit(eventsLimit),
        Promise.resolve({ data: [] as any[] }),
        Promise.resolve({ data: [] as any[] }),
      ]);

  const [
    config,
    { data: pendingCurses },
    eventsQueryResults,
    { data: maskedCurses },
    { data: supportersRows },
    { data: invRows },
    { data: ticketRows },
    { data: stateRows },
  ] = await Promise.all([
    getOrCreateGrimoireConfig(ownerId),
    supabaseAdmin
      .from('grimoire_curses')
      .select('*')
      .eq('owner_id', ownerId)
      .eq('status', 'pending')
      .order('expires_at', { ascending: true })
      .limit(50),
    eventsPromise,
    supabaseAdmin
      .from('grimoire_curses')
      .select('id, relic_key, attacker_nick, target_nick, is_anonymous, disguised_as_nick, created_at, resolved_at')
      .eq('owner_id', ownerId)
      .or('is_anonymous.eq.true,disguised_as_nick.not.is.null')
      .order('created_at', { ascending: false })
      .limit(200),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .limit(400),
    supabaseAdmin
      .from('supporter_relic_inventory')
      .select('supporter_id, relic_key, quantity')
      .eq('owner_id', ownerId)
      .gt('quantity', 0),
    supabaseAdmin
      .from('supporter_discount_tickets')
      .select('id, supporter_id, discount_percent, source, created_at')
      .eq('owner_id', ownerId)
      .is('used_at', null)
      .order('discount_percent', { ascending: false })
      .order('created_at', { ascending: true }),
    supabaseAdmin
      .from('supporter_grimoire_state')
      .select('*')
      .eq('owner_id', ownerId),
  ]);

  const maskedList = (maskedCurses || []).map((c) => ({
    id: String(c.id),
    relic_key: c.relic_key ? String(c.relic_key) : null,
    attacker_nick: String(c.attacker_nick || ''),
    target_nick: String(c.target_nick || ''),
    is_anonymous: Boolean(c.is_anonymous),
    disguised_as_nick: c.disguised_as_nick ? String(c.disguised_as_nick) : null,
    created_ms: Date.parse(String(c.created_at || '')) || 0,
    resolved_ms: c.resolved_at ? Date.parse(String(c.resolved_at)) || 0 : 0,
  }));

  const findRealActorMeta = (
    ev: any
  ): { real_actor_nick: string | null; disguised_as_nick: string | null } => {
    const isAnonActor = ev.actor_nick === 'Sombra Anônima';
    const isAnonTarget = ev.target_nick === 'Sombra Anônima';
    const evMs = Date.parse(String(ev.created_at || '')) || 0;
    const evRelic = ev.relic_key ? String(ev.relic_key) : null;
    const actorStr = String(ev.actor_nick || '');
    const targetStr = String(ev.target_nick || '');
    const visibleNick = isAnonActor ? targetStr : actorStr;

    let bestMatch: { nick: string; disguised: string | null; delta: number } | null = null;
    for (const c of maskedList) {
      if (evRelic && c.relic_key && c.relic_key !== evRelic) continue;

      let matches = false;
      if (c.disguised_as_nick) {
        matches =
          (actorStr === c.disguised_as_nick && (!targetStr || targetStr === c.target_nick)) ||
          (actorStr === c.target_nick && targetStr === c.attacker_nick) ||
          (targetStr === c.disguised_as_nick && actorStr === c.target_nick);
      } else if (isAnonActor || isAnonTarget) {
        matches =
          !visibleNick || c.target_nick === visibleNick || c.attacker_nick === visibleNick;
      }
      if (!matches) continue;

      const delta = Math.min(
        Math.abs(evMs - c.created_ms),
        c.resolved_ms ? Math.abs(evMs - c.resolved_ms) : Number.POSITIVE_INFINITY
      );
      if (delta <= 15_000 && (!bestMatch || delta < bestMatch.delta)) {
        bestMatch = {
          nick: c.attacker_nick,
          disguised: c.disguised_as_nick,
          delta,
        };
      }
    }
    if (!bestMatch) {
      return { real_actor_nick: null, disguised_as_nick: null };
    }
    return {
      real_actor_nick: bestMatch.nick,
      disguised_as_nick: bestMatch.disguised,
    };
  };

  const eventMap = new Map<string, any>();
  for (const res of eventsQueryResults) {
    for (const ev of res.data || []) {
      if (!ev || !ev.id) continue;
      if (!eventMap.has(ev.id)) {
        const meta = findRealActorMeta(ev);
        eventMap.set(ev.id, {
          ...ev,
          real_actor_nick: meta.real_actor_nick,
          disguised_as_nick: meta.disguised_as_nick,
          is_secret: ev.event_type === 'lens_recon',
        });
      }
    }
  }

  let recentEvents = Array.from(eventMap.values());
  if (eventsNick) {
    recentEvents = recentEvents.filter(
      (ev) =>
        ev.actor_nick === eventsNick ||
        ev.target_nick === eventsNick ||
        ev.real_actor_nick === eventsNick ||
        ev.disguised_as_nick === eventsNick
    );
  }
  recentEvents.sort(
    (a, b) => (Date.parse(String(b.created_at || '')) || 0) - (Date.parse(String(a.created_at || '')) || 0)
  );
  recentEvents = recentEvents.slice(0, eventsLimit);

  const invBySupporter = new Map<string, Record<string, number>>();
  for (const r of invRows || []) {
    const qty = Number(r.quantity || 0);
    if (qty <= 0) continue;
    const bag = invBySupporter.get(r.supporter_id) || {};
    bag[r.relic_key] = qty;
    invBySupporter.set(r.supporter_id, bag);
  }

  const ticketsBySupporter = new Map<
    string,
    { id: string; discount_percent: number; source: string; created_at: string }[]
  >();
  for (const t of ticketRows || []) {
    const arr = ticketsBySupporter.get(t.supporter_id) || [];
    arr.push({
      id: t.id,
      discount_percent: Number(t.discount_percent || 25),
      source: String(t.source || 'checkin_drop'),
      created_at: t.created_at,
    });
    ticketsBySupporter.set(t.supporter_id, arr);
  }

  const nowMs = Date.now();
  const nowBrt = new Date(nowMs - 3 * 60 * 60 * 1000);
  const todayBrt = `${nowBrt.getUTCFullYear()}-${String(nowBrt.getUTCMonth() + 1).padStart(2, '0')}-${String(nowBrt.getUTCDate()).padStart(2, '0')}`;
  const startBrtUtcMs = Date.UTC(
    nowBrt.getUTCFullYear(),
    nowBrt.getUTCMonth(),
    nowBrt.getUTCDate(),
    3,
    0,
    0
  );
  const stateBySupporter = new Map<
    string,
    {
      barrier_until: string | null;
      mirror_armed: boolean;
      mirror_until: string | null;
      cloak_until: string | null;
      elixir_2x_active: boolean;
      fog_active: boolean;
      blood_seal_active: boolean;
      pix_boost_until: string | null;
      pix_boost_multiplier: number;
      shadow_veil_armed: boolean;
      disguised_as_nick: string | null;
      active_discount_percent: number;
    }
  >();
  const actionsBySupporter = new Map<string, number>();
  for (const s of stateRows || []) {
    const mirrorValid = Boolean(
      s.mirror_armed && (!s.mirror_until || Date.parse(s.mirror_until) > nowMs)
    );
    const pixValid = Boolean(s.pix_boost_until && Date.parse(s.pix_boost_until) > nowMs);
    const barrierValid = Boolean(s.barrier_until && Date.parse(s.barrier_until) > nowMs);
    const cloakValid = Boolean(s.cloak_until && Date.parse(s.cloak_until) > nowMs);
    stateBySupporter.set(s.supporter_id, {
      barrier_until: barrierValid ? s.barrier_until : null,
      mirror_armed: mirrorValid,
      mirror_until: mirrorValid ? s.mirror_until || null : null,
      cloak_until: cloakValid ? s.cloak_until : null,
      elixir_2x_active: Boolean(s.elixir_2x_active),
      fog_active: Boolean(s.fog_active),
      blood_seal_active: Boolean(s.blood_seal_active),
      pix_boost_until: pixValid ? s.pix_boost_until : null,
      pix_boost_multiplier: pixValid ? Number(s.pix_boost_multiplier || 1) : 1,
      shadow_veil_armed: Boolean(s.shadow_veil_armed),
      disguised_as_nick: s.disguised_as_nick ? String(s.disguised_as_nick) : null,
      active_discount_percent: Number(s.active_discount_percent || 0),
    });
    if (s.daily_actions_date === todayBrt) {
      actionsBySupporter.set(s.supporter_id, Math.max(0, Number(s.daily_actions_used || 0)));
    } else if (s.last_nullifier_at && Date.parse(s.last_nullifier_at) >= startBrtUtcMs) {
      actionsBySupporter.set(s.supporter_id, 1);
    }
  }

  const backpacks = (supportersRows || []).map((sp) => {
    const inventory = invBySupporter.get(sp.id) || {};
    const discountTickets = ticketsBySupporter.get(sp.id) || [];
    const totalItems =
      Object.values(inventory).reduce((sum, n) => sum + Number(n || 0), 0) +
      discountTickets.length;
    return {
      supporter_id: sp.id,
      display_nick: sp.display_nick,
      balance: Number(sp.balance || 0),
      inventory,
      discountTickets,
      state: stateBySupporter.get(sp.id) || null,
      actionsUsedToday: actionsBySupporter.get(sp.id) || 0,
      totalItems,
    };
  });

  return NextResponse.json(
    {
      config,
      pendingCurses: pendingCurses || [],
      recentEvents,
      backpacks,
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
      checkin_drop_points_enabled:
        typeof body.checkin_drop_points_enabled === 'boolean'
          ? body.checkin_drop_points_enabled
          : current.checkin_drop_points_enabled,
      checkin_drop_points_chance_percent:
        body.checkin_drop_points_chance_percent !== undefined
          ? Number(body.checkin_drop_points_chance_percent)
          : current.checkin_drop_points_chance_percent,
      checkin_drop_points_min:
        body.checkin_drop_points_min !== undefined
          ? Number(body.checkin_drop_points_min)
          : current.checkin_drop_points_min,
      checkin_drop_points_max:
        body.checkin_drop_points_max !== undefined
          ? Number(body.checkin_drop_points_max)
          : current.checkin_drop_points_max,
      pix_blessing_duration_minutes:
        body.pix_blessing_duration_minutes !== undefined
          ? Number(body.pix_blessing_duration_minutes)
          : current.pix_blessing_duration_minutes,
      pix_blessing_cooldown_hours:
        body.pix_blessing_cooldown_hours !== undefined
          ? Number(body.pix_blessing_cooldown_hours)
          : current.pix_blessing_cooldown_hours,
      blood_nullifier_cooldown_hours:
        body.blood_nullifier_cooldown_hours !== undefined
          ? Number(body.blood_nullifier_cooldown_hours)
          : current.blood_nullifier_cooldown_hours,
      crimson_cloak_cooldown_hours:
        body.crimson_cloak_cooldown_hours !== undefined
          ? Number(body.crimson_cloak_cooldown_hours)
          : current.crimson_cloak_cooldown_hours,
      crimson_jester_cooldown_hours:
        body.crimson_jester_cooldown_hours !== undefined
          ? Number(body.crimson_jester_cooldown_hours)
          : current.crimson_jester_cooldown_hours,
      crimson_jester_drop_chance_percent:
        body.crimson_jester_drop_chance_percent !== undefined
          ? Number(body.crimson_jester_drop_chance_percent)
          : current.crimson_jester_drop_chance_percent,
      total_reset_cooldown_hours:
        body.total_reset_cooldown_hours !== undefined
          ? Number(body.total_reset_cooldown_hours)
          : current.total_reset_cooldown_hours,
      crimson_moonlight_cooldown_hours:
        body.crimson_moonlight_cooldown_hours !== undefined
          ? Number(body.crimson_moonlight_cooldown_hours)
          : current.crimson_moonlight_cooldown_hours,
      crimson_metamorphosis_cooldown_hours:
        body.crimson_metamorphosis_cooldown_hours !== undefined
          ? Number(body.crimson_metamorphosis_cooldown_hours)
          : current.crimson_metamorphosis_cooldown_hours,
      random_events_enabled:
        typeof body.random_events_enabled === 'boolean'
          ? body.random_events_enabled
          : current.random_events_enabled,
      random_events_chance_percent:
        body.random_events_chance_percent !== undefined
          ? Number(body.random_events_chance_percent)
          : current.random_events_chance_percent,
      random_events_daily_limit:
        body.random_events_daily_limit !== undefined
          ? Number(body.random_events_daily_limit)
          : current.random_events_daily_limit,
      random_events_cooldown_hours:
        body.random_events_cooldown_hours !== undefined
          ? Number(body.random_events_cooldown_hours)
          : current.random_events_cooldown_hours,
      random_events_points_multiplier:
        body.random_events_points_multiplier !== undefined
          ? Number(body.random_events_points_multiplier)
          : current.random_events_points_multiplier,
      random_events_disabled_keys: Array.isArray(body.random_events_disabled_keys)
        ? body.random_events_disabled_keys
        : current.random_events_disabled_keys,
      random_events_overrides:
        body.random_events_overrides !== undefined &&
        typeof body.random_events_overrides === 'object' &&
        !Array.isArray(body.random_events_overrides)
          ? body.random_events_overrides
          : current.random_events_overrides,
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
          checkin_drop_points_enabled: nextCfg.checkin_drop_points_enabled,
          checkin_drop_points_chance_percent: nextCfg.checkin_drop_points_chance_percent,
          checkin_drop_points_min: nextCfg.checkin_drop_points_min,
          checkin_drop_points_max: nextCfg.checkin_drop_points_max,
          pix_blessing_duration_minutes: nextCfg.pix_blessing_duration_minutes,
          pix_blessing_cooldown_hours: nextCfg.pix_blessing_cooldown_hours,
          blood_nullifier_cooldown_hours: nextCfg.blood_nullifier_cooldown_hours,
          crimson_cloak_cooldown_hours: nextCfg.crimson_cloak_cooldown_hours,
          crimson_jester_cooldown_hours: nextCfg.crimson_jester_cooldown_hours,
          crimson_jester_drop_chance_percent: nextCfg.crimson_jester_drop_chance_percent,
          total_reset_cooldown_hours: nextCfg.total_reset_cooldown_hours,
          crimson_moonlight_cooldown_hours: nextCfg.crimson_moonlight_cooldown_hours,
          crimson_metamorphosis_cooldown_hours: nextCfg.crimson_metamorphosis_cooldown_hours,
          random_events_enabled: nextCfg.random_events_enabled,
          random_events_chance_percent: nextCfg.random_events_chance_percent,
          random_events_daily_limit: nextCfg.random_events_daily_limit,
          random_events_cooldown_hours: nextCfg.random_events_cooldown_hours,
          random_events_points_multiplier: nextCfg.random_events_points_multiplier,
          random_events_disabled_keys: nextCfg.random_events_disabled_keys,
          random_events_overrides: nextCfg.random_events_overrides,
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

    invalidateGrimoireConfigCache(ownerId);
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

        await supabaseAdmin.from('supporter_admin_notifications').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          kind: 'ticket_gift',
          title: 'Presente do Streamer!',
          message: 'Cupom Selo do Mercador entregue direto na sua mochila do Grimório.',
          points_delta: 0,
          relic_key: 'merchant_seal',
          quantity: qty,
          discount_percent: discountPercent,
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

      await supabaseAdmin.from('supporter_admin_notifications').insert({
        owner_id: ownerId,
        supporter_id: supporterId,
        kind: 'relic_gift',
        title: 'Presente do Streamer!',
        message: `${qty}x ${relicLabel} entregue na sua mochila do Grimório.`,
        points_delta: 0,
        relic_key: relicKey,
        quantity: qty,
      });

      return NextResponse.json({ ok: true, quantity: nextQty });
    }

    if (action === 'set_relic_qty') {
      const supporterId = String(body.supporter_id || '').trim();
      const relicKey = String(body.relic_key || '').trim();
      const rawQty = Math.trunc(Number(body.quantity ?? 0));
      const qty = Number.isFinite(rawQty) ? Math.max(0, Math.min(999, rawQty)) : 0;

      if (!supporterId || !isValidRelicKey(relicKey) || relicKey === 'merchant_seal') {
        return NextResponse.json({ error: 'Apoiador ou relíquia inválida.' }, { status: 400 });
      }

      const { data: supporter } = await supabaseAdmin
        .from('supporter_points')
        .select('id')
        .eq('id', supporterId)
        .eq('owner_id', ownerId)
        .maybeSingle();

      if (!supporter) {
        return NextResponse.json({ error: 'Apoiador não encontrado nesta loja.' }, { status: 404 });
      }

      if (qty <= 0) {
        const { error: delErr } = await supabaseAdmin
          .from('supporter_relic_inventory')
          .delete()
          .eq('owner_id', ownerId)
          .eq('supporter_id', supporterId)
          .eq('relic_key', relicKey);
        if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
      } else {
        const { error: upErr } = await supabaseAdmin.from('supporter_relic_inventory').upsert(
          {
            owner_id: ownerId,
            supporter_id: supporterId,
            relic_key: relicKey,
            quantity: qty,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'owner_id,supporter_id,relic_key' }
        );
        if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true, quantity: qty });
    }

    if (action === 'delete_discount_ticket') {
      const ticketId = String(body.ticket_id || '').trim();
      if (!ticketId) {
        return NextResponse.json({ error: 'Cupom inválido.' }, { status: 400 });
      }

      const { error: delErr } = await supabaseAdmin
        .from('supporter_discount_tickets')
        .delete()
        .eq('id', ticketId)
        .eq('owner_id', ownerId)
        .is('used_at', null);

      if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (action === 'force_encounter') {
      const supporterId = String(body.supporter_id || '').trim();
      const requestedEventKey = String(body.event_key || 'random').trim();

      if (!supporterId) {
        return NextResponse.json({ error: 'Selecione um apoiador.' }, { status: 400 });
      }

      const { data: wallet } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('id', supporterId)
        .eq('owner_id', ownerId)
        .maybeSingle();

      if (!wallet) {
        return NextResponse.json({ error: 'Apoiador não encontrado nesta loja.' }, { status: 404 });
      }

      const jarCfg = await getJarConfigReadOnly(ownerId).catch(() => null);
      const jarEnabled = Boolean(jarCfg?.enabled);

      const requestedDef =
        requestedEventKey && requestedEventKey !== 'random'
          ? GRIMOIRE_ENCOUNTER_MAP[requestedEventKey]
          : null;

      if (
        requestedDef &&
        (requestedDef.contextTag === 'jar_active' || requestedDef.contextTag === 'jar_high') &&
        !jarEnabled
      ) {
        return NextResponse.json(
          {
            error:
              'Ative o Jarro em Sistema de Pontos → Jarro antes de enviar um chamado temático do Jarro.',
          },
          { status: 400 }
        );
      }

      const randomPool = jarEnabled
        ? GRIMOIRE_ENCOUNTER_CATALOG
        : GRIMOIRE_ENCOUNTER_CATALOG.filter(
            (e) => e.contextTag !== 'jar_active' && e.contextTag !== 'jar_high'
          );

      const chosenDef =
        requestedDef ||
        randomPool[Math.floor(Math.random() * Math.max(1, randomPool.length))] ||
        GRIMOIRE_ENCOUNTER_CATALOG[0];

      // Expira qualquer chamado pendente anterior deste apoiador para o novo entrar imediatamente
      await supabaseAdmin
        .from('grimoire_encounters')
        .update({ status: 'expired' })
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('status', 'pending');

      const [{ data: streakRow }, { data: recentCurse }, { data: invRows }] = await Promise.all([
        supabaseAdmin
          .from('supporter_daily_checkins')
          .select('streak_day')
          .eq('owner_id', ownerId)
          .eq('supporter_id', supporterId)
          .order('checkin_date', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from('grimoire_curses')
          .select('attacker_nick, is_anonymous, created_at')
          .eq('owner_id', ownerId)
          .eq('target_supporter_id', supporterId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from('supporter_relic_inventory')
          .select('quantity')
          .eq('owner_id', ownerId)
          .eq('supporter_id', supporterId)
          .gt('quantity', 0)
          .limit(1),
      ]);

      const contextData = {
        streak: Number(streakRow?.streak_day || 0),
        lastAttacker: recentCurse
          ? recentCurse.is_anonymous
            ? 'Sombra Anônima'
            : recentCurse.attacker_nick
          : 'um rival das sombras',
        hasBagItems: (invRows || []).length > 0,
        forcedByAdmin: true,
      };

      const { error: insErr } = await supabaseAdmin.from('grimoire_encounters').insert({
        owner_id: ownerId,
        supporter_id: supporterId,
        supporter_nick: wallet.display_nick,
        event_key: chosenDef.key,
        entity_key: chosenDef.entityKey,
        context_data: contextData,
        status: 'pending',
        expires_at: new Date(Date.now() + 6 * 3600_000).toISOString(),
      });

      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        event_title: chosenDef.title,
        entity_name: chosenDef.entityName,
        supporter_nick: wallet.display_nick,
        message: `Chamado "${chosenDef.title}" enviado para ${wallet.display_nick}! Aparecerá assim que abrir ou recarregar a loja.`,
      });
    }

    if (action === 'reset_daily_actions') {
      const supporterId = String(body?.supporter_id || '').trim();
      if (!supporterId) {
        return NextResponse.json({ error: 'Apoiador inválido.' }, { status: 400 });
      }
      const { data: wallet } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('owner_id', ownerId)
        .eq('id', supporterId)
        .maybeSingle();
      if (!wallet) {
        return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
      }
      const nowMs = Date.now();
      const nowBrt = new Date(nowMs - 3 * 60 * 60 * 1000);
      const todayBrt = `${nowBrt.getUTCFullYear()}-${String(nowBrt.getUTCMonth() + 1).padStart(2, '0')}-${String(nowBrt.getUTCDate()).padStart(2, '0')}`;
      const { error: resetErr } = await supabaseAdmin
        .from('supporter_grimoire_state')
        .upsert(
          {
            owner_id: ownerId,
            supporter_id: supporterId,
            daily_actions_date: todayBrt,
            daily_actions_used: 0,
            updated_at: new Date(nowMs).toISOString(),
          },
          { onConflict: 'owner_id,supporter_id' }
        );
      if (resetErr) {
        return NextResponse.json({ error: resetErr.message }, { status: 500 });
      }
      return NextResponse.json({
        ok: true,
        message: `Ações diárias de ${wallet.display_nick} zeradas para hoje!`,
      });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro ao executar ação no Grimório.' }, { status: 500 });
  }
}
