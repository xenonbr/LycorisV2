import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import {
  adjustSupporterPoints,
  getOrCreatePointsConfig,
  invalidatePointsConfigCache,
} from '@/lib/points';
import { invalidateShopConfigCache } from '@/lib/supporterAuth';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';
import {
  generateDraftShopKey,
  isDraftShopKey,
  isLegacyRandomShopKey,
  resolveUniqueShopKeyForCurrency,
  syncShopKeyWithCurrency,
} from '@/lib/pointsShopKey';
import { PointsShopConfig, PointsShopItemVariant } from '@/lib/types';
import { queueShopRedeemWheelSpins } from '@/lib/wheelSpinQueue';

export const dynamic = 'force-dynamic';

function sanitizeImageUrl(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.trim().slice(0, 800) : '';
  if (!s) return null;
  if (!s.startsWith('//') && (/^https?:\/\//i.test(s) || s.startsWith('/'))) {
    return s;
  }
  return null;
}

function sanitizeHexColor(raw: unknown, fallback = '#E11D48'): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

function getBrazilDayStartIso(): string {
  const dayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return `${dayStr}T00:00:00-03:00`;
}

function sanitizeDailyLimit(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Math.trunc(Number(raw));
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(10000, n);
}

function sanitizeVariants(raw: unknown): PointsShopItemVariant[] {
  if (!Array.isArray(raw)) return [];
  const usedIds = new Set<string>();
  const out: PointsShopItemVariant[] = [];
  for (let i = 0; i < Math.min(16, raw.length); i++) {
    const entry = raw[i] as Record<string, unknown> | null;
    if (!entry || typeof entry !== 'object') continue;
    const label = String(entry.label || '').trim().slice(0, 48);
    if (!label) continue;
    const rawPrice = Math.trunc(Number(entry.price_points));
    if (!Number.isFinite(rawPrice) || rawPrice < 0) continue;
    const rawStock = entry.stock;
    let stock: number | null = null;
    if (rawStock !== null && rawStock !== undefined && rawStock !== '') {
      const s = Math.max(0, Math.trunc(Number(rawStock)));
      stock = Number.isFinite(s) ? s : null;
    }
    let id = String(entry.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!id || usedIds.has(id)) {
      id = `var-${Date.now().toString(36)}-${i + 1}`;
    }
    usedIds.add(id);
    out.push({ id, label, price_points: rawPrice, stock });
  }
  return out;
}

async function getOrCreateShopConfig(ownerId: string): Promise<PointsShopConfig | null> {
  if (!supabaseAdmin) return null;

  const { data: existing } = await supabaseAdmin
    .from('points_shop_config')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  const pointsConfig = await getOrCreatePointsConfig(ownerId);

  if (existing) {
    // Migra automaticamente links antigos aleatórios ("lyc-xxxxxxxxxx") para o slug da moeda
    if (isLegacyRandomShopKey(existing.shop_key)) {
      const migratedKey = await syncShopKeyWithCurrency(ownerId, pointsConfig.currency_name);
      if (migratedKey) {
        return { ...existing, shop_key: migratedKey } as PointsShopConfig;
      }
    }
    return existing as PointsShopConfig;
  }

  // Novas lojas nascem OFFLINE (is_active: false) com chave provisória de rascunho
  // para não publicar loja vazia nem reservar o slug padrão ("petalas") antes da configuração
  const draftKey = generateDraftShopKey();
  const { data: created } = await supabaseAdmin
    .from('points_shop_config')
    .insert({
      owner_id: ownerId,
      shop_key: draftKey,
      is_active: false,
    })
    .select('*')
    .single();

  return (created as PointsShopConfig) || null;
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
  const shopConfig = await getOrCreateShopConfig(ownerId);
  if (!shopConfig) {
    return NextResponse.json({ error: 'Erro ao carregar configuração da loja.' }, { status: 500 });
  }

  const dayStartIso = getBrazilDayStartIso();

  const [
    itemsRes,
    redemptionsRes,
    wheelsRes,
    feedbacksRes,
    todayRedemptionsRes,
    accountsRes,
  ] = await Promise.all([
    supabaseAdmin
      .from('points_shop_items')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('points_shop_redemptions')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(150),
    supabaseAdmin
      .from('wheel_configs')
      .select('id, title, accent_color, slices, livepix_enabled, livepix_min_amount, created_at')
      .eq('created_by_id', ownerId)
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('points_shop_feedbacks')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(80),
    supabaseAdmin
      .from('points_shop_redemptions')
      .select('item_id, quantity, spins_count')
      .eq('owner_id', ownerId)
      .neq('status', 'cancelled')
      .not('item_id', 'is', null)
      .gte('created_at', dayStartIso),
    supabaseAdmin
      .from('supporter_accounts')
      .select('link_status')
      .eq('owner_id', ownerId)
      .limit(1000),
  ]);

  if (itemsRes.error) {
    return NextResponse.json({ error: itemsRes.error.message }, { status: 500 });
  }

  const dailyUnitsMap = new Map<string, number>();
  const dailySpinsMap = new Map<string, number>();
  for (const r of todayRedemptionsRes.data || []) {
    if (!r.item_id) continue;
    const qty = Math.max(1, Number(r.quantity || 1));
    const sp = Math.max(Number(r.spins_count || 0), qty);
    dailyUnitsMap.set(r.item_id, (dailyUnitsMap.get(r.item_id) || 0) + qty);
    dailySpinsMap.set(r.item_id, (dailySpinsMap.get(r.item_id) || 0) + sp);
  }

  const enrichedItems = (itemsRes.data || []).map((it) => {
    const isWheel = it.reward_type === 'wheel_spin';
    const dailyLimit =
      it.daily_limit !== null && it.daily_limit !== undefined ? Number(it.daily_limit) : null;
    const usedToday = isWheel
      ? dailySpinsMap.get(it.id) || 0
      : dailyUnitsMap.get(it.id) || 0;
    const remainingToday = dailyLimit !== null ? Math.max(0, dailyLimit - usedToday) : null;
    return {
      ...it,
      daily_limit: dailyLimit,
      daily_used_today: usedToday,
      daily_remaining_today: remainingToday,
      variants: !isWheel && Array.isArray(it.variants) ? it.variants : [],
    };
  });

  const wheels = (wheelsRes.data || []).map((w) => ({
    id: w.id,
    title: w.title,
    accent_color: w.accent_color || '#E11D48',
    slice_count: Array.isArray(w.slices) ? w.slices.length : 0,
    livepix_enabled: Boolean(w.livepix_enabled),
    livepix_min_amount: Number(w.livepix_min_amount ?? 0),
  }));

  const accountRows = accountsRes.data || [];
  const accountsSummary = {
    total: accountRows.length,
    pending: accountRows.filter((a) => a.link_status === 'pending').length,
  };

  return NextResponse.json({
    shopConfig,
    items: enrichedItems,
    redemptions: redemptionsRes.data || [],
    feedbacks: feedbacksRes.data || [],
    wheels,
    accountsSummary,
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

  const currentShopConfig = await getOrCreateShopConfig(ownerId);

  const resolveOwnedWheelId = async (rawWheelId: unknown): Promise<string | null> => {
    const candidate = typeof rawWheelId === 'string' ? rawWheelId.trim() : '';
    if (!candidate) return null;
    const { data: ownedWheel } = await supabaseAdmin!
      .from('wheel_configs')
      .select('id')
      .eq('id', candidate)
      .eq('created_by_id', ownerId)
      .maybeSingle();
    return ownedWheel?.id || null;
  };

  // 1) Atualizar configurações gerais da Loja de Pontos
  if (action === 'update_shop_config') {
    const shop_title = String(body?.shop_title || 'Loja de Pontos').trim().slice(0, 80) || 'Loja de Pontos';
    const shop_subtitle = String(body?.shop_subtitle || '').trim().slice(0, 220);
    const redeem_instructions = String(body?.redeem_instructions || '').trim().slice(0, 320);
    const banner_url = sanitizeImageUrl(body?.banner_url);
    const accent_color = sanitizeHexColor(body?.accent_color, '#E11D48');
    const is_active = body?.is_active !== false;
    const show_ranking = body?.show_ranking !== false;
    const show_super_wins = body?.show_super_wins !== false;
    const show_wheel_showcase = body?.show_wheel_showcase !== false;
    const show_feedbacks = body?.show_feedbacks !== false;
    const featured_wheel_id = await resolveOwnedWheelId(body?.featured_wheel_id);
    const rawLivepixUrl = typeof body?.livepix_url === 'string' ? body.livepix_url.trim().slice(0, 400) : '';
    const livepix_url =
      rawLivepixUrl && /^https?:\/\//i.test(rawLivepixUrl) ? rawLivepixUrl : null;
    const livepix_instructions =
      typeof body?.livepix_instructions === 'string'
        ? body.livepix_instructions.trim().slice(0, 500) || null
        : null;
    const rawDiscordUrl =
      typeof body?.discord_invite_url === 'string' ? body.discord_invite_url.trim().slice(0, 400) : '';
    const discord_invite_url =
      rawDiscordUrl && /^https?:\/\//i.test(rawDiscordUrl) ? rawDiscordUrl : null;

    const updatePayload: Record<string, unknown> = {
      shop_title,
      shop_subtitle,
      redeem_instructions,
      banner_url,
      accent_color,
      is_active,
      show_ranking,
      show_super_wins,
      show_wheel_showcase,
      show_feedbacks,
      featured_wheel_id,
      livepix_url,
      livepix_instructions,
      discord_invite_url,
      updated_at: new Date().toISOString(),
    };

    // Se estiver ativando a loja pela primeira vez com chave provisória, gera o link real da moeda
    if (is_active && isDraftShopKey(currentShopConfig?.shop_key)) {
      const pointsCfg = await getOrCreatePointsConfig(ownerId);
      updatePayload.shop_key = await resolveUniqueShopKeyForCurrency(
        ownerId,
        pointsCfg.currency_name
      );
    }

    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_config')
      .update(updatePayload)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    invalidateShopConfigCache();
    return NextResponse.json({ ok: true, shopConfig: updated });
  }

  // 1a) Onboarding rápido: define nome da moeda (gera link exclusivo), título opcional e publica a loja
  if (action === 'onboarding_setup') {
    const rawCurrency =
      typeof body?.currency_name === 'string' ? body.currency_name.trim().slice(0, 30) : '';
    const rawTitle =
      typeof body?.shop_title === 'string' ? body.shop_title.trim().slice(0, 80) : '';
    const publish = Boolean(body?.publish);

    const currentPointsCfg = await getOrCreatePointsConfig(ownerId);
    let effectiveCurrencyName = currentPointsCfg.currency_name;
    let nextShopKey = currentShopConfig?.shop_key || generateDraftShopKey();

    if (rawCurrency) {
      if (rawCurrency.length < 2) {
        return NextResponse.json(
          { error: 'O nome da moeda precisa ter pelo menos 2 caracteres.' },
          { status: 400 }
        );
      }
      const { error: ptsErr } = await supabaseAdmin
        .from('points_config')
        .update({
          currency_name: rawCurrency,
          updated_at: new Date().toISOString(),
        })
        .eq('owner_id', ownerId);

      if (ptsErr) {
        return NextResponse.json({ error: ptsErr.message }, { status: 500 });
      }
      effectiveCurrencyName = rawCurrency;
      const synced = await syncShopKeyWithCurrency(ownerId, effectiveCurrencyName);
      if (synced) nextShopKey = synced;
    } else if (publish && isDraftShopKey(nextShopKey)) {
      nextShopKey = await resolveUniqueShopKeyForCurrency(ownerId, effectiveCurrencyName);
    }

    const shopPatch: Record<string, unknown> = {
      shop_key: nextShopKey,
      updated_at: new Date().toISOString(),
    };
    if (rawTitle) {
      shopPatch.shop_title = rawTitle;
    } else if (
      rawCurrency &&
      (!currentShopConfig?.shop_title || currentShopConfig.shop_title === 'Loja de Pontos')
    ) {
      shopPatch.shop_title = `Loja de ${rawCurrency}`;
    }
    if (publish) {
      shopPatch.is_active = true;
    }

    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_config')
      .update(shopPatch)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    invalidatePointsConfigCache(ownerId);
    invalidateShopConfigCache();
    return NextResponse.json({
      ok: true,
      shopConfig: updated,
      currency_name: effectiveCurrencyName,
    });
  }

  // 1a-2) Alternar status Online / Offline da loja em 1 clique
  if (action === 'toggle_shop_active') {
    const nextActive = Boolean(body?.is_active);
    const patch: Record<string, unknown> = {
      is_active: nextActive,
      updated_at: new Date().toISOString(),
    };
    if (nextActive && isDraftShopKey(currentShopConfig?.shop_key)) {
      const pointsCfg = await getOrCreatePointsConfig(ownerId);
      patch.shop_key = await resolveUniqueShopKeyForCurrency(ownerId, pointsCfg.currency_name);
    }

    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_config')
      .update(patch)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    invalidateShopConfigCache();
    return NextResponse.json({ ok: true, shopConfig: updated });
  }

  // 1b) Atalho rápido para escolher a roleta exibida na Loja de Pontos
  if (action === 'set_featured_wheel') {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body?.featured_wheel_id !== undefined) {
      patch.featured_wheel_id = await resolveOwnedWheelId(body.featured_wheel_id);
    }
    if (typeof body?.show_wheel_showcase === 'boolean') {
      patch.show_wheel_showcase = body.show_wheel_showcase;
    }

    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_config')
      .update(patch)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    invalidateShopConfigCache();
    return NextResponse.json({ ok: true, shopConfig: updated });
  }

  // 2) Criar item na loja
  if (action === 'create_item') {
    const name = String(body?.name || '').trim().slice(0, 90);
    const description = String(body?.description || '').trim().slice(0, 360);
    const imageUrl = sanitizeImageUrl(body?.image_url);
    const badgeLabel = typeof body?.badge_label === 'string' && body.badge_label.trim()
      ? body.badge_label.trim().slice(0, 28)
      : null;
    const rawStock = body?.stock;
    let stock =
      rawStock === null || rawStock === undefined || rawStock === ''
        ? null
        : Math.max(0, Math.trunc(Number(rawStock)));
    const dailyLimit = sanitizeDailyLimit(body?.daily_limit);
    const isActive = body?.is_active !== false;
    const rewardType = body?.reward_type === 'wheel_spin' ? 'wheel_spin' : 'item';
    const variants = rewardType === 'item' ? sanitizeVariants(body?.variants) : [];
    let pricePoints = Math.trunc(Number(body?.price_points));
    if (variants.length > 0) {
      pricePoints = Math.min(...variants.map((v) => v.price_points));
      stock = null;
    }

    let wheelId: string | null = null;
    const spinCount =
      rewardType === 'wheel_spin'
        ? Math.max(1, Math.min(50, Math.trunc(Number(body?.spin_count ?? 1) || 1)))
        : 1;

    if (!name) {
      return NextResponse.json({ error: 'Informe o nome do item.' }, { status: 400 });
    }
    if (!Number.isFinite(pricePoints) || pricePoints < 0) {
      return NextResponse.json({ error: 'Informe um preço válido em pontos.' }, { status: 400 });
    }

    if (rewardType === 'wheel_spin') {
      const rawWheelId = String(body?.wheel_id || '').trim();
      if (!rawWheelId) {
        return NextResponse.json(
          { error: 'Selecione qual roleta será girada neste resgate.' },
          { status: 400 }
        );
      }
      const { data: ownedWheel } = await supabaseAdmin
        .from('wheel_configs')
        .select('id, created_by_id')
        .eq('id', rawWheelId)
        .maybeSingle();
      if (!ownedWheel || (ownedWheel.created_by_id || 'master') !== ownerId) {
        return NextResponse.json(
          { error: 'Roleta selecionada não encontrada nesta conta.' },
          { status: 400 }
        );
      }
      wheelId = ownedWheel.id;
    }

    const { data: existingOrderRows } = await supabaseAdmin
      .from('points_shop_items')
      .select('sort_order')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: false })
      .limit(1);
    const nextSortOrder =
      existingOrderRows && existingOrderRows.length > 0
        ? Math.trunc(Number(existingOrderRows[0].sort_order ?? 0)) + 1
        : 0;

    const { data: item, error } = await supabaseAdmin
      .from('points_shop_items')
      .insert({
        owner_id: ownerId,
        name,
        description,
        price_points: pricePoints,
        image_url: imageUrl,
        badge_label: badgeLabel,
        stock: stock !== null && Number.isFinite(stock) ? stock : null,
        daily_limit: dailyLimit,
        variants,
        reward_type: rewardType,
        wheel_id: wheelId,
        spin_count: spinCount,
        allow_merchant_seal: body?.allow_merchant_seal !== false,
        is_active: isActive,
        sort_order: nextSortOrder,
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, item });
  }

  // 3) Editar item existente (estritamente do mesmo owner_id)
  if (action === 'update_item') {
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do item é obrigatório.' }, { status: 400 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.name === 'string') {
      const cleanName = body.name.trim().slice(0, 90);
      if (!cleanName) return NextResponse.json({ error: 'Nome inválido.' }, { status: 400 });
      patch.name = cleanName;
    }
    if (typeof body?.description === 'string') {
      patch.description = body.description.trim().slice(0, 360);
    }
    if (body?.price_points !== undefined) {
      const pricePoints = Math.trunc(Number(body.price_points));
      if (!Number.isFinite(pricePoints) || pricePoints < 0) {
        return NextResponse.json({ error: 'Preço inválido.' }, { status: 400 });
      }
      patch.price_points = pricePoints;
    }
    if (body?.image_url !== undefined) {
      patch.image_url = sanitizeImageUrl(body.image_url);
    }
    if (body?.badge_label !== undefined) {
      patch.badge_label =
        typeof body.badge_label === 'string' && body.badge_label.trim()
          ? body.badge_label.trim().slice(0, 28)
          : null;
    }
    if (body?.stock !== undefined) {
      if (body.stock === null || body.stock === '') {
        patch.stock = null;
      } else {
        const s = Math.max(0, Math.trunc(Number(body.stock)));
        patch.stock = Number.isFinite(s) ? s : null;
      }
    }
    if (body?.daily_limit !== undefined) {
      patch.daily_limit = sanitizeDailyLimit(body.daily_limit);
    }
    if (typeof body?.allow_merchant_seal === 'boolean') {
      patch.allow_merchant_seal = body.allow_merchant_seal;
    }
    if (typeof body?.is_active === 'boolean') {
      patch.is_active = body.is_active;
    }
    if (body?.reward_type === 'item' || body?.reward_type === 'wheel_spin') {
      patch.reward_type = body.reward_type;
      if (body.reward_type === 'item') {
        patch.wheel_id = null;
        patch.spin_count = 1;
      } else {
        const rawWheelId = String(body?.wheel_id || '').trim();
        if (!rawWheelId) {
          return NextResponse.json(
            { error: 'Selecione qual roleta será girada neste resgate.' },
            { status: 400 }
          );
        }
        const { data: ownedWheel } = await supabaseAdmin
          .from('wheel_configs')
          .select('id, created_by_id')
          .eq('id', rawWheelId)
          .maybeSingle();
        if (!ownedWheel || (ownedWheel.created_by_id || 'master') !== ownerId) {
          return NextResponse.json(
            { error: 'Roleta selecionada não encontrada nesta conta.' },
            { status: 400 }
          );
        }
        patch.wheel_id = ownedWheel.id;
        patch.spin_count = Math.max(
          1,
          Math.min(50, Math.trunc(Number(body?.spin_count ?? 1) || 1))
        );
        patch.variants = [];
      }
    }

    if (body?.variants !== undefined && patch.reward_type !== 'wheel_spin') {
      const cleanVariants = sanitizeVariants(body.variants);
      patch.variants = cleanVariants;
      if (cleanVariants.length > 0) {
        patch.price_points = Math.min(...cleanVariants.map((v) => v.price_points));
        patch.stock = null;
      }
    }

    const { data: item, error } = await supabaseAdmin
      .from('points_shop_items')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, item });
  }

  // 4) Excluir item (estritamente do mesmo owner_id)
  if (action === 'delete_item') {
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do item é obrigatório.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from('points_shop_items')
      .delete()
      .eq('id', id)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // 4.5) Reordenar ordem de exposição dos itens no catálogo (estritamente do mesmo owner_id)
  if (action === 'reorder_items') {
    const rawIds = Array.isArray(body?.ordered_ids) ? body.ordered_ids : [];
    const requestedIds = rawIds
      .map((v: unknown) => String(v || '').trim())
      .filter(Boolean);

    if (requestedIds.length === 0) {
      return NextResponse.json(
        { error: 'Informe a ordem dos itens para salvar.' },
        { status: 400 }
      );
    }

    const { data: ownedRows, error: fetchErr } = await supabaseAdmin
      .from('points_shop_items')
      .select('id')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const ownedIds = (ownedRows || []).map((r) => String(r.id));
    const ownedSet = new Set(ownedIds);
    const seen = new Set<string>();
    const finalOrder: string[] = [];

    for (const id of requestedIds) {
      if (ownedSet.has(id) && !seen.has(id)) {
        seen.add(id);
        finalOrder.push(id);
      }
    }
    for (const id of ownedIds) {
      if (!seen.has(id)) {
        seen.add(id);
        finalOrder.push(id);
      }
    }

    const db = supabaseAdmin;
    const nowIso = new Date().toISOString();
    const results = await Promise.all(
      finalOrder.map((id, idx) =>
        db
          .from('points_shop_items')
          .update({ sort_order: idx, updated_at: nowIso })
          .eq('id', id)
          .eq('owner_id', ownerId)
      )
    );

    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json({ error: failed.error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, ordered_ids: finalOrder });
  }

  // 5) Resgate pelo Streamer/User (desconta pontos + decrementa estoque/variação + respeita limite diário + gira roleta se wheel_spin)
  if (action === 'redeem_item') {
    const itemId = String(body?.item_id || '').trim();
    const supporterNick = String(body?.supporter_nick || '').trim();
    const extraNote = String(body?.note || '').trim().slice(0, 120);
    const initialStatus = body?.status === 'delivered' ? 'delivered' : 'pending';
    const rawQty = Math.trunc(Number(body?.quantity ?? 1));
    const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(50, rawQty)) : 1;
    const reqVariantId =
      typeof body?.variant_id === 'string' && body.variant_id.trim()
        ? body.variant_id.trim()
        : null;

    if (!itemId || !supporterNick) {
      return NextResponse.json(
        { error: 'Selecione o apoiador e o item para realizar o resgate.' },
        { status: 400 }
      );
    }

    const { data: item } = await supabaseAdmin
      .from('points_shop_items')
      .select('*')
      .eq('id', itemId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (!item) {
      return NextResponse.json({ error: 'Item não encontrado nesta loja.' }, { status: 404 });
    }

    const isWheelSpinItem = item.reward_type === 'wheel_spin' && Boolean(item.wheel_id);
    if (item.reward_type === 'wheel_spin' && !item.wheel_id) {
      return NextResponse.json(
        { error: 'Este item de giro ainda não possui uma roleta vinculada.' },
        { status: 400 }
      );
    }

    const spinPerUnit = isWheelSpinItem
      ? Math.max(1, Math.min(50, Number(item.spin_count || 1)))
      : 0;
    const totalSpins = isWheelSpinItem ? quantity * spinPerUnit : 0;
    if (isWheelSpinItem && totalSpins > 50) {
      return NextResponse.json(
        { error: 'Máximo de 50 giros por resgate.' },
        { status: 400 }
      );
    }
    if (!isWheelSpinItem && quantity > 20) {
      return NextResponse.json(
        { error: 'Máximo de 20 unidades por resgate.' },
        { status: 400 }
      );
    }

    const itemVariants: PointsShopItemVariant[] =
      !isWheelSpinItem && Array.isArray(item.variants) ? item.variants : [];
    const hasVariants = itemVariants.length > 0;
    let selectedVariant: PointsShopItemVariant | null = null;
    let unitPrice = Number(item.price_points || 0);

    if (hasVariants) {
      selectedVariant = reqVariantId
        ? itemVariants.find((v) => v.id === reqVariantId) || null
        : null;
      if (!selectedVariant) {
        return NextResponse.json(
          { error: 'Selecione uma variação deste produto para resgatar.' },
          { status: 400 }
        );
      }
      unitPrice = Number(selectedVariant.price_points || 0);
      if (
        selectedVariant.stock !== null &&
        selectedVariant.stock !== undefined &&
        Number(selectedVariant.stock) < quantity
      ) {
        return NextResponse.json(
          {
            error:
              Number(selectedVariant.stock) <= 0
                ? `A opção "${selectedVariant.label}" de "${item.name}" está sem estoque.`
                : `Restam apenas ${selectedVariant.stock} unidade(s) da opção "${selectedVariant.label}".`,
          },
          { status: 400 }
        );
      }
    } else if (item.stock !== null && Number(item.stock) < quantity) {
      return NextResponse.json(
        {
          error:
            Number(item.stock) <= 0
              ? `O item "${item.name}" está sem estoque.`
              : `Restam apenas ${item.stock} unidade(s) de "${item.name}" em estoque.`,
        },
        { status: 400 }
      );
    }

    // Verifica limite diário (meia-noite BRT)
    if (item.daily_limit !== null && item.daily_limit !== undefined) {
      const dailyLimit = Number(item.daily_limit);
      const dayStartIso = getBrazilDayStartIso();
      const { data: todayRows } = await supabaseAdmin
        .from('points_shop_redemptions')
        .select('quantity, spins_count')
        .eq('owner_id', ownerId)
        .eq('item_id', item.id)
        .neq('status', 'cancelled')
        .gte('created_at', dayStartIso);

      let usedToday = 0;
      for (const r of todayRows || []) {
        const q = Math.max(1, Number(r.quantity || 1));
        usedToday += isWheelSpinItem ? Math.max(Number(r.spins_count || 0), q) : q;
      }
      const neededToday = isWheelSpinItem ? totalSpins : quantity;
      if (usedToday + neededToday > dailyLimit) {
        const rem = Math.max(0, dailyLimit - usedToday);
        return NextResponse.json(
          {
            error:
              rem <= 0
                ? `Limite diário de ${dailyLimit} ${isWheelSpinItem ? 'giro(s)' : 'resgate(s)'} atingido hoje.`
                : `Restam apenas ${rem} de ${dailyLimit} ${isWheelSpinItem ? 'giro(s)' : 'resgate(s)'} disponíveis hoje.`,
          },
          { status: 400 }
        );
      }
    }

    const totalPrice = unitPrice * quantity;
    let displayItemName = selectedVariant
      ? `${item.name} — ${selectedVariant.label}`
      : item.name;
    if (quantity > 1) {
      displayItemName = `${displayItemName} (${quantity}x)`;
    }

    let redeemedSupporterId: string | null = null;
    if (totalPrice > 0) {
      const result = await adjustSupporterPoints({
        ownerId,
        displayNick: supporterNick,
        delta: -totalPrice,
        reason: 'shop_redeem',
        note: `Resgate na Loja: ${displayItemName}${extraNote ? ` — ${extraNote}` : ''}`,
      });

      if (result.error || !result.wallet) {
        return NextResponse.json(
          { error: result.error || 'Falha ao descontar pontos.' },
          { status: 400 }
        );
      }
      redeemedSupporterId = result.wallet.id || null;
    } else {
      const { data: supRow } = await supabaseAdmin
        .from('supporter_points')
        .select('id')
        .eq('owner_id', ownerId)
        .ilike('display_nick', supporterNick)
        .maybeSingle();
      redeemedSupporterId = supRow?.id || null;
    }

    let updatedItem = item;
    if (hasVariants && selectedVariant && selectedVariant.stock !== null && selectedVariant.stock !== undefined) {
      const nextVariants = itemVariants.map((v) =>
        v.id === selectedVariant!.id && v.stock !== null && v.stock !== undefined
          ? { ...v, stock: Math.max(0, Number(v.stock) - quantity) }
          : v
      );
      const { data: patched } = await supabaseAdmin
        .from('points_shop_items')
        .update({ variants: nextVariants, updated_at: new Date().toISOString() })
        .eq('id', item.id)
        .eq('owner_id', ownerId)
        .select('*')
        .single();
      if (patched) updatedItem = patched;
    } else if (!hasVariants && item.stock !== null) {
      const nextStock = Math.max(0, Number(item.stock) - quantity);
      const { data: patched } = await supabaseAdmin
        .from('points_shop_items')
        .update({ stock: nextStock, updated_at: new Date().toISOString() })
        .eq('id', item.id)
        .eq('owner_id', ownerId)
        .select('*')
        .single();
      if (patched) updatedItem = patched;
    }

    const nowIso = new Date().toISOString();
    const effectiveStatus = isWheelSpinItem ? 'delivered' : initialStatus;
    const { data: redemption } = await supabaseAdmin
      .from('points_shop_redemptions')
      .insert({
        owner_id: ownerId,
        supporter_id: redeemedSupporterId,
        supporter_nick: supporterNick,
        item_id: item.id,
        item_name: displayItemName,
        item_image_url: item.image_url || null,
        price_points: totalPrice,
        quantity,
        spins_count: isWheelSpinItem ? totalSpins : 0,
        variant_id: selectedVariant?.id || null,
        variant_label: selectedVariant?.label || null,
        status: effectiveStatus,
        note: extraNote || null,
        delivered_at: effectiveStatus === 'delivered' ? nowIso : null,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (isWheelSpinItem && item.wheel_id) {
      const spinRes = await queueShopRedeemWheelSpins({
        ownerId,
        wheelId: item.wheel_id,
        supporterNick,
        spinCount: totalSpins,
        redemptionId: redemption?.id || null,
      });

      if (!spinRes.ok) {
        return NextResponse.json(
          {
            error:
              spinRes.error ||
              'Pontos descontados, mas houve erro ao disparar o giro na roleta.',
          },
          { status: 500 }
        );
      }

      const { data: refreshedRedemption } = redemption?.id
        ? await supabaseAdmin
            .from('points_shop_redemptions')
            .select('*')
            .eq('id', redemption.id)
            .maybeSingle()
        : { data: redemption };

      return NextResponse.json({
        ok: true,
        item: updatedItem,
        redemption: refreshedRedemption || redemption || null,
        wheelSpin: {
          wheelId: item.wheel_id,
          wheelTitle: spinRes.wheelTitle,
          spinCount: spinRes.inserted.length,
        },
        message: `${spinRes.inserted.length > 1 ? `${spinRes.inserted.length} giros` : '1 giro'} na roleta "${spinRes.wheelTitle}" disparado para ${supporterNick}!`,
      });
    }

    return NextResponse.json({
      ok: true,
      item: updatedItem,
      redemption: redemption || null,
      message: `Resgate de "${displayItemName}" concluído para ${supporterNick}!`,
    });
  }

  // 6) Atualizar status de entrega/conclusão de um resgate (com suporte a estorno atômico)
  if (action === 'update_redemption_status') {
    const id = String(body?.id || '').trim();
    const status = String(body?.status || '').trim();
    const shouldRefund = Boolean(body?.refund);
    if (!id || !['pending', 'delivered', 'cancelled'].includes(status)) {
      return NextResponse.json({ error: 'ID ou status inválido.' }, { status: 400 });
    }

    if (status === 'cancelled' && shouldRefund) {
      const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc(
        'cancel_redemption_with_refund',
        {
          p_owner_id: ownerId,
          p_redemption_id: id,
        }
      );

      if (rpcErr) {
        return NextResponse.json({ error: rpcErr.message }, { status: 500 });
      }
      const resObj = rpcRes as {
        ok?: boolean;
        error?: string;
        refunded_points?: number;
        refunded_discount_percent?: number;
        supporter_id?: string | null;
        item_name?: string;
        restocked?: boolean;
      } | null;

      if (!resObj?.ok) {
        return NextResponse.json(
          { error: resObj?.error || 'Não foi possível estornar este resgate.' },
          { status: 400 }
        );
      }

      const { data: refreshed } = await supabaseAdmin
        .from('points_shop_redemptions')
        .select('*')
        .eq('id', id)
        .eq('owner_id', ownerId)
        .maybeSingle();

      const refundSupporterId = resObj.supporter_id || refreshed?.supporter_id || null;
      const refundPoints = Math.max(0, Number(resObj.refunded_points || 0));
      const refundDiscount = Math.max(0, Number(resObj.refunded_discount_percent || 0));
      const refundItemName = resObj.item_name || refreshed?.item_name || 'item da loja';

      if (refundSupporterId && (refundPoints > 0 || refundDiscount > 0)) {
        const sealNote =
          refundDiscount > 0
            ? ` Seu Selo do Mercador (-${refundDiscount}% OFF) também voltou para a mochila.`
            : '';
        await supabaseAdmin.from('supporter_admin_notifications').insert({
          owner_id: ownerId,
          supporter_id: refundSupporterId,
          kind: 'shop_refund',
          title: 'Resgate estornado',
          message: `O resgate "${refundItemName}" foi cancelado pelo administrador e seus pontos foram devolvidos.${sealNote}`,
          points_delta: refundPoints,
          discount_percent: refundDiscount > 0 ? refundDiscount : null,
          created_by: session.label || 'admin',
        });
      }

      void broadcastPointsUpdate(ownerId);

      return NextResponse.json({
        ok: true,
        redemption: refreshed,
        refunded_points: refundPoints,
        refunded_discount_percent: refundDiscount,
        restocked: Boolean(resObj.restocked),
      });
    }

    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status,
      updated_at: nowIso,
    };

    if (status === 'delivered') {
      const { data: existingRec } = await supabaseAdmin
        .from('points_shop_redemptions')
        .select('delivered_at')
        .eq('id', id)
        .eq('owner_id', ownerId)
        .maybeSingle();
      patch.delivered_at = existingRec?.delivered_at || nowIso;
    } else {
      patch.delivered_at = null;
    }

    if (typeof body?.note === 'string') {
      patch.note = body.note.trim().slice(0, 160) || null;
    }
    if (body?.delivery_code !== undefined) {
      const cleanCode =
        typeof body.delivery_code === 'string'
          ? body.delivery_code.trim().slice(0, 600)
          : '';
      patch.delivery_code = cleanCode || null;
    }

    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_redemptions')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, redemption: updated });
  }

  // 7) Excluir um registro do histórico de resgates
  if (action === 'delete_redemption') {
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID é obrigatório.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from('points_shop_redemptions')
      .delete()
      .eq('id', id)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // 8) Alternar exibição do bloco de Feedbacks na loja pública
  if (action === 'toggle_show_feedbacks') {
    const showFeedbacks = Boolean(body?.show_feedbacks);
    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_config')
      .update({
        show_feedbacks: showFeedbacks,
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    invalidateShopConfigCache();
    return NextResponse.json({ ok: true, shopConfig: updated });
  }

  // 9) Anexar novo feedback de prêmio recebido (Roleta / Loja)
  if (action === 'create_feedback') {
    const winnerNick = String(body?.winner_nick || '').trim().slice(0, 80);
    const prizeName = String(body?.prize_name || '').trim().slice(0, 100);
    const comment = String(body?.comment || '').trim().slice(0, 260);
    const imageUrl = sanitizeImageUrl(body?.image_url);
    const rawTier = String(body?.prize_tier || '').trim();
    const prizeTier = ['legendary', 'diamond', 'gold', 'bronze', 'shop'].includes(rawTier) ? rawTier : null;
    const isActive = body?.is_active !== false;

    if (!winnerNick) {
      return NextResponse.json({ error: 'Informe o nome/nick do ganhador.' }, { status: 400 });
    }
    if (!prizeName) {
      return NextResponse.json({ error: 'Informe o nome do prêmio recebido.' }, { status: 400 });
    }
    if (!imageUrl) {
      return NextResponse.json(
        { error: 'Anexe uma foto/print do feedback ou informe uma URL válida.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const { data: feedback, error } = await supabaseAdmin
      .from('points_shop_feedbacks')
      .insert({
        owner_id: ownerId,
        winner_nick: winnerNick,
        prize_name: prizeName,
        prize_tier: prizeTier,
        comment,
        image_url: imageUrl,
        is_active: isActive,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, feedback });
  }

  // 10) Editar feedback existente
  if (action === 'update_feedback') {
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do feedback é obrigatório.' }, { status: 400 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.winner_nick === 'string') {
      const clean = body.winner_nick.trim().slice(0, 80);
      if (!clean) return NextResponse.json({ error: 'Nome do ganhador inválido.' }, { status: 400 });
      patch.winner_nick = clean;
    }
    if (typeof body?.prize_name === 'string') {
      const clean = body.prize_name.trim().slice(0, 100);
      if (!clean) return NextResponse.json({ error: 'Nome do prêmio inválido.' }, { status: 400 });
      patch.prize_name = clean;
    }
    if (typeof body?.comment === 'string') {
      patch.comment = body.comment.trim().slice(0, 260);
    }
    if (body?.image_url !== undefined) {
      const cleanUrl = sanitizeImageUrl(body.image_url);
      if (!cleanUrl) {
        return NextResponse.json({ error: 'Imagem inválida.' }, { status: 400 });
      }
      patch.image_url = cleanUrl;
    }
    if (body?.prize_tier !== undefined) {
      const rawTier = String(body.prize_tier || '').trim();
      patch.prize_tier = ['legendary', 'diamond', 'gold', 'bronze', 'shop'].includes(rawTier) ? rawTier : null;
    }
    if (typeof body?.is_active === 'boolean') {
      patch.is_active = body.is_active;
    }

    const { data: feedback, error } = await supabaseAdmin
      .from('points_shop_feedbacks')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, feedback });
  }

  // 11) Excluir feedback
  if (action === 'delete_feedback') {
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do feedback é obrigatório.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from('points_shop_feedbacks')
      .delete()
      .eq('id', id)
      .eq('owner_id', ownerId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
}
