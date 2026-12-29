import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { sanitizeHexColor, sanitizeSlices } from '@/lib/wheelMath';
import { syncLivePixForOwner, invalidateLivePixCredentialsCache } from '@/lib/livepixSync';

export const dynamic = 'force-dynamic';

function serializeAdminWheel(
  row: Record<string, unknown>,
  spins: unknown[] = [],
  superWins: unknown[] = []
) {
  return {
    id: row.id,
    title: row.title,
    accent_color: row.accent_color || '#E11D48',
    slices: Array.isArray(row.slices) ? row.slices : [],
    webhook_token: row.webhook_token,
    livepix_enabled: Boolean(row.livepix_enabled),
    livepix_min_amount: Number(row.livepix_min_amount ?? 5),
    livepix_multi_spin: Boolean(row.livepix_multi_spin),
    livepix_client_id: row.livepix_client_id || '',
    livepix_has_secret: Boolean(
      typeof row.livepix_client_secret === 'string' && row.livepix_client_secret.trim().length > 0
    ),
    created_by: row.created_by,
    created_by_id: row.created_by_id,
    created_at: row.created_at,
    spins,
    super_wins: superWins,
  };
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const isAdminQuery = url.searchParams.get('admin') === '1';
  const singleId = String(url.searchParams.get('id') || '').trim();

  if (isAdminQuery) {
    const session = await resolveAdminSession(request);
    if (!session || (!session.isMaster && !session.modules.wheels)) {
      return forbiddenMaster();
    }

    const ownerId = session.accountId || 'master';
    const { data: wheels, error } = await supabaseAdmin
      .from('wheel_configs')
      .select('*')
      .eq('created_by_id', ownerId)
      .order('created_at', { ascending: false });
    if (error) {
      return NextResponse.json(
        { error: 'Erro ao carregar roletas.', details: error.message },
        { status: 500 }
      );
    }

    const ids = (wheels || []).map((w) => w.id);
    const spinsByWheel: Record<string, unknown[]> = {};
    const superWinsByWheel: Record<string, unknown[]> = {};
    if (ids.length > 0) {
      const [{ data: recentSpins }, { data: tierSpins }] = await Promise.all([
        supabaseAdmin
          .from('wheel_spins')
          .select('*')
          .in('wheel_id', ids)
          .order('created_at', { ascending: false })
          .limit(300),
        supabaseAdmin
          .from('wheel_spins')
          .select('*')
          .in('wheel_id', ids)
          .in('prize_tier', ['bronze', 'gold', 'diamond', 'legendary'])
          .order('created_at', { ascending: false })
          .limit(250),
      ]);

      for (const s of recentSpins || []) {
        if (!spinsByWheel[s.wheel_id]) spinsByWheel[s.wheel_id] = [];
        if (spinsByWheel[s.wheel_id].length < 100) {
          spinsByWheel[s.wheel_id].push(s);
        }
      }

      for (const s of tierSpins || []) {
        if (!superWinsByWheel[s.wheel_id]) superWinsByWheel[s.wheel_id] = [];
        if (superWinsByWheel[s.wheel_id].length < 100) {
          superWinsByWheel[s.wheel_id].push(s);
        }
      }
    }

    return NextResponse.json({
      wheels: (wheels || []).map((w) =>
        serializeAdminWheel(w, spinsByWheel[w.id] || [], superWinsByWheel[w.id] || [])
      ),
    });
  }

  // Modo público (usado pelo overlay /overlay/roleta/:id — NUNCA expõe segredos ou webhook_token)
  if (!singleId) {
    return NextResponse.json({ error: 'ID da roleta é obrigatório.' }, { status: 400 });
  }

  const { data: wheel, error } = await supabaseAdmin
    .from('wheel_configs')
    .select(
      'id, title, accent_color, slices, livepix_enabled, livepix_min_amount, created_by_id, created_at'
    )
    .eq('id', singleId)
    .maybeSingle();

  if (error || !wheel) {
    return NextResponse.json({ wheel: null }, { status: 404 });
  }

  // Se LivePix estiver ativo nesta roleta, sincroniza novos PIX automaticamente (throttle 6s)
  if (wheel.livepix_enabled) {
    await syncLivePixForOwner(String(wheel.created_by_id || 'master'));
  }

  const { data: recentSpins } = await supabaseAdmin
    .from('wheel_spins')
    .select(
      'id, wheel_id, slice_index, slice_label, slice_color, trigger_source, donor_name, amount_brl, external_event_id, prize_tier, status, created_at'
    )
    .eq('wheel_id', singleId)
    .order('created_at', { ascending: false })
    .limit(200);

  return NextResponse.json({
    wheel: {
      id: wheel.id,
      title: wheel.title,
      accent_color: wheel.accent_color || '#E11D48',
      slices: Array.isArray(wheel.slices) ? wheel.slices : [],
      livepix_enabled: Boolean(wheel.livepix_enabled),
      livepix_min_amount: Number(wheel.livepix_min_amount ?? 5),
      created_at: wheel.created_at,
    },
    spins: recentSpins || [],
  });
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.wheels)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const title = String(body.title || '').trim().slice(0, 120);
    const slices = sanitizeSlices(body.slices);

    if (title.length < 2) {
      return NextResponse.json(
        { error: 'O título da roleta deve ter pelo menos 2 caracteres.' },
        { status: 400 }
      );
    }
    if (slices.length < 2) {
      return NextResponse.json(
        { error: 'Adicione pelo menos 2 campos/fatias na roleta.' },
        { status: 400 }
      );
    }

    const minAmountRaw = Number(body.livepix_min_amount);
    const livepix_min_amount =
      Number.isFinite(minAmountRaw) && minAmountRaw >= 0
        ? Math.round(minAmountRaw * 100) / 100
        : 5;

    const clientId = String(body.livepix_client_id || '').trim().slice(0, 160) || null;
    const clientSecret = String(body.livepix_client_secret || '').trim().slice(0, 240) || null;

    const webhook_token = randomBytes(18).toString('hex');

    const { data, error } = await supabaseAdmin
      .from('wheel_configs')
      .insert({
        title,
        accent_color: sanitizeHexColor(body.accent_color, '#E11D48'),
        slices,
        webhook_token,
        livepix_enabled: Boolean(body.livepix_enabled),
        livepix_min_amount,
        livepix_multi_spin: Boolean(body.livepix_multi_spin),
        livepix_client_id: clientId,
        livepix_client_secret: clientSecret,
        created_by: session.label || 'Administrador Principal',
        created_by_id: session.accountId || 'master',
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Erro ao criar Wheel of Fortune.', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ wheel: serializeAdminWheel(data, []) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar criação da roleta.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.wheels)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID da roleta é obrigatório.' }, { status: 400 });
    }

    const { data: existing } = await supabaseAdmin
      .from('wheel_configs')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Roleta não encontrada.' }, { status: 404 });
    }

    const ownerId = session.accountId || 'master';
    if ((existing.created_by_id || 'master') !== ownerId) {
      return NextResponse.json(
        { error: 'Apenas o criador desta roleta pode alterá-la.' },
        { status: 403 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.title === 'string') {
      const clean = body.title.trim().slice(0, 120);
      if (clean.length < 2) {
        return NextResponse.json(
          { error: 'O título deve ter pelo menos 2 caracteres.' },
          { status: 400 }
        );
      }
      patch.title = clean;
    }
    if (body.accent_color !== undefined) {
      patch.accent_color = sanitizeHexColor(body.accent_color, '#E11D48');
    }
    if (Array.isArray(body.slices)) {
      const slices = sanitizeSlices(body.slices);
      if (slices.length < 2) {
        return NextResponse.json(
          { error: 'A roleta precisa ter pelo menos 2 campos/fatias.' },
          { status: 400 }
        );
      }
      patch.slices = slices;
    }
    if (typeof body.livepix_enabled === 'boolean') {
      patch.livepix_enabled = body.livepix_enabled;
    }
    if (body.livepix_min_amount !== undefined) {
      const val = Number(body.livepix_min_amount);
      if (Number.isFinite(val) && val >= 0) {
        patch.livepix_min_amount = Math.round(val * 100) / 100;
      }
    }
    if (typeof body.livepix_multi_spin === 'boolean') {
      patch.livepix_multi_spin = body.livepix_multi_spin;
    }
    if (body.livepix_client_id !== undefined) {
      patch.livepix_client_id = String(body.livepix_client_id || '').trim().slice(0, 160) || null;
    }
    // Só sobrescreve o client_secret se o usuário enviou um novo valor ou pediu para limpar
    if (body.clear_livepix_secret === true) {
      patch.livepix_client_secret = null;
    } else if (typeof body.livepix_client_secret === 'string' && body.livepix_client_secret.trim().length > 0) {
      patch.livepix_client_secret = body.livepix_client_secret.trim().slice(0, 240);
    }
    if (body.regenerate_webhook_token === true) {
      patch.webhook_token = randomBytes(18).toString('hex');
    }

    const { data: updated, error } = await supabaseAdmin
      .from('wheel_configs')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Erro ao atualizar roleta.', details: error.message },
        { status: 500 }
      );
    }

    if (
      patch.livepix_client_id !== undefined ||
      patch.livepix_client_secret !== undefined
    ) {
      invalidateLivePixCredentialsCache(ownerId);
    }

    return NextResponse.json({ wheel: serializeAdminWheel(updated) });
  } catch {
    return NextResponse.json({ error: 'Erro ao atualizar roleta.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.wheels)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'ID da roleta é obrigatório.' }, { status: 400 });
  }

  const { data: existing } = await supabaseAdmin
    .from('wheel_configs')
    .select('id, created_by_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Roleta não encontrada.' }, { status: 404 });
  }

  const ownerId = session.accountId || 'master';
  if ((existing.created_by_id || 'master') !== ownerId) {
    return NextResponse.json(
      { error: 'Apenas o criador desta roleta pode removê-la.' },
      { status: 403 }
    );
  }

  const { error } = await supabaseAdmin.from('wheel_configs').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: 'Erro ao excluir roleta.' }, { status: 500 });
  }

  return NextResponse.json({ deletedId: id });
}
