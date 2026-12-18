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

    const [config, { data: events }, account] = await Promise.all([
      getOrCreateGrimoireConfig(ownerId),
      supabaseAdmin
        .from('grimoire_events')
        .select('*')
        .eq('owner_id', ownerId)
        .neq('event_type', 'test')
        .order('created_at', { ascending: false })
        .limit(20),
      resolveAuthenticatedSupporter(request, ownerId),
    ]);

    if (!config.is_enabled) {
      return NextResponse.json(
        {
          enabled: false,
          owner_id: ownerId,
          config,
          events: [],
          inventory: {},
          state: null,
          incomingCurses: [],
          outgoingCurses: [],
          recentResolvedAgainstMe: [],
          targets: [],
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Lista de potenciais alvos (apoiadores desta loja com saldo ou check-in)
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
    let state: Record<string, unknown> | null = null;
    let incomingCurses: unknown[] = [];
    let outgoingCurses: unknown[] = [];
    let recentResolvedAgainstMe: unknown[] = [];
    let myEvents: Record<string, unknown>[] = [];
    let myWalletNick: string | null = null;
    let attacksUsedToday = 0;

    if (account && account.link_status === 'linked' && account.supporter_id) {
      const sid = account.supporter_id;
      const [
        { data: walletRow },
        { data: invRows },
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

      state = stateRow
        ? {
            barrier_until: stateRow.barrier_until || null,
            mirror_armed: Boolean(stateRow.mirror_armed),
            elixir_2x_active: Boolean(stateRow.elixir_2x_active),
            fog_active: Boolean(stateRow.fog_active),
            blood_seal_active: Boolean(stateRow.blood_seal_active),
            blood_seal_curse_id: stateRow.blood_seal_curse_id || null,
            blood_seal_toll: Number(stateRow.blood_seal_toll || 0),
            blood_seal_attacker_nick: stateRow.blood_seal_attacker_nick || null,
            last_eclipse_at: stateRow.last_eclipse_at || null,
          }
        : {
            barrier_until: null,
            mirror_armed: false,
            elixir_2x_active: false,
            fog_active: false,
            blood_seal_active: false,
            blood_seal_curse_id: null,
            blood_seal_toll: 0,
            blood_seal_attacker_nick: null,
            last_eclipse_at: null,
          };

      incomingCurses = incoming || [];
      outgoingCurses = outgoing || [];
      recentResolvedAgainstMe = recentHit || [];

      // Conta ataques feitos hoje (BRT aproximado via offset -03:00 para exibição na UI; validação real é na RPC)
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
        state,
        incomingCurses,
        outgoingCurses,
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
      const rule = config.relics_settings[relicKey];
      const meta = GRIMOIRE_RELIC_MAP[relicKey];
      const relicLabel = formatGrimoireRelicCopy(relicKey, rule?.power).name;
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
      const res = rpcRes as { ok?: boolean; error?: string; new_balance?: number; quantity?: number };
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Não foi possível comprar.' }, { status: 400 });
      }
      return NextResponse.json(
        {
          ok: true,
          message: `${meta.emoji} ${relicLabel} adicionada à sua mochila!`,
          new_balance: res.new_balance,
          quantity: res.quantity,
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
      const relicLabel = formatGrimoireRelicCopy(relicKey, rule?.power).name;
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
          p_power: rule.power,
          p_relic_label: relicLabel,
          p_use_inventory: body?.use_inventory !== false,
        }
      );

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; message?: string; new_balance?: number };
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Não foi possível ativar.' }, { status: 400 });
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 3) Lançar maldição contra outro participante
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
        p_power: rule.power,
        p_relic_label: relicLabel,
        p_defense_window_hours: config.defense_window_hours,
        p_daily_attack_limit: config.daily_attack_limit,
        p_target_cooldown_hours: config.target_cooldown_hours,
        p_use_inventory: body?.use_inventory !== false,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; message?: string };
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Não foi possível lançar a maldição.' }, { status: 400 });
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    // 4) Responder a uma maldição pairando (Revidar com Espelho / Purificar / Quebrar Selo)
    if (action === 'respond_curse') {
      const responseAction = String(body?.response_action || '').trim();
      const curseId = body?.curse_id ? String(body.curse_id).trim() : null;

      if (!['reflect', 'purify', 'pay_seal'].includes(responseAction)) {
        return NextResponse.json({ error: 'Ação de defesa inválida.' }, { status: 400 });
      }

      const mirrorRule = config.relics_settings.lycoris_mirror;
      const barrierRule = config.relics_settings.petal_barrier;

      if (responseAction === 'reflect' && !mirrorRule?.enabled) {
        return NextResponse.json(
          { error: 'O Espelho de Lycoris está desativado nesta loja.' },
          { status: 403 }
        );
      }
      if (responseAction === 'purify' && !barrierRule?.enabled) {
        return NextResponse.json(
          { error: 'A Barreira de Pétalas está desativada nesta loja.' },
          { status: 403 }
        );
      }

      const defenseCost = responseAction === 'reflect' ? mirrorRule.cost : barrierRule.cost;

      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('respond_grimoire_curse', {
        p_owner_id: ownerId,
        p_account_id: account.id,
        p_curse_id: curseId,
        p_action: responseAction,
        p_defense_cost: defenseCost,
        p_barrier_hours: barrierRule.power,
      });

      if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      const res = rpcRes as { ok?: boolean; error?: string; message?: string };
      if (!res?.ok) {
        return NextResponse.json({ error: res?.error || 'Não foi possível responder à maldição.' }, { status: 400 });
      }
      return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: 'Erro ao processar ação do Grimório.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
