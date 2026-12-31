import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';

import { resolveSignedTcgImageUrl, signTcgImageUrlMap } from '@/lib/tcgStorage';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    const packId = String(body?.pack_id || '').trim();
    if (!shopKey || !packId) {
      return NextResponse.json({ error: 'Dados do pacote inválidos.' }, { status: 400 });
    }

    const shop = await resolveShopConfigByKey(shopKey);
    if (!shop || !shop.is_active) {
      return NextResponse.json({ error: 'Loja indisponível.' }, { status: 404 });
    }

    const ids = extractRequestBanIdentifiers(request, body?.device_fp);
    const ban = await checkActiveShopBan(shop.owner_id, ids);
    if (ban.banned) {
      return NextResponse.json({ error: 'Seu acesso a esta loja foi banido.' }, { status: 403 });
    }

    const account = await resolveAuthenticatedSupporter(request, shop.owner_id);
    if (!account || account.is_blocked || account.link_status !== 'linked' || !account.supporter_id) {
      return NextResponse.json(
        { error: 'Entre e vincule sua carteira para abrir pacotinhos.' },
        { status: 401 }
      );
    }

    const { data, error } = await supabaseAdmin.rpc('open_tcg_pack', {
      p_owner_id: shop.owner_id,
      p_supporter_id: account.supporter_id,
      p_pack_id: packId,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || 'Erro ao abrir pacotinho.' },
        { status: 500 }
      );
    }

    const res = data as {
      ok?: boolean;
      error?: string;
      cards?: Array<{ image_url?: string | null; [key: string]: unknown }>;
      [key: string]: unknown;
    } | null;
    if (!res?.ok) {
      return NextResponse.json(
        { error: res?.error || 'Não foi possível abrir este pacotinho.' },
        { status: 400 }
      );
    }

    if (Array.isArray(res.cards) && res.cards.length > 0) {
      const signedMap = await signTcgImageUrlMap(
        res.cards.map((c) => (typeof c.image_url === 'string' ? c.image_url : null)),
        600
      );
      res.cards = res.cards.map((c) => ({
        ...c,
        image_url: resolveSignedTcgImageUrl(
          typeof c.image_url === 'string' ? c.image_url : null,
          signedMap
        ),
      }));
    }

    return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('Erro em POST /api/points/wallet/tcg/open-pack:', err);
    return NextResponse.json({ error: 'Erro interno ao abrir pacotinho.' }, { status: 500 });
  }
}
