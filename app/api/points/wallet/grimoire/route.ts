import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import {
  getOrCreateGrimoireConfig,
  GRIMOIRE_RELIC_MAP,
  formatGrimoireRelicCopy,
  isValidRelicKey,
  resolveExpiredCursesForOwner,
} from '@/lib/grimoire';

export const dynamic = 'force-dynamic';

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

    const [config, { data: events }, { data: allPendingCurses }, account] = await Promise.all([
      getOrCreateGrimoireConfig(ownerId),
      supabaseAdmin
        .from('grimoire_events')
        .select('*')
        .eq('owner_id', ownerId)
        .neq('event_type', 'test')
        .order('created_at', { ascending: false })
        .limit(20),
      supabaseAdmin
        .from('grimoire_curses')
        .select(
          'id, relic_key, attacker_nick, target_supporter_id, target_nick, power_value, is_anonymous, expires_at, created_at'
        )
        .eq('owner_id', ownerId)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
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

    // Mural ao vivo "Sob Ataque Agora" (sempre mascara atacante quando is_anonymous = true)
    const activeCursesBoard = (allPendingCurses || []).map((c) => ({
      id: c.id,
      relic_key: c.relic_key,
      attacker_nick: c.is_anonymous ? 'Sombra Anônima' : c.attacker_nick,
      target_supporter_id: c.target_supporter_id,
      target_nick: c.target_nick,
      power_value: Number(c.power_value || 0),
      is_anonymous: Boolean(c.is_anonymous),
      expires_at: c.expires_at,
      created_at: c.created_at,
    }));

    // Lista de potenciais alvos (apoiadores desta loja)
    const { data: rawTargets } = await supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .limit(150);

    const targets = (rawTargets || []).map((t) => ({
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
            .eq('actor_nick', myWalletNick)
            .order('created_at', { ascending: false })
            .limit(30),
          supabaseAdmin
            .from('grimoire_events')
            .select('*')
            .eq('owner_id', ownerId)
            .neq('event_type', 'test')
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

      state = stateRow
        ? {
            barrier_until: stateRow.barrier_until || null,
            mirror_armed: mirrorStillValid,
            mirror_until: mirrorStillValid ? stateRow.mirror_until || null : null,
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
            active_discount_percent: Number(stateRow.active_discount_percent || 0),
          }
        : {
            barrier_until: null,
            mirror_armed: false,
            mirror_until: null,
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
            active_discount_percent: 0,
          };

      // Mascara atacante real nas maldições recebidas quando is_anonymous = true (nunca vaza ao cliente!)
      incomingCurses = (incoming || []).map((c) =>
        c.is_anonymous
          ? { ...c, attacker_supporter_id: '', attacker_nick: 'Sombra Anônima' }
          : c
      );
      outgoingCurses = outgoing || [];
      recentResolvedAgainstMe = (recentHit || []).map((c) =>
        c.is_anonymous && c.status !== 'reflected'
          ? { ...c, attacker_supporter_id: '', attacker_nick: 'Sombra Anônima' }
          : c
      );

      const nowBrt = new Date(Date.now() - 3 * 60 * 60 * 1000);
      const startBrtUtc = new Date(
        Date.UTC(nowBrt.getUTCFullYear(), nowBrt.getUTCMonth(), nowBrt.getUTCDate(), 3, 0, 0)
      ).toISOString();
      const { count } = await supabaseAdmin
        .from('grimoire_curses')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', ownerId)
        .eq('attacker_supporter_id', sid)
        .eq('is_reflected', false)
        .gte('created_at', startBrtUtc);

      attacksUsedToday = Number(count || 0);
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
        return NextResponse.json({ error: res?.error || 'Não foi possível ativar.' }, { status: 400 });
      }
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

    // 4) Lançar maldição ou Mãos Leves contra outro participante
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
      const relicLabel = formatGrimoireRelicCopy(relicKey, rule?.power).name;
      if (!rule?.enabled) {
        return NextResponse.json(
          { error: `${relicLabel} está desativada nesta loja.` },
          { status: 403 }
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
        p_daily_attack_limit: config.daily_attack_limit,
        p_target_cooldown_hours: config.target_cooldown_hours,
        p_use_inventory: body?.use_inventory !== false,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as {
        ok?: boolean;
        error?: string;
        message?: string;
        outcome?: string;
        stolen_item?: { relic_key?: string; label?: string; kind?: string; discount_percent?: number };
      };
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Não foi possível lançar a maldição.' }, { status: 400 });
      }

      // Enriquece mensagem de Mãos Leves com o nome amigável do item furtado
      if (res.outcome === 'stolen' && res.stolen_item?.relic_key) {
        const stolenKey = res.stolen_item.relic_key;
        const friendly =
          res.stolen_item.kind === 'ticket'
            ? `🎟️ ${res.stolen_item.label || 'Selo do Mercador'}`
            : isValidRelicKey(stolenKey)
            ? `${GRIMOIRE_RELIC_MAP[stolenKey].emoji} ${
                formatGrimoireRelicCopy(stolenKey, config.relics_settings[stolenKey]?.power).name
              }`
            : stolenKey;
        res.message = `🧤 FURTO BEM-SUCEDIDO! Você roubou ${friendly} direto para a sua mochila!`;
      }

      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 5) Responder a uma maldição pairando (Revidar com Espelho / Purificar / Quebrar Selo)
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
          { error: res?.error || 'Não foi possível concluir a defesa.' },
          { status: 400 }
        );
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 6) Salvar Aliado sob ataque usando a própria Barreira de Pétalas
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
          { error: res?.error || 'Não foi possível salvar o aliado.' },
          { status: 400 }
        );
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro ao executar ação no Grimório.' }, { status: 500 });
  }
}
