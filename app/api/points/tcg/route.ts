import { readFile } from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import {
  TCG_RARITIES,
  getOrCreateTcgConfig,
  isMissingTableError,
  isValidTcgRarity,
  normalizeDisenchantValues,
  normalizeIntArray,
  normalizeRarityOdds,
  normalizeTcgConfig,
} from '@/lib/tcg';
import {
  TCG_PRIVATE_BUCKET,
  TCG_PRIVATE_PREFIX,
  TCG_PUBLIC_MEDIA_BUCKET,
  ensurePrivateTcgBucket,
  extractPrivateTcgPath,
  extractPublicLycorisMediaPath,
  isPrivateTcgImageUrl,
  normalizeStoredTcgImageUrl,
  resolveSignedTcgImageUrl,
  sanitizeStorageSegment,
  signTcgImageUrlMap,
} from '@/lib/tcgStorage';

export const dynamic = 'force-dynamic';

function slugify(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/** Preco opcional do pacote por colecao: vazio/invalido = null (usa preco padrao). */
function parsePackPrice(raw: unknown): number | null {
  if (raw === null || raw === '' || raw === undefined) return null;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, 1_000_000);
}

function parseDropWeight(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 100;
  return Math.min(10000, Math.max(1, n));
}

/**
 * Sorteia (ponderado por checkin_drop_weight) a colecao de cada pacote de presente
 * quando o admin escolhe "Todas as colecoes de drop". Retorna null por pacote se
 * nao houver colecao elegivel (comportamento legado: pacote misto).
 */
async function buildDropSetPicker(ownerId: string) {
  if (!supabaseAdmin) return { pick: (): string | null => null, names: new Map<string, string>() };
  const [setsRes, cardsRes] = await Promise.all([
    supabaseAdmin
      .from('tcg_sets')
      .select('id, name, checkin_drop_weight')
      .eq('owner_id', ownerId)
      .eq('is_active', true)
      .eq('allow_checkin_drop', true),
    supabaseAdmin
      .from('tcg_cards')
      .select('id, set_id, max_supply')
      .eq('owner_id', ownerId)
      .eq('is_active', true)
      .eq('droppable', true),
  ]);
  const cards = cardsRes.data || [];
  const limitedIds = cards.filter((c) => c.max_supply != null).map((c) => String(c.id));
  const supply = new Map<string, number>();
  if (limitedIds.length > 0) {
    const { data: ucRows } = await supabaseAdmin
      .from('tcg_user_cards')
      .select('card_id, quantity')
      .in('card_id', limitedIds)
      .gt('quantity', 0);
    for (const r of ucRows || []) {
      const k = String(r.card_id);
      supply.set(k, (supply.get(k) || 0) + Number(r.quantity || 0));
    }
  }
  const available = new Set<string>();
  for (const c of cards) {
    if (c.max_supply == null || (supply.get(String(c.id)) || 0) < Number(c.max_supply)) {
      available.add(String(c.set_id));
    }
  }
  const pool = (setsRes.data || [])
    .filter((st) => available.has(String(st.id)))
    .map((st) => ({
      id: String(st.id),
      name: String(st.name),
      w: Math.max(1, Number(st.checkin_drop_weight ?? 100)),
    }));
  const total = pool.reduce((a, x) => a + x.w, 0);
  const names = new Map(pool.map((x) => [x.id, x.name] as const));
  const pick = (): string | null => {
    if (pool.length === 0 || total <= 0) return null;
    let roll = Math.random() * total;
    for (const x of pool) {
      roll -= x.w;
      if (roll < 0) return x.id;
    }
    return pool[pool.length - 1].id;
  };
  return { pick, names };
}

function summarizeDrawnSets(counts: Map<string, number>, names: Map<string, string>): string {
  return Array.from(counts.entries())
    .map(([id, n]) => `${n}x ${names.get(id) || 'Lycoris TCG'}`)
    .join(' + ');
}

