import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import {
  resolveAdminSession,
  forbiddenMaster,
  checkRateLimit,
  tooManyRequests,
  getClientIp,
  computeIpHash,
  computeIpTag,
  parseCookieHeader,
  createSignedCookieValue,
  verifySignedCookieValue,
} from '@/lib/auth';
import { getEventsExtras } from '@/lib/eventOwnership';
import { getEventRegistrationState } from '@/lib/eventStatus';

export const dynamic = 'force-dynamic';

const PRIVATE_BUCKET = 'lycoris-private';
const REG_IDENTITIES_PATH = 'settings/registration-identities.json';
const REG_COOKIE_NAME = 'lycoris_event_regs';

interface RegIdentityRecord {
  ipHash: string;
  ipTag: string;
  eventId: string;
  updatedAt: string;
}

interface RegIdentityStore {
  byRegId: Record<string, RegIdentityRecord>;
  archivedEventIds?: string[];
}

// Fallback em memória
let localRegistrations: any[] = [];
let localIdentityStore: RegIdentityStore = { byRegId: {}, archivedEventIds: [] };

async function getRegIdentities(): Promise<RegIdentityStore> {
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(PRIVATE_BUCKET)
        .download(REG_IDENTITIES_PATH);
      if (!error && data) {
        const parsed = JSON.parse(await data.text());
        if (parsed && typeof parsed === 'object' && parsed.byRegId) {
          localIdentityStore = {
            byRegId: parsed.byRegId,
            archivedEventIds: Array.isArray(parsed.archivedEventIds)
              ? parsed.archivedEventIds.map((x: any) => String(x))
              : [],
          };
          return localIdentityStore;
        }
      }
    } catch {
      // ignora se ainda não existir
    }
  }
  return localIdentityStore;
}

async function saveRegIdentities(store: RegIdentityStore): Promise<void> {
  localIdentityStore = store;
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const buffer = Buffer.from(JSON.stringify(store, null, 2), 'utf-8');
      await supabaseAdmin.storage
        .from(PRIVATE_BUCKET)
        .upload(REG_IDENTITIES_PATH, buffer, {
          contentType: 'application/json',
          cacheControl: '0',
          upsert: true,
        });
    } catch {
      // ignora erro de bucket
    }
  }
}

