import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';
import { dispatchLivePixToOverlays } from '@/lib/livepixDispatch';
import { recalculateActiveGoalsForOwner, syncLivePixForOwner } from '@/lib/livepixSync';

export const dynamic = 'force-dynamic';

function sanitizeTheme(raw: unknown): OverlayThemeConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hex = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : fb;
  const op = Number(obj.card_opacity);
  const rawSound = typeof obj.completion_sound_url === 'string' ? obj.completion_sound_url.trim().slice(0, 600) : '';
  const completion_sound_url =
    rawSound && !rawSound.startsWith('//') && (/^https?:\/\//i.test(rawSound) || rawSound.startsWith('/'))
      ? rawSound
      : undefined;
  const rawSimId = typeof obj.last_sim_id === 'string' ? obj.last_sim_id.trim().slice(0, 64) : '';
  const rawSimDonor =
    typeof obj.last_sim_donor === 'string' ? obj.last_sim_donor.trim().slice(0, 60) : '';
  const rawSimAmount = Number(obj.last_sim_amount);
  const periodicInterval = Number(obj.periodic_interval_seconds);
  const periodicDuration = Number(obj.periodic_duration_seconds);
  return {
    primary_color: hex(obj.primary_color, DEFAULT_OVERLAY_THEME.primary_color),
    secondary_color: hex(obj.secondary_color, DEFAULT_OVERLAY_THEME.secondary_color),
    card_bg_color: hex(obj.card_bg_color, DEFAULT_OVERLAY_THEME.card_bg_color),
    card_opacity: Number.isFinite(op) ? Math.min(100, Math.max(0, Math.round(op))) : 88,
    text_primary: hex(obj.text_primary, DEFAULT_OVERLAY_THEME.text_primary),
    text_secondary: hex(obj.text_secondary, DEFAULT_OVERLAY_THEME.text_secondary),
    ...(completion_sound_url ? { completion_sound_url } : {}),
    ...(obj.is_enabled === false ? { is_enabled: false } : { is_enabled: true }),
    ...(obj.show_donor_name === false ? { show_donor_name: false } : { show_donor_name: true }),
    ...(rawSimId ? { last_sim_id: rawSimId } : {}),
    ...(rawSimDonor ? { last_sim_donor: rawSimDonor } : {}),
    ...(Number.isFinite(rawSimAmount) && rawSimAmount > 0 ? { last_sim_amount: rawSimAmount } : {}),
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
    if (!session || (!session.isMaster && !session.modules.overlays)) {
      return forbiddenMaster();
    }
    const ownerId = session.accountId || 'master';
    const skipSync = url.searchParams.get('nosync') === '1';
    if (!skipSync) {
      await syncLivePixForOwner(ownerId);
      await recalculateActiveGoalsForOwner(ownerId);
    }

    const { data, error } = await supabaseAdmin
      .from('pix_goals')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ goals: data || [] });
  }

  if (!singleId) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
  const { data: goal } = await supabaseAdmin
    .from('pix_goals')
    .select('*')
    .eq('id', singleId)
    .maybeSingle();

  if (!goal) return NextResponse.json({ goal: null }, { status: 404 });

  // Auto-sync LivePix (throttle 6s). O recálculo de metas já ocorre dentro de syncLivePixForOwner quando imported > 0.
  let finalGoal = goal;
  if (goal.auto_sync_livepix && goal.status === 'active') {
    const syncRes = await syncLivePixForOwner(goal.owner_id || 'master');
    if (syncRes.imported > 0) {
      const { data: refreshed } = await supabaseAdmin
        .from('pix_goals')
        .select('*')
        .eq('id', singleId)
        .maybeSingle();
      if (refreshed) finalGoal = refreshed;
    }
  }

  // Busca o último PIX recebido dentro da janela desta meta (para animação "+R$ X (Nick)")
  let latestPix: { id: string; sender_nick: string; amount_brl: number; created_at: string } | null =
    null;
  if (finalGoal.auto_sync_livepix) {
    const { data: lastMsg } = await supabaseAdmin
      .from('pix_messages')
      .select('id, sender_nick, amount_brl, created_at')
      .eq('owner_id', finalGoal.owner_id || 'master')
      .neq('source', 'test')
      .gt('amount_brl', 0)
      .gte('created_at', finalGoal.started_at || finalGoal.created_at)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastMsg) {
      latestPix = {
        id: lastMsg.id,
        sender_nick: String(lastMsg.sender_nick || '').trim(),
        amount_brl: Number(lastMsg.amount_brl || 0),
        created_at: lastMsg.created_at,
      };
    }
  }

  return NextResponse.json({ goal: finalGoal, latestPix });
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
    const target = Math.max(1, Number(body.target_amount || 100));
    if (title.length < 2) {
      return NextResponse.json({ error: 'Informe um título para a meta.' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('pix_goals')
      .insert({
        owner_id: session.accountId || 'master',
        title,
        target_amount: Math.round(target * 100) / 100,
        current_amount: 0,
        manual_offset: Math.round(Number(body.manual_offset || 0) * 100) / 100,
        auto_sync_livepix: body.auto_sync_livepix !== false,
        started_at: new Date().toISOString(),
        status: 'active',
        theme_config: sanitizeTheme(body.theme_config),
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ goal: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao criar meta.' }, { status: 500 });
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
      .from('pix_goals')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    const ownerId = session.accountId || 'master';
    if (!existing) return NextResponse.json({ error: 'Meta não encontrada.' }, { status: 404 });
    if (existing.owner_id !== ownerId) return forbiddenMaster();

    if (body.action === 'simulate_pix') {
      const rawAmt = Number(body.amount_brl);
      const amount =
        Number.isFinite(rawAmt) && rawAmt > 0
          ? Math.round(Math.min(1000000, rawAmt) * 100) / 100
          : 15;
      const senderNick = String(body.sender_nick || 'Apoiador_Teste').trim().slice(0, 60) || 'Apoiador_Teste';
      const nextManualOffset = Math.round((Number(existing.manual_offset || 0) + amount) * 100) / 100;
      const prevTheme = (existing.theme_config || {}) as Record<string, unknown>;
      const nextTheme = sanitizeTheme({
        ...prevTheme,
        last_sim_id: crypto.randomUUID(),
        last_sim_donor: senderNick,
        last_sim_amount: amount,
      });

      const { data: refreshed, error: simErr } = await supabaseAdmin
        .from('pix_goals')
        .update({
          manual_offset: nextManualOffset,
          theme_config: nextTheme,
        })
        .eq('id', id)
        .eq('owner_id', ownerId)
        .select('*')
        .single();

      if (simErr) return NextResponse.json({ error: simErr.message }, { status: 500 });
      return NextResponse.json({ goal: refreshed });
    }

    const patch: Record<string, unknown> = {};
    if (body.action === 'adjust') {
      const delta = Number(body.delta || 0);
      patch.manual_offset = Math.round((Number(existing.manual_offset || 0) + delta) * 100) / 100;
    } else if (body.action === 'reset') {
      patch.current_amount = 0;
      patch.manual_offset = 0;
      patch.started_at = new Date().toISOString();
      patch.status = 'active';
    } else {
      if (typeof body.title === 'string' && body.title.trim().length >= 2) {
        patch.title = body.title.trim().slice(0, 120);
      }
      if (body.target_amount !== undefined) {
        const t = Number(body.target_amount);
        if (Number.isFinite(t) && t >= 1) patch.target_amount = Math.round(t * 100) / 100;
      }
      if (typeof body.auto_sync_livepix === 'boolean') {
        patch.auto_sync_livepix = body.auto_sync_livepix;
      }
      if (['active', 'paused', 'completed'].includes(body.status)) {
        patch.status = body.status;
      }
      if (body.theme_config) {
        patch.theme_config = sanitizeTheme(body.theme_config);
      }
      if (typeof body.is_enabled === 'boolean') {
        const baseTheme = (patch.theme_config || existing.theme_config || {}) as Record<string, unknown>;
        patch.theme_config = sanitizeTheme({ ...baseTheme, is_enabled: body.is_enabled });
        patch.status = body.is_enabled ? 'active' : 'paused';
      }
    }

    const { data: updated, error } = await supabaseAdmin
      .from('pix_goals')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ goal: updated });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar meta.' }, { status: 500 });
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
    .from('pix_goals')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deletedId: id });
}
