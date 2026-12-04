import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';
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

function getPeriodStartIso(period: string): string | null {
  const now = new Date();
  if (period === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start.toISOString();
  }
  if (period === '7d') {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (period === '30d') {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  return null;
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
    if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();
    const ownerId = session.accountId || 'master';
    const { data, error } = await supabaseAdmin
      .from('supporter_widgets')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widgets: data || [] });
  }

  if (!singleId) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
  const { data: widget } = await supabaseAdmin
    .from('supporter_widgets')
    .select('*')
    .eq('id', singleId)
    .maybeSingle();

  if (!widget) return NextResponse.json({ widget: null }, { status: 404 });

  // Auto-sync LivePix (throttle 6s) para atualizar Último / Top Apoiador e Letreiro sozinho
  await syncLivePixForOwner(widget.owner_id || 'master');

  // Consome diretamente a tabela existente pix_messages filtrada ESTRITAMENTE pelo dono do widget
  const widgetOwnerId = widget.owner_id || 'master';
  let msgQuery = supabaseAdmin
    .from('pix_messages')
    .select('id, sender_nick, message, amount_brl, created_at')
    .eq('owner_id', widgetOwnerId)
    .order('created_at', { ascending: false })
    .limit(200);

  const startIso = getPeriodStartIso(widget.period || '30d');
  if (startIso) {
    msgQuery = msgQuery.gte('created_at', startIso);
  }

  const { data: rows } = await msgQuery;
  const msgs = rows || [];
  const limit = Math.min(20, Math.max(1, Number(widget.limit_items || 5)));

  const lastPix = msgs[0] || null;
  const recentTicker = msgs.slice(0, limit);

  // Ranking Top Apoiadores (soma valores por nick case-insensitive)
  const bySupporter = new Map<string, { nick: string; total: number; count: number }>();
  for (const m of msgs) {
    const nick = String(m.sender_nick || 'Anônimo').trim();
    const key = nick.toLowerCase();
    const amt = Number(m.amount_brl || 0);
    const curr = bySupporter.get(key) || { nick, total: 0, count: 0 };
    curr.total = Math.round((curr.total + amt) * 100) / 100;
    curr.count += 1;
    bySupporter.set(key, curr);
  }
  const topSupporters = Array.from(bySupporter.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);

  return NextResponse.json({
    widget,
    lastPix,
    topSupporters,
    recentTicker,
  });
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
      return NextResponse.json({ error: 'Informe um título para o widget.' }, { status: 400 });
    }
    const mode = ['last_pix', 'top_supporters', 'ticker'].includes(body.mode)
      ? body.mode
      : 'top_supporters';
    const period = ['today', '7d', '30d', 'all'].includes(body.period) ? body.period : '30d';

    const { data, error } = await supabaseAdmin
      .from('supporter_widgets')
      .insert({
        owner_id: session.accountId || 'master',
        title,
        mode,
        period,
        limit_items: Math.min(20, Math.max(1, Math.round(Number(body.limit_items || 5)))),
        ticker_speed: Math.min(120, Math.max(8, Math.round(Number(body.ticker_speed || 30)))),
        theme_config: sanitizeTheme(body.theme_config),
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widget: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao criar widget.' }, { status: 500 });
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
      .from('supporter_widgets')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    const ownerId = session.accountId || 'master';
    if (!existing) return NextResponse.json({ error: 'Widget não encontrado.' }, { status: 404 });
    if (existing.owner_id !== ownerId) return forbiddenMaster();

    const patch: Record<string, unknown> = {};
    if (typeof body.title === 'string' && body.title.trim().length >= 2) {
      patch.title = body.title.trim().slice(0, 120);
    }
    if (['last_pix', 'top_supporters', 'ticker'].includes(body.mode)) patch.mode = body.mode;
    if (['today', '7d', '30d', 'all'].includes(body.period)) patch.period = body.period;
    if (body.limit_items !== undefined) {
      patch.limit_items = Math.min(20, Math.max(1, Math.round(Number(body.limit_items) || 5)));
    }
    if (body.ticker_speed !== undefined) {
      patch.ticker_speed = Math.min(120, Math.max(8, Math.round(Number(body.ticker_speed) || 30)));
    }
    if (body.theme_config) patch.theme_config = sanitizeTheme(body.theme_config);
    if (typeof body.is_enabled === 'boolean') {
      const baseTheme = (patch.theme_config || existing.theme_config || {}) as Record<string, unknown>;
      patch.theme_config = sanitizeTheme({ ...baseTheme, is_enabled: body.is_enabled });
    }

    const { data: updated, error } = await supabaseAdmin
      .from('supporter_widgets')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widget: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar widget.' }, { status: 500 });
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
    .from('supporter_widgets')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deletedId: id });
}
