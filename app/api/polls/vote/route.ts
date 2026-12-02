import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  tooManyRequests,
  getClientIp,
  computeIpHash,
  computeIpTag,
  parseCookieHeader,
} from '@/lib/auth';
import {
  getPollsStore,
  savePollsStore,
  isPollEffectivelyActive,
  broadcastPollUpdate,
} from '@/lib/polls';
import { PollVoteRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const POLL_COOKIE_NAME = 'lycoris_poll_votes';

function getCookieVoteIds(request: Request): Set<string> {
  const raw = parseCookieHeader(request, POLL_COOKIE_NAME);
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function buildPollCookieHeader(ids: Set<string>): string {
  const value = encodeURIComponent(Array.from(ids).slice(-40).join(','));
  const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${POLL_COOKIE_NAME}=${value}; Path=/; Max-Age=${60 * 60 * 24 * 180}; SameSite=Lax; HttpOnly${secureFlag}`;
}

export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'poll-vote', 15, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await request.json();
    const poll_id = String(body.poll_id || '').trim();
    const option_id = String(body.option_id || '').trim();
    const voter_name = String(body.voter_name || '').trim().slice(0, 60);

    if (!poll_id || !option_id) {
      return NextResponse.json(
        { error: 'Selecione uma opção válida para votar.' },
        { status: 400 }
      );
    }

    if (voter_name.length < 2) {
      return NextResponse.json(
        { error: 'Informe seu nome ou nick (mínimo 2 caracteres) para votar.' },
        { status: 400 }
      );
    }

    const store = await getPollsStore();
    const poll = store.polls.find((p) => p.id === poll_id);
    if (!poll) {
      return NextResponse.json({ error: 'Enquete não encontrada.' }, { status: 404 });
    }

    if (!isPollEffectivelyActive(poll)) {
      return NextResponse.json(
        { error: 'Esta enquete já foi encerrada.' },
        { status: 403 }
      );
    }

    const optionExists = poll.options.some((o) => o.id === option_id);
    if (!optionExists) {
      return NextResponse.json(
        { error: 'Opção de voto inválida.' },
        { status: 400 }
      );
    }

    const ipHash = computeIpHash(getClientIp(request));
    const ipTag = computeIpTag(ipHash);
    const cookieIds = getCookieVoteIds(request);

    // 1. Apenas 1 voto por IP/dispositivo por enquete
    const existingVote = store.votes.find(
      (v) => v.poll_id === poll_id && (v.ip_hash === ipHash || cookieIds.has(v.id))
    );

    if (existingVote) {
      cookieIds.add(existingVote.id);
      return NextResponse.json(
        {
          alreadyVoted: true,
          myVote: {
            option_id: existingVote.option_id,
            voter_name: existingVote.voter_name,
            created_at: existingVote.created_at,
          },
          error: 'Você já votou nesta enquete.',
        },
        {
          status: 409,
          headers: { 'Set-Cookie': buildPollCookieHeader(cookieIds) },
        }
      );
    }

    // 2. Vínculo de nome por IP (impede usar nomes diferentes do mesmo IP)
    const boundName = store.ipNames[ipHash];
    if (boundName && boundName.toLowerCase() !== voter_name.toLowerCase()) {
      return NextResponse.json(
        {
          boundName,
          error: `Este IP já está vinculado ao nome "${boundName}". Use o mesmo nome para votar.`,
        },
        { status: 409 }
      );
    }

    const finalName = boundName || voter_name;
    if (!boundName) {
      store.ipNames[ipHash] = finalName;
    }

    const newVote: PollVoteRecord = {
      id: crypto.randomUUID(),
      poll_id,
      option_id,
      voter_name: finalName,
      ip_hash: ipHash,
      ip_tag: ipTag,
      created_at: new Date().toISOString(),
    };

    store.votes.push(newVote);
    await savePollsStore(store);
    void broadcastPollUpdate(poll_id);

    cookieIds.add(newVote.id);

    return NextResponse.json(
      {
        success: true,
        myVote: {
          option_id: newVote.option_id,
          voter_name: newVote.voter_name,
          created_at: newVote.created_at,
        },
      },
      {
        status: 201,
        headers: { 'Set-Cookie': buildPollCookieHeader(cookieIds) },
      }
    );
  } catch {
    return NextResponse.json({ error: 'Erro ao registrar voto.' }, { status: 500 });
  }
}
