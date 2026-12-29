import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { safeEqual } from '@/lib/auth';
import { TikTokCommandsConfig } from '@/lib/types';
import { broadcastTikTokCommand } from '@/lib/pointsBroadcast';

export const dynamic = 'force-dynamic';

function normalizeLookup(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^@+/, '')
    .trim();
}

function compactLookup(str: string): string {
  return normalizeLookup(str).replace(/[^a-z0-9]/g, '');
}

const viewerCooldownMap = new Map<string, number>();

function checkAndTouchViewerCooldown(ownerId: string, viewerKey: string, cooldownSec: number): number {
  if (cooldownSec <= 0 || !viewerKey) return 0;
  const now = Date.now();
  // Limpeza leve de chaves antigas para evitar crescimento indefinido em memória
  if (viewerCooldownMap.size > 2000) {
    for (const [k, ts] of viewerCooldownMap.entries()) {
      if (now - ts > 600_000) viewerCooldownMap.delete(k);
    }
  }
  const mapKey = `${ownerId}:${viewerKey}`;
  const prev = viewerCooldownMap.get(mapKey) || 0;
  const elapsedSec = (now - prev) / 1000;
  if (prev > 0 && elapsedSec < cooldownSec) {
    return Math.ceil(cooldownSec - elapsedSec);
  }
  viewerCooldownMap.set(mapKey, now);
  return 0;
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const ownerId = (url.searchParams.get('owner') || '').trim();
  const token = (
    request.headers.get('x-tiktok-token') ||
    url.searchParams.get('token') ||
    ''
  ).trim();

  if (!ownerId || !token) {
    return NextResponse.json({ error: 'Parâmetros owner e token são obrigatórios.' }, { status: 401 });
  }

  const { data: integration } = await supabaseAdmin
    .from('tiktok_integrations')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (
    !integration ||
    !integration.webhook_token ||
    !safeEqual(String(integration.webhook_token), token)
  ) {
    return NextResponse.json({ error: 'Token inválido.' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const type = String(body?.type || 'chat');

  // Atualização de status enviada pelo Micro-Worker (ex: live caiu / reconectando / desconectou)
  if (type === 'status') {
    const status = String(body?.status || 'disconnected');
    const isConnected = status === 'connected';
    const lastError = typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : null;

    await supabaseAdmin
      .from('tiktok_integrations')
      .update({
        is_connected: isConnected,
        connection_status: status,
        last_error: lastError,
        ...(isConnected ? { last_connected_at: new Date().toISOString() } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId);

    return NextResponse.json({ ok: true, status });
  }

  // Mensagem de chat recebida (do Micro-Worker ou TikFinity)
  const comment = String(body?.comment || body?.message || '').trim();
  const uniqueId = String(body?.uniqueId || body?.user || body?.username || '').trim();
  const nickname = String(body?.nickname || uniqueId || 'Viewer').trim();
  const avatar = typeof body?.profilePictureUrl === 'string' ? body.profilePictureUrl.trim() : null;

  if (!comment) {
    return NextResponse.json({ ok: true, ignored: 'empty' });
  }

  const cmds: TikTokCommandsConfig = {
    points_cmd: integration.commands_config?.points_cmd || '!pontos',
    rank_cmd: integration.commands_config?.rank_cmd || '!rank',
    cooldown_sec: Number(integration.commands_config?.cooldown_sec ?? 15),
    display_sec: Number(integration.commands_config?.display_sec ?? 10),
    wake_rank_overlay: integration.commands_config?.wake_rank_overlay !== false,
    show_user_card: integration.commands_config?.show_user_card !== false,
  };

  const parts = comment.split(/\s+/);
  const firstWord = (parts[0] || '').toLowerCase();
  const argQuery = parts.slice(1).join(' ').trim();

  const pointsCmd = cmds.points_cmd.toLowerCase();
  const rankCmd = cmds.rank_cmd.toLowerCase();

  const isPointsCmd = firstWord === pointsCmd || firstWord === '!saldo';
  const isRankCmd = firstWord === rankCmd || firstWord === '!top';

  if (!isPointsCmd && !isRankCmd) {
    return NextResponse.json({ ok: true, ignored: 'not_a_command' });
  }

  // Cooldown anti-spam POR ESPECTADOR (um !pontos não trava o chat inteiro!)
  const viewerKey = normalizeLookup(uniqueId || nickname || '');
  const remainingSec = checkAndTouchViewerCooldown(ownerId, viewerKey, cmds.cooldown_sec);
  if (remainingSec > 0) {
    return NextResponse.json({
      ok: true,
      ignored: 'cooldown',
      remaining_sec: remainingSec,
    });
  }

  let matchedNick: string | null = null;
  let pointsBalance: number | null = null;
  let pointsRank: number | null = null;

  if (isPointsCmd) {
    // Busca o ranking de pontos APENAS deste owner_id
    const { data: supporters } = await supabaseAdmin
      .from('supporter_points')
      .select('display_nick, nick_normalized, balance')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .limit(500);

    const candidates = [argQuery, uniqueId, nickname].filter(Boolean);
    const list = supporters || [];

    for (const candidate of candidates) {
      const norm = normalizeLookup(candidate);
      const compact = compactLookup(candidate);
      if (!norm) continue;

      const idx = list.findIndex((row) => {
        const rowNorm = normalizeLookup(row.display_nick || row.nick_normalized || '');
        const rowCompact = compactLookup(row.display_nick || row.nick_normalized || '');
        return rowNorm === norm || (compact.length >= 3 && rowCompact === compact);
      });

      if (idx !== -1) {
        matchedNick = list[idx].display_nick;
        pointsBalance = Number(list[idx].balance || 0);
        pointsRank = idx + 1;
        break;
      }
    }
  }

  const nowIso = new Date().toISOString();

  await supabaseAdmin
    .from('tiktok_integrations')
    .update({ last_event_at: nowIso, updated_at: nowIso })
    .eq('owner_id', ownerId);

  const { data: inserted, error } = await supabaseAdmin
    .from('tiktok_overlay_events')
    .insert({
      owner_id: ownerId,
      event_type: isPointsCmd && cmds.show_user_card ? 'points_lookup' : 'rank_wake',
      command: firstWord,
      tiktok_user: uniqueId || nickname,
      tiktok_nickname: nickname,
      tiktok_avatar: avatar,
      matched_nick: matchedNick,
      points_balance: pointsBalance,
      points_rank: pointsRank,
      display_sec: cmds.display_sec,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  void broadcastTikTokCommand(ownerId, inserted as Record<string, unknown>);
  return NextResponse.json({ ok: true, event: inserted });
}
