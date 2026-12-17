import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';
import { dispatchLivePixToOverlays } from '@/lib/livepixDispatch';
import { syncLivePixForOwner } from '@/lib/livepixSync';

export const dynamic = 'force-dynamic';

function sanitizeTheme(raw: unknown): OverlayThemeConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hex = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : fb;
  const op = Number(obj.card_opacity);
  return {
    primary_color: hex(obj.primary_color, DEFAULT_OVERLAY_THEME.primary_color),
    secondary_color: hex(obj.secondary_color, DEFAULT_OVERLAY_THEME.secondary_color),
    card_bg_color: hex(obj.card_bg_color, DEFAULT_OVERLAY_THEME.card_bg_color),
    card_opacity: Number.isFinite(op) ? Math.min(100, Math.max(0, Math.round(op))) : 88,
    text_primary: hex(obj.text_primary, DEFAULT_OVERLAY_THEME.text_primary),
    text_secondary: hex(obj.text_secondary, DEFAULT_OVERLAY_THEME.text_secondary),
  };
}

function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim().slice(0, 600);
  if (!t || t.startsWith('//')) return null;
  if (/^https?:\/\//i.test(t) || t.startsWith('/')) return t;
  return null;
}

async function resolveOwnedWheelId(rawWheelId: unknown, ownerId: string): Promise<string | null> {
  if (!supabaseAdmin || typeof rawWheelId !== 'string') return null;
  const candidate = rawWheelId.trim();
  if (!candidate) return null;
  const { data: wheel } = await supabaseAdmin
    .from('wheel_configs')
    .select('id, created_by_id')
    .eq('id', candidate)
    .maybeSingle();
  if (!wheel || String(wheel.created_by_id || 'master') !== ownerId) {
    return null;
  }
  return wheel.id;
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const isAdmin = url.searchParams.get('admin') === '1';
  const ownerIdParam = String(url.searchParams.get('ownerId') || '').trim();

  if (isAdmin) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();

    const ownerId = session.accountId || 'master';
    const { data, error } = await supabaseAdmin
      .from('pix_alert_rules')
      .select('*')
      .eq('owner_id', ownerId)
      .order('min_amount', { ascending: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rules: data || [], ownerId });
  }

  // Modo público: usado por /overlay/alertas/:ownerId como fallback de polling + auto-sync LivePix
  if (!ownerIdParam) {
    return NextResponse.json({ error: 'ownerId obrigatório.' }, { status: 400 });
  }

  await syncLivePixForOwner(ownerIdParam);

  const { data: events } = await supabaseAdmin
    .from('pix_alert_events')
    .select('*')
    .eq('owner_id', ownerIdParam)
    .order('created_at', { ascending: false })
    .limit(15);

  return NextResponse.json({ events: events || [] });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.overlays)) return forbiddenMaster();
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const ownerId = session.accountId || 'master';

  try {
    const body = await request.json();

    if (body.action === 'test') {
      const amount = Math.max(1, Number(body.amount_brl || 10));
      const senderNick = String(body.sender_nick || 'Apoiador_Teste').trim().slice(0, 60);
      const message = String(
        body.message || 'Salve na live! Testando alerta de PIX com voz TTS da Lycoris Garden!'
      )
        .trim()
        .slice(0, 300);

      await dispatchLivePixToOverlays({
        ownerId,
        senderNick,
        amountBrl: amount,
        message,
        targetRuleId: typeof body.rule_id === 'string' && body.rule_id ? body.rule_id : undefined,
        skipGoal: true,
        skipTimer: true,
        isTest: true,
      });

      return NextResponse.json({ triggered: true }, { status: 201 });
    }

    const name = String(body.name || '').trim().slice(0, 100);
    if (name.length < 2) {
      return NextResponse.json({ error: 'Informe um nome para a regra de alerta.' }, { status: 400 });
    }

    const minAmount = Math.max(0, Number(body.min_amount ?? 1));
    const maxRaw = body.max_amount !== '' && body.max_amount != null ? Number(body.max_amount) : null;
    const maxAmount = maxRaw !== null && Number.isFinite(maxRaw) && maxRaw >= minAmount ? maxRaw : null;
    const ownedTriggerWheelId = await resolveOwnedWheelId(body.trigger_wheel_id, ownerId);

    const { data, error } = await supabaseAdmin
      .from('pix_alert_rules')
      .insert({
        owner_id: ownerId,
        name,
        min_amount: Math.round(minAmount * 100) / 100,
        max_amount: maxAmount !== null ? Math.round(maxAmount * 100) / 100 : null,
        sound_url: sanitizeUrl(body.sound_url),
        media_url: sanitizeUrl(body.media_url),
        duration_seconds: Math.min(20, Math.max(2, Math.round(Number(body.duration_seconds || 6)))),
        enable_tts: body.enable_tts !== false,
        tts_min_amount: Math.max(0, Number(body.tts_min_amount ?? 5)),
        tts_voice: typeof body.tts_voice === 'string' && body.tts_voice.trim() ? body.tts_voice.trim().slice(0, 120) : null,
        tts_rate: Math.min(2, Math.max(0.5, Number(body.tts_rate || 1))),
        trigger_wheel_id: ownedTriggerWheelId,
        theme_config: sanitizeTheme(body.theme_config),
        is_active: body.is_active !== false,
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rule: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao salvar regra de alerta.' }, { status: 500 });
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
    const ownerId = session.accountId || 'master';

    if (body.action === 'toggle_all' && typeof body.is_active === 'boolean') {
      const { error } = await supabaseAdmin
        .from('pix_alert_rules')
        .update({ is_active: body.is_active })
        .eq('owner_id', ownerId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, is_active: body.is_active });
    }

    const id = String(body.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const { data: existing } = await supabaseAdmin
      .from('pix_alert_rules')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!existing) return NextResponse.json({ error: 'Regra não encontrada.' }, { status: 404 });
    if (existing.owner_id !== ownerId) return forbiddenMaster();

    const patch: Record<string, unknown> = {};
    if (typeof body.name === 'string' && body.name.trim().length >= 2) {
      patch.name = body.name.trim().slice(0, 100);
    }
    if (body.min_amount !== undefined) {
      patch.min_amount = Math.max(0, Math.round(Number(body.min_amount) * 100) / 100);
    }
    if (body.max_amount !== undefined) {
      const m = body.max_amount !== '' && body.max_amount != null ? Number(body.max_amount) : null;
      patch.max_amount = m !== null && Number.isFinite(m) ? Math.round(m * 100) / 100 : null;
    }
    if (body.sound_url !== undefined) patch.sound_url = sanitizeUrl(body.sound_url);
    if (body.media_url !== undefined) patch.media_url = sanitizeUrl(body.media_url);
    if (body.duration_seconds !== undefined) {
      patch.duration_seconds = Math.min(20, Math.max(2, Math.round(Number(body.duration_seconds) || 6)));
    }
    if (typeof body.enable_tts === 'boolean') patch.enable_tts = body.enable_tts;
    if (body.tts_min_amount !== undefined) {
      patch.tts_min_amount = Math.max(0, Number(body.tts_min_amount) || 0);
    }
    if (body.tts_voice !== undefined) {
      patch.tts_voice = typeof body.tts_voice === 'string' && body.tts_voice.trim() ? body.tts_voice.trim().slice(0, 120) : null;
    }
    if (body.tts_rate !== undefined) {
      patch.tts_rate = Math.min(2, Math.max(0.5, Number(body.tts_rate) || 1));
    }
    if (body.trigger_wheel_id !== undefined) {
      patch.trigger_wheel_id = await resolveOwnedWheelId(body.trigger_wheel_id, ownerId);
    }
    if (body.theme_config) patch.theme_config = sanitizeTheme(body.theme_config);
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;

    const { data: updated, error } = await supabaseAdmin
      .from('pix_alert_rules')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rule: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar regra.' }, { status: 500 });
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
    .from('pix_alert_rules')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deletedId: id });
}
