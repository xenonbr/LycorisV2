import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { ParsedLivePixMessage, recordPixMessage } from '@/lib/livepix';
import { dispatchLivePixToOverlays } from '@/lib/livepixDispatch';
import { applyWheelPointsForSpin } from '@/lib/points';
import { getSlicePrizeTier, pickWeightedSliceIndex } from '@/lib/wheelMath';
import { WheelSlice } from '@/lib/types';

const SYNC_THROTTLE_MS = 6000; // no máximo 1 consulta à API LivePix a cada 6s por conta
const TOKEN_TTL_MS = 50 * 60 * 1000; // LivePix OAuth2 tokens duram 60 min (cache de 50 min)
const FRESH_PIX_WINDOW_MS = 15 * 60 * 1000; // só dispara alertas/roleta/timer para PIX dos últimos 15 min

const lastSyncByOwner = new Map<string, number>();
const inFlightByOwner = new Map<string, Promise<SyncResult>>();
const tokenCacheByClient = new Map<string, { token: string; expiresAt: number }>();

export interface SyncResult {
  synced: boolean;
  fetched: number;
  imported: number;
  queuedWheels: number;
  error?: string;
}

async function getCachedLivePixToken(
  clientId: string,
  clientSecret: string
): Promise<{ token: string | null; error?: string }> {
  const key = `${clientId}:${clientSecret.slice(0, 8)}`;
  const cached = tokenCacheByClient.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { token: cached.token };
  }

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
        token: null,
        error: `Falha na autenticação LivePix (HTTP ${tokenRes.status}). Confira Client ID e Client Secret.`,
      };
    }

    const tokenData = await tokenRes.json();
    const accessToken = String(tokenData?.access_token || '').trim();
    if (!accessToken) {
      return { token: null, error: 'Token de acesso não retornado pela LivePix.' };
    }

    tokenCacheByClient.set(key, {
      token: accessToken,
      expiresAt: Date.now() + TOKEN_TTL_MS,
    });
    return { token: accessToken };
  } catch {
    return { token: null, error: 'Erro de conexão com OAuth da LivePix.' };
  }
}

async function fetchLivePixMessagesCached(
  clientId: string,
  clientSecret: string,
  limit = 25
): Promise<{ messages: ParsedLivePixMessage[]; error?: string }> {
  const { token, error } = await getCachedLivePixToken(clientId, clientSecret);
  if (!token) return { messages: [], error };

  try {
    const msgRes = await fetch(
      `https://api.livepix.gg/v2/messages?limit=${Math.min(50, Math.max(1, limit))}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
      }
    );

    if (msgRes.status === 401) {
      // Token expirado antes do previsto: limpa cache para renovar na próxima chamada
      tokenCacheByClient.delete(`${clientId}:${clientSecret.slice(0, 8)}`);
      return { messages: [], error: 'Sessão LivePix expirada, tentando renovar.' };
    }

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

async function resolveLivePixCredentialsForOwner(
  ownerId: string
): Promise<{ clientId: string; clientSecret: string } | null> {
  if (!supabaseAdmin) return null;

  const { data: integration } = await supabaseAdmin
    .from('pix_integrations')
    .select('livepix_client_id, livepix_client_secret')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (
    integration?.livepix_client_id?.trim() &&
    integration?.livepix_client_secret?.trim()
  ) {
    return {
      clientId: integration.livepix_client_id.trim(),
      clientSecret: integration.livepix_client_secret.trim(),
    };
  }

  // Fallback para credenciais legadas salvas em wheel_configs
  const { data: wheel } = await supabaseAdmin
    .from('wheel_configs')
    .select('livepix_client_id, livepix_client_secret')
    .eq('created_by_id', ownerId)
    .not('livepix_client_id', 'is', null)
    .not('livepix_client_secret', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (wheel?.livepix_client_id?.trim() && wheel?.livepix_client_secret?.trim()) {
    return {
      clientId: wheel.livepix_client_id.trim(),
      clientSecret: wheel.livepix_client_secret.trim(),
    };
  }

  return null;
}

// Recalcula exatamente o current_amount das Barras de Meta PIX ativas a partir de pix_messages
// (garante precisão matemática absoluta: nunca perde um PIX nem soma duas vezes)
export async function recalculateActiveGoalsForOwner(ownerId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin) return;

  const { data: goals } = await supabaseAdmin
    .from('pix_goals')
    .select('id, current_amount, started_at')
    .eq('owner_id', ownerId)
    .eq('status', 'active')
    .eq('auto_sync_livepix', true);

  if (!goals || goals.length === 0) return;

  for (const g of goals) {
    const { data: msgs } = await supabaseAdmin
      .from('pix_messages')
      .select('amount_brl')
      .eq('owner_id', ownerId)
      .neq('source', 'test')
      .gte('created_at', g.started_at);

    const exactSum =
      Math.round(
        (msgs || []).reduce((acc, m) => acc + (Number(m.amount_brl) || 0), 0) * 100
      ) / 100;

    if (Math.abs(exactSum - Number(g.current_amount || 0)) >= 0.01) {
      await supabaseAdmin
        .from('pix_goals')
        .update({ current_amount: exactSum })
        .eq('id', g.id);
    }
  }
}

// Dispara giros de Wheel of Fortune para um PIX recém-recebido (com deduplicação via external_event_id)
async function dispatchWheelSpinsForPix(params: {
  ownerId: string;
  externalId: string;
  senderNick: string;
  amountBrl: number;
}): Promise<number> {
  if (!supabaseAdmin) return 0;

  const { data: activeWheels } = await supabaseAdmin
    .from('wheel_configs')
    .select('id, title, slices, livepix_min_amount, livepix_multi_spin')
    .eq('created_by_id', params.ownerId)
    .eq('livepix_enabled', true);

  let queued = 0;
  for (const w of activeWheels || []) {
    const slices: WheelSlice[] = Array.isArray(w.slices) ? w.slices : [];
    if (slices.length < 2) continue;

    const minAmount = Number(w.livepix_min_amount ?? 0);
    if (minAmount > 0 && params.amountBrl < minAmount) continue;

    let spinsToQueue = 1;
    if (w.livepix_multi_spin && minAmount > 0) {
      spinsToQueue = Math.max(1, Math.min(10, Math.floor(params.amountBrl / minAmount)));
    }

    for (let seq = 0; seq < spinsToQueue; seq++) {
      const sliceIndex = pickWeightedSliceIndex(slices);
      const chosen = slices[sliceIndex];
      const extId =
        spinsToQueue > 1 ? `${params.externalId}#${seq + 1}` : params.externalId;

      const { data: insertedSpin, error } = await supabaseAdmin
        .from('wheel_spins')
        .insert({
          wheel_id: w.id,
          slice_index: sliceIndex,
          slice_label: chosen.label,
          slice_color: chosen.bg_color || '#E11D48',
          trigger_source: 'livepix',
          donor_name: params.senderNick || 'Apoio LivePix',
          amount_brl: params.amountBrl,
          external_event_id: extId,
          prize_tier: getSlicePrizeTier(chosen),
          status: 'queued',
        })
        .select('id')
        .maybeSingle();

      if (!error) {
        queued++;
        if (insertedSpin?.id && chosen.points_delta) {
          await applyWheelPointsForSpin({
            ownerId: params.ownerId,
            donorName: params.senderNick,
            pointsDelta: chosen.points_delta,
            spinId: insertedSpin.id,
            wheelTitle: w.title,
            sliceLabel: chosen.label,
          });
        }
      }
    }
  }
  return queued;
}

