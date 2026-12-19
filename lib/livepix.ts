import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { awardPointsForPix } from '@/lib/points';

export interface ParsedLivePixMessage {
  id: string;
  username: string;
  message: string;
  amountBrl: number | null;
  flagged: boolean;
  createdAt: string;
}

export async function fetchLivePixMessages(
  clientId: string,
  clientSecret: string,
  limit = 30
): Promise<{ messages: ParsedLivePixMessage[]; error?: string }> {
  try {
    const tokenBody = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId.trim(),
      client_secret: clientSecret.trim(),
      scope: 'messages:read',
    });

    const tokenRes = await fetch('https://oauth.livepix.gg/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
      cache: 'no-store',
    });

    if (!tokenRes.ok) {
      return {
        messages: [],
        error: `Falha na autenticação LivePix (HTTP ${tokenRes.status}). Confira Client ID e Client Secret.`,
      };
    }

    const tokenData = await tokenRes.json();
    const accessToken = String(tokenData?.access_token || '').trim();
    if (!accessToken) {
      return { messages: [], error: 'Token de acesso não retornado pela LivePix.' };
    }

    const msgRes = await fetch(
      `https://api.livepix.gg/v2/messages?limit=${Math.min(50, Math.max(1, limit))}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
      }
    );

    if (!msgRes.ok) {
      return {
        messages: [],
        error: `Erro ao consultar mensagens na LivePix (HTTP ${msgRes.status}).`,
      };
    }

    const msgJson = await msgRes.json();
    const list: Record<string, unknown>[] = Array.isArray(msgJson?.data)
      ? msgJson.data
      : Array.isArray(msgJson)
      ? msgJson
      : [];

    const parsed: ParsedLivePixMessage[] = list.map((m) => {
      const id = String(m?.id || '').trim() || crypto.randomUUID();
      const username =
        String(m?.username || m?.author || m?.name || 'Anônimo').trim().slice(0, 80) ||
        'Anônimo';
      const message = String(m?.message || m?.text || '').trim().slice(0, 600);
      const rawAmount = Number(m?.amount);
      let amountBrl: number | null = null;
      if (Number.isFinite(rawAmount) && rawAmount > 0) {
        amountBrl =
          Number.isInteger(rawAmount) && rawAmount >= 100
            ? Math.round(rawAmount) / 100
            : Math.round(rawAmount * 100) / 100;
      }
      const createdRaw = String(m?.createdAt || m?.created_at || '');
      const createdMs = Date.parse(createdRaw);
      const createdAt = !Number.isNaN(createdMs)
        ? new Date(createdMs).toISOString()
        : new Date().toISOString();

      return {
        id,
        username,
        message,
        amountBrl,
        flagged: Boolean(m?.flagged),
        createdAt,
      };
    });

    return { messages: parsed };
  } catch {
    return { messages: [], error: 'Erro de conexão com a API da LivePix.' };
  }
}

export async function recordPixMessage(params: {
  ownerId: string;
  externalId?: string | null;
  senderNick: string;
  message?: string;
  amountBrl?: number | null;
  source: 'livepix' | 'wheel_webhook' | 'sync' | 'test';
  flagged?: boolean;
  createdAt?: string;
}): Promise<boolean> {
  if (!isSupabaseConfigured || !supabaseAdmin) return false;

  const ownerId = params.ownerId || 'master';
  const senderNick = (params.senderNick || 'Apoio LivePix').trim().slice(0, 80);

  if (params.externalId) {
    const { data: existing } = await supabaseAdmin
      .from('pix_messages')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('external_id', params.externalId)
      .maybeSingle();
    if (existing?.id) {
      return false;
    }
  }

  const { data, error } = await supabaseAdmin
    .from('pix_messages')
    .insert({
      owner_id: ownerId,
      external_id: params.externalId || null,
      sender_nick: senderNick,
      message: (params.message || '').trim().slice(0, 600),
      amount_brl: params.amountBrl ?? null,
      source: params.source,
      flagged: Boolean(params.flagged),
      ...(params.createdAt ? { created_at: params.createdAt } : {}),
    })
    .select('id')
    .maybeSingle();

  // Ignora silenciosamente duplicidade concorrente de external_id (23505)
  if (error) {
    return false;
  }

  // Credita automaticamente pontos para PIX reais (deduplicado por external_event_id)
  if (!error && params.source !== 'test' && params.amountBrl && params.amountBrl > 0) {
    const eventKey = params.externalId
      ? `pix_ext:${params.externalId}`
      : data?.id
      ? `pix_msg:${data.id}`
      : null;
    try {
      await awardPointsForPix({
        ownerId,
        senderNick,
        amountBrl: params.amountBrl,
        externalEventId: eventKey,
        reason: 'pix',
        createdAt: params.createdAt,
      });
    } catch {
      // Não interrompe o fluxo principal de mensagens PIX
    }
  }

  return !error;
}
