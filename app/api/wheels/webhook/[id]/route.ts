import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { safeEqual } from '@/lib/auth';
import { pickWeightedSliceIndex } from '@/lib/wheelMath';
import { WheelSlice } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface LivePixMessageDetails {
  donorName: string | null;
  amountBrl: number | null;
}

// Consulta opcional à API v2 da LivePix (OAuth2 client_credentials) quando o streamer
// informou Client ID e Client Secret para validar valor mínimo e mostrar o nome do apoiador.
async function fetchLivePixMessageDetails(
  clientId: string,
  clientSecret: string,
  resourceId: string
): Promise<LivePixMessageDetails | null> {
  try {
    const tokenBody = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'messages:read',
    });

    const tokenRes = await fetch('https://oauth.livepix.gg/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
      cache: 'no-store',
    });
    if (!tokenRes.ok) return null;
    const tokenData = await tokenRes.json();
    const accessToken = String(tokenData?.access_token || '').trim();
    if (!accessToken) return null;

    const msgRes = await fetch('https://api.livepix.gg/v2/messages?limit=20', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!msgRes.ok) return null;
    const msgJson = await msgRes.json();
    const list: Record<string, unknown>[] = Array.isArray(msgJson?.data)
      ? msgJson.data
      : Array.isArray(msgJson)
      ? msgJson
      : [];

    const match = list.find((m) => String(m?.id || '') === resourceId) || list[0];
    if (!match) return null;

    const rawName = String(match.username || match.author || match.name || '').trim();
    const rawAmount = Number(match.amount);
    // API v2 da LivePix costuma retornar `amount` em centavos (inteiro >= 100 para R$ 1,00)
    let amountBrl: number | null = null;
    if (Number.isFinite(rawAmount) && rawAmount > 0) {
      amountBrl = Number.isInteger(rawAmount) && rawAmount >= 100
        ? Math.round(rawAmount) / 100
        : Math.round(rawAmount * 100) / 100;
    }

    return {
      donorName: rawName ? rawName.slice(0, 60) : null,
      amountBrl,
    };
  } catch {
    return null;
  }
}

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

  // Se o streamer configurou Client ID + Client Secret da LivePix, busca o valor real e nome na API v2
  const hasOAuth =
    typeof wheel.livepix_client_id === 'string' &&
    wheel.livepix_client_id.trim().length > 0 &&
    typeof wheel.livepix_client_secret === 'string' &&
    wheel.livepix_client_secret.trim().length > 0;

  if (hasOAuth && resourceId) {
    const details = await fetchLivePixMessageDetails(
      wheel.livepix_client_id.trim(),
      wheel.livepix_client_secret.trim(),
      resourceId
    );
    if (details) {
      if (details.donorName) donorName = details.donorName;
      if (details.amountBrl !== null) amountBrl = details.amountBrl;
    }
  }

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
    if (spin) insertedSpins.push(spin);
  }

  return NextResponse.json(
    { received: true, queued: insertedSpins.length, spins: insertedSpins },
    { status: 200 }
  );
}
