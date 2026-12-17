import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import {
  resolveAdminSession,
  forbiddenMaster,
  getClientIp,
  computeIpHash,
  parseCookieHeader,
} from '@/lib/auth';
import { GiveawayStatus } from '@/lib/types';
import { broadcastGiveawayUpdate } from '@/lib/giveawayBroadcast';

export const dynamic = 'force-dynamic';

const GIVEAWAY_COOKIE_NAME = 'lycoris_giveaway_entries';
const VALID_STATUSES: GiveawayStatus[] = ['draft', 'open', 'closed', 'finished'];

function sanitizeHexColor(raw: unknown): string {
  if (typeof raw !== 'string') return '#E11D48';
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : '#E11D48';
}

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

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json(
      { error: 'Supabase não configurado neste ambiente.' },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  const isAdminQuery = url.searchParams.get('admin') === '1';
  const singleId = String(url.searchParams.get('id') || '').trim();

  if (isAdminQuery) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.giveaways)) {
      return forbiddenMaster();
    }

    let query = supabaseAdmin
      .from('giveaways')
      .select('*')
      .order('created_at', { ascending: false });

    if (!session.isMaster) {
      query = query.eq('created_by_id', session.accountId);
    }

    const { data: giveaways, error } = await query;
    if (error) {
      return NextResponse.json(
        {
          error:
            'Erro ao carregar sorteios. Verifique se a migration SQL (giveaways) já foi executada no Supabase.',
          details: error.message,
        },
        { status: 500 }
      );
    }

    const ids = (giveaways || []).map((g) => g.id);
    let entriesByGiveaway: Record<
      string,
      {
        id: string;
        giveaway_id: string;
        participant_nick: string;
        status: string;
        created_at: string;
      }[]
    > = {};

    if (ids.length > 0) {
      const { data: allEntries } = await supabaseAdmin
        .from('giveaway_entries')
        .select('id, giveaway_id, participant_nick, status, created_at')
        .in('giveaway_id', ids)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });

      entriesByGiveaway = {};
      for (const entry of allEntries || []) {
        if (!entriesByGiveaway[entry.giveaway_id]) {
          entriesByGiveaway[entry.giveaway_id] = [];
        }
        entriesByGiveaway[entry.giveaway_id].push(entry);
      }
    }

    const enriched = (giveaways || []).map((g) => {
      const list = entriesByGiveaway[g.id] || [];
      const eligibleCount = list.filter((e) => e.status === 'eligible').length;
      const winnerEntry = g.winner_entry_id
        ? list.find((e) => e.id === g.winner_entry_id) || null
        : null;
      return {
        ...g,
        requires_keyword: Boolean(g.secret_keyword && g.secret_keyword.trim().length > 0),
        entries_count: list.length,
        eligible_count: eligibleCount,
        winner_nick: winnerEntry?.participant_nick || null,
        entries: list,
      };
    });

    return NextResponse.json({ giveaways: enriched });
  }

  // Modo Público (usado por /sorteio/:id e /overlay/sorteio/:id)
  if (!singleId) {
    return NextResponse.json({ error: 'ID do sorteio é obrigatório.' }, { status: 400 });
  }

  const { data: giveaway, error } = await supabaseAdmin
    .from('giveaways')
    .select(
      'id, title, prize_description, accent_color, secret_keyword, status, created_by, spin_id, spin_state, winner_entry_id, winner_index, spin_started_at, created_at'
    )
    .eq('id', singleId)
    .maybeSingle();

  if (error || !giveaway || giveaway.status === 'draft') {
    return NextResponse.json({ giveaway: null }, { status: 404 });
  }

  const { data: entries } = await supabaseAdmin
    .from('giveaway_entries')
    .select('id, giveaway_id, participant_nick, status, created_at, ip_hash')
    .eq('giveaway_id', singleId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  const safeEntries = (entries || []).map((e) => ({
    id: e.id,
    giveaway_id: e.giveaway_id,
    participant_nick: e.participant_nick,
    status: e.status,
    created_at: e.created_at,
  }));

  const eligibleEntries = safeEntries.filter((e) => e.status === 'eligible');
  const winnerEntry = giveaway.winner_entry_id
    ? safeEntries.find((e) => e.id === giveaway.winner_entry_id) || null
    : null;

  const ipHash = computeIpHash(getClientIp(request));
  const cookieMap = getCookieGiveawayMap(request);
  const myEntryRaw = (entries || []).find(
    (e) => e.ip_hash === ipHash || (cookieMap[singleId] && e.id === cookieMap[singleId])
  );

  return NextResponse.json({
    giveaway: {
      id: giveaway.id,
      title: giveaway.title,
      prize_description: giveaway.prize_description,
      accent_color: giveaway.accent_color || '#E11D48',
      requires_keyword: Boolean(
        giveaway.secret_keyword && giveaway.secret_keyword.trim().length > 0
      ),
      status: giveaway.status,
      created_by: giveaway.created_by,
      spin_id: giveaway.spin_id,
      spin_state: giveaway.spin_state || 'idle',
      winner_entry_id: giveaway.winner_entry_id,
      winner_index: giveaway.winner_index,
      spin_started_at: giveaway.spin_started_at,
      created_at: giveaway.created_at,
      entries_count: safeEntries.length,
      eligible_count: eligibleEntries.length,
      winner_nick: winnerEntry?.participant_nick || null,
    },
    entries: safeEntries,
    eligibleEntries,
    myEntry: myEntryRaw
      ? {
          id: myEntryRaw.id,
          participant_nick: myEntryRaw.participant_nick,
          status: myEntryRaw.status,
          created_at: myEntryRaw.created_at,
        }
      : null,
  });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.giveaways)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const title = String(body.title || '').trim().slice(0, 140);
    const prize_description = String(body.prize_description || '').trim().slice(0, 500);
    const accent_color = sanitizeHexColor(body.accent_color);
    const rawKeyword = String(body.secret_keyword || '').trim().slice(0, 80);
    const secret_keyword = rawKeyword.length > 0 ? rawKeyword : null;
    const status: GiveawayStatus = VALID_STATUSES.includes(body.status)
      ? body.status
      : 'open';

    if (title.length < 3) {
      return NextResponse.json(
        { error: 'O título do sorteio deve ter pelo menos 3 caracteres.' },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from('giveaways')
      .insert({
        title,
        prize_description,
        accent_color,
        secret_keyword,
        status,
        created_by: session.label || 'Administrador Principal',
        created_by_id: session.accountId || null,
        spin_state: 'idle',
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Erro ao criar sorteio no banco de dados.', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ giveaway: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar criação do sorteio.' }, { status: 500 });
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
    if (!id) {
      return NextResponse.json({ error: 'ID do sorteio é obrigatório.' }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('giveaways')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Sorteio não encontrado.' }, { status: 404 });
    }

    if (
      !session.isMaster &&
      existing.created_by_id &&
      existing.created_by_id !== session.accountId
    ) {
      return NextResponse.json(
        { error: 'Apenas o criador deste sorteio ou o Administrador Principal pode alterá-lo.' },
        { status: 403 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.title === 'string') {
      const t = body.title.trim().slice(0, 140);
      if (t.length < 3) {
        return NextResponse.json(
          { error: 'O título deve ter pelo menos 3 caracteres.' },
          { status: 400 }
        );
      }
      patch.title = t;
    }
    if (typeof body.prize_description === 'string') {
      patch.prize_description = body.prize_description.trim().slice(0, 500);
    }
    if (body.accent_color !== undefined) {
      patch.accent_color = sanitizeHexColor(body.accent_color);
    }
    if (body.secret_keyword !== undefined) {
      const kw = String(body.secret_keyword || '').trim().slice(0, 80);
      patch.secret_keyword = kw.length > 0 ? kw : null;
    }
    if (body.status !== undefined && VALID_STATUSES.includes(body.status)) {
      patch.status = body.status;
    }

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('giveaways')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (updErr) {
      return NextResponse.json(
        { error: 'Erro ao atualizar sorteio.', details: updErr.message },
        { status: 500 }
      );
    }

    void broadcastGiveawayUpdate(id);
    return NextResponse.json({ giveaway: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar sorteio.' }, { status: 500 });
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
  const id = String(url.searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'ID do sorteio é obrigatório.' }, { status: 400 });
  }

  const { data: existing } = await supabaseAdmin
    .from('giveaways')
    .select('id, created_by_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Sorteio não encontrado.' }, { status: 404 });
  }

  if (
    !session.isMaster &&
    existing.created_by_id &&
    existing.created_by_id !== session.accountId
  ) {
    return NextResponse.json(
      { error: 'Apenas o criador deste sorteio ou o Administrador Principal pode removê-lo.' },
      { status: 403 }
    );
  }

  const { error } = await supabaseAdmin.from('giveaways').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: 'Erro ao remover sorteio.' }, { status: 500 });
  }

  return NextResponse.json({ deletedId: id });
}
