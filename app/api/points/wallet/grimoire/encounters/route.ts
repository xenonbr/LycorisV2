import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { getOrCreateGrimoireConfig } from '@/lib/grimoire';
import { getOrCreatePointsConfig } from '@/lib/points';
import {
  depositPointsToJar,
  getEffectiveJarName,
  getJarConfigReadOnly,
} from '@/lib/pointsJar';
import {
  EncounterOutcomeDef,
  GRIMOIRE_ENCOUNTER_CATALOG,
  GRIMOIRE_ENCOUNTER_MAP,
  GRIMOIRE_ENTITY_META,
  GrimoireEncounterDef,
  interpolateEncounterText,
  scaleEncounterPoints,
} from '@/lib/grimoireEvents';

export const dynamic = 'force-dynamic';

function secureRandomFloat(): number {
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  return ((buf[0] >>> 5) * 67108864 + (buf[1] >>> 6)) / 9007199254740992;
}

function pickWeightedOutcome(outcomes: EncounterOutcomeDef[]): EncounterOutcomeDef {
  const total = outcomes.reduce((acc, o) => acc + Math.max(1, o.weight), 0);
  let r = secureRandomFloat() * total;
  for (const o of outcomes) {
    r -= Math.max(1, o.weight);
    if (r <= 0) return o;
  }
  return outcomes[outcomes.length - 1];
}

