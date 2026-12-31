import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';

export const dynamic = 'force-dynamic';

/**
 * POST /api/points/wallet/tcg/privacy
 * Permite que o próprio jogador escolha se seu álbum aparece na aba Colecionadores e em Novas Trocas.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const shopKey = String(body?.shop_key || '').trim();
    if (!shopKey || typeof body?.is_public !== 'boolean') {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 });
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
        { error: 'Entre e vincule sua carteira para alterar a privacidade do álbum.' },
        { status: 401 }
      );
    }

    const isPublic = body.is_public;
    const { data, error } = await supabaseAdmin
      .from('supporter_points')
      .update({ tcg_album_public: isPublic })
      .eq('owner_id', shop.owner_id)
      .eq('id', account.supporter_id)
      .select('id, tcg_album_public')
      .maybeSingle();

    if (error) {
      console.error('Erro ao atualizar tcg_album_public:', error);
      return NextResponse.json(
        { error: 'Não foi possível salvar a visibilidade do álbum.' },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json({ error: 'Carteira não encontrada.' }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, tcg_album_public: data.tcg_album_public !== false },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Erro em POST /api/points/wallet/tcg/privacy:', err);
    return NextResponse.json({ error: 'Erro interno ao atualizar privacidade.' }, { status: 500 });
  }
}
