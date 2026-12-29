import { randomBytes } from 'crypto';
import { promises as dns } from 'dns';
import net from 'net';
import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { TikTokCommandsConfig } from '@/lib/types';
import { broadcastTikTokCommand } from '@/lib/pointsBroadcast';

export const dynamic = 'force-dynamic';

const DEFAULT_COMMANDS_CONFIG: TikTokCommandsConfig = {
  points_cmd: '!pontos',
  rank_cmd: '!rank',
  cooldown_sec: 15,
  display_sec: 10,
  wake_rank_overlay: true,
  show_user_card: true,
};

function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').replace(/\s+/g, '').slice(0, 64);
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (clean.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(clean.slice(7));
  }
  const ipVer = net.isIP(clean);
  if (ipVer === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / Cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // Multicast / Reserved
    return false;
  }
  if (ipVer === 6) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // Link-local
    }
    if (clean.startsWith('ff')) return true; // Multicast
    return false;
  }
  return true;
}

function normalizeWorkerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed.length > 300) return '';
  try {
    const u = new URL(trimmed);
    const allowHttp = process.env.NODE_ENV !== 'production';
    if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) {
      return '';
    }
    if (u.username || u.password) return '';
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return '';
    }
    if (net.isIP(host) && isPrivateOrReservedIp(host)) {
      return '';
    }
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

async function assertSafeWorkerUrlForFetch(workerUrl: string): Promise<boolean> {
  const clean = normalizeWorkerUrl(workerUrl);
  if (!clean) return false;
  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved || resolved.length === 0) return false;
    return resolved.every((entry) => !isPrivateOrReservedIp(entry.address));
  } catch {
    return false;
  }
}

function sanitizeCommandsConfig(input: Partial<TikTokCommandsConfig> | null | undefined): TikTokCommandsConfig {
  const rawPoints = typeof input?.points_cmd === 'string' ? input.points_cmd.trim() : '';
  const rawRank = typeof input?.rank_cmd === 'string' ? input.rank_cmd.trim() : '';
  const cooldown = Number(input?.cooldown_sec);
  const display = Number(input?.display_sec);

  return {
    points_cmd: (rawPoints || '!pontos').slice(0, 24),
    rank_cmd: (rawRank || '!rank').slice(0, 24),
    cooldown_sec: Number.isFinite(cooldown) ? Math.max(0, Math.min(300, Math.round(cooldown))) : 15,
    display_sec: Number.isFinite(display) ? Math.max(3, Math.min(120, Math.round(display))) : 10,
    wake_rank_overlay: input?.wake_rank_overlay !== false,
    show_user_card: input?.show_user_card !== false,
  };
}

async function getOrCreateTikTokConfig(ownerId: string) {
  if (!supabaseAdmin) return null;

  const { data: existing } = await supabaseAdmin
    .from('tiktok_integrations')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (existing) {
    return {
      ...existing,
      commands_config: sanitizeCommandsConfig(existing.commands_config),
    };
  }

  const webhookToken = randomBytes(18).toString('hex');
  const workerSecret = randomBytes(20).toString('hex');

  const { data: created } = await supabaseAdmin
    .from('tiktok_integrations')
    .insert({
      owner_id: ownerId,
      webhook_token: webhookToken,
      worker_secret: workerSecret,
      commands_config: DEFAULT_COMMANDS_CONFIG,
    })
    .select('*')
    .single();

  if (!created) return null;
  return {
    ...created,
    commands_config: sanitizeCommandsConfig(created.commands_config),
  };
}

function getRequestOrigin(request: Request): string {
  const envOrigin = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '')
  )
    .trim()
    .replace(/\/+$/, '');

  if (envOrigin) {
    try {
      const parsed = new URL(envOrigin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignora env inválida
    }
  }

  const url = new URL(request.url);
  return url.origin;
}

