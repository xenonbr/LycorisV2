import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';
import { syncLivePixForOwner } from '@/lib/livepixSync';
import { getOrCreatePointsConfig } from '@/lib/points';
import { broadcastPointsUpdate } from '@/lib/pointsBroadcast';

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
  const isAdmin = url.searchParams.get('admin') === '1';
  const singleId = String(url.searchParams.get('id') || '').trim();

  if (isAdmin) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.overlays && !session.modules.points)) {
      return forbiddenMaster();
    }
    const ownerId = session.accountId || 'master';
    const { data, error } = await supabaseAdmin
      .from('points_rank_widgets')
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
    .from('points_rank_widgets')
    .select('*')
    .eq('id', singleId)
    .maybeSingle();

  if (!widget) {
    return NextResponse.json({ widget: null }, { status: 404 });
  }

  const widgetOwnerId = widget.owner_id || 'master';
  const isEnabled =
    widget.is_enabled !== false &&
    (widget.theme_config as OverlayThemeConfig | null)?.is_enabled !== false;

  // Se o overlay estiver desativado, não precisa sincronizar nem buscar ranking
  if (!isEnabled) {
    return NextResponse.json({
      widget,
      pointsConfig: null,
      ranking: [],
    });
  }

  // Auto-sync LivePix (throttle 6s) para sempre creditar novos PIX em pontos sem atualização manual
  await syncLivePixForOwner(widgetOwnerId);

  const sortCol = widget.sort_by === 'total_earned' ? 'total_earned' : 'balance';
  const limit = Math.min(20, Math.max(1, Number(widget.limit_items || 5)));

  const [pointsConfig, { data: supporters }, { data: cloakedRows }] = await Promise.all([
    getOrCreatePointsConfig(widgetOwnerId),
    supabaseAdmin
      .from('supporter_points')
      .select('id, display_nick, balance, total_earned, pix_count')
      .eq('owner_id', widgetOwnerId)
      .gt(sortCol, 0)
      .order(sortCol, { ascending: false })
      .order('total_earned', { ascending: false })
      .limit(limit + 30),
    supabaseAdmin
      .from('supporter_grimoire_state')
      .select('supporter_id, cloak_until')
      .eq('owner_id', widgetOwnerId)
      .gt('cloak_until', new Date().toISOString())
      .order('cloak_until', { ascending: true }),
  ]);

  const cloakedUntilMap = new Map<string, string>();
  for (const r of cloakedRows || []) {
    if (r.supporter_id && r.cloak_until) {
      cloakedUntilMap.set(String(r.supporter_id), String(r.cloak_until));
    }
  }

  const cloakedRanking = Array.from(cloakedUntilMap.entries()).map(([sid], idx) => ({
    id: `cloaked-${idx + 1}`,
    display_nick: '???',
    balance: 0,
    total_earned: 0,
    pix_count: 0,
    balance_hidden: true,
    cloak_slot: idx + 1,
    _sid: sid,
  })).map(({ _sid, ...rest }) => rest);

  const visibleRanking = (supporters || [])
    .filter((s) => !cloakedUntilMap.has(String(s.id)))
    .slice(0, limit)
    .map((s) => ({
      ...s,
      balance: Number(s.balance || 0),
      total_earned: Number(s.total_earned || 0),
      pix_count: Number(s.pix_count || 0),
      balance_hidden: false,
    }));

  return NextResponse.json({
    widget,
    pointsConfig: {
      currency_name: pointsConfig.currency_name,
      currency_symbol: pointsConfig.currency_symbol,
      currency_icon_url: pointsConfig.currency_icon_url || null,
    },
    ranking: visibleRanking,
    cloakedRanking,
  });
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
    const body = await request.json();
    const title = String(body.title || '').trim().slice(0, 120);
    if (title.length < 2) {
      return NextResponse.json({ error: 'Informe um título para o rank de pontos.' }, { status: 400 });
    }
    const sort_by = body.sort_by === 'total_earned' ? 'total_earned' : 'balance';
    const limit_items = Math.min(15, Math.max(1, Math.round(Number(body.limit_items || 5))));
    const is_enabled = body.is_enabled !== false;

    const { data, error } = await supabaseAdmin
      .from('points_rank_widgets')
      .insert({
        owner_id: session.accountId || 'master',
        title,
        sort_by,
        limit_items,
        is_enabled,
        theme_config: sanitizeTheme(body.theme_config),
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widget: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao criar overlay de rank de pontos.' }, { status: 500 });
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
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const ownerId = session.accountId || 'master';
    const { data: existing } = await supabaseAdmin
      .from('points_rank_widgets')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!existing) return NextResponse.json({ error: 'Overlay não encontrado.' }, { status: 404 });
    if (existing.owner_id !== ownerId) return forbiddenMaster();

    const patch: Record<string, unknown> = {};
    if (typeof body.title === 'string' && body.title.trim().length >= 2) {
      patch.title = body.title.trim().slice(0, 120);
    }
    if (body.sort_by === 'balance' || body.sort_by === 'total_earned') {
      patch.sort_by = body.sort_by;
    }
    if (body.limit_items !== undefined) {
      patch.limit_items = Math.min(15, Math.max(1, Math.round(Number(body.limit_items) || 5)));
    }
    if (typeof body.is_enabled === 'boolean') {
      patch.is_enabled = body.is_enabled;
      const prevTheme = (existing.theme_config || {}) as Record<string, unknown>;
      patch.theme_config = sanitizeTheme({ ...prevTheme, is_enabled: body.is_enabled });
    }
    if (body.theme_config) {
      patch.theme_config = sanitizeTheme(body.theme_config);
    }

    const { data: updated, error } = await supabaseAdmin
      .from('points_rank_widgets')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    void broadcastPointsUpdate(ownerId);
    return NextResponse.json({ widget: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar overlay de rank de pontos.' }, { status: 500 });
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
    .from('points_rank_widgets')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deletedId: id });
}
