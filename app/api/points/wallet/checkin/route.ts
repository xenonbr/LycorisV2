import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAuthenticatedSupporter, resolveShopConfigByKey } from '@/lib/supporterAuth';
import { checkActiveShopBan, extractRequestBanIdentifiers } from '@/lib/shopBans';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';

export const dynamic = 'force-dynamic';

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
    if (!shop.is_active) {
      return NextResponse.json(
        { error: 'Esta loja está offline no momento.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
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
        { error: 'Faça login na sua carteira para fazer o check-in diário.' },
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
        { error: 'Vincule sua carteira antes de fazer check-in diário.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // A data/hora NUNCA e recebida do cliente: claim_daily_checkin usa estritamente now() AT TIME ZONE 'America/Sao_Paulo' no servidor PostgreSQL.
    const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('claim_daily_checkin', {
      p_owner_id: shop.owner_id,
      p_account_id: account.id,
    });

    if (rpcErr) {
      return NextResponse.json(
        { error: rpcErr.message || 'Não foi possível registrar seu check-in agora.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const result = rpcRes as {
      ok?: boolean;
      already_claimed?: boolean;
      blood_seal_locked?: boolean;
      blood_seal_toll?: number;
      secret_locked?: boolean;
      error?: string;
      checkin_date?: string;
      streak_day?: number;
      base_points?: number;
      bonus_points?: number;
      total_points?: number;
      hit_bonus?: boolean;
      new_balance?: number;
      freeze_used?: boolean;
      elixir_used?: boolean;
      nitro_used?: boolean;
      fog_applied?: boolean;
      progression_bonus_percent?: number;
      streak_buff_days?: number;
      dropped_relic?: string | null;
      dropped_discount_percent?: number | null;
      dropped_jester?: boolean;
      dropped_points?: number | null;
      dropped_points_jackpot?: boolean;
      dropped_points_max?: number | null;
    } | null;

    if (!result?.ok) {
      return NextResponse.json(
        {
          error: result?.error || 'Não foi possível realizar o check-in diário.',
          already_claimed: Boolean(result?.already_claimed),
          blood_seal_locked: Boolean(result?.blood_seal_locked),
          blood_seal_toll: Number(result?.blood_seal_toll || 0),
          secret_locked: Boolean(result?.secret_locked),
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    void broadcastPointsUpdate(shop.owner_id);

    // Drop independente de pacotinho Lycoris TCG (falha ou tabela não migrada nunca quebra o check-in)
    let droppedTcgPack: {
      id: string;
      cards_count: number;
      set_id: string | null;
      set_name: string | null;
      pack_closed_url: string | null;
      pack_open_url: string | null;
    } | null = null;
    try {
      const { data: tcgDropRes } = await supabaseAdmin.rpc('try_award_tcg_checkin_pack', {
        p_owner_id: shop.owner_id,
        p_supporter_id: account.supporter_id,
        p_streak_day: Number(result.streak_day || 1),
        p_checkin_date: result.checkin_date || null,
      });
      const parsedTcg = tcgDropRes as {
        awarded?: boolean;
        pack_id?: string;
        cards_count?: number;
        set_id?: string | null;
        set_name?: string | null;
        pack_closed_url?: string | null;
        pack_open_url?: string | null;
      } | null;
      if (parsedTcg?.awarded && parsedTcg.pack_id) {
        droppedTcgPack = {
          id: String(parsedTcg.pack_id),
          cards_count: Number(parsedTcg.cards_count || 3),
          set_id: parsedTcg.set_id ? String(parsedTcg.set_id) : null,
          set_name: parsedTcg.set_name ? String(parsedTcg.set_name) : null,
          pack_closed_url: parsedTcg.pack_closed_url ? String(parsedTcg.pack_closed_url) : null,
          pack_open_url: parsedTcg.pack_open_url ? String(parsedTcg.pack_open_url) : null,
        };
      }
    } catch {
      // ignora se a migração do TCG ainda não foi aplicada
    }

    return NextResponse.json(
      {
        ok: true,
        checkin_date: result.checkin_date,
        streak_day: Number(result.streak_day || 1),
        streak_buff_days: Number(result.streak_buff_days || 1),
        progression_bonus_percent: Number(result.progression_bonus_percent || 0),
        base_points: Number(result.base_points || 0),
        bonus_points: Number(result.bonus_points || 0),
        total_points: Number(result.total_points || 0),
        hit_bonus: Boolean(result.hit_bonus),
        new_balance: Number(result.new_balance || 0),
        freeze_used: Boolean(result.freeze_used),
        elixir_used: Boolean(result.elixir_used),
        nitro_used: Boolean(result.nitro_used),
        fog_applied: Boolean(result.fog_applied),
        dropped_relic: result.dropped_relic || null,
        dropped_discount_percent: result.dropped_discount_percent
          ? Number(result.dropped_discount_percent)
          : null,
        dropped_jester: Boolean(result.dropped_jester),
        dropped_points: Math.max(0, Number(result.dropped_points || 0)),
        dropped_points_jackpot: Boolean(result.dropped_points_jackpot),
        dropped_points_max: result.dropped_points_max
          ? Number(result.dropped_points_max)
          : null,
        dropped_tcg_pack: droppedTcgPack,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Erro inesperado ao processar o check-in diário.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
