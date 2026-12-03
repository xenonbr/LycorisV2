import { NextResponse } from 'next/server';
import {
  resolveAdminSession,
  forbiddenMaster,
  getClientIp,
  computeIpHash,
  parseCookieHeader,
} from '@/lib/auth';
import {
  getPollsStore,
  savePollsStore,
  isPollEffectivelyActive,
  broadcastPollUpdate,
} from '@/lib/polls';
import { CommunityPoll, PollOption } from '@/lib/types';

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

function sanitizeClosesAt(raw: unknown): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Se vier no formato YYYY-MM-DDTHH:mm (input datetime-local sem fuso), interpreta como BRT (-03:00)
  const withTz = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed}:00-03:00`
    : trimmed;
  const ms = Date.parse(withTz);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 600);
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) return trimmed;
  return '';
}

function sanitizeHexColor(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : '';
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const isAdminQuery = url.searchParams.get('admin') === '1';
  const store = await getPollsStore();

  if (isAdminQuery) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.polls)) {
      return forbiddenMaster();
    }

    const visiblePolls = session.isMaster
      ? store.polls
      : store.polls.filter((p) => p.created_by_id === session.accountId);

    const sortedPolls = [...visiblePolls].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
    );

    const enriched = sortedPolls.map((poll) => {
      const pollVotes = store.votes
        .filter((v) => v.poll_id === poll.id)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

      const optionCounts: Record<string, number> = {};
      for (const opt of poll.options) optionCounts[opt.id] = 0;
      for (const v of pollVotes) {
        if (optionCounts[v.option_id] !== undefined) {
          optionCounts[v.option_id] += 1;
        }
      }

      const optionLabelMap = new Map(poll.options.map((o) => [o.id, o.label]));
      const totalVotes = pollVotes.length;

      return {
        ...poll,
        effectivelyActive: isPollEffectivelyActive(poll),
        totalVotes,
        options: poll.options.map((o) => ({
          ...o,
          votes: optionCounts[o.id] || 0,
          percentage:
            totalVotes > 0 ? Math.round(((optionCounts[o.id] || 0) / totalVotes) * 100) : 0,
        })),
        votes: pollVotes.map((v) => ({
          id: v.id,
          poll_id: v.poll_id,
          option_id: v.option_id,
          option_label: optionLabelMap.get(v.option_id) || 'Opção',
          voter_name: v.voter_name,
          ip_tag: v.ip_tag,
          created_at: v.created_at,
        })),
      };
    });

    return NextResponse.json({ polls: enriched });
  }

  // Modo Público: retorna apenas enquetes ativas (ou uma enquete específica via ?id=...)
  const ipHash = computeIpHash(getClientIp(request));
  const cookieVoteIds = getCookieVoteIds(request);
  const nowMs = Date.now();
  const knownVoterName = store.ipNames[ipHash] || null;
  const singleId = String(url.searchParams.get('id') || '').trim();
  const isOverlayMode = url.searchParams.get('overlay') === '1';

  const serializePublicPoll = (poll: CommunityPoll) => {
    const pollVotes = store.votes.filter((v) => v.poll_id === poll.id);
    const myVoteRecord = pollVotes.find(
      (v) => v.ip_hash === ipHash || cookieVoteIds.has(v.id)
    );
    const activeNow = isPollEffectivelyActive(poll, nowMs);
    const canSeeResults =
      isOverlayMode || !activeNow || Boolean(myVoteRecord) || poll.show_results_before_vote !== false;

    const optionCounts: Record<string, number> = {};
    for (const opt of poll.options) optionCounts[opt.id] = 0;
    for (const v of pollVotes) {
      if (optionCounts[v.option_id] !== undefined) {
        optionCounts[v.option_id] += 1;
      }
    }

    const totalVotes = pollVotes.length;

    return {
      id: poll.id,
      title: poll.title,
      description: poll.description || '',
      active: activeNow,
      closes_at: poll.closes_at || null,
      show_results_before_vote: poll.show_results_before_vote !== false,
      banner_url: poll.banner_url || '',
      logo_url: poll.logo_url || '',
      accent_color: poll.accent_color || '',
      totalVotes,
      myVote: myVoteRecord
        ? {
            option_id: myVoteRecord.option_id,
            voter_name: myVoteRecord.voter_name,
            created_at: myVoteRecord.created_at,
          }
        : null,
      options: poll.options.map((o) => ({
        id: o.id,
        label: o.label,
        votes: canSeeResults ? optionCounts[o.id] || 0 : undefined,
        percentage: canSeeResults
          ? totalVotes > 0
            ? Math.round(((optionCounts[o.id] || 0) / totalVotes) * 100)
            : 0
          : undefined,
      })),
    };
  };

  if (singleId) {
    const found = store.polls.find((p) => p.id === singleId);
    if (!found || found.status === 'draft') {
      return NextResponse.json({ poll: null, knownVoterName }, { status: 404 });
    }
    return NextResponse.json({
      poll: serializePublicPoll(found),
      knownVoterName,
    });
  }

  const activePolls = store.polls
    .filter((p) => isPollEffectivelyActive(p, nowMs) && p.show_on_home !== false)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map(serializePublicPoll);

  return NextResponse.json({
    polls: activePolls,
    knownVoterName,
  });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.polls)) {
    return forbiddenMaster();
  }

  try {
    const body = await request.json();
    const title = String(body.title || '').trim().slice(0, 140);
    const description = String(body.description || '').trim().slice(0, 400);
    const rawOptions = Array.isArray(body.options) ? body.options : [];

    const cleanOptions: PollOption[] = rawOptions
      .map((opt: unknown) =>
        typeof opt === 'string'
          ? opt.trim().slice(0, 90)
          : String((opt as any)?.label || '').trim().slice(0, 90)
      )
      .filter((label: string) => label.length > 0)
      .slice(0, 8)
      .map((label: string) => ({
        id: crypto.randomUUID(),
        label,
      }));

    if (title.length < 3) {
      return NextResponse.json(
        { error: 'O título da enquete deve ter pelo menos 3 caracteres.' },
        { status: 400 }
      );
    }
    if (cleanOptions.length < 2) {
      return NextResponse.json(
        { error: 'Adicione pelo menos 2 opções de voto.' },
        { status: 400 }
      );
    }

    const normalizedOptionSet = new Set(cleanOptions.map((o) => o.label.trim().toLowerCase()));
    if (normalizedOptionSet.size !== cleanOptions.length) {
      return NextResponse.json(
        { error: 'Não é permitido cadastrar opções duplicadas na mesma enquete.' },
        { status: 400 }
      );
    }

    const nextStatus: 'draft' | 'published' =
      body.status === 'draft' ? 'draft' : 'published';

    const newPoll: CommunityPoll = {
      id: crypto.randomUUID(),
      title,
      description,
      options: cleanOptions,
      active: nextStatus === 'draft' ? false : body.active !== false,
      show_on_home: body.show_on_home !== false,
      status: nextStatus,
      show_results_before_vote: body.show_results_before_vote !== false,
      banner_url: sanitizeImageUrl(body.banner_url),
      logo_url: sanitizeImageUrl(body.logo_url),
      accent_color: sanitizeHexColor(body.accent_color),
      created_by_id: session.accountId,
      created_by_label: session.label,
      created_at: new Date().toISOString(),
      closes_at: sanitizeClosesAt(body.closes_at),
    };

    const store = await getPollsStore();
    store.polls = [newPoll, ...store.polls];
    await savePollsStore(store);

    return NextResponse.json({ poll: newPoll }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao criar enquete.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.polls)) {
    return forbiddenMaster();
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID da enquete é obrigatório.' }, { status: 400 });
    }

    const store = await getPollsStore();
    const idx = store.polls.findIndex((p) => p.id === id);
    if (idx === -1) {
      return NextResponse.json({ error: 'Enquete não encontrada.' }, { status: 404 });
    }

    const existing = store.polls[idx];
    if (!session.isMaster && existing.created_by_id && existing.created_by_id !== session.accountId) {
      return NextResponse.json(
        { error: 'Apenas o criador desta enquete ou o Administrador Principal pode alterá-la.' },
        { status: 403 }
      );
    }

    let nextTitle = existing.title;
    if (typeof body.title === 'string') {
      const cleanTitle = body.title.trim().slice(0, 140);
      if (cleanTitle.length < 3) {
        return NextResponse.json(
          { error: 'O título da enquete deve ter pelo menos 3 caracteres.' },
          { status: 400 }
        );
      }
      nextTitle = cleanTitle;
    }

    const nextDescription =
      typeof body.description === 'string'
        ? body.description.trim().slice(0, 400)
        : existing.description;

    let nextOptions = existing.options;
    if (Array.isArray(body.options)) {
      const existingOptionIds = new Set(existing.options.map((o) => o.id));
      const parsedOptions: PollOption[] = body.options
        .map((opt: any) => {
          const label =
            typeof opt === 'string'
              ? opt.trim().slice(0, 90)
              : String(opt?.label || '').trim().slice(0, 90);
          const optId =
            typeof opt === 'object' && opt?.id && existingOptionIds.has(String(opt.id))
              ? String(opt.id)
              : crypto.randomUUID();
          return { id: optId, label };
        })
        .filter((o: PollOption) => o.label.length > 0)
        .slice(0, 8);

      if (parsedOptions.length < 2) {
        return NextResponse.json(
          { error: 'A enquete precisa ter pelo menos 2 opções de voto.' },
          { status: 400 }
        );
      }

      const normalizedEditSet = new Set(parsedOptions.map((o) => o.label.trim().toLowerCase()));
      if (normalizedEditSet.size !== parsedOptions.length) {
        return NextResponse.json(
          { error: 'Não é permitido cadastrar opções duplicadas na mesma enquete.' },
          { status: 400 }
        );
      }
      nextOptions = parsedOptions;
      const validIds = new Set(parsedOptions.map((o) => o.id));
      store.votes = store.votes.filter(
        (v) => v.poll_id !== id || validIds.has(v.option_id)
      );
    }

    const nextStatus: 'draft' | 'published' =
      body.status === 'draft' || body.status === 'published'
        ? body.status
        : existing.status || 'published';

    const updated: CommunityPoll = {
      ...existing,
      title: nextTitle,
      description: nextDescription,
      options: nextOptions,
      status: nextStatus,
      ...(typeof body.active === 'boolean'
        ? { active: nextStatus === 'draft' ? false : body.active }
        : nextStatus === 'draft'
        ? { active: false }
        : {}),
      ...(typeof body.show_on_home === 'boolean'
        ? { show_on_home: body.show_on_home }
        : {}),
      ...(typeof body.show_results_before_vote === 'boolean'
        ? { show_results_before_vote: body.show_results_before_vote }
        : {}),
      ...(body.banner_url !== undefined ? { banner_url: sanitizeImageUrl(body.banner_url) } : {}),
      ...(body.logo_url !== undefined ? { logo_url: sanitizeImageUrl(body.logo_url) } : {}),
      ...(body.accent_color !== undefined
        ? { accent_color: sanitizeHexColor(body.accent_color) }
        : {}),
      ...(body.closes_at !== undefined ? { closes_at: sanitizeClosesAt(body.closes_at) } : {}),
    };

    store.polls[idx] = updated;
    await savePollsStore(store);
    void broadcastPollUpdate(id);

    return NextResponse.json({ poll: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar enquete.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.polls)) {
    return forbiddenMaster();
  }

  const url = new URL(request.url);
  const pollId = String(url.searchParams.get('id') || url.searchParams.get('pollId') || '').trim();
  const voteId = String(url.searchParams.get('voteId') || '').trim();

  if (!pollId) {
    return NextResponse.json({ error: 'ID da enquete é obrigatório.' }, { status: 400 });
  }

  const store = await getPollsStore();
  const targetPoll = store.polls.find((p) => p.id === pollId);
  if (!targetPoll) {
    return NextResponse.json({ error: 'Enquete não encontrada.' }, { status: 404 });
  }

  if (!session.isMaster && targetPoll.created_by_id && targetPoll.created_by_id !== session.accountId) {
    return NextResponse.json(
      { error: 'Apenas o criador desta enquete ou o Administrador Principal pode removê-la.' },
      { status: 403 }
    );
  }

  if (voteId) {
    store.votes = store.votes.filter((v) => !(v.poll_id === pollId && v.id === voteId));
    await savePollsStore(store);
    return NextResponse.json({ deletedVoteId: voteId });
  }

  store.polls = store.polls.filter((p) => p.id !== pollId);
  store.votes = store.votes.filter((v) => v.poll_id !== pollId);
  await savePollsStore(store);

  return NextResponse.json({ deletedPollId: pollId });
}
