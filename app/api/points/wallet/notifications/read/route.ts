import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const url = new URL(request.url);
    const shopKey = String(
      body?.shop_key || body?.key || url.searchParams.get('shop_key') || url.searchParams.get('key') || ''
    ).trim();
    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop) {
      return NextResponse.json(
        { error: 'Loja não encontrada.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ownerId = shop.owner_id;
    const account = await resolveAuthenticatedSupporter(request, ownerId);
    if (!account || account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Carteira não vinculada.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const supporterId = account.supporter_id;
    const rawIds: string[] = Array.isArray(body?.ids)
      ? body.ids
          .map((id: unknown) => String(id || '').trim())
          .filter(Boolean)
          .slice(0, 50)
      : [];

    let query = supabaseAdmin
      .from('supporter_admin_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('owner_id', ownerId)
      .eq('supporter_id', supporterId)
      .is('read_at', null);

    if (rawIds.length > 0) {
      query = query.in('id', rawIds);
    }

    const { error } = await query;
    if (error) {
      return NextResponse.json(
        { error: 'Não foi possível marcar as notificações como lidas.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json(
      { error: 'Erro ao atualizar notificações.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
