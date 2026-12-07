import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { getSlicePrizeTier, pickWeightedSliceIndex } from '@/lib/wheelMath';
import { WheelSlice } from '@/lib/types';

export const dynamic = 'force-dynamic';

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
    const wheel_id = String(body.wheel_id || '').trim();
    const action = String(body.action || 'spin').trim();

    if (!wheel_id) {
      return NextResponse.json({ error: 'ID da roleta é obrigatório.' }, { status: 400 });
    }

    const { data: wheel } = await supabaseAdmin
      .from('wheel_configs')
      .select('*')
      .eq('id', wheel_id)
      .maybeSingle();

    if (!wheel) {
      return NextResponse.json({ error: 'Roleta não encontrada.' }, { status: 404 });
    }

    const ownerId = session.accountId || 'master';
    if ((wheel.created_by_id || 'master') !== ownerId) {
      return NextResponse.json(
        { error: 'Apenas o criador desta roleta pode girá-la.' },
        { status: 403 }
      );
    }

    if (action === 'clear_history') {
      await supabaseAdmin.from('wheel_spins').delete().eq('wheel_id', wheel_id);
      return NextResponse.json({ cleared: true });
    }

    if (action === 'clear_super_wins') {
      await supabaseAdmin
        .from('wheel_spins')
        .delete()
        .eq('wheel_id', wheel_id)
        .in('prize_tier', ['bronze', 'gold', 'diamond']);
      return NextResponse.json({ clearedSuperWins: true });
    }

    const slices: WheelSlice[] = Array.isArray(wheel.slices) ? wheel.slices : [];
    if (slices.length < 2) {
      return NextResponse.json(
        { error: 'A roleta precisa ter pelo menos 2 campos configurados.' },
        { status: 400 }
      );
    }

    const sliceIndex = pickWeightedSliceIndex(slices);
    const chosen = slices[sliceIndex];
    const isTestLivePix = action === 'test_livepix';

    const donorName = isTestLivePix
      ? String(body.donor_name || 'Apoiador Teste').trim().slice(0, 60)
      : null;
    const amountRaw = isTestLivePix ? Number(body.amount_brl ?? wheel.livepix_min_amount ?? 5) : null;
    const amountBrl =
      amountRaw !== null && Number.isFinite(amountRaw) && amountRaw > 0
        ? Math.round(amountRaw * 100) / 100
        : null;

    const { data: spin, error } = await supabaseAdmin
      .from('wheel_spins')
      .insert({
        wheel_id,
        slice_index: sliceIndex,
        slice_label: chosen.label,
        slice_color: chosen.bg_color || '#E11D48',
        trigger_source: isTestLivePix ? 'test' : 'manual',
        donor_name: donorName,
        amount_brl: amountBrl,
        prize_tier: getSlicePrizeTier(chosen),
        status: 'queued',
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Erro ao disparar giro da roleta.', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ spin }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Erro ao processar giro.' }, { status: 500 });
  }
}
