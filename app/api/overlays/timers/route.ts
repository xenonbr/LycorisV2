import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';
import { computeLiveTimerRemaining, dispatchLivePixToOverlays } from '@/lib/livepixDispatch';
import { syncLivePixForOwner } from '@/lib/livepixSync';

export const dynamic = 'force-dynamic';

function sanitizeTheme(raw: unknown): OverlayThemeConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hex = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : fb;
  const op = Number(obj.card_opacity);
  const periodicInterval = Number(obj.periodic_interval_seconds);
  const periodicDuration = Number(obj.periodic_duration_seconds);
  return {
    primary_color: hex(obj.primary_color, DEFAULT_OVERLAY_THEME.primary_color),
    secondary_color: hex(obj.secondary_color, DEFAULT_OVERLAY_THEME.secondary_color),
    card_bg_color: hex(obj.card_bg_color, DEFAULT_OVERLAY_THEME.card_bg_color),
    card_opacity: Number.isFinite(op) ? Math.min(100, Math.max(0, Math.round(op))) : 88,
    text_primary: hex(obj.text_primary, DEFAULT_OVERLAY_THEME.text_primary),
    text_secondary: hex(obj.text_secondary, DEFAULT_OVERLAY_THEME.text_secondary),
    ...(obj.is_enabled === false ? { is_enabled: false } : { is_enabled: true }),
    periodic_enabled: Boolean(obj.periodic_enabled),
    periodic_interval_seconds:
      Number.isFinite(periodicInterval) && periodicInterval >= 10
        ? Math.min(7200, Math.round(periodicInterval))
        : 300,
    periodic_duration_seconds:
      Number.isFinite(periodicDuration) && periodicDuration >= 3
        ? Math.min(600, Math.round(periodicDuration))
        : 15,
  };
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const singleId = String(url.searchParams.get('id') || '').trim();
  const isAdmin = url.searchParams.get('admin') === '1';

  if (isAdmin) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();
    const ownerId = session.accountId || 'master';
    const { data, error } = await supabaseAdmin
      .from('pixathon_timers')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ timers: data || [], server_now: new Date().toISOString() });
  }

  if (!singleId) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
  const { data: timer } = await supabaseAdmin
    .from('pixathon_timers')
    .select('*')
    .eq('id', singleId)
    .maybeSingle();

  if (!timer) return NextResponse.json({ timer: null }, { status: 404 });

  // Auto-sync LivePix (throttle 6s) para somar tempo automaticamente em novos PIX
  const syncRes = await syncLivePixForOwner(timer.owner_id || 'master');
  if (syncRes.imported > 0) {
    const { data: refreshed } = await supabaseAdmin
      .from('pixathon_timers')
      .select('*')
      .eq('id', singleId)
      .maybeSingle();
    if (refreshed) return NextResponse.json({ timer: refreshed, server_now: new Date().toISOString() });
  }

  return NextResponse.json({ timer, server_now: new Date().toISOString() });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const title = String(body.title || '').trim().slice(0, 120);
    if (title.length < 2) {
      return NextResponse.json({ error: 'Informe um título para o timer.' }, { status: 400 });
    }

    const initialMinutes = Math.max(1, Number(body.initial_minutes || 60));
    const maxCapMin = body.max_cap_minutes ? Number(body.max_cap_minutes) : null;

    const { data, error } = await supabaseAdmin
      .from('pixathon_timers')
      .insert({
        owner_id: session.accountId || 'master',
        title,
        remaining_seconds: Math.round(initialMinutes * 60),
        status: 'idle',
        seconds_per_brl: Math.max(1, Number(body.seconds_per_brl || 30)),
        min_pix_amount: Math.max(0, Number(body.min_pix_amount ?? 1)),
        max_cap_seconds:
          maxCapMin && Number.isFinite(maxCapMin) && maxCapMin > 0
            ? Math.round(maxCapMin * 60)
            : null,
        last_updated_at: new Date().toISOString(),
        theme_config: sanitizeTheme(body.theme_config),
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ timer: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao criar timer.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const { data: existing } = await supabaseAdmin
      .from('pixathon_timers')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    const ownerId = session.accountId || 'master';
    if (!existing) return NextResponse.json({ error: 'Timer não encontrado.' }, { status: 404 });
    if (existing.owner_id !== ownerId) return forbiddenMaster();

    if (body.action === 'simulate_pix') {
      const amount = Math.max(1, Number(body.amount_brl || 10));
      await dispatchLivePixToOverlays({
        ownerId: existing.owner_id,
        senderNick: String(body.sender_nick || 'Apoiador_Teste'),
        amountBrl: amount,
        targetTimerId: existing.id,
        skipGoal: true,
        skipAlert: true,
        isTest: true,
      });
      const { data: refreshed } = await supabaseAdmin
        .from('pixathon_timers')
        .select('*')
        .eq('id', id)
        .single();
      return NextResponse.json({ timer: refreshed, server_now: new Date().toISOString() });
    }

    const nowIso = new Date().toISOString();
    const liveRemaining = computeLiveTimerRemaining(
      existing.remaining_seconds,
      existing.status,
      existing.last_updated_at
    );

    const patch: Record<string, unknown> = {};

    if (body.action === 'start') {
      patch.remaining_seconds = liveRemaining;
      patch.status = liveRemaining > 0 ? 'running' : 'ended';
      patch.last_updated_at = nowIso;
    } else if (body.action === 'pause') {
      patch.remaining_seconds = liveRemaining;
      patch.status = 'paused';
      patch.last_updated_at = nowIso;
    } else if (body.action === 'adjust') {
      const deltaSec = Math.round(Number(body.delta_seconds || 0));
      let next = Math.max(0, liveRemaining + deltaSec);
      if (existing.max_cap_seconds && Number(existing.max_cap_seconds) > 0) {
        next = Math.min(Number(existing.max_cap_seconds), next);
      }
      patch.remaining_seconds = next;
      patch.last_updated_at = nowIso;
      if (deltaSec > 0) {
        patch.last_added_seconds = deltaSec;
        patch.last_donor_name = 'Ajuste Manual';
        patch.last_event_id = crypto.randomUUID();
      }
    } else if (body.action === 'reset') {
      const resetMinutes = Math.max(1, Number(body.reset_minutes || 60));
      patch.remaining_seconds = Math.round(resetMinutes * 60);
      patch.status = 'idle';
      patch.last_added_seconds = null;
      patch.last_donor_name = null;
      patch.last_updated_at = nowIso;
    } else {
      if (typeof body.title === 'string' && body.title.trim().length >= 2) {
        patch.title = body.title.trim().slice(0, 120);
      }
      if (body.seconds_per_brl !== undefined) {
        const s = Number(body.seconds_per_brl);
        if (Number.isFinite(s) && s >= 1) patch.seconds_per_brl = s;
      }
      if (body.min_pix_amount !== undefined) {
        const m = Number(body.min_pix_amount);
        if (Number.isFinite(m) && m >= 0) patch.min_pix_amount = m;
      }
      if (body.max_cap_minutes !== undefined) {
        const cap = Number(body.max_cap_minutes);
        patch.max_cap_seconds = Number.isFinite(cap) && cap > 0 ? Math.round(cap * 60) : null;
      }
      if (body.theme_config) {
        patch.theme_config = sanitizeTheme(body.theme_config);
      }
      if (typeof body.is_enabled === 'boolean') {
        const baseTheme = (patch.theme_config || existing.theme_config || {}) as Record<string, unknown>;
        patch.theme_config = sanitizeTheme({ ...baseTheme, is_enabled: body.is_enabled });
        if (!body.is_enabled && existing.status === 'running') {
          patch.remaining_seconds = liveRemaining;
          patch.status = 'paused';
          patch.last_updated_at = nowIso;
        }
      }
    }

    const { data: updated, error } = await supabaseAdmin
      .from('pixathon_timers')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ timer: updated, server_now: nowIso });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar timer.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const id = String(new URL(request.url).searchParams.get('id') || '').trim();
  if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

  const ownerId = session.accountId || 'master';
  const { error } = await supabaseAdmin
    .from('pixathon_timers')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deletedId: id });
}