async function runSyncInternal(
  ownerId: string,
  limit: number,
  sourceTag: 'livepix' | 'sync'
): Promise<SyncResult> {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return { synced: false, fetched: 0, imported: 0, queuedWheels: 0 };
  }

  const creds = await resolveLivePixCredentialsForOwner(ownerId);
  if (!creds) {
    return {
      synced: false,
      fetched: 0,
      imported: 0,
      queuedWheels: 0,
      error: 'Credenciais LivePix não configuradas em Configurações.',
    };
  }

  const { messages, error } = await fetchLivePixMessagesCached(
    creds.clientId,
    creds.clientSecret,
    limit
  );
  if (error) {
    return { synced: false, fetched: 0, imported: 0, queuedWheels: 0, error };
  }

  let imported = 0;
  let queuedWheels = 0;
  const nowMs = Date.now();

  // Processa do mais antigo para o mais recente para preservar a ordem da fila
  const chronological = [...messages].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );

  for (const m of chronological) {
    const inserted = await recordPixMessage({
      ownerId,
      externalId: m.id,
      senderNick: m.username,
      message: m.message,
      amountBrl: m.amountBrl,
      source: sourceTag,
      flagged: m.flagged,
      createdAt: m.createdAt,
    });

    if (inserted) {
      imported++;

      // Apenas PIX recentes (últimos 15 min) disparam alertas, timer e roleta ao vivo
      // (evita disparar dezenas de giros/alertas antigos na primeira sincronização histórica)
      const msgMs = Date.parse(m.createdAt);
      const isFresh = !Number.isNaN(msgMs) && nowMs - msgMs <= FRESH_PIX_WINDOW_MS;

      if (isFresh && m.amountBrl !== null && m.amountBrl > 0) {
        await dispatchLivePixToOverlays({
          ownerId,
          senderNick: m.username,
          amountBrl: m.amountBrl,
          message: m.message,
          skipGoal: true, // recalculamos todas as metas exatamente logo abaixo!
          isTest: false,
        });

        queuedWheels += await dispatchWheelSpinsForPix({
          ownerId,
          externalId: m.id,
          senderNick: m.username,
          amountBrl: m.amountBrl,
        });
      }
    }
  }

  // Sempre garante que as Barras de Meta PIX reflitam a soma exata de pix_messages >= started_at
  await recalculateActiveGoalsForOwner(ownerId);

  return { synced: true, fetched: messages.length, imported, queuedWheels };
}

export async function syncLivePixForOwner(
  ownerId: string,
  options: { force?: boolean; limit?: number } = {}
): Promise<SyncResult> {
  const cleanOwner = (ownerId || 'master').trim();
  const force = Boolean(options.force);
  const now = Date.now();

  if (!force) {
    const last = lastSyncByOwner.get(cleanOwner) || 0;
    if (now - last < SYNC_THROTTLE_MS) {
      return { synced: false, fetched: 0, imported: 0, queuedWheels: 0 };
    }
  }

  const existingPromise = inFlightByOwner.get(cleanOwner);
  if (existingPromise) return existingPromise;

  lastSyncByOwner.set(cleanOwner, now);
  const promise = runSyncInternal(
    cleanOwner,
    options.limit ?? (force ? 40 : 20),
    force ? 'sync' : 'livepix'
  ).finally(() => {
    inFlightByOwner.delete(cleanOwner);
  });

  inFlightByOwner.set(cleanOwner, promise);
  return promise;
}
