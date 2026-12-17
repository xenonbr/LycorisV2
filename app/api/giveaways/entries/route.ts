import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import {
  resolveAdminSession,
  forbiddenMaster,
  checkRateLimit,
  tooManyRequests,
  getClientIp,
  computeIpHash,
  parseCookieHeader,
} from '@/lib/auth';
import { broadcastGiveawayUpdate } from '@/lib/giveawayBroadcast';

export const dynamic = 'force-dynamic';

const GIVEAWAY_COOKIE_NAME = 'lycoris_giveaway_entries';
const NICK_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9\s_\-.@#]+$/;

function getCookieGiveawayMap(request: Request): Record<string, string> {
  const raw = parseCookieHeader(request, GIVEAWAY_COOKIE_NAME);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function buildCookieHeader(map: Record<string, string>): string {
  const entries = Object.entries(map).slice(-25);
  const encoded = encodeURIComponent(JSON.stringify(Object.fromEntries(entries)));
  const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${GIVEAWAY_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${60 * 60 * 24 * 180}; SameSite=Lax; HttpOnly${secureFlag}`;
}

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'giveaway-entry', 15, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();

    // Camada 4 — Honeypot invisível + tempo mínimo na página (bloqueia bots/scripts)
    const honeypot = String(body.website || '').trim();
    if (honeypot.length > 0) {
      return NextResponse.json({ error: 'Solicitação inválida.' }, { status: 400 });
    }
    const elapsedMs = Number(body.elapsed_ms);
    if (Number.isFinite(elapsedMs) && elapsedMs < 1200) {
      return NextResponse.json(
        { error: 'Aguarde um instante antes de confirmar sua participação.' },
        { status: 400 }
      );
    }

    const giveaway_id = String(body.giveaway_id || '').trim();
    const participant_nick = String(body.participant_nick || '').trim().slice(0, 60);
    const keyword = String(body.keyword || '').trim();
    const rawDeviceFp = String(body.device_fingerprint || '').trim().slice(0, 128);
    const rawClientToken = String(body.client_token || '').trim().slice(0, 128);

    if (!giveaway_id) {
      return NextResponse.json({ error: 'Sorteio inválido.' }, { status: 400 });
    }

    if (participant_nick.length < 2) {
      return NextResponse.json(
        { error: 'Informe seu nick do Discord (mínimo 2 caracteres).' },
        { status: 400 }
      );
    }

    if (!NICK_REGEX.test(participant_nick)) {
      return NextResponse.json(
        { error: 'O nick contém caracteres não permitidos.' },
        { status: 400 }
      );
    }

    const { data: giveaway, error: gErr } = await supabaseAdmin
      .from('giveaways')
      .select('id, status, secret_keyword')
      .eq('id', giveaway_id)
      .maybeSingle();

    if (gErr || !giveaway || giveaway.status === 'draft') {
      return NextResponse.json({ error: 'Sorteio não encontrado.' }, { status: 404 });
    }

    if (giveaway.status !== 'open') {
      return NextResponse.json(
        { error: 'As inscrições para este sorteio estão encerradas.' },
        { status: 403 }
      );
    }

    if (giveaway.secret_keyword && giveaway.secret_keyword.trim().length > 0) {
      const expected = giveaway.secret_keyword.trim().toLowerCase();
      if (keyword.trim().toLowerCase() !== expected) {
        return NextResponse.json(
          { error: 'Palavra-chave da live incorreta. Confira o que foi falado na transmissão!' },
          { status: 400 }
        );
      }
    }

    const ipHash = computeIpHash(getClientIp(request));
    const deviceHash = rawDeviceFp.length >= 8 ? computeIpHash(`fp:${rawDeviceFp}`) : null;
    const clientTokenHash =
      rawClientToken.length >= 8 ? computeIpHash(`ct:${rawClientToken}`) : null;
    const cookieMap = getCookieGiveawayMap(request);

    if (cookieMap[giveaway_id]) {
      const { data: existingByCookie } = await supabaseAdmin
        .from('giveaway_entries')
        .select('id, participant_nick, status, created_at')
        .eq('id', cookieMap[giveaway_id])
        .eq('giveaway_id', giveaway_id)
        .maybeSingle();

      if (existingByCookie) {
        return NextResponse.json(
          {
            alreadyJoined: true,
            entry: existingByCookie,
            error: `Você já está participando deste sorteio como "${existingByCookie.participant_nick}".`,
          },
          { status: 409 }
        );
      }
    }

    // Camada 1 — Bloqueio por Fingerprint do Dispositivo (impede aba anônima + 4G)
    if (deviceHash) {
      const { data: existingByDevice } = await supabaseAdmin
        .from('giveaway_entries')
        .select('id, participant_nick, status, created_at')
        .eq('giveaway_id', giveaway_id)
        .eq('device_hash', deviceHash)
        .maybeSingle();

      if (existingByDevice) {
        cookieMap[giveaway_id] = existingByDevice.id;
        return NextResponse.json(
          {
            alreadyJoined: true,
            entry: existingByDevice,
            error: `Este dispositivo já está participando deste sorteio como "${existingByDevice.participant_nick}".`,
          },
          {
            status: 409,
            headers: { 'Set-Cookie': buildCookieHeader(cookieMap) },
          }
        );
      }
    }

    // Camada 2 — Bloqueio por Token Persistente (localStorage + IndexedDB)
    if (clientTokenHash) {
      const { data: existingByToken } = await supabaseAdmin
        .from('giveaway_entries')
        .select('id, participant_nick, status, created_at')
        .eq('giveaway_id', giveaway_id)
        .eq('client_token', clientTokenHash)
        .maybeSingle();

      if (existingByToken) {
        cookieMap[giveaway_id] = existingByToken.id;
        return NextResponse.json(
          {
            alreadyJoined: true,
            entry: existingByToken,
            error: `Você já está participando deste sorteio como "${existingByToken.participant_nick}".`,
          },
          {
            status: 409,
            headers: { 'Set-Cookie': buildCookieHeader(cookieMap) },
          }
        );
      }
    }

    const { data: inserted, error: insErr } = await supabaseAdmin
      .from('giveaway_entries')
      .insert({
        giveaway_id,
        participant_nick,
        ip_hash: ipHash,
        device_hash: deviceHash,
        client_token: clientTokenHash,
        status: 'eligible',
      })
      .select('id, giveaway_id, participant_nick, status, created_at')
      .single();

    if (insErr) {
      if (insErr.code === '23505') {
        const msg = String(insErr.message || '').toLowerCase();
        if (msg.includes('nick')) {
          return NextResponse.json(
            {
              alreadyJoined: true,
              error: `O nick "${participant_nick}" já está inscrito neste sorteio.`,
            },
            { status: 409 }
          );
        }
        if (msg.includes('device') || msg.includes('client_token')) {
          return NextResponse.json(
            {
              alreadyJoined: true,
              error: 'Este dispositivo já registrou uma participação neste sorteio.',
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          {
            alreadyJoined: true,
            error: 'Você já registrou uma participação neste sorteio a partir desta rede/dispositivo.',
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: 'Não foi possível registrar sua participação.' },
        { status: 500 }
      );
    }

    cookieMap[giveaway_id] = inserted.id;
    void broadcastGiveawayUpdate(giveaway_id);

    return NextResponse.json(
      { success: true, entry: inserted },
      {
        status: 201,
        headers: { 'Set-Cookie': buildCookieHeader(cookieMap) },
      }
    );
  } catch {
    return NextResponse.json({ error: 'Erro ao processar inscrição.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.giveaways)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    const status = String(body.status || '').trim();
    if (!id || !['eligible', 'winner', 'disqualified'].includes(status)) {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    const { data: existingEntry } = await supabaseAdmin
      .from('giveaway_entries')
      .select('id, giveaway_id')
      .eq('id', id)
      .maybeSingle();

    if (!existingEntry) {
      return NextResponse.json({ error: 'Participante não encontrado.' }, { status: 404 });
    }

    if (!session.isMaster) {
      const { data: parentGw } = await supabaseAdmin
        .from('giveaways')
        .select('id, created_by_id')
        .eq('id', existingEntry.giveaway_id)
        .maybeSingle();

      if (!parentGw || (parentGw.created_by_id && parentGw.created_by_id !== session.accountId)) {
        return forbiddenMaster();
      }
    }

    const { data, error } = await supabaseAdmin
      .from('giveaway_entries')
      .update({ status })
      .eq('id', id)
      .select('id, giveaway_id, participant_nick, status, created_at')
      .single();

    if (error) {
      return NextResponse.json({ error: 'Erro ao atualizar participante.' }, { status: 500 });
    }

    void broadcastGiveawayUpdate(existingEntry.giveaway_id);
    return NextResponse.json({ entry: data });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar participante.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.giveaways)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const clearAll = url.searchParams.get('all') === '1';
  const giveawayId = String(url.searchParams.get('giveaway_id') || '').trim();
  const id = String(url.searchParams.get('id') || '').trim();

  if (clearAll && giveawayId) {
    const ownerId = session.accountId || 'master';
    const { data: gw } = await supabaseAdmin
      .from('giveaways')
      .select('id, created_by_id')
      .eq('id', giveawayId)
      .maybeSingle();

    if (!gw) {
      return NextResponse.json({ error: 'Sorteio não encontrado.' }, { status: 404 });
    }
    if (!session.isMaster && gw.created_by_id && gw.created_by_id !== ownerId) {
      return forbiddenMaster();
    }

    const { error: delErr } = await supabaseAdmin
      .from('giveaway_entries')
      .delete()
      .eq('giveaway_id', giveawayId);
    if (delErr) {
      return NextResponse.json({ error: 'Erro ao limpar participantes.' }, { status: 500 });
    }

    await supabaseAdmin
      .from('giveaways')
      .update({
        winner_entry_id: null,
        winner_nick: null,
        spin_state: 'idle',
      })
      .eq('id', giveawayId);

    void broadcastGiveawayUpdate(giveawayId);
    return NextResponse.json({ clearedAll: true, giveaway_id: giveawayId });
  }

  if (!id) {
    return NextResponse.json({ error: 'ID da inscrição é obrigatório.' }, { status: 400 });
  }

  const { data: existingEntry } = await supabaseAdmin
    .from('giveaway_entries')
    .select('id, giveaway_id')
    .eq('id', id)
    .maybeSingle();

  if (!existingEntry) {
    return NextResponse.json({ error: 'Participante não encontrado.' }, { status: 404 });
  }

  if (!session.isMaster) {
    const { data: parentGw } = await supabaseAdmin
      .from('giveaways')
      .select('id, created_by_id')
      .eq('id', existingEntry.giveaway_id)
      .maybeSingle();

    if (!parentGw || (parentGw.created_by_id && parentGw.created_by_id !== session.accountId)) {
      return forbiddenMaster();
    }
  }

  const { error } = await supabaseAdmin.from('giveaway_entries').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: 'Erro ao remover participante.' }, { status: 500 });
  }

  void broadcastGiveawayUpdate(existingEntry.giveaway_id);
  return NextResponse.json({ deletedId: id });
}
