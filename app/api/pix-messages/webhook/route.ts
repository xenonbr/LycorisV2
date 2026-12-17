import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { safeEqual } from '@/lib/auth';
import { fetchLivePixMessages, recordPixMessage } from '@/lib/livepix';
import { dispatchLivePixToOverlays } from '@/lib/livepixDispatch';
import { syncLivePixForOwner } from '@/lib/livepixSync';
import { queueSpinsForSingleWheel } from '@/lib/wheelSpinQueue';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, service: 'lycoris-pix-messages-webhook' });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const ownerId = String(url.searchParams.get('owner') || '').trim();
  const token = String(url.searchParams.get('token') || '').trim();

  if (!ownerId || !token) {
    return NextResponse.json({ error: 'Parâmetros de webhook ausentes.' }, { status: 401 });
  }

  const { data: integration } = await supabaseAdmin
    .from('pix_integrations')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (
    !integration ||
    !integration.webhook_token ||
    !safeEqual(token, String(integration.webhook_token))
  ) {
    return NextResponse.json({ error: 'Webhook não autorizado.' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) || {};
  } catch {
    // aceita ping vazio
  }

  const resourceObj = (body.resource || body.data || {}) as Record<string, unknown>;
  const resourceId = String(resourceObj?.id || body.id || '').trim() || null;

  let senderNick =
    String(body.username || resourceObj?.username || 'Apoio LivePix').trim().slice(0, 80);
  let messageText = String(body.message || resourceObj?.message || '').trim().slice(0, 600);
  let amountBrl: number | null = null;
  let flagged = false;
  let createdAt: string | undefined;

  const inlineAmount = Number(body.amount ?? resourceObj?.amount);
  if (Number.isFinite(inlineAmount) && inlineAmount > 0) {
    amountBrl =
      Number.isInteger(inlineAmount) && inlineAmount >= 100
        ? inlineAmount / 100
        : Math.round(inlineAmount * 100) / 100;
  }

  // Busca Client ID/Secret da integração ou herda de uma Wheel of Fortune do mesmo dono
  let clientId = integration.livepix_client_id?.trim() || '';
  let clientSecret = integration.livepix_client_secret?.trim() || '';

  if (!clientId || !clientSecret) {
    const { data: wheel } = await supabaseAdmin
      .from('wheel_configs')
      .select('livepix_client_id, livepix_client_secret')
      .eq('created_by_id', ownerId)
      .not('livepix_client_id', 'is', null)
      .not('livepix_client_secret', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (wheel?.livepix_client_id && wheel?.livepix_client_secret) {
      clientId = wheel.livepix_client_id.trim();
      clientSecret = wheel.livepix_client_secret.trim();
    }
  }

  if (clientId && clientSecret) {
    if (!resourceId) {
      // Ping de webhook sem resourceId: sincroniza apenas PIX reais verificados diretamente via OAuth LivePix
      const syncRes = await syncLivePixForOwner(ownerId, { force: true, limit: 20 });
      return NextResponse.json(
        { received: true, synced: syncRes.synced, imported: syncRes.imported, queuedWheelSpins: syncRes.queuedWheels },
        { status: 200 }
      );
    }
    const { messages } = await fetchLivePixMessages(clientId, clientSecret, 25);
    const match = messages.find((m) => m.id === resourceId);
    if (!match) {
      return NextResponse.json({ received: true, ignored: 'unverified_livepix_event' }, { status: 200 });
    }
    senderNick = match.username;
    messageText = match.message;
    amountBrl = match.amountBrl;
    flagged = match.flagged;
    createdAt = match.createdAt;
  }

  await recordPixMessage({
    ownerId,
    externalId: resourceId,
    senderNick,
    message: messageText,
    amountBrl,
    source: 'livepix',
    flagged,
    createdAt,
  });

  // Atualiza automaticamente Metas PIX, Timers Pixathon e Alertas + TTS da conta
  if (amountBrl !== null && amountBrl > 0) {
    await dispatchLivePixToOverlays({
      ownerId,
      senderNick,
      amountBrl,
      message: messageText,
      isTest: false,
    });
  }

  // Dispara automaticamente todas as Wheel of Fortune ativas (livepix_enabled = true) desta conta
  const { data: activeWheels } = await supabaseAdmin
    .from('wheel_configs')
    .select('id, title, slices, livepix_min_amount, livepix_multi_spin')
    .eq('created_by_id', ownerId)
    .eq('livepix_enabled', true);

  let totalQueued = 0;
  for (const w of activeWheels || []) {
    const { inserted } = await queueSpinsForSingleWheel({
      wheel: w,
      ownerId,
      donorName: senderNick || 'Apoio LivePix',
      amountBrl,
      externalId: resourceId,
    });
    totalQueued += inserted.length;
  }

  return NextResponse.json({ received: true, queuedWheelSpins: totalQueued }, { status: 200 });
}