function getBrtDayStartIso(): string {
  const now = new Date();
  const brt = new Date(now.getTime() - 3 * 3600_000);
  const y = brt.getUTCFullYear();
  const m = String(brt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(brt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}T00:00:00-03:00`;
}

function formatEncounterForClient(
  row: {
    id: string;
    event_key: string;
    entity_key: string;
    supporter_nick: string;
    context_data?: Record<string, unknown> | null;
    expires_at: string;
    created_at: string;
  },
  def: GrimoireEncounterDef,
  currencyName: string,
  multiplier: number,
  currentBalance: number,
  jarName: string
) {
  const ctx = (row.context_data || {}) as Record<string, unknown>;
  const vars = {
    player: row.supporter_nick,
    currency: currencyName,
    streak: Number(ctx.streak || 0),
    lastAttacker: typeof ctx.lastAttacker === 'string' ? ctx.lastAttacker : 'um rival das sombras',
    jarName: jarName || (typeof ctx.jarName === 'string' ? ctx.jarName : 'Jarro das Lamentações'),
  };

  return {
    id: row.id,
    event_key: def.key,
    entity_key: def.entityKey,
    entity_name: def.entityName,
    entity_title: GRIMOIRE_ENTITY_META[def.entityKey].title,
    accent_color: GRIMOIRE_ENTITY_META[def.entityKey].accent,
    title: def.title,
    rarity: def.rarity,
    narrative: interpolateEncounterText(def.narrative, vars),
    expires_at: row.expires_at,
    created_at: row.created_at,
    options: def.options.map((opt) => {
      const scaledMin =
        opt.minBalance && opt.minBalance > 0
          ? Math.max(1, Math.round(opt.minBalance * multiplier))
          : 0;
      return {
        key: opt.key,
        label: interpolateEncounterText(opt.label, vars),
        hint: interpolateEncounterText(opt.hint, vars),
        minBalance: scaledMin,
        canAfford: scaledMin <= 0 || currentBalance >= scaledMin,
        isSafeDecline: Boolean(opt.isSafeDecline),
      };
    }),
  };
}

/**
 * GET /api/points/wallet/grimoire/encounters?shop_key=...&trigger=1
 * - Expira encontros vencidos
 * - Retorna encontro pendente atual (se houver)
 * - Se trigger=1 e elegível (chance %, limite diário, cooldown), sorteia um novo Chamado do Jardim Carmesim
 */
export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const url = new URL(request.url);
    const shopKey = String(url.searchParams.get('shop_key') || '').trim();
    const shouldTrigger = url.searchParams.get('trigger') === '1';

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    const ownerId = shop.owner_id;
    const [config, account, pointsCfg, jarCfg] = await Promise.all([
      getOrCreateGrimoireConfig(ownerId),
      resolveAuthenticatedSupporter(request, ownerId),
      getOrCreatePointsConfig(ownerId),
      getJarConfigReadOnly(ownerId).catch(() => null),
    ]);

    if (!account || !account.supporter_id) {
      return NextResponse.json(
        { enabled: Boolean(config.is_enabled && config.random_events_enabled), encounter: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (!config.is_enabled || !config.random_events_enabled) {
      return NextResponse.json(
        { enabled: false, encounter: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const supporterId = account.supporter_id;
    const currencyName = String(pointsCfg?.currency_name || 'Lycoris');
    const jarEnabled = Boolean(jarCfg?.enabled);
    const jarFillPercent =
      jarCfg && jarCfg.break_target_points > 0
        ? Math.min(100, Math.round((jarCfg.current_points / jarCfg.break_target_points) * 100))
        : 0;
    const jarName = getEffectiveJarName(jarCfg?.jar_name, currencyName);
    const nowIso = new Date().toISOString();

    // 1) Expira encontros vencidos deste usuário
    await supabaseAdmin
      .from('grimoire_encounters')
      .update({ status: 'expired' })
      .eq('owner_id', ownerId)
      .eq('supporter_id', supporterId)
      .eq('status', 'pending')
      .lte('expires_at', nowIso);

    // 2) Busca carteira + encontro pendente existente
    const [{ data: wallet }, { data: existingPending }] = await Promise.all([
      supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, balance')
        .eq('owner_id', ownerId)
        .eq('id', supporterId)
        .maybeSingle(),
      supabaseAdmin
        .from('grimoire_encounters')
        .select('*')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('status', 'pending')
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!wallet) {
      return NextResponse.json(
        { enabled: true, encounter: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const currentBalance = Number(wallet.balance || 0);
    const mult = Number(config.random_events_points_multiplier || 1);

    if (existingPending) {
      const def = GRIMOIRE_ENCOUNTER_MAP[existingPending.event_key];
      if (def) {
        return NextResponse.json(
          {
            enabled: true,
            newlyTriggered: false,
            encounter: formatEncounterForClient(
              existingPending,
              def,
              currencyName,
              mult,
              currentBalance,
              jarName
            ),
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    if (!shouldTrigger || config.random_events_chance_percent <= 0) {
      return NextResponse.json(
        { enabled: true, encounter: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 3) Verifica limite diário e cooldown
    const dayStartIso = getBrtDayStartIso();
    const [{ count: todayCount }, { data: lastEnc }] = await Promise.all([
      supabaseAdmin
        .from('grimoire_encounters')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .gte('created_at', dayStartIso),
      supabaseAdmin
        .from('grimoire_encounters')
        .select('created_at')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if ((todayCount || 0) >= config.random_events_daily_limit) {
      return NextResponse.json(
        { enabled: true, encounter: null, reason: 'daily_limit' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (lastEnc && config.random_events_cooldown_hours > 0) {
      const elapsedMs = Date.now() - Date.parse(lastEnc.created_at);
      if (elapsedMs < config.random_events_cooldown_hours * 3600_000) {
        return NextResponse.json(
          { enabled: true, encounter: null, reason: 'cooldown' },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    // 4) Rolagem justa de chance %
    const roll = secureRandomFloat() * 100;
    if (roll >= config.random_events_chance_percent) {
      return NextResponse.json(
        { enabled: true, encounter: null, reason: 'no_roll' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 5) Monta contexto real do jogador (ofensiva, ataques recentes, itens na mochila e status do Jarro)
    const disabledSet = new Set(config.random_events_disabled_keys || []);
    const enabledCatalog = GRIMOIRE_ENCOUNTER_CATALOG.filter((e) => {
      if (disabledSet.has(e.key)) return false;
      if (e.contextTag === 'jar_active' && !jarEnabled) return false;
      if (e.contextTag === 'jar_high' && (!jarEnabled || jarFillPercent < 70)) return false;
      return true;
    });
    if (enabledCatalog.length === 0) {
      return NextResponse.json(
        { enabled: true, encounter: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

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

    const currentStreak = Number(streakRow?.streak_day || 0);
    const hasRecentAttack = Boolean(
      recentCurse && Date.now() - Date.parse(recentCurse.created_at) <= 72 * 3600_000
    );
    const lastAttacker = recentCurse
      ? recentCurse.is_anonymous
        ? 'Sombra Anônima'
        : recentCurse.attacker_nick
      : 'um rival das sombras';
    const hasBagItems = (invRows || []).length > 0;

    // Prioriza eventos que combinam com o momento atual do jogador (mas nunca obriga)
    const weightedPool: Array<{ def: GrimoireEncounterDef; weight: number }> = [];
    for (const def of enabledCatalog) {
      if (def.contextTag === 'recent_attack' && !hasRecentAttack) continue;
      if (def.contextTag === 'high_streak' && currentStreak < 3) continue;
      if (def.contextTag === 'has_bag_items' && !hasBagItems) continue;
      if (def.contextTag === 'jar_active' && !jarEnabled) continue;
      if (def.contextTag === 'jar_high' && (!jarEnabled || jarFillPercent < 70)) continue;

      let w = def.rarity === 'legendary' ? 2 : def.rarity === 'rare' ? 4 : 6;
      if (def.contextTag) w += 4; // destaque narrativo quando combina com o contexto
      weightedPool.push({ def, weight: w });
    }

    const poolToUse =
      weightedPool.length > 0
        ? weightedPool
        : enabledCatalog.map((def) => ({ def, weight: 1 }));
    const totalW = poolToUse.reduce((acc, p) => acc + p.weight, 0);
    let pickR = secureRandomFloat() * totalW;
    let chosenDef = poolToUse[poolToUse.length - 1].def;
    for (const item of poolToUse) {
      pickR -= item.weight;
      if (pickR <= 0) {
        chosenDef = item.def;
        break;
      }
    }

    const expiresAt = new Date(Date.now() + 6 * 3600_000).toISOString(); // expira em 6 horas
    const contextData = {
      streak: currentStreak,
      lastAttacker,
      hasBagItems,
      jarName,
    };

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('grimoire_encounters')
      .insert({
        owner_id: ownerId,
        supporter_id: supporterId,
        supporter_nick: wallet.display_nick,
        event_key: chosenDef.key,
        entity_key: chosenDef.entityKey,
        context_data: contextData,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      console.error('Erro ao criar grimoire_encounter:', insertErr);
      return NextResponse.json(
        { enabled: true, encounter: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        enabled: true,
        newlyTriggered: true,
        encounter: formatEncounterForClient(
          inserted,
          chosenDef,
          currencyName,
          mult,
          currentBalance,
          jarName
        ),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Erro em GET /api/points/wallet/grimoire/encounters:', err);
    return NextResponse.json({ error: 'Erro ao consultar eventos do Grimório.' }, { status: 500 });
  }
}

/**
 * POST /api/points/wallet/grimoire/encounters
 * Body: { shop_key, encounter_id, option_key }
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const shopKey = String(body?.shop_key || '').trim();
    const encounterId = String(body?.encounter_id || '').trim();
    const optionKey = String(body?.option_key || '').trim();

    if (!shopKey || !encounterId || !optionKey) {
      return NextResponse.json({ error: 'Dados incompletos para responder ao chamado.' }, { status: 400 });
    }

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    const ownerId = shop.owner_id;
    const account = await resolveAuthenticatedSupporter(request, ownerId);
    if (!account || !account.supporter_id) {
      return NextResponse.json({ error: 'Faça login e vincule sua carteira.' }, { status: 401 });
    }

    const supporterId = account.supporter_id;
    const [config, pointsCfg, jarCfg, { data: enc }, { data: wallet }] = await Promise.all([
      getOrCreateGrimoireConfig(ownerId),
      getOrCreatePointsConfig(ownerId),
      getJarConfigReadOnly(ownerId).catch(() => null),
      supabaseAdmin
        .from('grimoire_encounters')
        .select('*')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('id', encounterId)
        .maybeSingle(),
      supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, balance, total_earned, total_spent')
        .eq('owner_id', ownerId)
        .eq('id', supporterId)
        .maybeSingle(),
    ]);

    if (!enc || !wallet) {
      return NextResponse.json({ error: 'Chamado não encontrado.' }, { status: 404 });
    }

    if (enc.status !== 'pending') {
      return NextResponse.json(
        { error: 'Este chamado já foi respondido ou expirou.' },
        { status: 409 }
      );
    }

    if (Date.parse(enc.expires_at) <= Date.now()) {
      await supabaseAdmin
        .from('grimoire_encounters')
        .update({ status: 'expired' })
        .eq('id', enc.id)
        .eq('owner_id', ownerId);
      return NextResponse.json({ error: 'Este chamado do Grimório expirou.' }, { status: 410 });
    }

    const def = GRIMOIRE_ENCOUNTER_MAP[enc.event_key];
    if (!def) {
      return NextResponse.json({ error: 'Evento inválido.' }, { status: 400 });
    }

    const option = def.options.find((o) => o.key === optionKey);
    if (!option) {
      return NextResponse.json({ error: 'Opção inválida.' }, { status: 400 });
    }

    const mult = Number(config.random_events_points_multiplier || 1);
    const currencyName = String(pointsCfg?.currency_name || 'Lycoris');
    const jarName = getEffectiveJarName(jarCfg?.jar_name, currencyName);
    const currentBalance = Number(wallet.balance || 0);
    const minRequired =
      option.minBalance && option.minBalance > 0
        ? Math.max(1, Math.round(option.minBalance * mult))
        : 0;

    if (minRequired > 0 && currentBalance < minRequired) {
      return NextResponse.json(
        {
          error: `Você precisa de pelo menos ${minRequired.toLocaleString('pt-BR')} ${currencyName} para escolher esta opção.`,
        },
        { status: 400 }
      );
    }

    // Rolagem justa do desfecho
    const outcome = pickWeightedOutcome(option.outcomes);
    const customOverride = config.random_events_overrides?.[def.key]?.[outcome.key];
    const rawDelta =
      typeof customOverride === 'number' && Number.isFinite(customOverride)
        ? Math.round(customOverride)
        : scaleEncounterPoints(outcome.pointsDelta, mult);

    // Proteção absoluta: saldo NUNCA fica negativo (trava em 0)
    const appliedDelta = rawDelta < 0 ? -Math.min(currentBalance, Math.abs(rawDelta)) : rawDelta;
    const nextBalance = Math.max(0, currentBalance + appliedDelta);
    const lostPoints = appliedDelta < 0 ? Math.abs(appliedDelta) : 0;
    const bonusJarPoints =
      outcome.jarBonusPoints && outcome.jarBonusPoints > 0
        ? scaleEncounterPoints(outcome.jarBonusPoints, mult)
        : 0;
    const totalToJar = lostPoints + bonusJarPoints;

    const ctx = (enc.context_data || {}) as Record<string, unknown>;
    const summaryText = interpolateEncounterText(outcome.summary, {
      player: wallet.display_nick,
      currency: currencyName,
      streak: Number(ctx.streak || 0),
      lastAttacker:
        typeof ctx.lastAttacker === 'string' ? ctx.lastAttacker : 'um rival das sombras',
      jarName,
      points: Math.abs(appliedDelta !== 0 ? appliedDelta : rawDelta),
    });

    // Marca encontro como resolvido primeiro (previne double-submit por race condition)
    const { data: updatedEnc, error: lockErr } = await supabaseAdmin
      .from('grimoire_encounters')
      .update({
        status: 'resolved',
        chosen_option_key: option.key,
        outcome_key: outcome.key,
        outcome_summary: summaryText,
        points_delta: appliedDelta,
        reward_relic_key: outcome.grantRelicKey || null,
        resolved_at: new Date().toISOString(),
      })
      .eq('id', enc.id)
      .eq('owner_id', ownerId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (lockErr || !updatedEnc) {
      return NextResponse.json(
        { error: 'Este chamado já foi processado.' },
        { status: 409 }
      );
    }

    // 1) Atualiza saldo e registra no extrato (points_ledger)
    if (appliedDelta !== 0) {
      const nextEarned =
        Number(wallet.total_earned || 0) + (appliedDelta > 0 ? appliedDelta : 0);
      const nextSpent =
        Number(wallet.total_spent || 0) + (appliedDelta < 0 ? Math.abs(appliedDelta) : 0);

      await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .update({
            balance: nextBalance,
            total_earned: nextEarned,
            total_spent: nextSpent,
            last_activity_at: new Date().toISOString(),
          })
          .eq('id', supporterId)
          .eq('owner_id', ownerId),
        supabaseAdmin.from('points_ledger').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          display_nick: wallet.display_nick,
          delta: appliedDelta,
          reason: 'grimoire_encounter',
          note: `Grimório (${def.entityName}): ${def.title}`.slice(0, 200),
          created_at: new Date().toISOString(),
        }),
      ]);
    }

    // 1b) Redireciona 100% das perdas e bônus temáticos para o Jarro (se ativo)
    let jarDeposit: Awaited<ReturnType<typeof depositPointsToJar>> | null = null;
    let jarBroke = false;
    let finalBalance = nextBalance;
    if (totalToJar > 0 && jarCfg?.enabled) {
      jarDeposit = await depositPointsToJar({
        ownerId,
        points: totalToJar,
        source: 'grimoire_encounter',
        sourceNick: wallet.display_nick,
        note: `${def.title} (${def.entityName})`.slice(0, 140),
        currencyName,
      });
      jarBroke = Boolean(jarDeposit?.auto_break_result?.ok);
      if (jarBroke) {
        const { data: refreshedWallet } = await supabaseAdmin
          .from('supporter_points')
          .select('balance')
          .eq('owner_id', ownerId)
          .eq('id', supporterId)
          .maybeSingle();
        if (refreshedWallet && Number.isFinite(Number(refreshedWallet.balance))) {
          finalBalance = Number(refreshedWallet.balance);
        }
      }
    }

    // 2) Concede relíquia na mochila (se houver)
    if (outcome.grantRelicKey) {
      const { data: existingInv } = await supabaseAdmin
        .from('supporter_relic_inventory')
        .select('id, quantity')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('relic_key', outcome.grantRelicKey)
        .maybeSingle();

      if (existingInv) {
        await supabaseAdmin
          .from('supporter_relic_inventory')
          .update({
            quantity: Number(existingInv.quantity || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingInv.id)
          .eq('owner_id', ownerId);
      } else {
        await supabaseAdmin.from('supporter_relic_inventory').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          relic_key: outcome.grantRelicKey,
          quantity: 1,
        });
      }
    }

    // 3) Concede Selo do Mercador (% OFF) (se houver)
    if (outcome.grantDiscountPercent && outcome.grantDiscountPercent > 0) {
      await supabaseAdmin.from('supporter_discount_tickets').insert({
        owner_id: ownerId,
        supporter_id: supporterId,
        discount_percent: Math.min(90, Math.max(5, Math.round(outcome.grantDiscountPercent))),
        source: 'grimoire_encounter',
      });
    }

    // 4) Concede Buff ativo (se houver)
    if (outcome.grantBuff) {
      const statePatch: Record<string, unknown> = {
        owner_id: ownerId,
        supporter_id: supporterId,
        updated_at: new Date().toISOString(),
      };
      if (outcome.grantBuff === 'barrier_6h') {
        statePatch.barrier_until = new Date(Date.now() + 6 * 3600_000).toISOString();
      } else if (outcome.grantBuff === 'elixir_2x') {
        statePatch.elixir_2x_active = true;
      } else if (outcome.grantBuff === 'mirror_24h') {
        statePatch.mirror_armed = true;
        statePatch.mirror_until = new Date(Date.now() + 24 * 3600_000).toISOString();
      } else if (outcome.grantBuff === 'shadow_veil') {
        statePatch.shadow_veil_armed = true;
      }
      await supabaseAdmin
        .from('supporter_grimoire_state')
        .upsert(statePatch, { onConflict: 'owner_id,supporter_id' });
    }

    const jarDisplayName = jarDeposit?.jar_name || jarName;

    // 5) Registra nas Crônicas Globais & Pessoais (exceto recusa neutra sem efeito)
    if (!option.isSafeDecline) {
      const entityAccent = GRIMOIRE_ENTITY_META[def.entityKey].accent;
      const jarSuffix =
        jarDeposit?.ok && totalToJar > 0
          ? ` • +${totalToJar.toLocaleString('pt-BR')} ${currencyName} foram para ${jarDisplayName}${
              jarBroke ? ' e quebraram o jarro!' : '.'
            }`
          : '';
      await supabaseAdmin.from('grimoire_events').insert({
        owner_id: ownerId,
        event_type: 'encounter',
        relic_key: def.entityKey,
        actor_nick: wallet.display_nick,
        target_nick: def.entityName,
        headline: `${wallet.display_nick} • ${def.title} (${def.entityName})`,
        detail: `${summaryText}${jarSuffix}`,
        accent_color: entityAccent,
      });
    }

    return NextResponse.json(
      {
        ok: true,
        isPositive: outcome.isPositive,
        isSafeDecline: Boolean(option.isSafeDecline),
        pointsDelta: appliedDelta,
        newBalance: finalBalance,
        rewardRelicKey: outcome.grantRelicKey || null,
        rewardDiscountPercent: outcome.grantDiscountPercent || 0,
        rewardBuff: outcome.grantBuff || null,
        jarPointsAdded: jarDeposit?.ok ? totalToJar : 0,
        jarName: jarDisplayName,
        jarBroke,
        jarBreakResult: jarBroke ? jarDeposit?.auto_break_result : null,
        summary: summaryText,
        entityKey: def.entityKey,
        entityName: def.entityName,
        title: def.title,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Erro em POST /api/points/wallet/grimoire/encounters:', err);
    return NextResponse.json({ error: 'Erro ao resolver chamado do Grimório.' }, { status: 500 });
  }
}
