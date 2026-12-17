const crypto = require('crypto');
const net = require('net');
const express = require('express');
const { TikTokLiveConnection } = require('tiktok-live-connector');

const app = express();
app.use(express.json({ limit: '64kb' }));

const PORT = Number(process.env.PORT || 8080);
const WORKER_SECRET = (process.env.WORKER_SECRET || '').trim();
const EULER_API_KEY = (process.env.EULER_API_KEY || '').trim();
const ALLOWED_WEBHOOK_ORIGIN = (process.env.ALLOWED_WEBHOOK_ORIGIN || '').trim().replace(/\/+$/, '');

// Mapa multi-tenant: 1 conexão ativa por owner_id
const activeConnections = new Map();

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function isSafeWebhookUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && u.protocol === 'http:')) {
      return false;
    }
    if (u.username || u.password) return false;
    if (ALLOWED_WEBHOOK_ORIGIN && u.origin !== ALLOWED_WEBHOOK_ORIGIN) {
      return false;
    }
    if (!u.pathname.endsWith('/api/tiktok/webhook')) {
      return false;
    }
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (net.isIP(host)) {
      if (host === '::1' || host.startsWith('127.') || host.startsWith('10.') || host.startsWith('169.254.') || host.startsWith('192.168.')) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function checkAuth(req, res, next) {
  if (!WORKER_SECRET) {
    return res.status(500).json({ error: 'WORKER_SECRET não configurado no servidor.' });
  }
  const incoming = String(req.headers['x-worker-secret'] || '').trim();
  if (!safeEqual(incoming, WORKER_SECRET)) {
    return res.status(403).json({ error: 'WORKER_SECRET inválido.' });
  }
  next();
}

async function notifyWebhook(webhookUrl, payload) {
  if (!webhookUrl || !isSafeWebhookUrl(webhookUrl)) return;
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('[webhook] falha ao enviar:', err?.message || err);
  }
}

function cleanupOwner(ownerId) {
  const existing = activeConnections.get(ownerId);
  if (existing) {
    try {
      existing.conn.disconnect();
    } catch {
      // ignora erro ao desconectar
    }
    activeConnections.delete(ownerId);
  }
}

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    active_streams: activeConnections.size,
  });
});

app.get('/status', checkAuth, (req, res) => {
  const ownerId = String(req.query.owner_id || '').trim();
  const entry = activeConnections.get(ownerId);
  res.json({
    connected: Boolean(entry),
    tiktok_username: entry?.username || null,
    roomId: entry?.roomId || null,
  });
});

app.post('/connect', checkAuth, async (req, res) => {
  const ownerId = String(req.body?.owner_id || '').trim();
  const username = String(req.body?.tiktok_username || '')
    .trim()
    .replace(/^@+/, '');
  const webhookUrl = String(req.body?.webhook_url || '').trim();

  if (!ownerId || !username || !webhookUrl) {
    return res.status(400).json({ error: 'owner_id, tiktok_username e webhook_url são obrigatórios.' });
  }

  if (!isSafeWebhookUrl(webhookUrl)) {
    return res.status(400).json({ error: 'webhook_url inválida ou não permitida.' });
  }

  cleanupOwner(ownerId);

  const options = {
    enableExtendedGiftInfo: false,
    ...(EULER_API_KEY ? { signApiKey: EULER_API_KEY } : {}),
  };

  const conn = new TikTokLiveConnection(username, options);

  try {
    const state = await conn.connect();
    const roomId = state?.roomId || null;

    activeConnections.set(ownerId, { conn, username, webhookUrl, roomId });

    conn.on('chat', (data) => {
      const comment = String(data?.comment || '').trim();
      if (!comment.startsWith('!')) return;

      notifyWebhook(webhookUrl, {
        type: 'chat',
        uniqueId: data?.uniqueId || data?.user?.uniqueId || '',
        nickname: data?.nickname || data?.user?.nickname || '',
        profilePictureUrl:
          data?.profilePictureUrl || data?.user?.profilePicture?.url?.[0] || null,
        comment,
      });
    });

    conn.on('streamEnd', () => {
      cleanupOwner(ownerId);
      notifyWebhook(webhookUrl, {
        type: 'status',
        status: 'offline',
        error: 'A live do TikTok foi encerrada.',
      });
    });

    conn.on('disconnected', () => {
      if (activeConnections.get(ownerId)?.conn === conn) {
        activeConnections.delete(ownerId);
        notifyWebhook(webhookUrl, {
          type: 'status',
          status: 'disconnected',
        });
      }
    });

    conn.on('error', (err) => {
      console.error(`[${ownerId}/@${username}] erro:`, err?.message || err);
    });

    return res.json({ ok: true, roomId, tiktok_username: username });
  } catch (err) {
    cleanupOwner(ownerId);
    const rawMsg = String(err?.message || err || 'Erro ao conectar na live.');
    const isOffline =
      /not\s*live|offline|user_not_found|room_id|LIVE has ended/i.test(rawMsg);
    return res.status(isOffline ? 404 : 500).json({
      offline: isOffline,
      error: isOffline
        ? `@${username} não está ao vivo no TikTok agora. Inicie a live e clique em Conectar novamente.`
        : `Falha ao conectar em @${username}: ${rawMsg}`,
    });
  }
});

app.post('/disconnect', checkAuth, (req, res) => {
  const ownerId = String(req.body?.owner_id || '').trim();
  cleanupOwner(ownerId);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Lycoris TikTok Worker rodando na porta ${PORT}`);
});
