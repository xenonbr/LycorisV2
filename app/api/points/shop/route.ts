import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { adjustSupporterPoints, getOrCreatePointsConfig } from '@/lib/points';
import {
  isLegacyRandomShopKey,
  resolveUniqueShopKeyForCurrency,
  syncShopKeyWithCurrency,
} from '@/lib/pointsShopKey';
import { PointsShopConfig } from '@/lib/types';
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

  const shopKey = await resolveUniqueShopKeyForCurrency(ownerId, pointsConfig.currency_name);
  const { data: created } = await supabaseAdmin
    .from('points_shop_config')
    .insert({
      owner_id: ownerId,
      shop_key: shopKey,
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

  const [itemsRes, redemptionsRes, wheelsRes, feedbacksRes] = await Promise.all([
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
  ]);

  if (itemsRes.error) {
    return NextResponse.json({ error: itemsRes.error.message }, { status: 500 });
  }

  const wheels = (wheelsRes.data || []).map((w) => ({
    id: w.id,
    title: w.title,
    accent_color: w.accent_color || '#E11D48',
    slice_count: Array.isArray(w.slices) ? w.slices.length : 0,
    livepix_enabled: Boolean(w.livepix_enabled),
    livepix_min_amount: Number(w.livepix_min_amount ?? 0),
  }));

  return NextResponse.json({
    shopConfig,
    items: itemsRes.data || [],
    redemptions: redemptionsRes.data || [],
    feedbacks: feedbacksRes.data || [],
    wheels,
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

  await getOrCreateShopConfig(ownerId);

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

    const { data: updated, error } = await supabaseAdmin
      .from('points_shop_config')
      .update({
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
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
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
    return NextResponse.json({ ok: true, shopConfig: updated });
  }

  // 2) Criar item na loja
  if (action === 'create_item') {
    const name = String(body?.name || '').trim().slice(0, 90);
    const description = String(body?.description || '').trim().slice(0, 360);
    const pricePoints = Math.trunc(Number(body?.price_points));
    const imageUrl = sanitizeImageUrl(body?.image_url);
    const badgeLabel = typeof body?.badge_label === 'string' && body.badge_label.trim()
      ? body.badge_label.trim().slice(0, 28)
      : null;
    const rawStock = body?.stock;
    const stock =
      rawStock === null || rawStock === undefined || rawStock === ''
        ? null
        : Math.max(0, Math.trunc(Number(rawStock)));
    const isActive = body?.is_active !== false;
    const rewardType = body?.reward_type === 'wheel_spin' ? 'wheel_spin' : 'item';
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
        reward_type: rewardType,
        wheel_id: wheelId,
        spin_count: spinCount,
        is_active: isActive,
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

  // 5) Resgate pelo Streamer/User (desconta pontos da carteira + decrementa estoque + gira roleta se wheel_spin)
  if (action === 'redeem_item') {
    const itemId = String(body?.item_id || '').trim();
    const supporterNick = String(body?.supporter_nick || '').trim();
    const extraNote = String(body?.note || '').trim().slice(0, 120);
    const initialStatus = body?.status === 'delivered' ? 'delivered' : 'pending';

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

    if (item.stock !== null && Number(item.stock) <= 0) {
      return NextResponse.json({ error: `O item "${item.name}" está sem estoque.` }, { status: 400 });
    }

    const isWheelSpinItem = item.reward_type === 'wheel_spin' && Boolean(item.wheel_id);
    if (item.reward_type === 'wheel_spin' && !item.wheel_id) {
      return NextResponse.json(
        { error: 'Este item de giro ainda não possui uma roleta vinculada.' },
        { status: 400 }
      );
    }

    const price = Number(item.price_points || 0);
    if (price > 0) {
      const result = await adjustSupporterPoints({
        ownerId,
        displayNick: supporterNick,
        delta: -price,
        reason: 'shop_redeem',
        note: `Resgate na Loja: ${item.name}${extraNote ? ` — ${extraNote}` : ''}`,
      });

      if (result.error || !result.wallet) {
        return NextResponse.json(
          { error: result.error || 'Falha ao descontar pontos.' },
          { status: 400 }
        );
      }
    }

    let updatedItem = item;
    if (item.stock !== null) {
      const nextStock = Math.max(0, Number(item.stock) - 1);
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
        supporter_nick: supporterNick,
        item_id: item.id,
        item_name: item.name,
        item_image_url: item.image_url || null,
        price_points: price,
        status: effectiveStatus,
        note: extraNote || null,
        delivered_at: effectiveStatus === 'delivered' ? nowIso : null,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (isWheelSpinItem && item.wheel_id) {
      const spinCount = Math.max(1, Math.min(50, Number(item.spin_count || 1)));
      const spinRes = await queueShopRedeemWheelSpins({
        ownerId,
        wheelId: item.wheel_id,
        supporterNick,
        spinCount,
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
        message: `🎡 ${spinRes.inserted.length > 1 ? `${spinRes.inserted.length} giros` : '1 giro'} na roleta "${spinRes.wheelTitle}" disparado para ${supporterNick}!`,
      });
    }

    return NextResponse.json({
      ok: true,
      item: updatedItem,
      redemption: redemption || null,
      message: `Resgate de "${item.name}" concluído para ${supporterNick}!`,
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

      return NextResponse.json({
        ok: true,
        redemption: refreshed,
        refunded_points: resObj.refunded_points || 0,
        restocked: Boolean(resObj.restocked),
      });
    }

    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status,
      delivered_at: status === 'delivered' ? nowIso : null,
      updated_at: nowIso,
    };
    if (typeof body?.note === 'string') {
      patch.note = body.note.trim().slice(0, 160) || null;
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
    return NextResponse.json({ ok: true, shopConfig: updated });
  }

  // 9) Anexar novo feedback de prêmio recebido (Roleta / Loja)
  if (action === 'create_feedback') {
    const winnerNick = String(body?.winner_nick || '').trim().slice(0, 80);
    const prizeName = String(body?.prize_name || '').trim().slice(0, 100);
    const comment = String(body?.comment || '').trim().slice(0, 260);
    const imageUrl = sanitizeImageUrl(body?.image_url);
    const rawTier = String(body?.prize_tier || '').trim();
    const prizeTier = ['diamond', 'gold', 'bronze', 'shop'].includes(rawTier) ? rawTier : null;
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
      patch.prize_tier = ['diamond', 'gold', 'bronze', 'shop'].includes(rawTier) ? rawTier : null;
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
