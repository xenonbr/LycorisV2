import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';
import { resolveExpiredCursesForOwner } from '@/lib/grimoire';

export const dynamic = 'force-dynamic';

function sanitizeTheme(raw: unknown): OverlayThemeConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hex = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : fb;
  const op = Number(obj.card_opacity);
  return {
    primary_color: hex(obj.primary_color, '#E11D48'),
    secondary_color: hex(obj.secondary_color, DEFAULT_OVERLAY_THEME.secondary_color),
    card_bg_color: hex(obj.card_bg_color, DEFAULT_OVERLAY_THEME.card_bg_color),
    card_opacity: Number.isFinite(op) ? Math.min(100, Math.max(0, Math.round(op))) : 90,
    text_primary: hex(obj.text_primary, DEFAULT_OVERLAY_THEME.text_primary),
    text_secondary: hex(obj.text_secondary, DEFAULT_OVERLAY_THEME.text_secondary),
    ...(obj.is_enabled === false ? { is_enabled: false } : { is_enabled: true }),
  };
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const isAdmin = url.searchParams.get('admin') === '1';
  const singleId = String(url.searchParams.get('id') || '').trim();

  if (isAdmin) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.overlays && !session.modules.points)) {
      return forbiddenMaster();
    }
    const ownerId = session.accountId || 'master';
    const { data, error } = await supabaseAdmin
      .from('grimoire_overlay_widgets')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widgets: data || [] });
  }

  if (!singleId) {
    return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
  }

  const { data: widget } = await supabaseAdmin
    .from('grimoire_overlay_widgets')
    .select('*')
    .eq('id', singleId)
    .maybeSingle();

  if (!widget) {
    return NextResponse.json({ widget: null, events: [] }, { status: 404 });
  }

  const widgetOwnerId = widget.owner_id || 'master';
  const isEnabled =
    widget.is_enabled !== false &&
    (widget.theme_config as OverlayThemeConfig | null)?.is_enabled !== false;

  if (!isEnabled) {
    return NextResponse.json(
      { widget, events: [] },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Resolve maldições vencidas para que o overlay dispare também quando uma maldição cair!
  await resolveExpiredCursesForOwner(widgetOwnerId);

  const { data: events } = await supabaseAdmin
    .from('grimoire_events')
    .select('*')
    .eq('owner_id', widgetOwnerId)
    .neq('event_type', 'lens_recon')
    .or('relic_key.is.null,relic_key.neq.tcg_pack')
    .order('created_at', { ascending: false })
    .limit(20);

  return NextResponse.json(
    {
      widget,
      events: events || [],
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const ownerId = session.accountId || 'master';
    const body = await request.json().catch(() => ({}));

    // Disparar alerta de teste ao vivo no OBS
    if (body.action === 'test_alert') {
      const sampleEvents = [
        {
          event_type: 'reflected',
          relic_key: 'lycoris_mirror',
          actor_nick: 'Sato',
          target_nick: 'Lupratu',
          headline: 'REVIDE! Sato devolveu o golpe em Lupratu!',
          detail: 'Espelho de Lycoris refletiu Ceifador de Ofensiva (-2 dias)!',
          accent_color: '#38BDF8',
        },
        {
          event_type: 'cast',
          relic_key: 'reaper_streak',
          actor_nick: 'Lupratu',
          target_nick: 'Tomotario',
          headline: 'Lupratu lançou Ceifador de Ofensiva em Tomotario!',
          detail: 'A maldição está pairando por 12h — tempo para purificar ou revidar!',
          accent_color: '#E11D48',
        },
        {
          event_type: 'purified',
          relic_key: 'petal_barrier',
          actor_nick: 'Tomotario',
          target_nick: 'Lupratu',
          headline: 'Tomotario purificou o ataque de Lupratu!',
          detail: 'Barreira de Pétalas ativada com 24h de imunidade carmesim.',
          accent_color: '#10B981',
        },
      ];
      const pick = sampleEvents[Math.floor(Math.random() * sampleEvents.length)];

      const { data: ev, error } = await supabaseAdmin
        .from('grimoire_events')
        .insert({
          owner_id: ownerId,
          ...pick,
        })
        .select('*')
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, event: ev });
    }

    const title = String(body.title || 'Alertas do Grimório').trim().slice(0, 120);
    if (title.length < 2) {
      return NextResponse.json(
        { error: 'Informe um título para o overlay do Grimório.' },
        { status: 400 }
      );
    }

    const duration_seconds = Math.min(20, Math.max(3, Math.round(Number(body.duration_seconds || 7))));
    const sound_url = typeof body.sound_url === 'string' && body.sound_url.trim() ? body.sound_url.trim() : null;

    const { data, error } = await supabaseAdmin
      .from('grimoire_overlay_widgets')
      .insert({
        owner_id: ownerId,
        title,
        duration_seconds,
        sound_url,
        enable_sound: body.enable_sound !== false,
        show_curses: body.show_curses !== false,
        show_defenses: body.show_defenses !== false,
        show_buffs: body.show_buffs !== false,
        is_enabled: body.is_enabled !== false,
        theme_config: sanitizeTheme(body.theme_config),
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widget: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao criar overlay do Grimório.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const ownerId = session.accountId || 'master';
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const { data: existing } = await supabaseAdmin
      .from('grimoire_overlay_widgets')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!existing) return NextResponse.json({ error: 'Overlay não encontrado.' }, { status: 404 });
    if (existing.owner_id !== ownerId) return forbiddenMaster();

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.title === 'string' && body.title.trim().length >= 2) {
      patch.title = body.title.trim().slice(0, 120);
    }
    if (body.duration_seconds !== undefined) {
      patch.duration_seconds = Math.min(
        20,
        Math.max(3, Math.round(Number(body.duration_seconds) || 7))
      );
    }
    if (body.sound_url !== undefined) {
      patch.sound_url =
        typeof body.sound_url === 'string' && body.sound_url.trim() ? body.sound_url.trim() : null;
    }
    if (typeof body.enable_sound === 'boolean') patch.enable_sound = body.enable_sound;
    if (typeof body.show_curses === 'boolean') patch.show_curses = body.show_curses;
    if (typeof body.show_defenses === 'boolean') patch.show_defenses = body.show_defenses;
    if (typeof body.show_buffs === 'boolean') patch.show_buffs = body.show_buffs;
    if (typeof body.is_enabled === 'boolean') {
      patch.is_enabled = body.is_enabled;
      const prevTheme = (existing.theme_config || {}) as Record<string, unknown>;
      patch.theme_config = sanitizeTheme({ ...prevTheme, is_enabled: body.is_enabled });
    }
    if (body.theme_config) {
      patch.theme_config = sanitizeTheme(body.theme_config);
    }

    const { data: updated, error } = await supabaseAdmin
      .from('grimoire_overlay_widgets')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widget: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar overlay do Grimório.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays && !session.modules.points)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const id = String(new URL(request.url).searchParams.get('id') || '').trim();
  if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

  const ownerId = session.accountId || 'master';
  const { error } = await supabaseAdmin
    .from('grimoire_overlay_widgets')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deletedId: id });
}