function getCookieRegIds(request: Request): Set<string> {
  const raw = parseCookieHeader(request, REG_COOKIE_NAME);
  if (!raw) return new Set();
  const verified = verifySignedCookieValue('event-regs', raw);
  if (!verified) return new Set();
  return new Set(
    verified
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function buildRegCookieHeader(ids: Set<string>): string {
  const secureAttr = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const list = Array.from(ids).slice(-30).filter(Boolean);
  if (list.length === 0) {
    return `${REG_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly${secureAttr}`;
  }
  const signed = createSignedCookieValue('event-regs', list.join(','));
  return `${REG_COOKIE_NAME}=${encodeURIComponent(signed)}; Path=/; Max-Age=${60 * 60 * 24 * 180}; SameSite=Lax; HttpOnly${secureAttr}`;
}

async function fetchAllActiveRegistrations(eventId?: string | null): Promise<any[]> {
  if (isSupabaseConfigured && supabaseAdmin) {
    let query = supabaseAdmin
      .from('event_registrations')
      .select('*')
      .order('created_at', { ascending: false });
    if (eventId) query = query.eq('event_id', eventId);
    const { data, error } = await query;
    if (!error && Array.isArray(data)) return data;
  }
  return eventId
    ? localRegistrations.filter((r) => r.event_id === eventId)
    : localRegistrations;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const isMyQuery = url.searchParams.get('my') === '1';
  const eventId = url.searchParams.get('eventId');

  // Modo Público (?my=1): retorna apenas as inscrições ativas vinculadas ao IP/dispositivo do próprio visitante
  if (isMyQuery) {
    const ipHash = computeIpHash(getClientIp(request));
    const cookieIds = getCookieRegIds(request);
    const store = await getRegIdentities();
    const allRegs = await fetchAllActiveRegistrations(eventId);

    const myRegistrations: Record<string, any> = {};
    for (const reg of allRegs) {
      const meta = store.byRegId[reg.id];
      const ownedByIp = meta && meta.ipHash === ipHash;
      const ownedByCookie = cookieIds.has(reg.id);
      if (ownedByIp || ownedByCookie) {
        if (!myRegistrations[reg.event_id]) {
          myRegistrations[reg.event_id] = {
            id: reg.id,
            event_id: reg.event_id,
            name: reg.name,
            username: reg.username,
            notes: reg.notes || null,
            created_at: reg.created_at,
          };
        }
      }
    }

    return NextResponse.json({ myRegistrations });
  }

  // Modo Admin: Admin Mestre vê todas; demais contas veem apenas inscrições dos eventos criados por elas
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.registrations && !session.modules.events)) {
    return forbiddenMaster();
  }

  const store = await getRegIdentities();
  const archivedSet = new Set(store.archivedEventIds || []);

  if (url.searchParams.get('archivedIds') === '1') {
    return NextResponse.json({ archivedEventIds: Array.from(archivedSet) });
  }

  let regs = await fetchAllActiveRegistrations(eventId);

  if (!session.isMaster) {
    const extras = await getEventsExtras();
    const myEventIds = new Set(
      Object.entries(extras)
        .filter(([, meta]) => meta?.created_by_id === session.accountId)
        .map(([evId]) => evId)
    );
    regs = regs.filter((r) => myEventIds.has(r.event_id));
  }

  const enriched = regs.map((r) => ({
    ...r,
    ip_tag: store.byRegId[r.id]?.ipTag || null,
    archived: archivedSet.has(r.event_id),
  }));

  return NextResponse.json(enriched);
}

