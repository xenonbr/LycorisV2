import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import {
  applyMerchantDiscount,
  getOrCreateGrimoireConfig,
  GRIMOIRE_RELIC_MAP,
  formatGrimoireRelicCopy,
  isValidRelicKey,
  resolveExpiredCursesForOwner,
  stripEmojis,
  type GrimoireRelicKey,
} from '@/lib/grimoire';

export const dynamic = 'force-dynamic';

function getBrazilDayWindow(nowMs = Date.now()): { todayBrt: string; startBrtUtc: string } {
  const nowBrt = new Date(nowMs - 3 * 60 * 60 * 1000);
  const y = nowBrt.getUTCFullYear();
  const m = nowBrt.getUTCMonth();
  const d = nowBrt.getUTCDate();
  return {
    todayBrt: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    startBrtUtc: new Date(Date.UTC(y, m, d, 3, 0, 0)).toISOString(),
  };
}

async function getUnifiedActionsUsedToday(
  ownerId: string,
  supporterId: string,
  stateRow: {
    daily_actions_date?: string | null;
    daily_actions_used?: number | null;
    last_nullifier_at?: string | null;
  } | null,
  todayBrt: string,
  startBrtUtc: string
): Promise<number> {
  if (stateRow?.daily_actions_date === todayBrt) {
    return Math.max(0, Number(stateRow.daily_actions_used || 0));
  }
  if (!supabaseAdmin) return 0;
  const { count } = await supabaseAdmin
    .from('grimoire_curses')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', ownerId)
    .eq('attacker_supporter_id', supporterId)
    .eq('is_reflected', false)
    .gte('created_at', startBrtUtc);

  const nullifierToday =
    stateRow?.last_nullifier_at && Date.parse(stateRow.last_nullifier_at) >= Date.parse(startBrtUtc)
      ? 1
      : 0;
  return Number(count || 0) + nullifierToday;
}