export async function GET(request: Request) {
  const session = await resolveAdminSession(request);
  if (
    !session ||
    (!session.isMaster &&
      !session.modules.pix_messages &&
      !session.modules.wheels &&
      !session.modules.overlays &&
      !session.modules.points &&
      !session.modules.chat_commands)
  ) {
    return forbiddenMaster();
  }

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const integration = await getOrCreateTikTokConfig(session.accountId);
  if (!integration) {
    return NextResponse.json({ error: 'Falha ao carregar configuração TikTok.' }, { status: 500 });
  }

  const { data: recentEvents } = await supabaseAdmin
    .from('tiktok_overlay_events')
    .select('*')
    .eq('owner_id', session.accountId)
    .order('created_at', { ascending: false })
    .limit(12);

  const centralWorkerEnabled = Boolean(
    process.env.TIKTOK_WORKER_URL?.trim() && process.env.TIKTOK_WORKER_SECRET?.trim()
  );

  return NextResponse.json({
    integration: {
      ...integration,
      central_worker_enabled: centralWorkerEnabled,
    },
    recentEvents: recentEvents || [],
  });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (
    !session ||
    (!session.isMaster &&
      !session.modules.pix_messages &&
      !session.modules.wheels &&
      !session.modules.overlays &&
      !session.modules.points &&
      !session.modules.chat_commands)
  ) {
    return forbiddenMaster();
  }

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || 'save_config');
  const ownerId = session.accountId;
  const current = await getOrCreateTikTokConfig(ownerId);

  if (!current) {
    return NextResponse.json({ error: 'Configuração TikTok indisponível.' }, { status: 500 });
  }

  // 1) Salvar configurações (@usuario, URL do Micro-Worker, comandos)
  if (action === 'save_config') {
    const tiktokUsername =
      typeof body.tiktok_username === 'string'
        ? normalizeUsername(body.tiktok_username)
        : current.tiktok_username;
    const rawWorkerUrl =
      typeof body.worker_url === 'string' ? body.worker_url.trim() : current.worker_url;
    const workerUrl = rawWorkerUrl ? normalizeWorkerUrl(rawWorkerUrl) : '';

    if (rawWorkerUrl && !workerUrl) {
      return NextResponse.json(
        { error: 'URL do Micro-Worker inválida. Use https://... ou http://...' },
        { status: 400 }
      );
    }

    const commandsConfig = sanitizeCommandsConfig(body.commands_config || current.commands_config);
    const nextSecret = body.regenerate_secret
      ? randomBytes(20).toString('hex')
      : current.worker_secret;

    const { data: updated, error } = await supabaseAdmin
      .from('tiktok_integrations')
      .update({
        tiktok_username: tiktokUsername,
        worker_url: workerUrl,
        worker_secret: nextSecret,
        commands_config: commandsConfig,
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      integration: {
        ...updated,
        commands_config: sanitizeCommandsConfig(updated.commands_config),
      },
    });
  }

  // 2) Conectar na live via Micro-Worker online (central ou customizado por conta)
  if (action === 'connect') {
    const tiktokUsername = normalizeUsername(
      typeof body.tiktok_username === 'string' ? body.tiktok_username : current.tiktok_username
    );
    const customInputUrl =
      typeof body.worker_url === 'string' ? body.worker_url.trim() : current.worker_url;
    const globalWorkerUrl = (process.env.TIKTOK_WORKER_URL || '').trim();
    const globalWorkerSecret = (process.env.TIKTOK_WORKER_SECRET || '').trim();
    const centralWorkerEnabled = Boolean(globalWorkerUrl && globalWorkerSecret);

    const usingCustomWorker = Boolean(customInputUrl);
    const rawEffectiveUrl = usingCustomWorker ? customInputUrl : globalWorkerUrl;
    const workerUrl = rawEffectiveUrl ? normalizeWorkerUrl(rawEffectiveUrl) : '';
    const effectiveSecret = usingCustomWorker ? current.worker_secret : globalWorkerSecret;

    if (!tiktokUsername) {
      return NextResponse.json(
        { error: 'Informe o @usuário do TikTok antes de conectar.' },
        { status: 400 }
      );
    }
    if (!workerUrl || !(await assertSafeWorkerUrlForFetch(workerUrl))) {
      return NextResponse.json(
        {
          error: centralWorkerEnabled
            ? 'URL customizada do Micro-Worker inválida. Deixe em branco para usar o servidor central.'
            : 'O servidor central de conexão TikTok ainda não foi configurado (TIKTOK_WORKER_URL / TIKTOK_WORKER_SECRET). Configure na Vercel ou informe uma URL própria em Avançado.',
        },
        { status: 400 }
      );
    }
    if (!effectiveSecret) {
      return NextResponse.json(
        { error: 'WORKER_SECRET não configurado para o servidor TikTok.' },
        { status: 400 }
      );
    }

    // Salva username + worker_url customizada (se houver) antes de chamar o worker
    await supabaseAdmin
      .from('tiktok_integrations')
      .update({
        tiktok_username: tiktokUsername,
        ...(typeof body.worker_url === 'string' ? { worker_url: usingCustomWorker ? workerUrl : '' } : {}),
        connection_status: 'connecting',
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId);

    const origin = getRequestOrigin(request);
    const webhookUrl = `${origin}/api/tiktok/webhook?owner=${encodeURIComponent(ownerId)}&token=${encodeURIComponent(current.webhook_token)}`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const workerRes = await fetch(`${workerUrl}/connect`, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'x-worker-secret': effectiveSecret,
        },
        body: JSON.stringify({
          owner_id: ownerId,
          tiktok_username: tiktokUsername,
          webhook_url: webhookUrl,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const workerData = await workerRes.json().catch(() => ({}));

      if (!workerRes.ok) {
        const safeWorkerErr =
          typeof workerData?.error === 'string' && workerData.error.trim()
            ? workerData.error.trim().slice(0, 200)
            : null;
        const errMsg =
          safeWorkerErr ||
          `Micro-Worker retornou erro HTTP ${workerRes.status}. Verifique o WORKER_SECRET e se a live está online.`;
        const nextStatus = workerRes.status === 404 || workerData?.offline ? 'offline' : 'error';
        const { data: updated } = await supabaseAdmin
          .from('tiktok_integrations')
          .update({
            is_connected: false,
            connection_status: nextStatus,
            last_error: errMsg,
            updated_at: new Date().toISOString(),
          })
          .eq('owner_id', ownerId)
          .select('*')
          .single();

        return NextResponse.json(
          { error: errMsg, integration: updated ? { ...updated, central_worker_enabled: centralWorkerEnabled } : null },
          { status: 400 }
        );
      }

      const { data: updated } = await supabaseAdmin
        .from('tiktok_integrations')
        .update({
          is_connected: true,
          connection_status: 'connected',
          last_error: null,
          last_connected_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('owner_id', ownerId)
        .select('*')
        .single();

      return NextResponse.json({
        ok: true,
        roomId: workerData?.roomId || null,
        integration: updated ? { ...updated, central_worker_enabled: centralWorkerEnabled } : null,
      });
    } catch (err) {
      const errMsg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Tempo esgotado ao contactar o servidor TikTok. Ele pode estar acordando (tente novamente em 5s).'
          : 'Não foi possível alcançar o servidor TikTok. Confira se o serviço está online.';
      const { data: updated } = await supabaseAdmin
        .from('tiktok_integrations')
        .update({
          is_connected: false,
          connection_status: 'error',
          last_error: errMsg,
          updated_at: new Date().toISOString(),
        })
        .eq('owner_id', ownerId)
        .select('*')
        .single();

      return NextResponse.json(
        { error: errMsg, integration: updated ? { ...updated, central_worker_enabled: centralWorkerEnabled } : null },
        { status: 502 }
      );
    }
  }

  // 3) Desconectar da live
  if (action === 'disconnect') {
    const globalWorkerUrl = (process.env.TIKTOK_WORKER_URL || '').trim();
    const globalWorkerSecret = (process.env.TIKTOK_WORKER_SECRET || '').trim();
    const centralWorkerEnabled = Boolean(globalWorkerUrl && globalWorkerSecret);
    const usingCustomWorker = Boolean(current.worker_url);
    const effectiveUrl = usingCustomWorker ? current.worker_url : globalWorkerUrl;
    const effectiveSecret = usingCustomWorker ? current.worker_secret : globalWorkerSecret;

    if (effectiveUrl && effectiveSecret && (await assertSafeWorkerUrlForFetch(effectiveUrl))) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        await fetch(`${effectiveUrl}/disconnect`, {
          method: 'POST',
          redirect: 'error',
          headers: {
            'Content-Type': 'application/json',
            'x-worker-secret': effectiveSecret,
          },
          body: JSON.stringify({ owner_id: ownerId }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
      } catch {
        // Mesmo que o worker esteja dormindo, marca como desconectado localmente
      }
    }

    const { data: updated } = await supabaseAdmin
      .from('tiktok_integrations')
      .update({
        is_connected: false,
        connection_status: 'disconnected',
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    return NextResponse.json({
      ok: true,
      integration: updated ? { ...updated, central_worker_enabled: centralWorkerEnabled } : null,
    });
  }

  // 4) Testar comando no Overlay OBS (sem precisar estar em live!)
  if (action === 'test_command') {
    const mode = body.mode === 'rank' ? 'rank' : 'points';
    const cmds = sanitizeCommandsConfig(current.commands_config);

    // Pega o 1º colocado real do Sistema de Pontos deste owner para um teste realista
    const { data: topSupporter } = await supabaseAdmin
      .from('supporter_points')
      .select('display_nick, balance')
      .eq('owner_id', ownerId)
      .order('balance', { ascending: false })
      .limit(1)
      .maybeSingle();

    const eventPayload: {
      owner_id: string;
      event_type: 'rank_wake' | 'points_lookup';
      command: string;
      tiktok_user: string;
      tiktok_nickname: string;
      matched_nick: string | null;
      points_balance: number | null;
      points_rank: number | null;
      display_sec: number;
    } =
      mode === 'rank'
        ? {
            owner_id: ownerId,
            event_type: 'rank_wake',
            command: cmds.rank_cmd || '!rank',
            tiktok_user: current.tiktok_username || 'viewer_teste',
            tiktok_nickname: 'Viewer Teste (TikTok)',
            matched_nick: null,
            points_balance: null,
            points_rank: null,
            display_sec: cmds.display_sec || 10,
          }
        : {
            owner_id: ownerId,
            event_type: 'points_lookup',
            command: cmds.points_cmd || '!pontos',
            tiktok_user: topSupporter?.display_nick || current.tiktok_username || 'viewer_teste',
            tiktok_nickname: topSupporter?.display_nick || 'Viewer Teste',
            matched_nick: topSupporter?.display_nick || null,
            points_balance: topSupporter ? Number(topSupporter.balance) : 0,
            points_rank: topSupporter ? 1 : null,
            display_sec: cmds.display_sec || 10,
          };

    const { data: inserted, error } = await supabaseAdmin
      .from('tiktok_overlay_events')
      .insert(eventPayload)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    void broadcastTikTokCommand(ownerId, inserted as Record<string, unknown>);
    return NextResponse.json({ ok: true, event: inserted });
  }

  return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
}