// Público: visitante se inscreve em um evento (apenas 1 inscrição por pessoa/IP por evento)
export async function POST(request: Request) {
  const rl = checkRateLimit(request, 'event-registration', 10, 60_000);
  if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

  try {
    const body = await request.json();
    const event_id = String(body.event_id || '').trim();
    const name = String(body.name || '').trim().slice(0, 100);
    const username = String(body.username || '').trim().replace(/^@/, '').slice(0, 100);
    const notes = String(body.notes || '').trim().slice(0, 300);

    if (!event_id || !name || !username) {
      return NextResponse.json(
        { error: 'Nome e usuário são obrigatórios.' },
        { status: 400 }
      );
    }

    // 0. Bloqueia inscrições se o evento já encerrou, estiver pausado ou tiver atingido a data/hora limite
    const extras = await getEventsExtras();
    const meta = extras[event_id] || {};
    let targetEventRow: any = null;
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data: evRow } = await supabaseAdmin
        .from('events')
        .select('id, date, time')
        .eq('id', event_id)
        .maybeSingle();
      targetEventRow = evRow;
    }

    const regState = getEventRegistrationState({
      date: targetEventRow?.date,
      time: targetEventRow?.time,
      duration_minutes: meta.duration_minutes,
      registrations_paused: meta.registrations_paused,
      registration_closes_at: meta.registration_closes_at,
    });

    if (!regState.open) {
      return NextResponse.json(
        { error: regState.message, closedReason: regState.reason },
        { status: 403 }
      );
    }

    const ipHash = computeIpHash(getClientIp(request));
    const ipTag = computeIpTag(ipHash);
    const cookieIds = getCookieRegIds(request);
    const store = await getRegIdentities();
    const eventRegs = await fetchAllActiveRegistrations(event_id);

    // 1. Verifica se este IP ou dispositivo já possui uma inscrição ativa neste evento
    const existingByIpOrCookie = eventRegs.find((reg) => {
      const meta = store.byRegId[reg.id];
      return (meta && meta.ipHash === ipHash) || cookieIds.has(reg.id);
    });

    if (existingByIpOrCookie) {
      cookieIds.add(existingByIpOrCookie.id);
      return NextResponse.json(
        {
          alreadyRegistered: true,
          registration: {
            id: existingByIpOrCookie.id,
            event_id: existingByIpOrCookie.event_id,
            name: existingByIpOrCookie.name,
            username: existingByIpOrCookie.username,
            notes: existingByIpOrCookie.notes || null,
            created_at: existingByIpOrCookie.created_at,
          },
          error: 'Você já está cadastrado neste evento.',
        },
        {
          status: 409,
          headers: { 'Set-Cookie': buildRegCookieHeader(cookieIds) },
        }
      );
    }

    // 2. Verifica se o username digitado já está inscrito neste evento
    const existingByUsername = eventRegs.find(
      (reg) => String(reg.username || '').toLowerCase() === username.toLowerCase()
    );

    if (existingByUsername) {
      const existingMeta = store.byRegId[existingByUsername.id];
      // Só devolve os dados e renova o cookie se o IP atual corresponder comprovadamente ao dono da inscrição
      if (existingMeta && existingMeta.ipHash === ipHash) {
        cookieIds.add(existingByUsername.id);

        return NextResponse.json(
          {
            alreadyRegistered: true,
            registration: {
              id: existingByUsername.id,
              event_id: existingByUsername.event_id,
              name: existingByUsername.name,
              username: existingByUsername.username,
              notes: existingByUsername.notes || null,
              created_at: existingByUsername.created_at,
            },
            error: 'Você já está cadastrado neste evento.',
          },
          {
            status: 409,
            headers: { 'Set-Cookie': buildRegCookieHeader(cookieIds) },
          }
        );
      }

      return NextResponse.json(
        { error: 'Este usuário já está inscrito neste evento.' },
        { status: 409 }
      );
    }

    // 3. Cria a nova inscrição única para este evento
    const registration = {
      id: crypto.randomUUID(),
      event_id,
      name,
      username,
      notes: notes || null,
      created_at: new Date().toISOString(),
    };

    if (isSupabaseConfigured && supabaseAdmin) {
      const { error } = await supabaseAdmin.from('event_registrations').insert([registration]);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    } else {
      localRegistrations.unshift(registration);
    }

    store.byRegId[registration.id] = {
      ipHash,
      ipTag,
      eventId: event_id,
      updatedAt: registration.created_at,
    };
    await saveRegIdentities(store);
    cookieIds.add(registration.id);

    return NextResponse.json(
      {
        success: true,
        registration,
      },
      {
        status: 201,
        headers: { 'Set-Cookie': buildRegCookieHeader(cookieIds) },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao registrar inscrição' },
      { status: 500 }
    );
  }
}

// PATCH (Admin): arquivar ou desarquivar bloco de inscrições de um evento
export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.registrations && !session.modules.events)) {
    return forbiddenMaster();
  }

  try {
    const body = await request.json();
    const targetEventId = String(body.eventId || '').trim();
    const archived = Boolean(body.archived);

    if (!targetEventId) {
      return NextResponse.json({ error: 'ID do evento é obrigatório.' }, { status: 400 });
    }

    if (!session.isMaster) {
      const extras = await getEventsExtras();
      const ownerId = extras[targetEventId]?.created_by_id;
      if (!ownerId || ownerId !== session.accountId) {
        return NextResponse.json(
          { error: 'Apenas o criador deste evento ou o Administrador Mestre pode arquivar estas inscrições.' },
          { status: 403 }
        );
      }
    }

    const store = await getRegIdentities();
    const nextSet = new Set(store.archivedEventIds || []);
    if (archived) {
      nextSet.add(targetEventId);
    } else {
      nextSet.delete(targetEventId);
    }
    store.archivedEventIds = Array.from(nextSet);
    await saveRegIdentities(store);

    return NextResponse.json({
      success: true,
      eventId: targetEventId,
      archived,
      archivedEventIds: store.archivedEventIds,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erro ao arquivar inscrições' },
      { status: 500 }
    );
  }
}

