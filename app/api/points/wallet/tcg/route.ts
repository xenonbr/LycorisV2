import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';
import { getOrCreatePointsConfig } from '@/lib/points';
import { getTcgConfigReadOnly, isMissingTableError } from '@/lib/tcg';
import { resolveSignedTcgImageUrl, signTcgImageUrlMap } from '@/lib/tcgStorage';

export const dynamic = 'force-dynamic';

/**
 * GET /api/points/wallet/tcg?shop_key=...
 * Vitrine aberta: qualquer visitante vê coleções e cartas (sem dados privados).
 * Contas vinculadas também recebem seus pacotes lacrados (ZERO spoiler!), coleção e trocas.
 */
export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const url = new URL(request.url);
    const shopKey = String(url.searchParams.get('shop_key') || '').trim();
    if (!shopKey) {
      return NextResponse.json({ error: 'Chave da loja obrigatória.' }, { status: 400 });
    }

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }
    if (!shop.is_active) {
      return NextResponse.json(
        { error: 'Esta loja está offline no momento.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ownerId = shop.owner_id;
    const [{ tableReady, config }, pointsCfg, account] = await Promise.all([
      getTcgConfigReadOnly(ownerId),
      getOrCreatePointsConfig(ownerId),
      resolveAuthenticatedSupporter(request, ownerId),
    ]);

    if (!tableReady || !config.is_enabled) {
      return NextResponse.json(
        {
          enabled: false,
          tableReady,
          shop: {
            shop_key: shop.shop_key,
            shop_title: shop.shop_title,
            accent_color: shop.accent_color,
          },
          currency: {
            currency_name: pointsCfg.currency_name,
            currency_symbol: pointsCfg.currency_symbol,
            currency_icon_url: pointsCfg.currency_icon_url || null,
          },
          config,
          sets: [],
          cards: [],
          authenticated: Boolean(account),
          linked: Boolean(account?.link_status === 'linked' && account?.supporter_id),
          wallet: null,
          sealedPacks: [],
          userCards: [],
          trades: [],
          tradePartners: [],
          collectors: [],
          sharedCardMedia: {},
          tcgEvents: [],
          unreadTcgNotifications: [],
          boughtToday: 0,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [setsRes, cardsRes] = await Promise.all([
      supabaseAdmin
        .from('tcg_sets')
        .select('id, slug, name, description, cover_image_url, pack_closed_url, pack_open_url, is_active, allow_shop_buy, allow_checkin_drop, pack_price, sort_order, created_at')
        .eq('owner_id', ownerId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('tcg_cards')
        .select('id, set_id, card_number, name, rarity, image_url, flavor_text, element_tag, custom_disenchant_value, max_supply, is_active, droppable, created_at')
        .eq('owner_id', ownerId)
        .eq('is_active', true)
        .order('card_number', { ascending: true }),
    ]);

    if (setsRes.error && isMissingTableError(setsRes.error)) {
      return NextResponse.json({ enabled: false, tableReady: false }, { status: 200 });
    }

    const activeSets = setsRes.data || [];
    const activeSetIds = new Set(activeSets.map((s) => String(s.id)));
    const activeCards = (cardsRes.data || []).filter((c) => activeSetIds.has(String(c.set_id)));
    const limitedCardIds = activeCards
      .filter((c) => c.max_supply != null && Number(c.max_supply) >= 1)
      .map((c) => String(c.id));

    const getSupplyCountMap = async (ids: string[]) => {
      const map = new Map<string, number>();
      if (ids.length === 0 || !supabaseAdmin) return map;
      const { data: rows } = await supabaseAdmin
        .from('tcg_user_cards')
        .select('card_id, quantity')
        .in('card_id', ids)
        .gt('quantity', 0);
      for (const r of rows || []) {
        const cid = String(r.card_id);
        map.set(cid, (map.get(cid) || 0) + Math.max(0, Number(r.quantity || 0)));
      }
      return map;
    };

    const isLinked = Boolean(account && !account.is_blocked && account.link_status === 'linked' && account.supporter_id);
    if (!isLinked || !account?.supporter_id) {
      const publicSupplyMap = await getSupplyCountMap(limitedCardIds);
      const redactPublicCard = (c: (typeof activeCards)[number]) => ({
        id: String(c.id),
        set_id: String(c.set_id),
        card_number: Number(c.card_number),
        name: 'Carta Desconhecida',
        rarity: c.rarity,
        image_url: null as string | null,
        flavor_text: '',
        element_tag: c.element_tag || '',
        custom_disenchant_value: null as number | null,
        max_supply: c.max_supply != null ? Number(c.max_supply) : null,
        supply_count: publicSupplyMap.get(String(c.id)) || 0,
        is_active: true,
        droppable: Boolean(c.droppable),
        owned: false,
      });

      return NextResponse.json(
        {
          enabled: true,
          tableReady: true,
          shop: {
            shop_key: shop.shop_key,
            shop_title: shop.shop_title,
            accent_color: shop.accent_color,
          },
          currency: {
            currency_name: pointsCfg.currency_name,
            currency_symbol: pointsCfg.currency_symbol,
            currency_icon_url: pointsCfg.currency_icon_url || null,
          },
          config,
          sets: activeSets,
          cards: activeCards.map(redactPublicCard),
          authenticated: Boolean(account),
          linked: false,
          wallet: null,
          sealedPacks: [],
          userCards: [],
          trades: [],
          tradePartners: [],
          collectors: [],
          sharedCardMedia: {},
          tcgEvents: [],
          unreadTcgNotifications: [],
          boughtToday: 0,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const supporterId = String(account.supporter_id);

    // Expirar trocas vencidas antes de consultar inventário/trocas
    try {
      await supabaseAdmin.rpc('expire_tcg_trades', { p_owner_id: ownerId });
    } catch {
      // ignora erro transitório
    }

    const brtDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const brtDayStartIso = `${brtDate}T00:00:00-03:00`;

    const [
      walletRes,
      packsRes,
      userCardsRes,
      tradesRes,
      boughtRes,
      allCardsOwnersRes,
      linkedAccountsRes,
      tcgEventsRes,
      tcgNotifsRes,
    ] = await Promise.all([
      supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, balance, tcg_album_public')
        .eq('owner_id', ownerId)
        .eq('id', supporterId)
        .maybeSingle(),
      // ZERO spoiler: nunca retorna opened_cards nem guaranteed_min_rarity para pacotes sealed
      supabaseAdmin
        .from('tcg_user_packs')
        .select('id, set_id, cards_count, source, created_at')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('status', 'sealed')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('tcg_user_cards')
        .select('card_id, quantity, locked_qty, first_obtained_at')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .gt('quantity', 0),
      supabaseAdmin
        .from('tcg_trades')
        .select('id, proposer_id, target_id, offer_card_id, offer_qty, request_card_id, request_qty, status, note, expires_at, resolved_at, created_at')
        .eq('owner_id', ownerId)
        .or(`proposer_id.eq.${supporterId},target_id.eq.${supporterId}`)
        .order('created_at', { ascending: false })
        .limit(40),
      supabaseAdmin
        .from('tcg_user_packs')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .eq('source', 'shop_buy')
        .gte('created_at', brtDayStartIso),
      supabaseAdmin
        .from('tcg_user_cards')
        .select('supporter_id, card_id, quantity, locked_qty')
        .eq('owner_id', ownerId)
        .gt('quantity', 0),
      supabaseAdmin
        .from('supporter_accounts')
        .select('supporter_id')
        .eq('owner_id', ownerId)
        .eq('link_status', 'linked')
        .eq('is_blocked', false)
        .not('supporter_id', 'is', null),
      supabaseAdmin
        .from('tcg_events')
        .select('*')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false })
        .limit(60),
      supabaseAdmin
        .from('supporter_admin_notifications')
        .select('id, kind, title, message, points_delta, relic_key, quantity, discount_percent, created_at')
        .eq('owner_id', ownerId)
        .eq('supporter_id', supporterId)
        .in('kind', ['tcg_pack_gift', 'tcg_card_gift'])
        .is('read_at', null)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const activeCardIdSet = new Set(activeCards.map((c) => String(c.id)));
    const ownedCardIds = new Set(
      (userCardsRes.data || [])
        .filter((uc) => Number(uc.quantity || 0) > 0 && activeCardIdSet.has(String(uc.card_id)))
        .map((uc) => String(uc.card_id))
    );

    const supplyCountMap = new Map<string, number>();
    for (const row of allCardsOwnersRes.data || []) {
      const cid = String(row.card_id);
      supplyCountMap.set(cid, (supplyCountMap.get(cid) || 0) + Math.max(0, Number(row.quantity || 0)));
    }

    const redactCard = (c: (typeof activeCards)[number]) => ({
      id: String(c.id),
      set_id: String(c.set_id),
      card_number: Number(c.card_number),
      name: 'Carta Desconhecida',
      rarity: c.rarity,
      image_url: null as string | null,
      flavor_text: '',
      element_tag: c.element_tag || '',
      custom_disenchant_value: null as number | null,
      max_supply: c.max_supply != null ? Number(c.max_supply) : null,
      supply_count: supplyCountMap.get(String(c.id)) || 0,
      is_active: true,
      droppable: Boolean(c.droppable),
      owned: false,
    });

    const wallet = walletRes.data
      ? {
          id: String(walletRes.data.id),
          display_nick: String(walletRes.data.display_nick),
          balance: Number(walletRes.data.balance || 0),
          tcg_album_public: walletRes.data.tcg_album_public !== false,
        }
      : null;

    const rawTrades = tradesRes.data || [];
    const rawTcgEvents = tcgEventsRes.error ? [] : tcgEventsRes.data || [];
    const supporterIdsNeeded = new Set<string>([supporterId]);
    for (const t of rawTrades) {
      supporterIdsNeeded.add(String(t.proposer_id));
      supporterIdsNeeded.add(String(t.target_id));
    }
    for (const ev of rawTcgEvents) {
      if (ev.actor_id) supporterIdsNeeded.add(String(ev.actor_id));
      if (ev.target_id) supporterIdsNeeded.add(String(ev.target_id));
    }

    const eligibleLinkedSet = new Set(
      (linkedAccountsRes.data || [])
        .map((r) => String(r.supporter_id || ''))
        .filter(Boolean)
    );
    eligibleLinkedSet.add(supporterId);

    const allCardsBySupporter = new Map<
      string,
      Array<{ card_id: string; quantity: number; locked_qty: number; available: number }>
    >();

    for (const row of allCardsOwnersRes.data || []) {
      const sid = String(row.supporter_id);
      const cardId = String(row.card_id);
      if (!eligibleLinkedSet.has(sid)) continue;
      if (!activeCardIdSet.has(cardId)) continue;
      const qty = Math.max(0, Number(row.quantity || 0));
      if (qty <= 0) continue;
      const locked = Math.max(0, Math.min(qty, Number(row.locked_qty || 0)));
      const available = config.only_duplicates_tradeable
        ? Math.max(0, qty - locked - 1)
        : Math.max(0, qty - locked);

      supporterIdsNeeded.add(sid);
      const list = allCardsBySupporter.get(sid) || [];
      list.push({ card_id: cardId, quantity: qty, locked_qty: locked, available });
      allCardsBySupporter.set(sid, list);
    }

    const nickMap = new Map<string, string>();
    const publicMap = new Map<string, boolean>();
    if (supporterIdsNeeded.size > 0) {
      const { data: nicksData } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick, tcg_album_public')
        .eq('owner_id', ownerId)
        .in('id', Array.from(supporterIdsNeeded));
      for (const n of nicksData || []) {
        const nid = String(n.id);
        nickMap.set(nid, String(n.display_nick));
        publicMap.set(nid, n.tcg_album_public !== false);
      }
    }

    // Filtra Crônicas do TCG:
    // - Sempre mostra eventos do próprio usuário (is_mine)
    // - Comunidade exige tcg_album_public = true no ator (e no alvo em trocas)
    const visibleTcgEvents = rawTcgEvents
      .map((ev) => {
        const actorId = ev.actor_id ? String(ev.actor_id) : null;
        const targetId = ev.target_id ? String(ev.target_id) : null;
        const isMine = actorId === supporterId || targetId === supporterId;
        const actorPublic = actorId ? publicMap.get(actorId) === true : false;
        const targetPublic = ev.event_type === 'trade' ? (targetId ? publicMap.get(targetId) === true : false) : true;
        if (!isMine && !(actorPublic && targetPublic)) {
          return null;
        }
        return {
          id: String(ev.id),
          event_type: ev.event_type === 'trade' ? 'trade' : 'drop',
          actor_id: actorId,
          actor_nick: String(ev.actor_nick || 'Jogador'),
          target_id: targetId,
          target_nick: ev.target_nick ? String(ev.target_nick) : null,
          card_id: ev.card_id ? String(ev.card_id) : null,
          card_number: ev.card_number != null ? Number(ev.card_number) : null,
          card_name: ev.card_name ? String(ev.card_name) : null,
          card_rarity: ev.card_rarity ? String(ev.card_rarity) : null,
          set_id: ev.set_id ? String(ev.set_id) : null,
          set_name: ev.set_name ? String(ev.set_name) : null,
          quantity: Math.max(1, Number(ev.quantity || 1)),
          is_limited: Boolean(ev.is_limited),
          supply_used: ev.supply_used != null ? Number(ev.supply_used) : null,
          supply_max: ev.supply_max != null ? Number(ev.supply_max) : null,
          secondary_card_id: ev.secondary_card_id ? String(ev.secondary_card_id) : null,
          secondary_card_name: ev.secondary_card_name ? String(ev.secondary_card_name) : null,
          secondary_card_rarity: ev.secondary_card_rarity ? String(ev.secondary_card_rarity) : null,
          secondary_qty: ev.secondary_qty != null ? Number(ev.secondary_qty) : null,
          headline: String(ev.headline || ''),
          detail: String(ev.detail || ''),
          created_at: String(ev.created_at),
          is_mine: isMine,
        };
      })
      .filter(Boolean);

    // Colecionadores públicos (vinculados + álbum público + pelo menos 1 carta ativa)
    const collectors = Array.from(allCardsBySupporter.entries())
      .filter(([sid, list]) => list.length > 0 && publicMap.get(sid) === true)
      .map(([sid, list]) => {
        const sortedCards = list.sort((a, b) => a.card_id.localeCompare(b.card_id));
        const duplicatesCount = sortedCards.reduce((acc, c) => acc + Math.max(0, c.quantity - 1), 0);
        const availableCount = sortedCards.filter((c) => c.available > 0).length;
        return {
          id: sid,
          display_nick: nickMap.get(sid) || 'Jogador',
          is_me: sid === supporterId,
          unique_count: sortedCards.length,
          duplicates_count: duplicatesCount,
          available_count: availableCount,
          cards: sortedCards,
        };
      })
      .sort((a, b) => {
        if (b.unique_count !== a.unique_count) return b.unique_count - a.unique_count;
        return a.display_nick.localeCompare(b.display_nick, 'pt-BR');
      });

    // Parceiros de troca = apenas colecionadores públicos != eu com cartas disponíveis
    const tradePartners = collectors
      .filter((col) => !col.is_me && col.available_count > 0)
      .map((col) => ({
        id: col.id,
        display_nick: col.display_nick,
        cards: col.cards
          .filter((c) => c.available > 0)
          .map((c) => ({ card_id: c.card_id, available: c.available })),
      }))
      .sort((a, b) => a.display_nick.localeCompare(b.display_nick, 'pt-BR'));

    // Cartas com arte compartilhada em Colecionadores / Trocas / Crônicas visíveis:
    // - cartas descobertas por >= 1 colecionador PÚBLICO vinculado
    // - OU cartas presentes no histórico de trocas do próprio usuário
    // - OU cartas presentes nas Crônicas visíveis do TCG
    // Cartas inéditas para toda a comunidade continuam 100% trancadas no cofre privado.
    const sharedCardIds = new Set<string>();
    for (const col of collectors) {
      for (const c of col.cards) {
        sharedCardIds.add(c.card_id);
      }
    }
    for (const t of rawTrades) {
      const offerId = String(t.offer_card_id);
      const reqId = String(t.request_card_id);
      if (activeCardIdSet.has(offerId)) sharedCardIds.add(offerId);
      if (activeCardIdSet.has(reqId)) sharedCardIds.add(reqId);
    }
    for (const ev of visibleTcgEvents) {
      if (!ev) continue;
      if (ev.card_id && activeCardIdSet.has(ev.card_id)) sharedCardIds.add(ev.card_id);
      if (ev.secondary_card_id && activeCardIdSet.has(ev.secondary_card_id)) {
        sharedCardIds.add(ev.secondary_card_id);
      }
    }

    const signedMap = await signTcgImageUrlMap(
      activeCards
        .filter((c) => {
          const cid = String(c.id);
          return ownedCardIds.has(cid) || sharedCardIds.has(cid);
        })
        .map((c) => (typeof c.image_url === 'string' ? c.image_url : null)),
      600
    );

    const sanitizedCards = activeCards.map((c) => {
      const id = String(c.id);
      if (!ownedCardIds.has(id)) return redactCard(c);
      return {
        id,
        set_id: String(c.set_id),
        card_number: Number(c.card_number),
        name: String(c.name || ''),
        rarity: c.rarity,
        image_url: resolveSignedTcgImageUrl(
          typeof c.image_url === 'string' ? c.image_url : null,
          signedMap
        ),
        flavor_text: String(c.flavor_text || ''),
        element_tag: String(c.element_tag || ''),
        custom_disenchant_value:
          typeof c.custom_disenchant_value === 'number' ? c.custom_disenchant_value : null,
        max_supply: c.max_supply != null ? Number(c.max_supply) : null,
        supply_count: supplyCountMap.get(id) || 0,
        is_active: true,
        droppable: Boolean(c.droppable),
        owned: true,
      };
    });

    const sharedCardMedia: Record<
      string,
      {
        id: string;
        set_id: string;
        card_number: number;
        name: string;
        rarity: string;
        image_url: string | null;
        element_tag: string;
        max_supply: number | null;
        supply_count: number;
      }
    > = {};

    for (const c of activeCards) {
      const id = String(c.id);
      if (!sharedCardIds.has(id) && !ownedCardIds.has(id)) continue;
      sharedCardMedia[id] = {
        id,
        set_id: String(c.set_id),
        card_number: Number(c.card_number),
        name: String(c.name || ''),
        rarity: String(c.rarity),
        image_url: resolveSignedTcgImageUrl(
          typeof c.image_url === 'string' ? c.image_url : null,
          signedMap
        ),
        element_tag: String(c.element_tag || ''),
        max_supply: c.max_supply != null ? Number(c.max_supply) : null,
        supply_count: supplyCountMap.get(id) || 0,
      };
    }

    const trades = rawTrades.map((t) => ({
      ...t,
      proposer_nick: nickMap.get(String(t.proposer_id)) || 'Jogador',
      target_nick: nickMap.get(String(t.target_id)) || 'Jogador',
    }));

    const setById = new Map<string, (typeof activeSets)[number]>();
    for (const s of activeSets) setById.set(String(s.id), s);

    const unreadTcgNotifications = (tcgNotifsRes.data || []).map((n) => {
      const rawKey = n.relic_key ? String(n.relic_key) : null;
      let tcgPackImageUrl: string | null = null;
      let tcgSetName: string | null = null;
      if (n.kind === 'tcg_pack_gift') {
        const setId = rawKey && rawKey.startsWith('tcg_set:') ? rawKey.slice('tcg_set:'.length) : null;
        const sMeta = setId ? setById.get(setId) : null;
        tcgSetName = sMeta?.name ? String(sMeta.name) : null;
        tcgPackImageUrl =
          (sMeta?.pack_closed_url ? String(sMeta.pack_closed_url).trim() : null) ||
          config.default_pack_closed_url ||
          '/icons/grimoire/tcg/tcg_pack_closed.webp';
      }
      return {
        id: String(n.id),
        kind: n.kind,
        title: String(n.title || ''),
        message: String(n.message || ''),
        points_delta: Number(n.points_delta || 0),
        relic_key: rawKey,
        quantity: n.quantity != null ? Number(n.quantity) : 1,
        discount_percent: n.discount_percent != null ? Number(n.discount_percent) : null,
        tcg_pack_image_url: tcgPackImageUrl,
        tcg_set_name: tcgSetName,
        created_at: String(n.created_at),
      };
    });

    return NextResponse.json(
      {
        enabled: true,
        tableReady: true,
        shop: {
          shop_key: shop.shop_key,
          shop_title: shop.shop_title,
          accent_color: shop.accent_color,
        },
        currency: {
          currency_name: pointsCfg.currency_name,
          currency_symbol: pointsCfg.currency_symbol,
          currency_icon_url: pointsCfg.currency_icon_url || null,
        },
        config,
        sets: activeSets,
        cards: sanitizedCards,
        authenticated: true,
        linked: true,
        wallet,
        sealedPacks: packsRes.data || [],
        userCards: userCardsRes.data || [],
        trades,
        tradePartners,
        collectors,
        sharedCardMedia,
        tcgEvents: visibleTcgEvents,
        unreadTcgNotifications,
        boughtToday: Number(boughtRes.count || 0),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Erro em GET /api/points/wallet/tcg:', err);
    return NextResponse.json({ error: 'Erro ao carregar o álbum Lycoris TCG.' }, { status: 500 });
  }
}