export async function GET(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';
  const { tableReady, config } = await getOrCreateTcgConfig(ownerId);

  if (new URL(request.url).searchParams.get('mode') === 'status') {
    return NextResponse.json({ enabled: Boolean(tableReady && config?.is_enabled) });
  }

  if (!tableReady) {
    return NextResponse.json(
      {
        tableReady: false,
        config,
        sets: [],
        cards: [],
        trades: [],
        collections: [],
        stats: {
          totalCards: 0,
          activeCards: 0,
          totalSealedPacks: 0,
          totalOpenedPacks: 0,
          pendingTrades: 0,
          collectorsCount: 0,
          unprotectedCount: 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const [setsRes, cardsRes, tradesRes, sealedPacksRes, openedCountRes, userCardsRes] =
    await Promise.all([
      supabaseAdmin
        .from('tcg_sets')
        .select('*')
        .eq('owner_id', ownerId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('tcg_cards')
        .select('*')
        .eq('owner_id', ownerId)
        .order('set_id', { ascending: true })
        .order('card_number', { ascending: true }),
      supabaseAdmin
        .from('tcg_trades')
        .select('*')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false })
        .limit(50),
      supabaseAdmin
        .from('tcg_user_packs')
        .select('id, supporter_id, set_id, cards_count, guaranteed_min_rarity, source, created_at')
        .eq('owner_id', ownerId)
        .eq('status', 'sealed')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('tcg_user_packs')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', ownerId)
        .eq('status', 'opened'),
      supabaseAdmin
        .from('tcg_user_cards')
        .select('supporter_id, card_id, quantity, locked_qty')
        .eq('owner_id', ownerId)
        .gt('quantity', 0),
    ]);

  const rawTrades = tradesRes.data || [];
  const nickIds = new Set<string>();
  for (const t of rawTrades) {
    nickIds.add(String(t.proposer_id));
    nickIds.add(String(t.target_id));
  }
  const nickMap = new Map<string, string>();
  if (nickIds.size > 0) {
    const { data: nicks } = await supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick')
      .eq('owner_id', ownerId)
      .in('id', Array.from(nickIds));
    for (const n of nicks || []) {
      nickMap.set(String(n.id), String(n.display_nick));
    }
  }

  const sets = setsRes.data || [];
  const rawCards = cardsRes.data || [];
  const sealedPacks = sealedPacksRes.data || [];
  const rawUserCards = userCardsRes.data || [];
  const supplyCountMap = new Map<string, number>();
  for (const row of rawUserCards) {
    const cid = String(row.card_id);
    supplyCountMap.set(cid, (supplyCountMap.get(cid) || 0) + Math.max(0, Number(row.quantity || 0)));
  }
  const unprotectedCount = rawCards.filter((c) => !isPrivateTcgImageUrl(c.image_url)).length;
  const adminSignedMap = await signTcgImageUrlMap(
    rawCards.map((c) => (typeof c.image_url === 'string' ? c.image_url : null)),
    3600
  );
  const cards = rawCards.map((c) => ({
    ...c,
    supply_count: supplyCountMap.get(String(c.id)) || 0,
    raw_image_url: typeof c.image_url === 'string' ? c.image_url : '',
    image_url: resolveSignedTcgImageUrl(
      typeof c.image_url === 'string' ? c.image_url : null,
      adminSignedMap
    ),
  }));

  const collectorMap = new Map<
    string,
    {
      supporter_id: string;
      cards: Array<{ card_id: string; quantity: number; locked_qty: number }>;
      sealed_packs: Array<{
        id: string;
        set_id: string | null;
        cards_count: number;
        guaranteed_min_rarity: string | null;
        source: string;
        created_at: string;
      }>;
    }
  >();

  for (const row of rawUserCards) {
    const sid = String(row.supporter_id);
    let entry = collectorMap.get(sid);
    if (!entry) {
      entry = { supporter_id: sid, cards: [], sealed_packs: [] };
      collectorMap.set(sid, entry);
    }
    entry.cards.push({
      card_id: String(row.card_id),
      quantity: Number(row.quantity || 0),
      locked_qty: Number(row.locked_qty || 0),
    });
  }

  for (const p of sealedPacks) {
    const sid = String(p.supporter_id);
    let entry = collectorMap.get(sid);
    if (!entry) {
      entry = { supporter_id: sid, cards: [], sealed_packs: [] };
      collectorMap.set(sid, entry);
    }
    entry.sealed_packs.push({
      id: String(p.id),
      set_id: p.set_id ? String(p.set_id) : null,
      cards_count: Number(p.cards_count || 3),
      guaranteed_min_rarity: p.guaranteed_min_rarity ? String(p.guaranteed_min_rarity) : null,
      source: String(p.source || 'admin_gift'),
      created_at: String(p.created_at || ''),
    });
  }

  const collections = Array.from(collectorMap.values());
  const trades = rawTrades.map((t) => ({
    ...t,
    proposer_nick: nickMap.get(String(t.proposer_id)) || 'Jogador',
    target_nick: nickMap.get(String(t.target_id)) || 'Jogador',
  }));

  return NextResponse.json(
    {
      tableReady: true,
      config,
      sets,
      cards,
      trades,
      collections,
      stats: {
        totalCards: cards.length,
        activeCards: cards.filter((c) => c.is_active).length,
        totalSealedPacks: sealedPacks.length,
        totalOpenedPacks: Number(openedCountRes.count || 0),
        pendingTrades: rawTrades.filter((t) => t.status === 'pending').length,
        collectorsCount: collections.length,
        unprotectedCount,
      },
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
    const odds = normalizeRarityOdds(body?.rarity_odds);
    const oddsSum = TCG_RARITIES.reduce((acc, r) => acc + Number(odds[r] || 0), 0);
    if (Math.abs(oddsSum - 100) > 0.2) {
      return NextResponse.json(
        {
          error: `A soma das probabilidades deve ser 100% (atual: ${oddsSum.toFixed(1)}%).`,
        },
        { status: 400 }
      );
    }

    const disenchant = normalizeDisenchantValues(body?.disenchant_values);
    const clean = normalizeTcgConfig(ownerId, {
      is_enabled: Boolean(body?.is_enabled),
      cards_per_pack: Number(body?.cards_per_pack ?? 3),
      pack_shop_enabled: Boolean(body?.pack_shop_enabled),
      pack_shop_price: Number(body?.pack_shop_price ?? 150),
      pack_daily_buy_limit: Number(body?.pack_daily_buy_limit ?? 3),
      drop_enabled: Boolean(body?.drop_enabled),
      drop_mode: body?.drop_mode,
      drop_every_days: Number(body?.drop_every_days ?? 2),
      drop_streak_days: normalizeIntArray(body?.drop_streak_days, 1, 365, [2, 5, 7, 10, 14]),
      drop_weekdays: normalizeIntArray(body?.drop_weekdays, 0, 6, [2, 4, 0]),
      rarity_odds: odds,
      disenchant_values: disenchant,
      trades_enabled: Boolean(body?.trades_enabled),
      daily_trade_limit: Number(body?.daily_trade_limit ?? 5),
      trade_expiry_hours: Number(body?.trade_expiry_hours ?? 48),
      only_duplicates_tradeable: Boolean(body?.only_duplicates_tradeable),
      allow_disenchant_last_copy: Boolean(body?.allow_disenchant_last_copy),
      last_slot_rare_boost: body?.last_slot_rare_boost !== false,
      default_pack_closed_url:
        typeof body?.default_pack_closed_url === 'string' && body.default_pack_closed_url.trim()
          ? body.default_pack_closed_url.trim().slice(0, 600)
          : null,
      default_pack_open_url:
        typeof body?.default_pack_open_url === 'string' && body.default_pack_open_url.trim()
          ? body.default_pack_open_url.trim().slice(0, 600)
          : null,
    });

    const { data, error } = await supabaseAdmin
      .from('tcg_configs')
      .upsert(
        {
          owner_id: ownerId,
          is_enabled: clean.is_enabled,
          cards_per_pack: clean.cards_per_pack,
          pack_shop_enabled: clean.pack_shop_enabled,
          pack_shop_price: clean.pack_shop_price,
          pack_daily_buy_limit: clean.pack_daily_buy_limit,
          drop_enabled: clean.drop_enabled,
          drop_mode: clean.drop_mode,
          drop_every_days: clean.drop_every_days,
          drop_streak_days: clean.drop_streak_days,
          drop_weekdays: clean.drop_weekdays,
          rarity_odds: clean.rarity_odds,
          disenchant_values: clean.disenchant_values,
          trades_enabled: clean.trades_enabled,
          daily_trade_limit: clean.daily_trade_limit,
          trade_expiry_hours: clean.trade_expiry_hours,
          only_duplicates_tradeable: clean.only_duplicates_tradeable,
          allow_disenchant_last_copy: clean.allow_disenchant_last_copy,
          last_slot_rare_boost: clean.last_slot_rare_boost,
          default_pack_closed_url: clean.default_pack_closed_url || null,
          default_pack_open_url: clean.default_pack_open_url || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'owner_id' }
      )
      .select('*')
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Execute supabase/migration_lycoris_tcg.sql antes de configurar.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      config: normalizeTcgConfig(ownerId, (data || clean) as any),
    });
  } catch (err) {
    console.error('Erro em PATCH /api/points/tcg:', err);
    return NextResponse.json({ error: 'Erro ao salvar configurações do TCG.' }, { status: 500 });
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

  const ownerId = session.accountId || 'master';

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    if (action === 'upsert_set') {
      const id = typeof body?.id === 'string' && body.id.trim() ? body.id.trim() : null;
      const name = String(body?.name || '').trim().slice(0, 80);
      if (!name) {
        return NextResponse.json({ error: 'Nome da coleção é obrigatório.' }, { status: 400 });
      }
      const hasExplicitSlug = typeof body?.slug === 'string' && body.slug.trim().length > 0;
      const slug = hasExplicitSlug
        ? slugify(body.slug) || `colecao-${Date.now()}`
        : slugify(name) || `colecao-${Date.now()}`;

      const payload: Record<string, unknown> = {
        owner_id: ownerId,
        name,
        description: String(body?.description || '').trim().slice(0, 300),
        cover_image_url:
          typeof body?.cover_image_url === 'string' && body.cover_image_url.trim()
            ? body.cover_image_url.trim()
            : null,
        is_active: body?.is_active !== false,
        allow_shop_buy: body?.allow_shop_buy !== false,
        allow_checkin_drop: body?.allow_checkin_drop !== false,
        sort_order: Math.max(0, Math.round(Number(body?.sort_order ?? 0) || 0)),
      };
      if (body?.pack_price !== undefined) {
        payload.pack_price = parsePackPrice(body.pack_price);
      }
      if (body?.checkin_drop_weight !== undefined) {
        payload.checkin_drop_weight = parseDropWeight(body.checkin_drop_weight);
      }
      if (body?.pack_closed_url !== undefined) {
        payload.pack_closed_url =
          typeof body.pack_closed_url === 'string' && body.pack_closed_url.trim()
            ? body.pack_closed_url.trim().slice(0, 600)
            : null;
      }
      if (body?.pack_open_url !== undefined) {
        payload.pack_open_url =
          typeof body.pack_open_url === 'string' && body.pack_open_url.trim()
            ? body.pack_open_url.trim().slice(0, 600)
            : null;
      }
      if (!id || hasExplicitSlug) {
        payload.slug = slug;
      }

      const { data, error } = id
        ? await supabaseAdmin
            .from('tcg_sets')
            .update(payload)
            .eq('id', id)
            .eq('owner_id', ownerId)
            .select('*')
            .single()
        : await supabaseAdmin.from('tcg_sets').insert(payload).select('*').single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ ok: true, set: data });
    }

    if (action === 'patch_set') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'ID da coleção obrigatório.' }, { status: 400 });
      }
      const patch: Record<string, unknown> = {};
      if (typeof body?.is_active === 'boolean') patch.is_active = body.is_active;
      if (typeof body?.allow_shop_buy === 'boolean') patch.allow_shop_buy = body.allow_shop_buy;
      if (typeof body?.allow_checkin_drop === 'boolean') {
        patch.allow_checkin_drop = body.allow_checkin_drop;
      }
      if (body?.pack_price !== undefined) patch.pack_price = parsePackPrice(body.pack_price);
      if (body?.checkin_drop_weight !== undefined) {
        patch.checkin_drop_weight = parseDropWeight(body.checkin_drop_weight);
      }
      if (body?.pack_closed_url !== undefined) {
        patch.pack_closed_url =
          typeof body.pack_closed_url === 'string' && body.pack_closed_url.trim()
            ? body.pack_closed_url.trim().slice(0, 600)
            : null;
      }
      if (body?.pack_open_url !== undefined) {
        patch.pack_open_url =
          typeof body.pack_open_url === 'string' && body.pack_open_url.trim()
            ? body.pack_open_url.trim().slice(0, 600)
            : null;
      }
      if (typeof body?.name === 'string') {
        const cleanName = body.name.trim().slice(0, 80);
        if (!cleanName) {
          return NextResponse.json({ error: 'Nome da coleção não pode ficar vazio.' }, { status: 400 });
        }
        patch.name = cleanName;
      }
      if (typeof body?.description === 'string') {
        patch.description = body.description.trim().slice(0, 300);
      }

      if (Object.keys(patch).length === 0) {
        return NextResponse.json({ error: 'Nenhuma alteração informada.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin
        .from('tcg_sets')
        .update(patch)
        .eq('id', id)
        .eq('owner_id', ownerId)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ ok: true, set: data });
    }

    if (action === 'delete_set') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'ID da coleção obrigatório.' }, { status: 400 });
      }
      const { error } = await supabaseAdmin
        .from('tcg_sets')
        .delete()
        .eq('id', id)
        .eq('owner_id', ownerId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (action === 'upsert_card') {
      const id = typeof body?.id === 'string' && body.id.trim() ? body.id.trim() : null;
      const setId = String(body?.set_id || '').trim();
      const name = String(body?.name || '').trim().slice(0, 80);
      const rarity = String(body?.rarity || 'common').trim();
      const imageUrl = normalizeStoredTcgImageUrl(String(body?.image_url || '').trim());

      if (!setId || !name || !imageUrl || !isValidTcgRarity(rarity)) {
        return NextResponse.json(
          { error: 'Coleção, nome, raridade válida e imagem são obrigatórios.' },
          { status: 400 }
        );
      }

      // Garante que set pertence ao ownerId
      const { data: setCheck } = await supabaseAdmin
        .from('tcg_sets')
        .select('id')
        .eq('id', setId)
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (!setCheck) {
        return NextResponse.json({ error: 'Coleção inválida para esta loja.' }, { status: 403 });
      }

      let existingCard: { set_id: string; card_number: number } | null = null;
      if (id) {
        const { data: ex } = await supabaseAdmin
          .from('tcg_cards')
          .select('set_id, card_number')
          .eq('id', id)
          .eq('owner_id', ownerId)
          .maybeSingle();
        if (ex) {
          existingCard = {
            set_id: String(ex.set_id),
            card_number: Number(ex.card_number),
          };
        }
      }

      const db = supabaseAdmin;
      const movedSet = Boolean(existingCard && existingCard.set_id !== setId);
      const getNextNumber = async () => {
        const { data: maxRow } = await db
          .from('tcg_cards')
          .select('card_number')
          .eq('owner_id', ownerId)
          .eq('set_id', setId)
          .order('card_number', { ascending: false })
          .limit(1)
          .maybeSingle();
        return Number(maxRow?.card_number || 0) + 1;
      };

      let cardNumber = Number(body?.card_number);
      let renumberedFrom: number | null = null;
      let renumberedTo: number | null = null;

      if (!Number.isFinite(cardNumber) || cardNumber < 1) {
        cardNumber = await getNextNumber();
      } else {
        cardNumber = Math.round(cardNumber);
        if (movedSet) {
          const { data: clash } = await supabaseAdmin
            .from('tcg_cards')
            .select('id')
            .eq('owner_id', ownerId)
            .eq('set_id', setId)
            .eq('card_number', cardNumber)
            .neq('id', id!)
            .maybeSingle();
          if (clash) {
            renumberedFrom = cardNumber;
            cardNumber = await getNextNumber();
            renumberedTo = cardNumber;
          }
        }
      }

      const customDisenchant =
        body?.custom_disenchant_value === '' ||
        body?.custom_disenchant_value === null ||
        body?.custom_disenchant_value === undefined
          ? null
          : Math.max(0, Math.round(Number(body.custom_disenchant_value) || 0));

      const rawMaxSupply = body?.max_supply;
      const parsedMaxSupply =
        rawMaxSupply === '' || rawMaxSupply === null || rawMaxSupply === undefined
          ? null
          : Math.round(Number(rawMaxSupply));
      const maxSupply =
        parsedMaxSupply !== null && Number.isFinite(parsedMaxSupply) && parsedMaxSupply >= 1
          ? Math.min(99999, parsedMaxSupply)
          : null;

      const payload = {
        owner_id: ownerId,
        set_id: setId,
        card_number: Math.round(cardNumber),
        name,
        rarity,
        image_url: imageUrl,
        flavor_text: String(body?.flavor_text || '').trim().slice(0, 260),
        element_tag: String(body?.element_tag || '').trim().slice(0, 40),
        custom_disenchant_value: customDisenchant,
        max_supply: maxSupply,
        is_active: body?.is_active !== false,
        droppable: body?.droppable !== false,
      };

      const { data, error } = id
        ? await supabaseAdmin
            .from('tcg_cards')
            .update(payload)
            .eq('id', id)
            .eq('owner_id', ownerId)
            .select('*')
            .single()
        : await supabaseAdmin.from('tcg_cards').insert(payload).select('*').single();

      if (error) {
        if (
          error.code === '23505' ||
          String(error.message || '').includes('tcg_cards_owner_id_set_id_card_number_key')
        ) {
          const numFmt = String(payload.card_number).padStart(3, '0');
          return NextResponse.json(
            {
              error: `Já existe outra carta com o número #${numFmt} nesta coleção. Deixe o campo # Número em branco para numerar automaticamente.`,
            },
            { status: 400 }
          );
        }
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({
        ok: true,
        card: data,
        ...(renumberedTo !== null ? { renumberedFrom, renumberedTo } : {}),
      });
    }

    if (action === 'bulk_create_cards') {
      const setId = String(body?.set_id || '').trim();
      const rawCards = Array.isArray(body?.cards) ? body.cards : [];
      if (!setId || rawCards.length === 0) {
        return NextResponse.json(
          { error: 'Selecione uma coleção e envie ao menos 1 carta.' },
          { status: 400 }
        );
      }

      const { data: setCheck } = await supabaseAdmin
        .from('tcg_sets')
        .select('id')
        .eq('id', setId)
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (!setCheck) {
        return NextResponse.json({ error: 'Coleção inválida para esta loja.' }, { status: 403 });
      }

      const { data: maxRow } = await supabaseAdmin
        .from('tcg_cards')
        .select('card_number')
        .eq('owner_id', ownerId)
        .eq('set_id', setId)
        .order('card_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      let nextNum = Number(maxRow?.card_number || 0) + 1;
      const toInsert = rawCards
        .slice(0, 60)
        .map((item: any) => {
          const name = String(item?.name || '').trim().slice(0, 80);
          const rarity = String(item?.rarity || 'common').trim();
          const imageUrl = normalizeStoredTcgImageUrl(String(item?.image_url || '').trim());
          if (!name || !imageUrl || !isValidTcgRarity(rarity)) return null;
          return {
            owner_id: ownerId,
            set_id: setId,
            card_number: nextNum++,
            name,
            rarity,
            image_url: imageUrl,
            flavor_text: String(item?.flavor_text || '').trim().slice(0, 260),
            element_tag: String(item?.element_tag || '').trim().slice(0, 40),
            is_active: true,
            droppable: item?.droppable !== false,
          };
        })
        .filter(Boolean);

      if (toInsert.length === 0) {
        return NextResponse.json({ error: 'Nenhuma carta válida no lote.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin.from('tcg_cards').insert(toInsert).select('*');
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true, created: (data || []).length, cards: data || [] });
    }

    if (action === 'delete_card') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return NextResponse.json({ error: 'ID da carta obrigatório.' }, { status: 400 });
      }
      const { data: existingCard } = await supabaseAdmin
        .from('tcg_cards')
        .select('id, image_url')
        .eq('id', id)
        .eq('owner_id', ownerId)
        .maybeSingle();

      const { error } = await supabaseAdmin
        .from('tcg_cards')
        .delete()
        .eq('id', id)
        .eq('owner_id', ownerId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      const rawUrl = typeof existingCard?.image_url === 'string' ? existingCard.image_url : '';
      if (isPrivateTcgImageUrl(rawUrl)) {
        try {
          const { count } = await supabaseAdmin
            .from('tcg_cards')
            .select('id', { count: 'exact', head: true })
            .eq('image_url', rawUrl);
          if ((count || 0) === 0) {
            const p = extractPrivateTcgPath(rawUrl);
            if (p) {
              await supabaseAdmin.storage.from(TCG_PRIVATE_BUCKET).remove([p]);
            }
          }
        } catch {
          // limpeza best-effort
        }
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'migrate_private_storage') {
      const limit = Math.max(1, Math.min(30, Math.round(Number(body?.limit ?? 20) || 20)));
      await ensurePrivateTcgBucket();
      const safeOwner = sanitizeStorageSegment(ownerId);

      const { data: batchRows, error: fetchErr } = await supabaseAdmin
        .from('tcg_cards')
        .select('id, name, image_url')
        .eq('owner_id', ownerId)
        .not('image_url', 'like', `${TCG_PRIVATE_PREFIX}%`)
        .order('created_at', { ascending: true })
        .limit(limit);

      if (fetchErr) {
        return NextResponse.json({ error: fetchErr.message }, { status: 500 });
      }

      const toMigrate = batchRows || [];
      let migrated = 0;
      let failed = 0;
      const errors: string[] = [];

      for (const card of toMigrate) {
        const oldUrl = String(card.image_url || '').trim();
        try {
          let buf: Buffer | null = null;
          let contentType = 'image/webp';
          let ext = 'webp';
          let publicMediaOldPath: string | null = null;

          if (oldUrl.includes('/storage/v1/object/public/lycoris-media/')) {
            publicMediaOldPath = extractPublicLycorisMediaPath(oldUrl);
            if (!publicMediaOldPath) {
              throw new Error('Caminho inválido em lycoris-media.');
            }
            const { data: blob, error: dlErr } = await supabaseAdmin.storage
              .from(TCG_PUBLIC_MEDIA_BUCKET)
              .download(publicMediaOldPath);
            if (dlErr || !blob) {
              throw new Error(dlErr?.message || 'Falha ao baixar imagem pública antiga.');
            }
            buf = Buffer.from(await blob.arrayBuffer());
            contentType = blob.type || 'image/webp';
            const extMatch = publicMediaOldPath.match(/\.([a-zA-Z0-9]+)$/);
            if (extMatch) ext = extMatch[1].toLowerCase();
          } else if (oldUrl.startsWith('/icons/grimoire/tcg/cards/')) {
            const relPath = oldUrl.replace(/^\/+/, '');
            const absPath = path.join(process.cwd(), 'public', relPath);
            try {
              buf = await readFile(absPath);
            } catch {
              const fallbackUrl = new URL(oldUrl, request.url);
              const fRes = await fetch(fallbackUrl.toString(), { cache: 'no-store' });
              if (!fRes.ok) {
                throw new Error(`HTTP ${fRes.status} ao buscar asset local ${oldUrl}`);
              }
              buf = Buffer.from(await fRes.arrayBuffer());
              contentType = fRes.headers.get('content-type') || 'image/webp';
            }
            const extMatch = relPath.match(/\.([a-zA-Z0-9]+)$/);
            if (extMatch) ext = extMatch[1].toLowerCase();
          } else {
            throw new Error(`Origem de URL não suportada para migração automática: ${oldUrl.slice(0, 60)}`);
          }

          if (!buf || buf.length === 0) {
            throw new Error('Arquivo de imagem vazio.');
          }

          const newPath = `${safeOwner}/${card.id}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
          const { error: upErr } = await supabaseAdmin.storage
            .from(TCG_PRIVATE_BUCKET)
            .upload(newPath, buf, {
              contentType,
              cacheControl: '31536000',
              upsert: false,
            });
          if (upErr) {
            throw new Error(upErr.message || 'Falha no upload privado.');
          }

          const privateRef = `${TCG_PRIVATE_PREFIX}${newPath}`;
          const { error: updErr } = await supabaseAdmin
            .from('tcg_cards')
            .update({ image_url: privateRef })
            .eq('id', card.id)
            .eq('owner_id', ownerId);
          if (updErr) {
            await supabaseAdmin.storage.from(TCG_PRIVATE_BUCKET).remove([newPath]);
            throw new Error(updErr.message || 'Falha ao atualizar URL no banco.');
          }

          if (publicMediaOldPath) {
            try {
              const { count } = await supabaseAdmin
                .from('tcg_cards')
                .select('id', { count: 'exact', head: true })
                .eq('image_url', oldUrl);
              if ((count || 0) === 0) {
                await supabaseAdmin.storage.from(TCG_PUBLIC_MEDIA_BUCKET).remove([publicMediaOldPath]);
              }
            } catch {
              // remoção antiga best-effort
            }
          }

          migrated += 1;
        } catch (err) {
          failed += 1;
          const msg = err instanceof Error ? err.message : 'Erro desconhecido';
          errors.push(`${card.name}: ${msg}`);
        }
      }

      const { count: remaining } = await supabaseAdmin
        .from('tcg_cards')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', ownerId)
        .not('image_url', 'like', `${TCG_PRIVATE_PREFIX}%`);

      return NextResponse.json({
        ok: true,
        migrated,
        failed,
        remaining: Number(remaining || 0),
        errors: errors.slice(0, 10),
      });
    }

    if (action === 'gift_pack') {
      const supporterId = String(body?.supporter_id || '').trim();
      const setIdRaw = typeof body?.set_id === 'string' ? body.set_id.trim() : '';
      const setId = setIdRaw || null;
      const qty = Math.max(1, Math.min(20, Math.round(Number(body?.qty ?? 1) || 1)));
      const minRarityRaw = String(body?.guaranteed_min_rarity || '').trim();
      const guaranteedMin = isValidTcgRarity(minRarityRaw) ? minRarityRaw : null;
      const note = String(body?.note || '').trim().slice(0, 200);

      if (!supporterId) {
        return NextResponse.json({ error: 'Selecione um participante.' }, { status: 400 });
      }

      const [{ data: sup }, setRes] = await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .select('id, display_nick')
          .eq('id', supporterId)
          .eq('owner_id', ownerId)
          .maybeSingle(),
        setId
          ? supabaseAdmin
              .from('tcg_sets')
              .select('id, name')
              .eq('id', setId)
              .eq('owner_id', ownerId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (!sup) {
        return NextResponse.json({ error: 'Participante não encontrado nesta loja.' }, { status: 404 });
      }

      const { config } = await getOrCreateTcgConfig(ownerId);
      const picker = setId ? null : await buildDropSetPicker(ownerId);
      const drawnCounts = new Map<string, number>();
      const rows = Array.from({ length: qty }, () => {
        const drawn = setId ? setId : picker?.pick() ?? null;
        if (!setId && drawn) drawnCounts.set(drawn, (drawnCounts.get(drawn) || 0) + 1);
        return {
          owner_id: ownerId,
          supporter_id: supporterId,
          set_id: drawn,
          cards_count: config.cards_per_pack,
          guaranteed_min_rarity: guaranteedMin,
          status: 'sealed',
          source: 'admin_gift',
        };
      });

      const { error } = await supabaseAdmin.from('tcg_user_packs').insert(rows);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      const setName = setRes.data?.name ? String(setRes.data.name) : null;
      const drawnSummary =
        !setId && picker && drawnCounts.size > 0 ? summarizeDrawnSets(drawnCounts, picker.names) : null;
      const baseMsg = setName
        ? `Você recebeu ${qty} pacotinho(s) lacrado(s) da coleção "${setName}".`
        : drawnSummary
        ? `Você recebeu ${qty} pacotinho(s) lacrado(s): ${drawnSummary}.`
        : `Você recebeu ${qty} pacotinho(s) lacrado(s) do Lycoris TCG.`;
      try {
        await supabaseAdmin.from('supporter_admin_notifications').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          kind: 'tcg_pack_gift',
          title: qty > 1 ? `Presente: ${qty} Pacotinhos TCG` : 'Presente: Pacotinho TCG',
          message: note ? `${baseMsg} Recado: ${note}` : baseMsg,
          points_delta: 0,
          relic_key: setId ? `tcg_set:${setId}` : 'tcg_pack',
          quantity: qty,
        });
      } catch {
        // notificação best-effort
      }

      return NextResponse.json({ ok: true, gifted: qty, nick: sup.display_nick });
    }

    if (action === 'gift_pack_bulk') {
      const rawIds: unknown[] = Array.isArray(body?.supporter_ids) ? body.supporter_ids : [];
      const uniqueIds = Array.from(
        new Set(rawIds.map((v) => String(v || '').trim()).filter(Boolean))
      ).slice(0, 200);
      const setIdRaw = typeof body?.set_id === 'string' ? body.set_id.trim() : '';
      const setId = setIdRaw || null;
      const qty = Math.max(1, Math.min(20, Math.round(Number(body?.qty ?? 1) || 1)));
      const minRarityRaw = String(body?.guaranteed_min_rarity || '').trim();
      const guaranteedMin = isValidTcgRarity(minRarityRaw) ? minRarityRaw : null;
      const note = String(body?.note || '').trim().slice(0, 200);

      if (uniqueIds.length === 0) {
        return NextResponse.json(
          { error: 'Selecione ao menos 1 participante para o envio em massa.' },
          { status: 400 }
        );
      }

      const [{ data: validSups }, setRes] = await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .select('id, display_nick')
          .eq('owner_id', ownerId)
          .in('id', uniqueIds),
        setId
          ? supabaseAdmin
              .from('tcg_sets')
              .select('id, name')
              .eq('id', setId)
              .eq('owner_id', ownerId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const recipients = validSups || [];
      if (recipients.length === 0) {
        return NextResponse.json(
          { error: 'Nenhum participante válido encontrado nesta loja.' },
          { status: 404 }
        );
      }

      const { config } = await getOrCreateTcgConfig(ownerId);
      const picker = setId ? null : await buildDropSetPicker(ownerId);
      const drawnBySupporter = new Map<string, Map<string, number>>();
      const packRows = recipients.flatMap((sup) =>
        Array.from({ length: qty }, () => {
          const drawn = setId ? setId : picker?.pick() ?? null;
          if (!setId && drawn) {
            const m = drawnBySupporter.get(sup.id) || new Map<string, number>();
            m.set(drawn, (m.get(drawn) || 0) + 1);
            drawnBySupporter.set(sup.id, m);
          }
          return {
            owner_id: ownerId,
            supporter_id: sup.id,
            set_id: drawn,
            cards_count: config.cards_per_pack,
            guaranteed_min_rarity: guaranteedMin,
            status: 'sealed',
            source: 'admin_gift',
          };
        })
      );

      // Inserção em chunks para segurança
      for (let i = 0; i < packRows.length; i += 250) {
        const chunk = packRows.slice(i, i + 250);
        const { error: insErr } = await supabaseAdmin.from('tcg_user_packs').insert(chunk);
        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 500 });
        }
      }

      const setName = setRes.data?.name ? String(setRes.data.name) : null;
      const baseMsg = setName
        ? `Você recebeu ${qty} pacotinho(s) lacrado(s) da coleção "${setName}".`
        : `Você recebeu ${qty} pacotinho(s) lacrado(s) do Lycoris TCG.`;
      const notifRows = recipients.map((sup) => {
        const counts = drawnBySupporter.get(sup.id);
        const perMsg =
          !setName && picker && counts && counts.size > 0
            ? `Você recebeu ${qty} pacotinho(s) lacrado(s): ${summarizeDrawnSets(counts, picker.names)}.`
            : baseMsg;
        return {
          owner_id: ownerId,
          supporter_id: sup.id,
          kind: 'tcg_pack_gift',
          title: qty > 1 ? `Presente: ${qty} Pacotinhos TCG` : 'Presente: Pacotinho TCG',
          message: note ? `${perMsg} Recado: ${note}` : perMsg,
          points_delta: 0,
          relic_key: setId ? `tcg_set:${setId}` : 'tcg_pack',
          quantity: qty,
        };
      });
      try {
        for (let i = 0; i < notifRows.length; i += 250) {
          await supabaseAdmin
            .from('supporter_admin_notifications')
            .insert(notifRows.slice(i, i + 250));
        }
      } catch {
        // notificação best-effort
      }

      return NextResponse.json({
        ok: true,
        recipientsCount: recipients.length,
        packsTotal: packRows.length,
        qtyEach: qty,
      });
    }

    if (action === 'gift_card') {
      const supporterId = String(body?.supporter_id || '').trim();
      const cardId = String(body?.card_id || '').trim();
      const qty = Math.max(1, Math.min(20, Math.round(Number(body?.qty ?? 1) || 1)));
      const note = String(body?.note || '').trim().slice(0, 200);

      if (!supporterId || !cardId) {
        return NextResponse.json({ error: 'Selecione participante e carta.' }, { status: 400 });
      }

      const [{ data: sup }, { data: card }] = await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .select('id, display_nick')
          .eq('id', supporterId)
          .eq('owner_id', ownerId)
          .maybeSingle(),
        supabaseAdmin
          .from('tcg_cards')
          .select('id, name, card_number, max_supply, set_id')
          .eq('id', cardId)
          .eq('owner_id', ownerId)
          .maybeSingle(),
      ]);

      if (!sup || !card) {
        return NextResponse.json({ error: 'Participante ou carta não encontrados.' }, { status: 404 });
      }

      // Verifica teto global de circulação quando a carta é limitada
      if (card.max_supply != null && Number(card.max_supply) >= 1) {
        const { data: circRows } = await supabaseAdmin
          .from('tcg_user_cards')
          .select('quantity')
          .eq('card_id', cardId)
          .gt('quantity', 0);
        const totalInCirc = (circRows || []).reduce((acc, r) => acc + Number(r.quantity || 0), 0);
        const maxS = Number(card.max_supply);
        if (totalInCirc + qty > maxS) {
          const left = Math.max(0, maxS - totalInCirc);
          return NextResponse.json(
            {
              error:
                left <= 0
                  ? `Tiragem esgotada (${totalInCirc}/${maxS}). Esta carta exclusiva atingiu o limite em circulação.`
                  : `Limite de tiragem excedido: restam apenas ${left} cópia(s) disponíveis (${totalInCirc}/${maxS}).`,
            },
            { status: 400 }
          );
        }
      }

      const { data: curr } = await supabaseAdmin
        .from('tcg_user_cards')
        .select('quantity')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('card_id', cardId)
        .maybeSingle();

      const nextQty = Number(curr?.quantity || 0) + qty;
      const { error } = await supabaseAdmin.from('tcg_user_cards').upsert(
        {
          owner_id: ownerId,
          supporter_id: supporterId,
          card_id: cardId,
          quantity: nextQty,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'owner_id,supporter_id,card_id' }
      );
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      const baseMsg = `Você recebeu ${qty}x a carta #${String(card.card_number || 0).padStart(3, '0')} — "${card.name}".`;
      try {
        await supabaseAdmin.from('supporter_admin_notifications').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          kind: 'tcg_card_gift',
          title: qty > 1 ? `Presente: ${qty}x Carta TCG` : 'Presente: Carta TCG',
          message: note ? `${baseMsg} Recado: ${note}` : baseMsg,
          points_delta: 0,
          relic_key: `tcg_card:${card.id}`,
          quantity: qty,
        });
      } catch {
        // notificação best-effort
      }

      return NextResponse.json({ ok: true, gifted: qty, nick: sup.display_nick, cardName: card.name });
    }

    if (action === 'cancel_trade') {
      const tradeId = String(body?.trade_id || '').trim();
      if (!tradeId) {
        return NextResponse.json({ error: 'Troca não informada.' }, { status: 400 });
      }
      const { data: trade } = await supabaseAdmin
        .from('tcg_trades')
        .select('*')
        .eq('id', tradeId)
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (!trade) {
        return NextResponse.json({ error: 'Troca não encontrada.' }, { status: 404 });
      }
      if (trade.status !== 'pending') {
        return NextResponse.json({ error: 'Esta troca já foi encerrada.' }, { status: 400 });
      }

      const { data: res, error } = await supabaseAdmin.rpc('respond_tcg_trade', {
        p_owner_id: ownerId,
        p_actor_id: trade.proposer_id,
        p_trade_id: tradeId,
        p_action: 'cancel',
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json(res);
    }

    if (action === 'set_user_card_qty') {
      const supporterId = String(body?.supporter_id || '').trim();
      const cardId = String(body?.card_id || '').trim();
      const rawQty = Number(body?.quantity);
      if (!supporterId || !cardId || !Number.isFinite(rawQty)) {
        return NextResponse.json(
          { error: 'Informe participante, carta e quantidade válida.' },
          { status: 400 }
        );
      }
      const nextQty = Math.max(0, Math.min(999, Math.round(rawQty)));

      const [{ data: sup }, { data: card }] = await Promise.all([
        supabaseAdmin
          .from('supporter_points')
          .select('id, display_nick')
          .eq('id', supporterId)
          .eq('owner_id', ownerId)
          .maybeSingle(),
        supabaseAdmin
          .from('tcg_cards')
          .select('id, name, card_number, max_supply')
          .eq('id', cardId)
          .eq('owner_id', ownerId)
          .maybeSingle(),
      ]);

      if (!sup || !card) {
        return NextResponse.json(
          { error: 'Participante ou carta não encontrados nesta loja.' },
          { status: 404 }
        );
      }

      const { data: curr } = await supabaseAdmin
        .from('tcg_user_cards')
        .select('quantity, locked_qty')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('card_id', cardId)
        .maybeSingle();

      const prevQty = Math.max(0, Number(curr?.quantity || 0));
      const lockedQty = Math.max(0, Number(curr?.locked_qty || 0));
      if (nextQty < lockedQty) {
        return NextResponse.json(
          {
            error: `Há ${lockedQty} cópia(s) travada(s) em troca pendente. Cancele a troca antes de reduzir abaixo desse valor.`,
          },
          { status: 400 }
        );
      }

      const delta = nextQty - prevQty;
      if (delta > 0 && card.max_supply != null && Number(card.max_supply) >= 1) {
        const { data: circRows } = await supabaseAdmin
          .from('tcg_user_cards')
          .select('quantity')
          .eq('card_id', cardId)
          .gt('quantity', 0);
        const totalInCirc = (circRows || []).reduce((acc, r) => acc + Number(r.quantity || 0), 0);
        const maxS = Number(card.max_supply);
        if (totalInCirc + delta > maxS) {
          const left = Math.max(0, maxS - totalInCirc);
          return NextResponse.json(
            {
              error:
                left <= 0
                  ? `Tiragem esgotada (${totalInCirc}/${maxS}). Não é possível adicionar mais cópias desta carta exclusiva.`
                  : `Limite de tiragem excedido: restam apenas ${left} cópia(s) disponíveis (${totalInCirc}/${maxS}).`,
            },
            { status: 400 }
          );
        }
      }

      if (nextQty === 0) {
        if (curr) {
          const { error: delErr } = await supabaseAdmin
            .from('tcg_user_cards')
            .delete()
            .eq('owner_id', ownerId)
            .eq('supporter_id', supporterId)
            .eq('card_id', cardId);
          if (delErr) {
            return NextResponse.json({ error: delErr.message }, { status: 500 });
          }
        }
      } else if (curr) {
        const { error: updErr } = await supabaseAdmin
          .from('tcg_user_cards')
          .update({
            quantity: nextQty,
            updated_at: new Date().toISOString(),
          })
          .eq('owner_id', ownerId)
          .eq('supporter_id', supporterId)
          .eq('card_id', cardId);
        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 500 });
        }
      } else {
        const { error: insErr } = await supabaseAdmin.from('tcg_user_cards').insert({
          owner_id: ownerId,
          supporter_id: supporterId,
          card_id: cardId,
          quantity: nextQty,
          locked_qty: 0,
          first_obtained_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 500 });
        }
      }

      if (delta > 0) {
        try {
          await supabaseAdmin.from('supporter_admin_notifications').insert({
            owner_id: ownerId,
            supporter_id: supporterId,
            kind: 'tcg_card_gift',
            title: delta > 1 ? `Presente: ${delta}x Carta TCG` : 'Presente: Carta TCG',
            message: `Você recebeu ${delta}x a carta #${String(card.card_number || 0).padStart(3, '0')} — "${card.name}".`,
            points_delta: 0,
            relic_key: `tcg_card:${card.id}`,
            quantity: delta,
          });
        } catch {
          // notificação best-effort
        }
      }

      return NextResponse.json({
        ok: true,
        quantity: nextQty,
        locked_qty: lockedQty,
        nick: sup.display_nick,
        cardName: card.name,
      });
    }

    if (action === 'remove_sealed_pack') {
      const supporterId = String(body?.supporter_id || '').trim();
      const packId = typeof body?.pack_id === 'string' ? body.pack_id.trim() : '';
      if (!supporterId) {
        return NextResponse.json({ error: 'Selecione um participante.' }, { status: 400 });
      }

      let targetPackId = packId;
      if (!targetPackId) {
        const { data: latestPack } = await supabaseAdmin
          .from('tcg_user_packs')
          .select('id')
          .eq('owner_id', ownerId)
          .eq('supporter_id', supporterId)
          .eq('status', 'sealed')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!latestPack?.id) {
          return NextResponse.json(
            { error: 'Nenhum pacotinho lacrado encontrado para remover.' },
            { status: 404 }
          );
        }
        targetPackId = String(latestPack.id);
      }

      const { data: removed, error: rmErr } = await supabaseAdmin
        .from('tcg_user_packs')
        .delete()
        .eq('id', targetPackId)
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('status', 'sealed')
        .select('id')
        .maybeSingle();

      if (rmErr) {
        return NextResponse.json({ error: rmErr.message }, { status: 500 });
      }
      if (!removed?.id) {
        return NextResponse.json(
          { error: 'Nenhum pacotinho lacrado encontrado para remover.' },
          { status: 404 }
        );
      }

      return NextResponse.json({ ok: true, removed_pack_id: String(removed.id) });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err) {
    console.error('Erro em POST /api/points/tcg:', err);
    return NextResponse.json({ error: 'Erro interno na administração do TCG.' }, { status: 500 });
  }
}