// Cancelar inscrição (pelo próprio participante via ?self=1 ou pelo Admin)
export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const eventId = url.searchParams.get('eventId');
  const isSelf = url.searchParams.get('self') === '1';
  const deleteAllForEvent = url.searchParams.get('all') === '1';

  // Modo 1: O próprio participante cancela sua inscrição no evento
  if (isSelf) {
    const rl = checkRateLimit(request, 'event-registration-cancel', 10, 60_000);
    if (!rl.allowed) return tooManyRequests(rl.retryAfterSec);

    const ipHash = computeIpHash(getClientIp(request));
    const cookieIds = getCookieRegIds(request);
    const store = await getRegIdentities();
    const candidates = await fetchAllActiveRegistrations(eventId);

    const target = candidates.find((reg) => {
      if (id && reg.id !== id) return false;
      if (eventId && reg.event_id !== eventId) return false;
      const meta = store.byRegId[reg.id];
      return (meta && meta.ipHash === ipHash) || cookieIds.has(reg.id);
    });

    if (!target) {
      return NextResponse.json(
        { error: 'Inscrição não encontrada ou não pertence a este dispositivo.' },
        { status: 403 }
      );
    }

    if (isSupabaseConfigured && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('event_registrations')
        .delete()
        .eq('id', target.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    } else {
      localRegistrations = localRegistrations.filter((r) => r.id !== target.id);
    }

    if (store.byRegId[target.id]) {
      delete store.byRegId[target.id];
      await saveRegIdentities(store);
    }
    cookieIds.delete(target.id);

    return NextResponse.json(
      { success: true, cancelledId: target.id },
      { headers: { 'Set-Cookie': buildRegCookieHeader(cookieIds) } }
    );
  }

  // Modo 2: Admin remove todas as inscrições de um evento (?eventId=...&all=1) ou uma inscrição individual (?id=...)
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.registrations && !session.modules.events)) {
    return forbiddenMaster();
  }

  if (deleteAllForEvent && eventId) {
    if (!session.isMaster) {
      const extras = await getEventsExtras();
      const ownerId = extras[eventId]?.created_by_id;
      if (!ownerId || ownerId !== session.accountId) {
        return NextResponse.json(
          { error: 'Apenas o criador deste evento ou o Administrador Mestre pode excluir todas as inscrições.' },
          { status: 403 }
        );
      }
    }

    if (isSupabaseConfigured && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('event_registrations')
        .delete()
        .eq('event_id', eventId);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    } else {
      localRegistrations = localRegistrations.filter((r) => r.event_id !== eventId);
    }

    const store = await getRegIdentities();
    for (const [regId, rec] of Object.entries(store.byRegId)) {
      if (rec?.eventId === eventId) {
        delete store.byRegId[regId];
      }
    }
    store.archivedEventIds = (store.archivedEventIds || []).filter((e) => e !== eventId);
    await saveRegIdentities(store);

    return NextResponse.json({ success: true, clearedEventId: eventId });
  }

  if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 });

  if (!session.isMaster) {
    const allRegs = await fetchAllActiveRegistrations();
    const targetReg = allRegs.find((r) => r.id === id);
    if (!targetReg) {
      return NextResponse.json({ error: 'Inscrição não encontrada.' }, { status: 404 });
    }
    const extras = await getEventsExtras();
    const ownerId = extras[targetReg.event_id]?.created_by_id;
    if (!ownerId || ownerId !== session.accountId) {
      return NextResponse.json(
        { error: 'Apenas o criador deste evento ou o Administrador Mestre pode remover esta inscrição.' },
        { status: 403 }
      );
    }
  }

  if (isSupabaseConfigured && supabaseAdmin) {
    const { error } = await supabaseAdmin.from('event_registrations').delete().eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    localRegistrations = localRegistrations.filter((r) => r.id !== id);
  }

  const store = await getRegIdentities();
  if (store.byRegId[id]) {
    delete store.byRegId[id];
    await saveRegIdentities(store);
  }

  return NextResponse.json({ success: true });
}
