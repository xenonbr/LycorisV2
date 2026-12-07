import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { safeEqual } from '@/lib/auth';
import { getSlicePrizeTier, pickWeightedSliceIndex } from '@/lib/wheelMath';
import { fetchLivePixMessages, recordPixMessage } from '@/lib/livepix';
import { applyWheelPointsForSpin } from '@/lib/points';
import { WheelSlice } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, service: 'lycoris-wheel-livepix-webhook' });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const token = String(url.searchParams.get('token') || '').trim();

  if (!id || !token) {
    return NextResponse.json({ error: 'Token de webhook ausente.' }, { status: 401 });
  }

  const { data: wheel } = await supabaseAdmin
    .from('wheel_configs')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!wheel || !wheel.webhook_token || !safeEqual(token, String(wheel.webhook_token))) {
    return NextResponse.json({ error: 'Webhook não autorizado.' }, { status: 401 });
  }

  if (!wheel.livepix_enabled) {
    // Retorna 200 OK para evitar retries infinitos da LivePix quando desativado intencionalmente
    return NextResponse.json({ received: true, ignored: 'livepix_disabled' }, { status: 200 });
  }

  const slices: WheelSlice[] = Array.isArray(wheel.slices) ? wheel.slices : [];
  if (slices.length < 2) {
    return NextResponse.json({ received: true, ignored: 'insufficient_slices' }, { status: 200 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) || {};
  } catch {
    // aceita payloads vazios ou de teste de ping da LivePix
  }

  const resourceObj = (body.resource || body.data || {}) as Record<string, unknown>;
  const resourceType = String(resourceObj?.type || body.event || '').toLowerCase();
  const resourceId = String(resourceObj?.id || body.id || '').trim() || null;

  // Ignora eventos que claramente não são de pagamento/mensagem (ex: remoção)
  if (resourceType.includes('delete') || resourceType.includes('cancel')) {
    return NextResponse.json({ received: true, ignored: 'non_payment_event' }, { status: 200 });
  }

  let donorName: string | null =
    typeof body.username === 'string' && body.username.trim()
      ? body.username.trim().slice(0, 60)
      : typeof resourceObj?.username === 'string' && resourceObj.username.trim()
      ? resourceObj.username.trim().slice(0, 60)
      : null;

  let amountBrl: number | null = null;
  const inlineAmount = Number(body.amount ?? resourceObj?.amount);
  if (Number.isFinite(inlineAmount) && inlineAmount > 0) {
    amountBrl =
      Number.isInteger(inlineAmount) && inlineAmount >= 100
        ? inlineAmount / 100
        : Math.round(inlineAmount * 100) / 100;
  }

  // Busca credenciais LivePix unificadas em pix_integrations (aba Configurações),
  // mantendo fallback para credenciais legadas salvas na própria roleta.
  let lpClientId =
    typeof wheel.livepix_client_id === 'string' ? wheel.livepix_client_id.trim() : '';
  let lpClientSecret =
    typeof wheel.livepix_client_secret === 'string' ? wheel.livepix_client_secret.trim() : '';

  const wheelOwnerId = String(wheel.created_by_id || 'master');
  const { data: centralIntegration } = await supabaseAdmin
    .from('pix_integrations')
    .select('livepix_client_id, livepix_client_secret')
    .eq('owner_id', wheelOwnerId)
    .maybeSingle();

  if (
    centralIntegration?.livepix_client_id?.trim() &&
    centralIntegration?.livepix_client_secret?.trim()
  ) {
    lpClientId = centralIntegration.livepix_client_id.trim();
    lpClientSecret = centralIntegration.livepix_client_secret.trim();
  }

  const hasOAuth = Boolean(lpClientId && lpClientSecret);

  let messageText = String(body.message || resourceObj?.message || '').trim().slice(0, 600);
  let flagged = false;
  let msgCreatedAt: string | undefined;

  if (hasOAuth && resourceId) {
    const { messages } = await fetchLivePixMessages(lpClientId, lpClientSecret, 20);
    const match = messages.find((m) => m.id === resourceId) || messages[0];
    if (match) {
      if (match.username) donorName = match.username;
      if (match.amountBrl !== null) amountBrl = match.amountBrl;
      messageText = match.message;
      flagged = match.flagged;
      msgCreatedAt = match.createdAt;
    }
  }

  // Registra automaticamente na tabela "Mensagens PIX" (mesmo que o valor seja menor que o mínimo da roleta)
  await recordPixMessage({
    ownerId: String(wheel.created_by_id || 'master'),
    externalId: resourceId,
    senderNick: donorName || 'Apoio LivePix',
    message: messageText,
    amountBrl,
    source: 'wheel_webhook',
    flagged,
    createdAt: msgCreatedAt,
  });

  const minAmount = Number(wheel.livepix_min_amount ?? 0);
  if (amountBrl !== null && minAmount > 0 && amountBrl < minAmount) {
    return NextResponse.json(
      { received: true, ignored: 'below_min_amount', amountBrl, minAmount },
      { status: 200 }
    );
  }

  // Quantos giros enfileirar (1 fixo ou proporcional ao valor do Pix, limitado a 10 por segurança)
  let spinsToQueue = 1;
  if (wheel.livepix_multi_spin && amountBrl !== null && minAmount > 0) {
    spinsToQueue = Math.max(1, Math.min(10, Math.floor(amountBrl / minAmount)));
  }

  const insertedSpins = [];
  for (let seq = 0; seq < spinsToQueue; seq++) {
    const sliceIndex = pickWeightedSliceIndex(slices);
    const chosen = slices[sliceIndex];
    const extId = resourceId
      ? spinsToQueue > 1
        ? `${resourceId}#${seq + 1}`
        : resourceId
      : null;

    const { data: spin, error } = await supabaseAdmin
      .from('wheel_spins')
      .insert({
        wheel_id: id,
        slice_index: sliceIndex,
        slice_label: chosen.label,
        slice_color: chosen.bg_color || '#E11D48',
        trigger_source: 'livepix',
        donor_name: donorName || 'Apoio LivePix',
        amount_brl: amountBrl,
        external_event_id: extId,
        prize_tier: getSlicePrizeTier(chosen),
        status: 'queued',
      })
      .select('id, slice_index, slice_label')
      .single();

    if (error) {
      if (error.code === '23505') {
        // Webhook duplicado já processado anteriormente
        return NextResponse.json({ received: true, duplicate: true }, { status: 200 });
      }
      continue;
    }
    if (spin) {
      insertedSpins.push(spin);
      if (chosen.points_delta) {
        await applyWheelPointsForSpin({
          ownerId: wheelOwnerId,
          donorName: donorName || 'Apoio LivePix',
          pointsDelta: chosen.points_delta,
          spinId: spin.id,
          wheelTitle: wheel.title,
          sliceLabel: chosen.label,
        });
      }
    }
  }

  return NextResponse.json(
    { received: true, queued: insertedSpins.length, spins: insertedSpins },
    { status: 200 }
  );
}
