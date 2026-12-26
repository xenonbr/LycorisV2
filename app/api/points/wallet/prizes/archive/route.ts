import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';

export const dynamic = 'force-dynamic';

function normalizeNickMatch(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json(
        { error: 'Loja não encontrada.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ids = extractRequestBanIdentifiers(request, body?.device_fp);
    const ban = await checkActiveShopBan(shop.owner_id, ids);
    if (ban.banned) {
      return NextResponse.json(
        { error: 'Seu acesso a esta loja foi banido pelo administrador.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
    if (!account) {
      return NextResponse.json(
        { error: 'Faça login na sua carteira para gerenciar seus prêmios.' },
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
        { error: 'Vincule sua carteira para arquivar prêmios entregues.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rawPrizeIds: string[] = Array.isArray(body?.prize_ids)
      ? body.prize_ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];
    const requestedIds = Array.from(
      new Set(rawPrizeIds.filter((id) => id.startsWith('wheel-') || id.startsWith('shop-')))
    ).slice(0, 60);
    const archived = body?.archived !== false;

    if (requestedIds.length === 0) {
      return NextResponse.json(
        { error: 'Selecione pelo menos um prêmio válido.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { data: wallet, error: walletErr } = await supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, archived_prize_ids')
      .eq('owner_id', shop.owner_id)
      .eq('id', account.supporter_id)
      .maybeSingle();

    if (walletErr || !wallet) {
      return NextResponse.json(
        { error: 'Carteira não encontrada.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const currentArchived = Array.isArray(wallet.archived_prize_ids)
      ? wallet.archived_prize_ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    let nextArchived: string[];

    if (archived) {
      const wheelRawIds = requestedIds
        .filter((id) => id.startsWith('wheel-'))
        .map((id) => id.slice('wheel-'.length));
      const shopRawIds = requestedIds
        .filter((id) => id.startsWith('shop-'))
        .map((id) => id.slice('shop-'.length));

      const eligibleIds = new Set<string>();

      if (wheelRawIds.length > 0) {
        const [{ data: ownerWheels }, { data: spinRows }] = await Promise.all([
          supabaseAdmin
            .from('wheel_configs')
            .select('id')
            .eq('created_by_id', shop.owner_id),
          supabaseAdmin
            .from('wheel_spins')
            .select('id, wheel_id, donor_name, delivery_status')
            .in('id', wheelRawIds)
            .eq('delivery_status', 'delivered'),
        ]);
        const allowedWheelIds = new Set((ownerWheels || []).map((w) => String(w.id)));
        const targetNorm = normalizeNickMatch(wallet.display_nick);
        for (const sp of spinRows || []) {
          if (
            allowedWheelIds.has(String(sp.wheel_id)) &&
            targetNorm &&
            normalizeNickMatch(sp.donor_name) === targetNorm
          ) {
            eligibleIds.add(`wheel-${sp.id}`);
          }
        }
      }

      if (shopRawIds.length > 0) {
        const { data: redRows } = await supabaseAdmin
          .from('points_shop_redemptions')
          .select('id, supporter_id, status')
          .eq('owner_id', shop.owner_id)
          .eq('supporter_id', wallet.id)
          .eq('status', 'delivered')
          .in('id', shopRawIds);
        for (const r of redRows || []) {
          eligibleIds.add(`shop-${r.id}`);
        }
      }

      if (eligibleIds.size === 0) {
        return NextResponse.json(
          { error: 'Apenas prêmios já marcados como Entregue podem ser arquivados.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const merged = new Set([...Array.from(eligibleIds), ...currentArchived]);
      nextArchived = Array.from(merged).slice(0, 300);
    } else {
      const toRestore = new Set(requestedIds);
      nextArchived = currentArchived.filter((id: string) => !toRestore.has(id));
    }

    const { error: upErr } = await supabaseAdmin
      .from('supporter_points')
      .update({ archived_prize_ids: nextArchived })
      .eq('owner_id', shop.owner_id)
      .eq('id', wallet.id);

    if (upErr) {
      return NextResponse.json(
        { error: 'Não foi possível atualizar os prêmios arquivados.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { ok: true, archived, archived_prize_ids: nextArchived },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Erro inesperado ao atualizar arquivamento.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