async function recordUnifiedDailyAction(
  ownerId: string,
  supporterId: string,
  todayBrt: string,
  nextCount: number
): Promise<void> {
  if (!supabaseAdmin) return;
  await supabaseAdmin
    .from('supporter_grimoire_state')
    .upsert(
      {
        owner_id: ownerId,
        supporter_id: supporterId,
        daily_actions_date: todayBrt,
        daily_actions_used: Math.max(0, Math.round(nextCount)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'owner_id,supporter_id' }
    );
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const url = new URL(request.url);
    const shopKey = String(url.searchParams.get('shop_key') || '').trim();
    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json(
        { error: 'Loja não encontrada.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ownerId = shop.owner_id;
    await resolveExpiredCursesForOwner(ownerId);

    const nowIso = new Date().toISOString();
    const [config, { data: events }, { data: allPendingCurses }, account] = await Promise.all([
      getOrCreateGrimoireConfig(ownerId),
      supabaseAdmin
        .from('grimoire_events')
        .select('*')
        .eq('owner_id', ownerId)
        .not('event_type', 'in', '("test","lens_recon")')
        .or('relic_key.is.null,relic_key.neq.tcg_pack')
        .order('created_at', { ascending: false })
        .limit(20),
      supabaseAdmin
        .from('grimoire_curses')
        .select(
          'id, relic_key, attacker_nick, target_supporter_id, target_nick, power_value, is_anonymous, disguised_as_supporter_id, disguised_as_nick, expires_at, created_at'
        )
        .eq('owner_id', ownerId)
        .eq('status', 'pending')
        .gt('expires_at', nowIso)
        .order('expires_at', { ascending: true })
        .limit(40),
      resolveAuthenticatedSupporter(request, ownerId),
    ]);

    if (!config.is_enabled) {
      return NextResponse.json(
        {
          enabled: false,
          owner_id: ownerId,
          config,
          events: [],
          myEvents: [],
          myWalletNick: null,
          inventory: {},
          discountTickets: [],
          state: null,
          incomingCurses: [],
          outgoingCurses: [],
          activeCursesBoard: [],
          recentResolvedAgainstMe: [],
          targets: [],
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Mural ao vivo "Sob Ataque Agora" (mascara atacante quando Metamorfose ou Sombra Anônima)
    const activeCursesBoard = (allPendingCurses || []).map((c) => ({
      id: c.id,
      relic_key: c.relic_key,
      attacker_nick: c.disguised_as_nick || (c.is_anonymous ? 'Sombra Anônima' : c.attacker_nick),
      target_supporter_id: c.target_supporter_id,
      target_nick: c.target_nick,
      power_value: Number(c.power_value || 0),
      is_anonymous: Boolean(c.is_anonymous),
      expires_at: c.expires_at,
      created_at: c.created_at,
    }));

    // Lista de potenciais alvos (exclui quem está sob o Manto da Invisibilidade Carmesim)
    const [{ data: rawTargets }, { data: cloakedRows }] = await Promise.all([
      supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, balance')
        .eq('owner_id', ownerId)
        .order('balance', { ascending: false })
        .limit(150),
      supabaseAdmin
        .from('supporter_grimoire_state')
        .select('supporter_id')
        .eq('owner_id', ownerId)
        .gt('cloak_until', nowIso),
    ]);

    const cloakedSet = new Set((cloakedRows || []).map((r) => String(r.supporter_id)));
    const targets = (rawTargets || [])
      .filter((t) => !cloakedSet.has(String(t.id)))
      .map((t) => ({
        id: t.id,
        display_nick: t.display_nick,
        balance: Number(t.balance || 0),
      }));

    let inventory: Record<string, number> = {};
    let discountTickets: { id: string; discount_percent: number; source: string; created_at: string }[] =
      [];
    let state: Record<string, unknown> | null = null;
    let incomingCurses: Record<string, unknown>[] = [];
    let outgoingCurses: unknown[] = [];
    let recentResolvedAgainstMe: Record<string, unknown>[] = [];
    let myEvents: Record<string, unknown>[] = [];
    let myWalletNick: string | null = null;
    let attacksUsedToday = 0;

    if (account && account.link_status === 'linked' && account.supporter_id) {
      const sid = account.supporter_id;
      const [
        { data: walletRow },
        { data: invRows },
        { data: ticketRows },
        { data: stateRow },
        { data: incoming },
        { data: outgoing },
        { data: recentHit },
      ] = await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .select('display_nick')
          .eq('owner_id', ownerId)
          .eq('id', sid)
          .maybeSingle(),
        supabaseAdmin
          .from('supporter_relic_inventory')
          .select('relic_key, quantity')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid),
        supabaseAdmin
          .from('supporter_discount_tickets')
          .select('id, discount_percent, source, created_at')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .is('used_at', null)
          .order('discount_percent', { ascending: false })
          .order('created_at', { ascending: true }),
        supabaseAdmin
          .from('supporter_grimoire_state')
          .select('*')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .maybeSingle(),
        supabaseAdmin
          .from('grimoire_curses')
          .select('*')
          .eq('owner_id', ownerId)
          .eq('target_supporter_id', sid)
          .eq('status', 'pending')
          .order('expires_at', { ascending: true }),
        supabaseAdmin
          .from('grimoire_curses')
          .select('*')
          .eq('owner_id', ownerId)
          .eq('attacker_supporter_id', sid)
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
          .limit(10),
        supabaseAdmin
          .from('grimoire_curses')
          .select('*')
          .eq('owner_id', ownerId)
          .eq('target_supporter_id', sid)
          .in('status', ['applied', 'reflected'])
          .gte('created_at', new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString())
          .order('resolved_at', { ascending: false })
          .limit(5),
      ]);

      myWalletNick = walletRow?.display_nick || null;

      if (myWalletNick) {
        const [{ data: asActor }, { data: asTarget }] = await Promise.all([
          supabaseAdmin
            .from('grimoire_events')
            .select('*')
            .eq('owner_id', ownerId)
            .neq('event_type', 'test')
            .or('relic_key.is.null,relic_key.neq.tcg_pack')
            .eq('actor_nick', myWalletNick)
            .order('created_at', { ascending: false })
            .limit(30),
          supabaseAdmin
            .from('grimoire_events')
            .select('*')
            .eq('owner_id', ownerId)
            .not('event_type', 'in', '("test","lens_recon")')
            .or('relic_key.is.null,relic_key.neq.tcg_pack')
            .eq('target_nick', myWalletNick)
            .order('created_at', { ascending: false })
            .limit(30),
        ]);

        const mergedMap = new Map<string, Record<string, unknown>>();
        for (const ev of [...(asActor || []), ...(asTarget || [])]) {
          if (ev?.id) mergedMap.set(String(ev.id), ev as Record<string, unknown>);
        }
        myEvents = Array.from(mergedMap.values())
          .sort(
            (a, b) =>
              Date.parse(String(b.created_at || 0)) - Date.parse(String(a.created_at || 0))
          )
          .slice(0, 35);
      }

      inventory = {};
      for (const r of invRows || []) {
        const q = Number(r.quantity || 0);
        if (q > 0) inventory[r.relic_key] = q;
      }

      discountTickets = (ticketRows || []).map((t) => ({
        id: t.id,
        discount_percent: Number(t.discount_percent || 25),
        source: String(t.source || 'checkin_drop'),
        created_at: t.created_at,
      }));

      const nowMs = Date.now();
      const mirrorStillValid = Boolean(
        stateRow?.mirror_armed &&
          (!stateRow.mirror_until || Date.parse(stateRow.mirror_until) > nowMs)
      );
      const pixBoostStillValid = Boolean(
        stateRow?.pix_boost_until && Date.parse(stateRow.pix_boost_until) > nowMs
      );
      const cloakStillValid = Boolean(
        stateRow?.cloak_until && Date.parse(stateRow.cloak_until) > nowMs
      );

      state = stateRow
        ? {
            barrier_until: stateRow.barrier_until || null,
            mirror_armed: mirrorStillValid,
            mirror_until: mirrorStillValid ? stateRow.mirror_until || null : null,
            cloak_until: cloakStillValid ? stateRow.cloak_until : null,
            last_cloak_at: stateRow.last_cloak_at || null,
            last_nullifier_at: stateRow.last_nullifier_at || null,
            last_jester_at: stateRow.last_jester_at || null,
            last_total_reset_at: stateRow.last_total_reset_at || null,
            last_moonlight_at: stateRow.last_moonlight_at || null,
            elixir_2x_active: Boolean(stateRow.elixir_2x_active),
            fog_active: Boolean(stateRow.fog_active),
            blood_seal_active: Boolean(stateRow.blood_seal_active),
            blood_seal_curse_id: stateRow.blood_seal_curse_id || null,
            blood_seal_toll: Number(stateRow.blood_seal_toll || 0),
            blood_seal_attacker_nick: stateRow.blood_seal_attacker_nick || null,
            last_eclipse_at: stateRow.last_eclipse_at || null,
            pix_boost_until: pixBoostStillValid ? stateRow.pix_boost_until : null,
            pix_boost_multiplier: pixBoostStillValid ? Number(stateRow.pix_boost_multiplier || 1) : 1,
            last_pix_blessing_at: stateRow.last_pix_blessing_at || null,
            shadow_veil_armed: Boolean(stateRow.shadow_veil_armed),
            disguised_as_supporter_id: stateRow.disguised_as_supporter_id || null,
            disguised_as_nick: stateRow.disguised_as_nick || null,
            last_metamorphosis_at: stateRow.last_metamorphosis_at || null,
            active_discount_percent: Number(stateRow.active_discount_percent || 0),
          }
        : {
            barrier_until: null,
            mirror_armed: false,
            mirror_until: null,
            cloak_until: null,
            last_cloak_at: null,
            last_nullifier_at: null,
            last_jester_at: null,
            last_total_reset_at: null,
            last_moonlight_at: null,
            elixir_2x_active: false,
            fog_active: false,
            blood_seal_active: false,
            blood_seal_curse_id: null,
            blood_seal_toll: 0,
            blood_seal_attacker_nick: null,
            last_eclipse_at: null,
            pix_boost_until: null,
            pix_boost_multiplier: 1,
            last_pix_blessing_at: null,
            shadow_veil_armed: false,
            disguised_as_supporter_id: null,
            disguised_as_nick: null,
            last_metamorphosis_at: null,
            active_discount_percent: 0,
          };

      // Mascara atacante real nas maldições recebidas (Metamorfose ou Sombra Anônima nunca vazam ao alvo!)
      incomingCurses = (incoming || []).map((c) =>
        c.disguised_as_nick
          ? {
              ...c,
              attacker_supporter_id: '',
              attacker_nick: c.disguised_as_nick,
              disguised_as_supporter_id: null,
              disguised_as_nick: null,
            }
          : c.is_anonymous
          ? { ...c, attacker_supporter_id: '', attacker_nick: 'Sombra Anônima' }
          : c
      );
      outgoingCurses = outgoing || [];
      recentResolvedAgainstMe = (recentHit || []).map((c) => {
        if (c.status === 'reflected') {
          return c;
        }
        if (c.disguised_as_nick) {
          return {
            ...c,
            attacker_supporter_id: '',
            attacker_nick: c.disguised_as_nick,
            disguised_as_supporter_id: null,
            disguised_as_nick: null,
          };
        }
        return c.is_anonymous
          ? { ...c, attacker_supporter_id: '', attacker_nick: 'Sombra Anônima' }
          : c;
      });

      const { todayBrt, startBrtUtc } = getBrazilDayWindow();
      attacksUsedToday = await getUnifiedActionsUsedToday(
        ownerId,
        sid,
        stateRow,
        todayBrt,
        startBrtUtc
      );
    }

    return NextResponse.json(
      {
        enabled: true,
        owner_id: ownerId,
        config,
        events: events || [],
        myEvents,
        myWalletNick,
        inventory,
        discountTickets,
        state,
        incomingCurses,
        outgoingCurses,
        activeCursesBoard,
        recentResolvedAgainstMe,
        actionsUsedToday: attacksUsedToday,
        attacksUsedToday,
        targets,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Erro ao carregar o Grimório.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const action = String(body?.action || '').trim();

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json(
        { error: 'Loja não encontrada.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (!shop.is_active) {
      return NextResponse.json(
        { error: 'Esta loja está offline no momento.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ownerId = shop.owner_id;
    const config = await getOrCreateGrimoireConfig(ownerId);
    if (!config.is_enabled) {
      return NextResponse.json(
        { error: 'O Grimório da Lycoris está desativado nesta loja.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const account = await resolveAuthenticatedSupporter(request, ownerId);
    if (!account) {
      return NextResponse.json(
        { error: 'Faça login na sua carteira para usar o Grimório.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (account.is_blocked) {
      return NextResponse.json(
        { error: 'Sua conta está bloqueada pelo streamer.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Vincule sua carteira antes de usar relíquias ou maldições.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 1) Comprar relíquia para a mochila
    if (action === 'buy') {
      const relicKey = String(body?.relic_key || '').trim();
      if (!isValidRelicKey(relicKey)) {
        return NextResponse.json({ error: 'Relíquia inválida.' }, { status: 400 });
      }
      const meta = GRIMOIRE_RELIC_MAP[relicKey];
      if (meta.purchaseable === false) {
        return NextResponse.json(
          { error: `${meta.name} é exclusivo de drop no Check-in ou presente do streamer.` },
          { status: 403 }
        );
      }
      const rule = config.relics_settings[relicKey];
      const relicLabel = formatGrimoireRelicCopy(relicKey, rule?.power, undefined, {
        pixDurationMinutes: config.pix_blessing_duration_minutes,
        pixCooldownHours: config.pix_blessing_cooldown_hours,
      }).name;
      if (!rule?.enabled) {
        return NextResponse.json(
          { error: `${relicLabel} está desativada nesta loja.` },
          { status: 403 }
        );
      }

      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('buy_grimoire_relic', {
        p_owner_id: ownerId,
        p_account_id: account.id,
        p_relic_key: relicKey,
        p_cost: rule.cost,
        p_relic_label: relicLabel,
      });

      if (rpcErr) {
        return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      }
      const res = rpcRes as {
        ok?: boolean;
        error?: string;
        new_balance?: number;
        quantity?: number;
        discount_used?: number;
      };
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Não foi possível comprar.' }, { status: 400 });
      }
      const discNote =
        res.discount_used && res.discount_used > 0
          ? ` (com -${res.discount_used}% do Selo do Mercador!)`
          : '';
      return NextResponse.json(
        {
          ok: true,
          message: `${meta.emoji} ${relicLabel} adicionada à sua mochila!${discNote}`,
          new_balance: res.new_balance,
          quantity: res.quantity,
          discount_used: res.discount_used || 0,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2) Ativar buff ou equipar defesa em si mesmo
    if (action === 'activate_self') {
      const relicKey = String(body?.relic_key || '').trim();
      if (!isValidRelicKey(relicKey)) {
        return NextResponse.json({ error: 'Relíquia inválida.' }, { status: 400 });
      }
      const meta = GRIMOIRE_RELIC_MAP[relicKey];
      const rule = config.relics_settings[relicKey];
      const relicLabel = formatGrimoireRelicCopy(relicKey, rule?.power, undefined, {
        pixDurationMinutes: config.pix_blessing_duration_minutes,
        pixCooldownHours: config.pix_blessing_cooldown_hours,
        bloodNullifierCooldownHours: config.blood_nullifier_cooldown_hours,
        crimsonCloakCooldownHours: config.crimson_cloak_cooldown_hours,
        crimsonJesterCooldownHours: config.crimson_jester_cooldown_hours,
        crimsonJesterDropChancePercent: config.crimson_jester_drop_chance_percent,
        totalResetCooldownHours: config.total_reset_cooldown_hours,
        crimsonMoonlightCooldownHours: config.crimson_moonlight_cooldown_hours,
        crimsonMetamorphosisCooldownHours: config.crimson_metamorphosis_cooldown_hours,
      }).name;
      if (!meta.selfActivatable) {
        return NextResponse.json(
          { error: 'Esta relíquia não é ativável manualmente.' },
          { status: 400 }
        );
      }
      if (!rule?.enabled) {
        return NextResponse.json(
          { error: `${relicLabel} está desativada nesta loja.` },
          { status: 403 }
        );
      }

      const sid = account.supporter_id;
      const actionDay = getBrazilDayWindow();
      const consumesAction =
        relicKey !== 'shadow_veil' &&
        relicKey !== 'crimson_moonlight' &&
        relicKey !== 'crimson_metamorphosis';
      let currentUsedToday = 0;
      if (consumesAction) {
        const { data: actionState } = await supabaseAdmin
          .from('supporter_grimoire_state')
          .select('daily_actions_date, daily_actions_used, last_nullifier_at')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .maybeSingle();
        currentUsedToday = await getUnifiedActionsUsedToday(
          ownerId,
          sid,
          actionState,
          actionDay.todayBrt,
          actionDay.startBrtUtc
        );
        if (currentUsedToday >= config.daily_attack_limit) {
          return NextResponse.json(
            {
              error: `Você já atingiu o limite diário de ${config.daily_attack_limit} ações no Grimório hoje (renova à 00h).`,
            },
            { status: 400 }
          );
        }
      }

      // 2a) Manto da Invisibilidade Carmesim
      if (relicKey === 'crimson_cloak') {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const useInventory = body?.use_inventory !== false;

        const [{ data: wallet }, { data: stateRow }, { data: invRow }] = await Promise.all([
          supabaseAdmin
            .from('supporter_points')
            .select('id, display_nick, balance, total_spent')
            .eq('owner_id', ownerId)
            .eq('id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_grimoire_state')
            .select('cloak_until, last_cloak_at, active_discount_percent')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_relic_inventory')
            .select('id, quantity')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .eq('relic_key', 'crimson_cloak')
            .maybeSingle(),
        ]);

        if (!wallet) {
          return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
        }

        if (stateRow?.cloak_until && Date.parse(stateRow.cloak_until) > nowMs) {
          return NextResponse.json(
            { error: 'Seu Manto da Invisibilidade Carmesim já está ativo!' },
            { status: 400 }
          );
        }

        const cdHours = Math.max(0, Number(config.crimson_cloak_cooldown_hours ?? 48));
        if (cdHours > 0 && stateRow?.last_cloak_at) {
          const nextReady = Date.parse(stateRow.last_cloak_at) + cdHours * 3600_000;
          if (nextReady > nowMs) {
            const remH = Math.ceil((nextReady - nowMs) / 3600_000);
            return NextResponse.json(
              { error: `Manto em recarga! Aguarde mais ~${remH}h para ativar novamente.` },
              { status: 400 }
            );
          }
        }

        let newBalance = Number(wallet.balance || 0);
        let usedFromBag = false;
        let discountUsed = 0;

        if (useInventory && invRow && Number(invRow.quantity || 0) > 0) {
          const { data: decRow } = await supabaseAdmin
            .from('supporter_relic_inventory')
            .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
            .eq('id', invRow.id)
            .gt('quantity', 0)
            .select('id')
            .maybeSingle();
          if (!decRow) {
            return NextResponse.json({ error: 'Item indisponível na mochila.' }, { status: 409 });
          }
          usedFromBag = true;
        } else {
          const activeDisc = Number(stateRow?.active_discount_percent || 0);
          const finalCost = applyMerchantDiscount(rule.cost, activeDisc);
          if (activeDisc > 0 && finalCost < rule.cost) discountUsed = activeDisc;
          if (newBalance < finalCost) {
            return NextResponse.json(
              { error: `Saldo insuficiente! Você precisa de ${finalCost} pontos.` },
              { status: 400 }
            );
          }
          newBalance = Math.max(0, newBalance - finalCost);
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .update({
                balance: newBalance,
                total_spent: Number(wallet.total_spent || 0) + finalCost,
                last_activity_at: nowIso,
              })
              .eq('id', sid)
              .eq('owner_id', ownerId),
            finalCost > 0
              ? supabaseAdmin.from('points_ledger').insert({
                  owner_id: ownerId,
                  supporter_id: sid,
                  display_nick: wallet.display_nick,
                  delta: -finalCost,
                  reason: 'grimoire_activate',
                  note: `Grimório: ${relicLabel}${discountUsed > 0 ? ` (-${discountUsed}% OFF)` : ''}`.slice(0, 200),
                  created_at: nowIso,
                })
              : Promise.resolve(),
          ]);
        }

        const durationHours = Math.max(1, Math.round(Number(rule.power || 24)));
        const cloakUntilIso = new Date(nowMs + durationHours * 3600_000).toISOString();

        const statePatch: Record<string, unknown> = {
          owner_id: ownerId,
          supporter_id: sid,
          cloak_until: cloakUntilIso,
          last_cloak_at: nowIso,
          daily_actions_date: actionDay.todayBrt,
          daily_actions_used: currentUsedToday + 1,
          updated_at: nowIso,
        };
        if (discountUsed > 0) statePatch.active_discount_percent = 0;

        await Promise.all([
          supabaseAdmin
            .from('supporter_grimoire_state')
            .upsert(statePatch, { onConflict: 'owner_id,supporter_id' }),
          supabaseAdmin.from('grimoire_events').insert({
            owner_id: ownerId,
            event_type: 'buff',
            relic_key: 'crimson_cloak',
            actor_nick: wallet.display_nick,
            target_nick: null,
            headline: `${wallet.display_nick} vestiu o Manto da Invisibilidade Carmesim!`,
            detail: `Ocultou seu saldo nos rankings e ficou invisível a ataques por ${durationHours}h.`,
            accent_color: '#8B5CF6',
          }),
        ]);

        return NextResponse.json(
          {
            ok: true,
            message: `Manto da Invisibilidade Carmesim ativado por ${durationHours}h${
              usedFromBag ? ' (usado da mochila)' : ''
            }! Seu saldo está oculto nos rankings e você está invisível para ataques.`,
            new_balance: newBalance,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // 2a-bis) Reset Total (zera todos os cooldowns de recarga ativos, mantendo buffs e ações diárias)
      if (relicKey === 'total_reset') {
        const useInventory = body?.use_inventory !== false;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        const [{ data: wallet }, { data: stateRow }, { data: invRow }] = await Promise.all([
          supabaseAdmin
            .from('supporter_points')
            .select('id, display_nick, balance, total_spent')
            .eq('owner_id', ownerId)
            .eq('id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_grimoire_state')
            .select(
              'last_cloak_at, last_nullifier_at, last_jester_at, last_eclipse_at, last_pix_blessing_at, last_total_reset_at, last_moonlight_at, last_metamorphosis_at, active_discount_percent'
            )
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_relic_inventory')
            .select('id, quantity')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .eq('relic_key', 'total_reset')
            .maybeSingle(),
        ]);

        if (!wallet) {
          return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
        }

        const ownCdHours = Math.max(0, Number(config.total_reset_cooldown_hours ?? 72));
        if (ownCdHours > 0 && stateRow?.last_total_reset_at) {
          const nextReady = Date.parse(stateRow.last_total_reset_at) + ownCdHours * 3600_000;
          if (nextReady > nowMs) {
            const remH = Math.ceil((nextReady - nowMs) / 3600_000);
            return NextResponse.json(
              { error: `Reset Total em recarga! Aguarde mais ~${remH}h para usar novamente.` },
              { status: 400 }
            );
          }
        }

        const activeCooldownNames: string[] = [];
        const checkCd = (label: string, lastAt: string | null | undefined, hours: number) => {
          if (!lastAt || hours <= 0) return;
          if (Date.parse(lastAt) + hours * 3600_000 > nowMs) activeCooldownNames.push(label);
        };
        checkCd('Manto da Invisibilidade', stateRow?.last_cloak_at, Math.max(0, Number(config.crimson_cloak_cooldown_hours ?? 48)));
        checkCd('Anulador Sanguinário', stateRow?.last_nullifier_at, Math.max(0, Number(config.blood_nullifier_cooldown_hours ?? 48)));
        checkCd('Bobo da Corte Carmesim', stateRow?.last_jester_at, Math.max(0, Number(config.crimson_jester_cooldown_hours ?? 96)));
        checkCd('Flor do Eclipse', stateRow?.last_eclipse_at, 7 * 24);
        checkCd('Bênção Carmesim PIX', stateRow?.last_pix_blessing_at, Math.max(0, Number(config.pix_blessing_cooldown_hours ?? 24)));
        checkCd('Luar Carmesim', stateRow?.last_moonlight_at, Math.max(0, Number(config.crimson_moonlight_cooldown_hours ?? 24)));
        checkCd('Metamorfose Carmesim', stateRow?.last_metamorphosis_at, Math.max(0, Number(config.crimson_metamorphosis_cooldown_hours ?? 48)));

        if (activeCooldownNames.length === 0) {
          return NextResponse.json(
            { error: 'Você não possui nenhuma habilidade em recarga no momento.' },
            { status: 400 }
          );
        }

        let newBalance = Number(wallet.balance || 0);
        let discountUsed = 0;
        let usedFromBag = false;

        if (useInventory && invRow && Number(invRow.quantity || 0) > 0) {
          const { data: decRow } = await supabaseAdmin
            .from('supporter_relic_inventory')
            .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
            .eq('id', invRow.id)
            .gt('quantity', 0)
            .select('id')
            .maybeSingle();
          if (!decRow) {
            return NextResponse.json({ error: 'Item indisponível na mochila.' }, { status: 409 });
          }
          usedFromBag = true;
        } else {
          const activeDisc = Number(stateRow?.active_discount_percent || 0);
          const finalCost = applyMerchantDiscount(rule.cost, activeDisc);
          if (activeDisc > 0 && finalCost < rule.cost) discountUsed = activeDisc;
          if (newBalance < finalCost) {
            return NextResponse.json(
              { error: `Saldo insuficiente! Você precisa de ${finalCost} pontos.` },
              { status: 400 }
            );
          }
          newBalance = Math.max(0, newBalance - finalCost);
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .update({
                balance: newBalance,
                total_spent: Number(wallet.total_spent || 0) + finalCost,
                last_activity_at: nowIso,
              })
              .eq('id', sid)
              .eq('owner_id', ownerId),
            finalCost > 0
              ? supabaseAdmin.from('points_ledger').insert({
                  owner_id: ownerId,
                  supporter_id: sid,
                  display_nick: wallet.display_nick,
                  delta: -finalCost,
                  reason: 'grimoire_buff',
                  note: `Reset Total${discountUsed > 0 ? ` (-${discountUsed}% OFF)` : ''}`.slice(0, 200),
                  created_at: nowIso,
                })
              : Promise.resolve(),
          ]);
        }

        const statePatch: Record<string, unknown> = {
          owner_id: ownerId,
          supporter_id: sid,
          last_cloak_at: null,
          last_nullifier_at: null,
          last_jester_at: null,
          last_eclipse_at: null,
          last_pix_blessing_at: null,
          last_moonlight_at: null,
          last_metamorphosis_at: null,
          last_total_reset_at: nowIso,
          daily_actions_date: actionDay.todayBrt,
          daily_actions_used: currentUsedToday + 1,
          updated_at: nowIso,
        };
        if (discountUsed > 0) statePatch.active_discount_percent = 0;

        await Promise.all([
          supabaseAdmin
            .from('supporter_grimoire_state')
            .upsert(statePatch, { onConflict: 'owner_id,supporter_id' }),
          supabaseAdmin.from('grimoire_events').insert({
            owner_id: ownerId,
            event_type: 'buff',
            relic_key: 'total_reset',
            actor_nick: wallet.display_nick,
            target_nick: null,
            headline: `${wallet.display_nick} ativou o Reset Total!`,
            detail: `Recargas zeradas: ${activeCooldownNames.join(', ')}.`,
            accent_color: '#DAAF37',
          }),
        ]);

        return NextResponse.json(
          {
            ok: true,
            relic_key: 'total_reset',
            reset_list: activeCooldownNames,
            message: `Reset Total ativado${usedFromBag ? ' (usado da mochila)' : ''}! Recargas zeradas: ${activeCooldownNames.join(', ')}.`,
            new_balance: newBalance,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // 2a-ter) Luar Carmesim: exclusivo drop/presente, não consome ação diária e restaura todas as tentativas do dia
      if (relicKey === 'crimson_moonlight') {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        const [{ data: wallet }, { data: stateRow }, { data: invRow }] = await Promise.all([
          supabaseAdmin
            .from('supporter_points')
            .select('id, display_nick, balance')
            .eq('owner_id', ownerId)
            .eq('id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_grimoire_state')
            .select('daily_actions_date, daily_actions_used, last_nullifier_at, last_moonlight_at')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_relic_inventory')
            .select('id, quantity')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .eq('relic_key', 'crimson_moonlight')
            .maybeSingle(),
        ]);

        if (!wallet) {
          return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
        }
        if (!invRow || Number(invRow.quantity || 0) <= 0) {
          return NextResponse.json(
            {
              error:
                'Você não possui Luar Carmesim na mochila (relíquia exclusiva de drop/presente).',
            },
            { status: 400 }
          );
        }

        const cdHours = Math.max(0, Number(config.crimson_moonlight_cooldown_hours ?? 24));
        if (cdHours > 0 && stateRow?.last_moonlight_at) {
          const nextReady = Date.parse(stateRow.last_moonlight_at) + cdHours * 3600_000;
          if (nextReady > nowMs) {
            const remH = Math.ceil((nextReady - nowMs) / 3600_000);
            return NextResponse.json(
              { error: `Luar Carmesim em recarga! Aguarde mais ~${remH}h para usar novamente.` },
              { status: 400 }
            );
          }
        }

        const usedToday = await getUnifiedActionsUsedToday(
          ownerId,
          sid,
          stateRow,
          actionDay.todayBrt,
          actionDay.startBrtUtc
        );
        if (usedToday <= 0) {
          return NextResponse.json(
            {
              error:
                'Suas ações diárias já estão completas! Nenhum Luar Carmesim foi gasto.',
            },
            { status: 400 }
          );
        }

        const { data: decRow } = await supabaseAdmin
          .from('supporter_relic_inventory')
          .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
          .eq('id', invRow.id)
          .gt('quantity', 0)
          .select('id')
          .maybeSingle();

        if (!decRow) {
          return NextResponse.json(
            { error: 'Luar Carmesim indisponível na mochila.' },
            { status: 409 }
          );
        }

        await Promise.all([
          supabaseAdmin
            .from('supporter_grimoire_state')
            .upsert(
              {
                owner_id: ownerId,
                supporter_id: sid,
                daily_actions_date: actionDay.todayBrt,
                daily_actions_used: 0,
                last_moonlight_at: nowIso,
                updated_at: nowIso,
              },
              { onConflict: 'owner_id,supporter_id' }
            ),
          supabaseAdmin.from('grimoire_events').insert({
            owner_id: ownerId,
            event_type: 'buff',
            relic_key: 'crimson_moonlight',
            actor_nick: wallet.display_nick,
            target_nick: null,
            headline: `O Luar Carmesim brilha sobre ${wallet.display_nick} novamente!`,
            detail: `Restaurou todas as ${config.daily_attack_limit} ações diárias do Grimório (${usedToday} movimento(s) recuperado(s)).`,
            accent_color: '#DC2626',
          }),
        ]);

        return NextResponse.json(
          {
            ok: true,
            relic_key: 'crimson_moonlight',
            actions_restored: usedToday,
            new_balance: Number(wallet.balance || 0),
            message:
              'O Luar Carmesim brilha sobre você novamente! Todas as suas ações diárias foram restauradas.',
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // 2b) Bobo da Corte Carmesim (Coringa dinâmico: transforma em +1 de qualquer habilidade ativa)
      if (relicKey === 'crimson_jester') {
        const targetRelicKey = String(body?.target_relic_key || '').trim();
        if (
          !isValidRelicKey(targetRelicKey) ||
          targetRelicKey === 'crimson_jester' ||
          targetRelicKey === 'merchant_seal' ||
          targetRelicKey === 'total_reset'
        ) {
          return NextResponse.json(
            {
              error:
                targetRelicKey === 'total_reset'
                  ? 'O Bobo da Corte não pode assumir a forma do Reset Total.'
                  : 'Escolha uma habilidade válida para o Bobo da Corte assumir.',
            },
            { status: 400 }
          );
        }
        const targetRule = config.relics_settings[targetRelicKey];
        if (!targetRule?.enabled) {
          return NextResponse.json(
            { error: 'A habilidade escolhida está desativada nesta loja.' },
            { status: 403 }
          );
        }

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const [{ data: wallet }, { data: stateRow }, { data: invRow }] = await Promise.all([
          supabaseAdmin
            .from('supporter_points')
            .select('id, display_nick, balance')
            .eq('owner_id', ownerId)
            .eq('id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_grimoire_state')
            .select('last_jester_at')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_relic_inventory')
            .select('id, quantity')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .eq('relic_key', 'crimson_jester')
            .maybeSingle(),
        ]);

        if (!wallet) {
          return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
        }
        if (!invRow || Number(invRow.quantity || 0) <= 0) {
          return NextResponse.json(
            { error: 'Você não possui nenhum Bobo da Corte Carmesim na mochila.' },
            { status: 400 }
          );
        }

        const cdHours = Math.max(0, Number(config.crimson_jester_cooldown_hours ?? 96));
        if (cdHours > 0 && stateRow?.last_jester_at) {
          const nextReady = Date.parse(stateRow.last_jester_at) + cdHours * 3600_000;
          if (nextReady > nowMs) {
            const remH = Math.ceil((nextReady - nowMs) / 3600_000);
            return NextResponse.json(
              { error: `Bobo da Corte em recarga! Aguarde mais ~${remH}h para usar novamente.` },
              { status: 400 }
            );
          }
        }

        const { data: decRow } = await supabaseAdmin
          .from('supporter_relic_inventory')
          .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
          .eq('id', invRow.id)
          .gt('quantity', 0)
          .select('id')
          .maybeSingle();

        if (!decRow) {
          return NextResponse.json(
            { error: 'Bobo da Corte já foi consumido.' },
            { status: 409 }
          );
        }

        // Adiciona +1 unidade da habilidade escolhida na mochila
        const { data: existingTargetInv } = await supabaseAdmin
          .from('supporter_relic_inventory')
          .select('id, quantity')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .eq('relic_key', targetRelicKey)
          .maybeSingle();

        if (existingTargetInv) {
          await supabaseAdmin
            .from('supporter_relic_inventory')
            .update({ quantity: Number(existingTargetInv.quantity || 0) + 1, updated_at: nowIso })
            .eq('id', existingTargetInv.id);
        } else {
          await supabaseAdmin.from('supporter_relic_inventory').insert({
            owner_id: ownerId,
            supporter_id: sid,
            relic_key: targetRelicKey,
            quantity: 1,
            updated_at: nowIso,
          });
        }

        const targetCopy = formatGrimoireRelicCopy(targetRelicKey, targetRule.power);
        await Promise.all([
          supabaseAdmin
            .from('supporter_grimoire_state')
            .upsert(
              {
                owner_id: ownerId,
                supporter_id: sid,
                last_jester_at: nowIso,
                daily_actions_date: actionDay.todayBrt,
                daily_actions_used: currentUsedToday + 1,
                updated_at: nowIso,
              },
              { onConflict: 'owner_id,supporter_id' }
            ),
          supabaseAdmin.from('grimoire_events').insert({
            owner_id: ownerId,
            event_type: 'buff',
            relic_key: 'crimson_jester',
            actor_nick: wallet.display_nick,
            target_nick: null,
            headline: `${wallet.display_nick} invocou o Bobo da Corte Carmesim!`,
            detail: `O Coringa assumiu a forma de ${targetCopy.name} (+1 na mochila)!`,
            accent_color: '#F59E0B',
          }),
        ]);

        return NextResponse.json(
          {
            ok: true,
            transformed_to: targetRelicKey,
            message: `Metamorfose concluída! O Bobo da Corte Carmesim virou +1 ${targetCopy.name} na sua mochila!`,
            new_balance: Number(wallet.balance || 0),
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // 2a-quater) Metamorfose Carmesim (disfarça o próximo ataque ofensivo com a identidade de outro jogador; não consome ação diária)
      if (relicKey === 'crimson_metamorphosis') {
        const disguiseTargetId = String(body?.disguise_target_id || body?.target_supporter_id || '').trim();
        if (!disguiseTargetId) {
          return NextResponse.json(
            { error: 'Escolha o jogador cuja identidade você deseja imitar.' },
            { status: 400 }
          );
        }
        if (disguiseTargetId === sid) {
          return NextResponse.json(
            { error: 'Você não pode usar a Metamorfose Carmesim em si mesmo.' },
            { status: 400 }
          );
        }

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const useInventory = body?.use_inventory !== false;

        const [{ data: wallet }, { data: targetWallet }, { data: stateRow }, { data: targetState }, { data: invRow }] =
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .select('id, display_nick, balance, total_spent')
              .eq('owner_id', ownerId)
              .eq('id', sid)
              .maybeSingle(),
            supabaseAdmin
              .from('supporter_points')
              .select('id, display_nick')
              .eq('owner_id', ownerId)
              .eq('id', disguiseTargetId)
              .maybeSingle(),
            supabaseAdmin
              .from('supporter_grimoire_state')
              .select(
                'shadow_veil_armed, disguised_as_supporter_id, disguised_as_nick, last_metamorphosis_at, active_discount_percent'
              )
              .eq('owner_id', ownerId)
              .eq('supporter_id', sid)
              .maybeSingle(),
            supabaseAdmin
              .from('supporter_grimoire_state')
              .select('cloak_until')
              .eq('owner_id', ownerId)
              .eq('supporter_id', disguiseTargetId)
              .maybeSingle(),
            supabaseAdmin
              .from('supporter_relic_inventory')
              .select('id, quantity')
              .eq('owner_id', ownerId)
              .eq('supporter_id', sid)
              .eq('relic_key', 'crimson_metamorphosis')
              .maybeSingle(),
          ]);

        if (!wallet || !targetWallet) {
          return NextResponse.json(
            { error: 'Carteira ou jogador alvo não encontrado.' },
            { status: 404 }
          );
        }
        if (targetState?.cloak_until && Date.parse(targetState.cloak_until) > nowMs) {
          return NextResponse.json(
            {
              error:
                'Não é possível imitar alguém que está sob o Manto da Invisibilidade Carmesim.',
            },
            { status: 400 }
          );
        }
        if (stateRow?.shadow_veil_armed) {
          return NextResponse.json(
            {
              error:
                'Você já está com o Véu das Sombras armado! Lance seu ataque anônimo antes de armar a Metamorfose Carmesim.',
            },
            { status: 400 }
          );
        }
        if (stateRow?.disguised_as_supporter_id) {
          return NextResponse.json(
            {
              error: `Sua Metamorfose Carmesim já está armada como ${
                stateRow.disguised_as_nick || 'outro jogador'
              }! Lance seu próximo ataque antes de armar outra.`,
            },
            { status: 400 }
          );
        }

        const cdHours = Math.max(0, Number(config.crimson_metamorphosis_cooldown_hours ?? 48));
        if (cdHours > 0 && stateRow?.last_metamorphosis_at) {
          const nextReady = Date.parse(stateRow.last_metamorphosis_at) + cdHours * 3600_000;
          if (nextReady > nowMs) {
            const remH = Math.ceil((nextReady - nowMs) / 3600_000);
            return NextResponse.json(
              { error: `Metamorfose Carmesim em recarga! Aguarde mais ~${remH}h para usar novamente.` },
              { status: 400 }
            );
          }
        }

        let newBalance = Number(wallet.balance || 0);
        let usedFromBag = false;
        let discountUsed = 0;

        if (useInventory && invRow && Number(invRow.quantity || 0) > 0) {
          const { data: decRow } = await supabaseAdmin
            .from('supporter_relic_inventory')
            .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
            .eq('id', invRow.id)
            .gt('quantity', 0)
            .select('id')
            .maybeSingle();
          if (!decRow) {
            return NextResponse.json({ error: 'Item indisponível na mochila.' }, { status: 409 });
          }
          usedFromBag = true;
        } else {
          const activeDisc = Number(stateRow?.active_discount_percent || 0);
          const finalCost = applyMerchantDiscount(rule.cost, activeDisc);
          if (activeDisc > 0 && finalCost < rule.cost) discountUsed = activeDisc;
          if (newBalance < finalCost) {
            return NextResponse.json(
              { error: `Saldo insuficiente! Você precisa de ${finalCost} pontos.` },
              { status: 400 }
            );
          }
          newBalance = Math.max(0, newBalance - finalCost);
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .update({
                balance: newBalance,
                total_spent: Number(wallet.total_spent || 0) + finalCost,
                last_activity_at: nowIso,
              })
              .eq('id', sid)
              .eq('owner_id', ownerId),
            finalCost > 0
              ? supabaseAdmin.from('points_ledger').insert({
                  owner_id: ownerId,
                  supporter_id: sid,
                  display_nick: wallet.display_nick,
                  delta: -finalCost,
                  reason: 'grimoire_activate',
                  note: `Grimório: ${relicLabel}${discountUsed > 0 ? ` (-${discountUsed}% OFF)` : ''}`.slice(0, 200),
                  created_at: nowIso,
                })
              : Promise.resolve(),
          ]);
        }

        const statePatch: Record<string, unknown> = {
          owner_id: ownerId,
          supporter_id: sid,
          disguised_as_supporter_id: targetWallet.id,
          disguised_as_nick: targetWallet.display_nick,
          last_metamorphosis_at: nowIso,
          updated_at: nowIso,
        };
        if (discountUsed > 0) statePatch.active_discount_percent = 0;

        await supabaseAdmin
          .from('supporter_grimoire_state')
          .upsert(statePatch, { onConflict: 'owner_id,supporter_id' });

        return NextResponse.json(
          {
            ok: true,
            relic_key: 'crimson_metamorphosis',
            disguised_as_nick: targetWallet.display_nick,
            new_balance: newBalance,
            message: `Metamorfose Carmesim armada${
              usedFromBag ? ' (usada da mochila)' : ''
            }! Seu próximo ataque ofensivo será atribuído a ${
              targetWallet.display_nick
            }. Cuidado com o Espelho de Lycoris!`,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // Exclusividade mútua: Véu das Sombras não pode ser armado junto com Metamorfose Carmesim
      if (relicKey === 'shadow_veil') {
        const { data: ownState } = await supabaseAdmin
          .from('supporter_grimoire_state')
          .select('disguised_as_supporter_id, disguised_as_nick')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .maybeSingle();
        if (ownState?.disguised_as_supporter_id) {
          return NextResponse.json(
            {
              error: `Você já está com a Metamorfose Carmesim armada como ${
                ownState.disguised_as_nick || 'outro jogador'
              }! Lance seu ataque antes de ativar o Véu das Sombras.`,
            },
            { status: 400 }
          );
        }
      }

      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc(
        'activate_grimoire_self_relic',
        {
          p_owner_id: ownerId,
          p_account_id: account.id,
          p_relic_key: relicKey,
          p_cost: rule.cost,
          p_power: Math.round(Number(rule.power || meta.defaultPower)),
          p_relic_label: relicLabel,
          p_use_inventory: body?.use_inventory !== false,
          p_extra_minutes: config.pix_blessing_duration_minutes,
          p_cooldown_hours: config.pix_blessing_cooldown_hours,
          p_multiplier: Number(rule.power || 2),
        }
      );

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; message?: string; new_balance?: number };
      if (!res?.ok) {
        return NextResponse.json(
          { error: stripEmojis(res?.error) || 'Não foi possível ativar.' },
          { status: 400 }
        );
      }
      if (consumesAction) {
        await recordUnifiedDailyAction(ownerId, sid, actionDay.todayBrt, currentUsedToday + 1);
      }
      if (res.message) res.message = stripEmojis(res.message);
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 3) Ativar Ticket Selo do Mercador da mochila
    if (action === 'activate_ticket') {
      const ticketId = String(body?.ticket_id || '').trim();
      if (!ticketId) {
        return NextResponse.json({ error: 'Ticket inválido.' }, { status: 400 });
      }
      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('activate_discount_ticket', {
        p_owner_id: ownerId,
        p_account_id: account.id,
        p_ticket_id: ticketId,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; discount_percent?: number; message?: string };
      if (!res?.ok) {
        return NextResponse.json(
          { error: res?.error || 'Não foi possível ativar o Selo do Mercador.' },
          { status: 400 }
        );
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 4) Lançar maldição, Mãos Leves ou Anulador Sanguinário contra outro participante
    if (action === 'cast_curse') {
      const relicKey = String(body?.relic_key || '').trim();
      const targetId = String(body?.target_supporter_id || '').trim();
      if (!isValidRelicKey(relicKey) || GRIMOIRE_RELIC_MAP[relicKey].category !== 'curse') {
        return NextResponse.json({ error: 'Maldição inválida.' }, { status: 400 });
      }
      if (!targetId) {
        return NextResponse.json({ error: 'Selecione um alvo para lançar a maldição.' }, { status: 400 });
      }

      const rule = config.relics_settings[relicKey];
      const relicLabel = formatGrimoireRelicCopy(relicKey, rule?.power, undefined, {
        bloodNullifierCooldownHours: config.blood_nullifier_cooldown_hours,
      }).name;
      if (!rule?.enabled) {
        return NextResponse.json(
          { error: `${relicLabel} está desativada nesta loja.` },
          { status: 403 }
        );
      }

      const sid = account.supporter_id;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      // Verifica Manto da Invisibilidade no alvo e no atacante
      const [{ data: targetState }, { data: attackerState }] = await Promise.all([
        supabaseAdmin
          .from('supporter_grimoire_state')
          .select('cloak_until, barrier_until, mirror_armed, mirror_until')
          .eq('owner_id', ownerId)
          .eq('supporter_id', targetId)
          .maybeSingle(),
        supabaseAdmin
          .from('supporter_grimoire_state')
          .select(
            'cloak_until, last_nullifier_at, shadow_veil_armed, disguised_as_supporter_id, disguised_as_nick, active_discount_percent, daily_actions_date, daily_actions_used'
          )
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .maybeSingle(),
      ]);

      if (
        relicKey !== 'crimson_lens' &&
        attackerState?.disguised_as_supporter_id &&
        attackerState.disguised_as_supporter_id === targetId
      ) {
        return NextResponse.json(
          {
            error:
              'Você não pode atacar a mesma pessoa cujo disfarce de Metamorfose Carmesim está usando!',
          },
          { status: 400 }
        );
      }

      if (targetState?.cloak_until && Date.parse(targetState.cloak_until) > nowMs) {
        return NextResponse.json(
          {
            error:
              'Este alvo está envolto pelo Manto da Invisibilidade Carmesim e não pode ser atacado no momento!',
          },
          { status: 400 }
        );
      }

      const actionDay = getBrazilDayWindow(nowMs);
      const currentUsedToday = await getUnifiedActionsUsedToday(
        ownerId,
        sid,
        attackerState,
        actionDay.todayBrt,
        actionDay.startBrtUtc
      );
      if (currentUsedToday >= config.daily_attack_limit) {
        return NextResponse.json(
          {
            error: `Você já atingiu o limite diário de ${config.daily_attack_limit} ações no Grimório hoje (renova à 00h).`,
          },
          { status: 400 }
        );
      }

      const attackerHadCloak = Boolean(
        attackerState?.cloak_until && Date.parse(attackerState.cloak_until) > nowMs
      );

      // 4a-bis) Lupa Carmesim: uso instantâneo e 100% secreto (atravessa defesas sem ativar nem avisar o alvo)
      if (relicKey === 'crimson_lens') {
        if (targetId === sid) {
          return NextResponse.json(
            { error: 'Você não pode usar a Lupa Carmesim em si mesmo.' },
            { status: 400 }
          );
        }

        const [
          { data: attackerWallet },
          { data: targetWallet },
          { data: invRow },
          { data: fullTargetState },
          { data: targetInvRows },
          { data: targetTicketRows },
          { data: targetPendingCurses },
          { data: latestTargetCurse },
        ] = await Promise.all([
          supabaseAdmin
            .from('supporter_points')
            .select('id, display_nick, balance, total_spent')
            .eq('owner_id', ownerId)
            .eq('id', sid)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_points')
            .select('id, display_nick')
            .eq('owner_id', ownerId)
            .eq('id', targetId)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_relic_inventory')
            .select('id, quantity')
            .eq('owner_id', ownerId)
            .eq('supporter_id', sid)
            .eq('relic_key', 'crimson_lens')
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_grimoire_state')
            .select('*')
            .eq('owner_id', ownerId)
            .eq('supporter_id', targetId)
            .maybeSingle(),
          supabaseAdmin
            .from('supporter_relic_inventory')
            .select('relic_key, quantity')
            .eq('owner_id', ownerId)
            .eq('supporter_id', targetId)
            .gt('quantity', 0),
          supabaseAdmin
            .from('supporter_discount_tickets')
            .select('id, discount_percent')
            .eq('owner_id', ownerId)
            .eq('supporter_id', targetId)
            .is('used_at', null),
          supabaseAdmin
            .from('grimoire_curses')
            .select('id, relic_key, expires_at')
            .eq('owner_id', ownerId)
            .eq('target_supporter_id', targetId)
            .eq('status', 'pending')
            .gt('expires_at', nowIso)
            .order('expires_at', { ascending: true }),
          supabaseAdmin
            .from('grimoire_curses')
            .select('created_at')
            .eq('owner_id', ownerId)
            .eq('target_supporter_id', targetId)
            .eq('is_reflected', false)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        if (!attackerWallet || !targetWallet) {
          return NextResponse.json({ error: 'Alvo ou carteira não encontrados.' }, { status: 404 });
        }

        const useInventory = body?.use_inventory !== false;
        let newBalance = Number(attackerWallet.balance || 0);
        let discountUsed = 0;

        if (useInventory && invRow && Number(invRow.quantity || 0) > 0) {
          const { data: decRow } = await supabaseAdmin
            .from('supporter_relic_inventory')
            .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
            .eq('id', invRow.id)
            .gt('quantity', 0)
            .select('id')
            .maybeSingle();
          if (!decRow) {
            return NextResponse.json({ error: 'Item indisponível na mochila.' }, { status: 409 });
          }
        } else {
          const activeDisc = Number(attackerState?.active_discount_percent || 0);
          const finalCost = applyMerchantDiscount(rule.cost, activeDisc);
          if (activeDisc > 0 && finalCost < rule.cost) discountUsed = activeDisc;
          if (newBalance < finalCost) {
            return NextResponse.json(
              { error: `Saldo insuficiente! Você precisa de ${finalCost} pontos.` },
              { status: 400 }
            );
          }
          newBalance = Math.max(0, newBalance - finalCost);
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .update({
                balance: newBalance,
                total_spent: Number(attackerWallet.total_spent || 0) + finalCost,
                last_activity_at: nowIso,
              })
              .eq('id', sid)
              .eq('owner_id', ownerId),
            finalCost > 0
              ? supabaseAdmin.from('points_ledger').insert({
                  owner_id: ownerId,
                  supporter_id: sid,
                  display_nick: attackerWallet.display_nick,
                  delta: -finalCost,
                  reason: 'grimoire_curse',
                  note: `Lupa Carmesim (${targetWallet.display_nick})${
                    discountUsed > 0 ? ` (-${discountUsed}% OFF)` : ''
                  }`.slice(0, 200),
                  created_at: nowIso,
                })
              : Promise.resolve(),
          ]);
        }

        const tBarrierValid = Boolean(
          fullTargetState?.barrier_until && Date.parse(fullTargetState.barrier_until) > nowMs
        );
        const tMirrorValid = Boolean(
          fullTargetState?.mirror_armed &&
            (!fullTargetState.mirror_until || Date.parse(fullTargetState.mirror_until) > nowMs)
        );
        const tPixValid = Boolean(
          fullTargetState?.pix_boost_until && Date.parse(fullTargetState.pix_boost_until) > nowMs
        );
        const tShadowVeil = Boolean(fullTargetState?.shadow_veil_armed);
        const tMetamorphosisArmed = Boolean(fullTargetState?.disguised_as_supporter_id);
        const tElixir = Boolean(fullTargetState?.elixir_2x_active);
        const tFog = Boolean(fullTargetState?.fog_active);
        const tBloodSeal = Boolean(fullTargetState?.blood_seal_active);
        const tDiscountPct = Number(fullTargetState?.active_discount_percent || 0);

        const targetCdHours = Math.max(0, Number(config.target_cooldown_hours || 0));
        let targetCooldownUntil: string | null = null;
        if (targetCdHours > 0 && latestTargetCurse?.created_at) {
          const cdEnd = Date.parse(latestTargetCurse.created_at) + targetCdHours * 3600_000;
          if (cdEnd > nowMs) targetCooldownUntil = new Date(cdEnd).toISOString();
        }

        const targetActionsUsed = await getUnifiedActionsUsedToday(
          ownerId,
          targetId,
          fullTargetState,
          actionDay.todayBrt,
          actionDay.startBrtUtc
        );

        const inventoryItems: Array<{ relic_key: string; name: string; quantity: number }> = [];
        for (const r of targetInvRows || []) {
          const qty = Number(r.quantity || 0);
          if (qty <= 0 || !isValidRelicKey(String(r.relic_key))) continue;
          inventoryItems.push({
            relic_key: String(r.relic_key),
            name: GRIMOIRE_RELIC_MAP[r.relic_key as GrimoireRelicKey].shortName,
            quantity: qty,
          });
        }
        const totalBagItems = inventoryItems.reduce((sum, it) => sum + it.quantity, 0);
        const discountTicketCount = (targetTicketRows || []).length;

        const defenseSummaryParts: string[] = [];
        if (tBarrierValid) defenseSummaryParts.push('Barreira');
        if (tMirrorValid) defenseSummaryParts.push('Espelho');
        if (tShadowVeil) defenseSummaryParts.push('Véu');
        if (tMetamorphosisArmed) defenseSummaryParts.push('Metamorfose armada');
        const defenseSummary = defenseSummaryParts.length > 0 ? defenseSummaryParts.join(', ') : 'Nenhuma defesa ativa';

        const bagSummary =
          totalBagItems > 0
            ? inventoryItems.map((it) => `${it.quantity}x ${it.name}`).join(', ')
            : 'Mochila vazia';

        const cooldownSummary = targetCooldownUntil ? 'Em descanso (protegido)' : 'Livre para ataque';

        const reconReport = {
          target_supporter_id: targetWallet.id,
          target_nick: targetWallet.display_nick,
          scanned_at: nowIso,
          defenses: {
            barrier_until: tBarrierValid ? fullTargetState!.barrier_until : null,
            mirror_armed: tMirrorValid,
            mirror_until: tMirrorValid ? fullTargetState!.mirror_until || null : null,
            shadow_veil_armed: tShadowVeil,
            metamorphosis_armed: tMetamorphosisArmed,
          },
          target_cooldown_until: targetCooldownUntil,
          can_be_attacked_now: !targetCooldownUntil && !tBarrierValid,
          pending_curses: (targetPendingCurses || []).map((c) => ({
            id: c.id,
            relic_key: c.relic_key,
            name: isValidRelicKey(String(c.relic_key))
              ? GRIMOIRE_RELIC_MAP[c.relic_key as GrimoireRelicKey].shortName
              : String(c.relic_key),
            expires_at: c.expires_at,
          })),
          buffs: {
            elixir_2x_active: tElixir,
            pix_boost_until: tPixValid ? fullTargetState!.pix_boost_until : null,
            pix_boost_multiplier: tPixValid ? Number(fullTargetState!.pix_boost_multiplier || 1) : 1,
            fog_active: tFog,
            blood_seal_active: tBloodSeal,
            active_discount_percent: tDiscountPct,
          },
          actions_used_today: targetActionsUsed,
          daily_action_limit: config.daily_attack_limit,
          inventory: inventoryItems,
          total_bag_items: totalBagItems,
          discount_tickets_count: discountTicketCount,
        };

        const attackerPatch: Record<string, unknown> = {
          owner_id: ownerId,
          supporter_id: sid,
          daily_actions_date: actionDay.todayBrt,
          daily_actions_used: currentUsedToday + 1,
          updated_at: nowIso,
        };
        if (attackerHadCloak) attackerPatch.cloak_until = null;
        if (discountUsed > 0) attackerPatch.active_discount_percent = 0;

        await Promise.all([
          supabaseAdmin
            .from('supporter_grimoire_state')
            .upsert(attackerPatch, { onConflict: 'owner_id,supporter_id' }),
          supabaseAdmin.from('grimoire_events').insert({
            owner_id: ownerId,
            event_type: 'lens_recon',
            relic_key: 'crimson_lens',
            actor_nick: attackerWallet.display_nick,
            target_nick: targetWallet.display_nick,
            headline: `[Privado] Lupa Carmesim revelou ${targetWallet.display_nick}`,
            detail: `Defesas: ${defenseSummary} | Status: ${cooldownSummary} | Mochila (${totalBagItems}): ${bagSummary}${
              discountTicketCount > 0 ? ` | Cupons: ${discountTicketCount}` : ''
            }.`.slice(0, 480),
            accent_color: '#E11D48',
          }),
        ]);

        return NextResponse.json(
          {
            ok: true,
            relic_key: 'crimson_lens',
            recon_report: reconReport,
            new_balance: newBalance,
            message: `Dossiê tático de ${targetWallet.display_nick} revelado em segredo!`,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // 4a) Anulador Sanguinário: uso instantâneo, ignora Barreira e Espelho, não gera cooldown de alvo
      if (relicKey === 'blood_nullifier') {
        if (targetId === sid) {
          return NextResponse.json(
            { error: 'Você não pode lançar o Anulador Sanguinário em si mesmo.' },
            { status: 400 }
          );
        }

        // Cooldown próprio do Anulador Sanguinário (padrão 48h = 2 dias)
        const cdHours = Math.max(0, Number(config.blood_nullifier_cooldown_hours ?? 48));
        if (cdHours > 0 && attackerState?.last_nullifier_at) {
          const nextReady = Date.parse(attackerState.last_nullifier_at) + cdHours * 3600_000;
          if (nextReady > nowMs) {
            const remH = Math.ceil((nextReady - nowMs) / 3600_000);
            return NextResponse.json(
              {
                error: `Anulador Sanguinário em recarga! Aguarde mais ~${remH}h para usar novamente.`,
              },
              { status: 400 }
            );
          }
        }

        // Verifica se o alvo realmente tem Barreira ou Espelho ativos (evita desperdício!)
        const hasBarrier = Boolean(
          targetState?.barrier_until && Date.parse(targetState.barrier_until) > nowMs
        );
        const hasMirror = Boolean(
          targetState?.mirror_armed &&
            (!targetState.mirror_until || Date.parse(targetState.mirror_until) > nowMs)
        );
        if (!hasBarrier && !hasMirror) {
          return NextResponse.json(
            {
              error:
                'Este alvo não possui defesas ativas (Barreira de Pétalas ou Espelho de Lycoris) no momento. Nenhum ponto ou recarga foi gasto.',
            },
            { status: 400 }
          );
        }

        const [{ data: attackerWallet }, { data: targetWallet }, { data: invRow }] =
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .select('id, display_nick, balance, total_spent')
              .eq('owner_id', ownerId)
              .eq('id', sid)
              .maybeSingle(),
            supabaseAdmin
              .from('supporter_points')
              .select('id, display_nick')
              .eq('owner_id', ownerId)
              .eq('id', targetId)
              .maybeSingle(),
            supabaseAdmin
              .from('supporter_relic_inventory')
              .select('id, quantity')
              .eq('owner_id', ownerId)
              .eq('supporter_id', sid)
              .eq('relic_key', 'blood_nullifier')
              .maybeSingle(),
          ]);

        if (!attackerWallet || !targetWallet) {
          return NextResponse.json({ error: 'Alvo ou carteira não encontrados.' }, { status: 404 });
        }

        const useInventory = body?.use_inventory !== false;
        let newBalance = Number(attackerWallet.balance || 0);
        let discountUsed = 0;

        if (useInventory && invRow && Number(invRow.quantity || 0) > 0) {
          const { data: decRow } = await supabaseAdmin
            .from('supporter_relic_inventory')
            .update({ quantity: Number(invRow.quantity) - 1, updated_at: nowIso })
            .eq('id', invRow.id)
            .gt('quantity', 0)
            .select('id')
            .maybeSingle();
          if (!decRow) {
            return NextResponse.json({ error: 'Item indisponível na mochila.' }, { status: 409 });
          }
        } else {
          const activeDisc = Number(attackerState?.active_discount_percent || 0);
          const finalCost = applyMerchantDiscount(rule.cost, activeDisc);
          if (activeDisc > 0 && finalCost < rule.cost) discountUsed = activeDisc;
          if (newBalance < finalCost) {
            return NextResponse.json(
              { error: `Saldo insuficiente! Você precisa de ${finalCost} pontos.` },
              { status: 400 }
            );
          }
          newBalance = Math.max(0, newBalance - finalCost);
          await Promise.all([
            supabaseAdmin
              .from('supporter_points')
              .update({
                balance: newBalance,
                total_spent: Number(attackerWallet.total_spent || 0) + finalCost,
                last_activity_at: nowIso,
              })
              .eq('id', sid)
              .eq('owner_id', ownerId),
            finalCost > 0
              ? supabaseAdmin.from('points_ledger').insert({
                  owner_id: ownerId,
                  supporter_id: sid,
                  display_nick: attackerWallet.display_nick,
                  delta: -finalCost,
                  reason: 'grimoire_curse',
                  note: `Anulador Sanguinário contra ${targetWallet.display_nick}${
                    discountUsed > 0 ? ` (-${discountUsed}% OFF)` : ''
                  }`.slice(0, 200),
                  created_at: nowIso,
                })
              : Promise.resolve(),
          ]);
        }

        const removedLabels: string[] = [];
        if (hasBarrier) removedLabels.push('Barreira de Pétalas');
        if (hasMirror) removedLabels.push('Espelho de Lycoris');
        const isAnonymous = Boolean(attackerState?.shadow_veil_armed);
        const disguisedAsId = attackerState?.disguised_as_supporter_id || null;
        const disguisedAsNick = attackerState?.disguised_as_nick || null;
        const actorPublicNick =
          disguisedAsNick || (isAnonymous ? 'Sombra Anônima' : attackerWallet.display_nick);

        const attackerPatch: Record<string, unknown> = {
          owner_id: ownerId,
          supporter_id: sid,
          last_nullifier_at: nowIso,
          daily_actions_date: actionDay.todayBrt,
          daily_actions_used: currentUsedToday + 1,
          updated_at: nowIso,
        };
        if (attackerHadCloak) attackerPatch.cloak_until = null;
        if (isAnonymous) attackerPatch.shadow_veil_armed = false;
        if (disguisedAsId) {
          attackerPatch.disguised_as_supporter_id = null;
          attackerPatch.disguised_as_nick = null;
        }
        if (discountUsed > 0) attackerPatch.active_discount_percent = 0;

        await Promise.all([
          supabaseAdmin
            .from('supporter_grimoire_state')
            .update({
              barrier_until: null,
              mirror_armed: false,
              mirror_until: null,
              updated_at: nowIso,
            })
            .eq('owner_id', ownerId)
            .eq('supporter_id', targetId),
          supabaseAdmin
            .from('supporter_grimoire_state')
            .upsert(attackerPatch, { onConflict: 'owner_id,supporter_id' }),
          supabaseAdmin.from('grimoire_events').insert({
            owner_id: ownerId,
            event_type: 'applied',
            relic_key: 'blood_nullifier',
            actor_nick: actorPublicNick,
            target_nick: targetWallet.display_nick,
            headline: `${actorPublicNick} estilhaçou as defesas de ${targetWallet.display_nick}!`,
            detail: `Anulador Sanguinário desfez: ${removedLabels.join(' + ')} (ignorando o Espelho)!`,
            accent_color: '#9F1239',
          }),
          disguisedAsId || isAnonymous
            ? supabaseAdmin.from('grimoire_curses').insert({
                owner_id: ownerId,
                relic_key: 'blood_nullifier',
                attacker_supporter_id: sid,
                attacker_nick: attackerWallet.display_nick,
                target_supporter_id: targetId,
                target_nick: targetWallet.display_nick,
                power_value: 0,
                status: 'applied',
                is_anonymous: isAnonymous,
                is_reflected: false,
                disguised_as_supporter_id: disguisedAsId,
                disguised_as_nick: disguisedAsNick,
                expires_at: nowIso,
                resolved_at: nowIso,
              })
            : Promise.resolve(),
        ]);

        return NextResponse.json(
          {
            ok: true,
            outcome: 'nullified',
            cloak_dissipated: attackerHadCloak,
            new_balance: newBalance,
            message: `ANULADOR SANGUINÁRIO! Defesas de ${targetWallet.display_nick} desfeitas (${removedLabels.join(
              ' + '
            )})! Você já pode lançar outra maldição em seguida.${
              disguisedAsNick ? ` (Disfarce consumido: atribuído a ${disguisedAsNick}!)` : ''
            }${
              attackerHadCloak ? ' (Seu Manto da Invisibilidade foi dissipado ao atacar!)' : ''
            }`,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('cast_grimoire_curse', {
        p_owner_id: ownerId,
        p_account_id: account.id,
        p_target_supporter_id: targetId,
        p_relic_key: relicKey,
        p_cost: rule.cost,
        p_power: Math.round(Number(rule.power || 1)),
        p_relic_label: relicLabel,
        p_defense_window_hours: config.defense_window_hours,
        p_daily_attack_limit: 9999,
        p_target_cooldown_hours: config.target_cooldown_hours,
        p_use_inventory: body?.use_inventory !== false,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as {
        ok?: boolean;
        error?: string;
        message?: string;
        outcome?: string;
        cloak_dissipated?: boolean;
        stolen_item?: { relic_key?: string; label?: string; kind?: string; discount_percent?: number };
      };
      if (!res?.ok) {
        return NextResponse.json(
          { error: stripEmojis(res?.error) || 'Não foi possível lançar a maldição.' },
          { status: 400 }
        );
      }

      // Contabiliza ação diária unificada (e dissipa Manto se estava ativo!)
      const postAttackPatch: Record<string, unknown> = {
        owner_id: ownerId,
        supporter_id: sid,
        daily_actions_date: actionDay.todayBrt,
        daily_actions_used: currentUsedToday + 1,
        updated_at: nowIso,
      };
      if (attackerHadCloak) {
        postAttackPatch.cloak_until = null;
        res.cloak_dissipated = true;
      }
      await supabaseAdmin
        .from('supporter_grimoire_state')
        .upsert(postAttackPatch, { onConflict: 'owner_id,supporter_id' });

      // Enriquece mensagem de Mãos Leves com o nome amigável do item furtado
      if (res.outcome === 'stolen' && res.stolen_item?.relic_key) {
        const stolenKey = res.stolen_item.relic_key;
        const friendly =
          res.stolen_item.kind === 'ticket'
            ? res.stolen_item.label || 'Selo do Mercador'
            : isValidRelicKey(stolenKey)
            ? formatGrimoireRelicCopy(stolenKey, config.relics_settings[stolenKey]?.power).name
            : stolenKey;
        res.message = `FURTO BEM-SUCEDIDO! Você roubou ${friendly} direto para a sua mochila!`;
      } else if (res.message) {
        res.message = stripEmojis(res.message);
      }

      if (attackerHadCloak && res.message) {
        res.message = `${res.message} (Seu Manto da Invisibilidade foi dissipado ao atacar!)`;
      }

      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 5) Responder a uma maldição pairando (Revidar com Espelho / Purificar consomem 1 ação; Pagar Pedágio do Selo continua livre)
    if (action === 'respond_curse') {
      const responseAction = String(body?.response_action || '').trim();
      const curseId = body?.curse_id ? String(body.curse_id).trim() : null;

      if (!['reflect', 'purify', 'pay_seal'].includes(responseAction)) {
        return NextResponse.json({ error: 'Ação de defesa inválida.' }, { status: 400 });
      }

      const defenseRule =
        responseAction === 'reflect'
          ? config.relics_settings.lycoris_mirror
          : config.relics_settings.petal_barrier;

      if (responseAction !== 'pay_seal' && !defenseRule?.enabled) {
        return NextResponse.json(
          { error: 'Esta defesa está desativada pelo streamer nesta loja.' },
          { status: 403 }
        );
      }

      const sid = account.supporter_id;
      const consumesAction = responseAction === 'reflect' || responseAction === 'purify';
      const actionDay = getBrazilDayWindow();
      let currentUsedToday = 0;

      if (consumesAction) {
        const { data: actionState } = await supabaseAdmin
          .from('supporter_grimoire_state')
          .select('daily_actions_date, daily_actions_used, last_nullifier_at')
          .eq('owner_id', ownerId)
          .eq('supporter_id', sid)
          .maybeSingle();
        currentUsedToday = await getUnifiedActionsUsedToday(
          ownerId,
          sid,
          actionState,
          actionDay.todayBrt,
          actionDay.startBrtUtc
        );
        if (currentUsedToday >= config.daily_attack_limit) {
          return NextResponse.json(
            {
              error: `Você atingiu o limite diário de ${config.daily_attack_limit} ações no Grimório hoje (renova à 00h BRT). Guarde uma ação ou use o Luar Carmesim para se defender!`,
            },
            { status: 400 }
          );
        }
      }

      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('respond_grimoire_curse', {
        p_owner_id: ownerId,
        p_account_id: account.id,
        p_curse_id: curseId,
        p_action: responseAction,
        p_defense_cost: defenseRule?.cost ?? 0,
        p_barrier_hours: config.relics_settings.petal_barrier?.power ?? 24,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; message?: string };
      if (!res?.ok) {
        return NextResponse.json(
          { error: stripEmojis(res?.error) || 'Não foi possível concluir a defesa.' },
          { status: 400 }
        );
      }
      if (consumesAction) {
        await recordUnifiedDailyAction(ownerId, sid, actionDay.todayBrt, currentUsedToday + 1);
      }
      if (res.message) res.message = stripEmojis(res.message);
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 6) Salvar Aliado sob ataque usando a própria Barreira de Pétalas (consome 1 ação diária)
    if (action === 'save_ally') {
      const curseId = String(body?.curse_id || '').trim();
      if (!curseId) {
        return NextResponse.json({ error: 'Maldição não informada.' }, { status: 400 });
      }

      const barrierRule = config.relics_settings.petal_barrier;
      if (!barrierRule?.enabled) {
        return NextResponse.json(
          { error: 'A Barreira de Pétalas está desativada nesta loja.' },
          { status: 403 }
        );
      }

      const sid = account.supporter_id;
      const actionDay = getBrazilDayWindow();
      const { data: saviorState } = await supabaseAdmin
        .from('supporter_grimoire_state')
        .select('daily_actions_date, daily_actions_used, last_nullifier_at')
        .eq('owner_id', ownerId)
        .eq('supporter_id', sid)
        .maybeSingle();
      const currentUsedToday = await getUnifiedActionsUsedToday(
        ownerId,
        sid,
        saviorState,
        actionDay.todayBrt,
        actionDay.startBrtUtc
      );
      if (currentUsedToday >= config.daily_attack_limit) {
        return NextResponse.json(
          {
            error: `Você já atingiu o limite diário de ${config.daily_attack_limit} ações no Grimório hoje (renova à 00h).`,
          },
          { status: 400 }
        );
      }

      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('save_ally_grimoire_curse', {
        p_owner_id: ownerId,
        p_account_id: account.id,
        p_curse_id: curseId,
        p_cost: barrierRule.cost ?? 100,
        p_use_inventory: body?.use_inventory !== false,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; message?: string };
      if (!res?.ok) {
        return NextResponse.json(
          { error: stripEmojis(res?.error) || 'Não foi possível salvar o aliado.' },
          { status: 400 }
        );
      }
      await recordUnifiedDailyAction(ownerId, sid, actionDay.todayBrt, currentUsedToday + 1);
      if (res.message) res.message = stripEmojis(res.message);
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro ao executar ação no Grimório.' }, { status: 500 });
  }
}
