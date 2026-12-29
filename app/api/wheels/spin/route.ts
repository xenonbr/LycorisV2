import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { getSlicePrizeTier, pickWeightedSliceIndex } from '@/lib/wheelMath';
import { applyWheelPointsForSpin } from '@/lib/points';
import { pruneOldWheelSpins } from '@/lib/wheelPrune';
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

    if (action === 'clear_common_history') {
      await supabaseAdmin
        .from('wheel_spins')
        .delete()
        .eq('wheel_id', wheel_id)
        .is('prize_tier', null);
      return NextResponse.json({ clearedCommon: true });
    }

    if (action === 'clear_super_wins') {
      await supabaseAdmin
        .from('wheel_spins')
        .delete()
        .eq('wheel_id', wheel_id)
        .in('prize_tier', ['bronze', 'gold', 'diamond', 'legendary']);
      return NextResponse.json({ clearedSuperWins: true });
    }

    if (action === 'update_delivery_status') {
      const rawIds: string[] = Array.isArray(body.spin_ids)
        ? body.spin_ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : [];
      const singleSpinId = String(body.spin_id || '').trim();
      const targetIds = Array.from(new Set(rawIds.length > 0 ? rawIds : singleSpinId ? [singleSpinId] : [])).slice(0, 100);
      const rawStatus = String(body.delivery_status || '').trim();
      const validStatuses = ['pending', 'preparing', 'shipped', 'delivered'] as const;
      if (targetIds.length === 0) {
        return NextResponse.json({ error: 'ID do superganho é obrigatório.' }, { status: 400 });
      }
      if (!validStatuses.includes(rawStatus as (typeof validStatuses)[number])) {
        return NextResponse.json(
          { error: 'Status de entrega inválido.' },
          { status: 400 }
        );
      }

      const { data: updatedSpins, error: updateErr } = await supabaseAdmin
        .from('wheel_spins')
        .update({
          delivery_status: rawStatus,
          delivery_updated_at: new Date().toISOString(),
        })
        .in('id', targetIds)
        .eq('wheel_id', wheel_id)
        .select('*');

      if (updateErr || !updatedSpins || updatedSpins.length === 0) {
        return NextResponse.json(
          { error: 'Não foi possível atualizar o status de entrega.', details: updateErr?.message },
          { status: updateErr ? 500 : 404 }
        );
      }

      return NextResponse.json({
        spin: updatedSpins[0],
        spins: updatedSpins,
        updatedCount: updatedSpins.length,
      });
    }

    if (action === 'archive_super_wins') {
      const rawIds: string[] = Array.isArray(body.spin_ids)
        ? body.spin_ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : [];
      const singleSpinId = String(body.spin_id || '').trim();
      const targetIds = Array.from(
        new Set(rawIds.length > 0 ? rawIds : singleSpinId ? [singleSpinId] : [])
      ).slice(0, 100);
      const archived = body.archived !== false;

      if (targetIds.length === 0) {
        return NextResponse.json({ error: 'ID do superganho é obrigatório.' }, { status: 400 });
      }

      const { data: updatedSpins, error: archErr } = await supabaseAdmin
        .from('wheel_spins')
        .update({
          admin_archived: archived,
          admin_archived_at: archived ? new Date().toISOString() : null,
        })
        .in('id', targetIds)
        .eq('wheel_id', wheel_id)
        .select('*');

      if (archErr || !updatedSpins || updatedSpins.length === 0) {
        return NextResponse.json(
          { error: 'Não foi possível atualizar o arquivamento.', details: archErr?.message },
          { status: archErr ? 500 : 404 }
        );
      }

      return NextResponse.json({
        archived,
        spins: updatedSpins,
        updatedCount: updatedSpins.length,
      });
    }

    const slices: WheelSlice[] = Array.isArray(wheel.slices) ? wheel.slices : [];
    if (slices.length < 2) {
      return NextResponse.json(
        { error: 'A roleta precisa ter pelo menos 2 campos configurados.' },
        { status: 400 }
      );
    }

    if (action === 'gift_spin') {
      const supporterId = String(body.supporter_id || '').trim();
      if (!supporterId) {
        return NextResponse.json(
          { error: 'Selecione um participante para presentear.' },
          { status: 400 }
        );
      }
      const rawCount = Number(body.spins_count ?? 1);
      const spinsCount = Number.isFinite(rawCount)
        ? Math.min(50, Math.max(1, Math.trunc(rawCount)))
        : 1;
      const giftReason = String(body.gift_reason || '').trim().slice(0, 120);

      const { data: wallet } = await supabaseAdmin
        .from('supporter_points')
        .select('id, display_nick')
        .eq('owner_id', ownerId)
        .eq('id', supporterId)
        .maybeSingle();

      if (!wallet) {
        return NextResponse.json(
          { error: 'Carteira do participante não encontrada nesta loja.' },
          { status: 404 }
        );
      }

      const baseMs = Date.now();
      const batchPrefix =
        spinsCount > 1
          ? `gift-${crypto.randomUUID()}`
          : giftReason
          ? `gift-note-${crypto.randomUUID()}`
          : null;
      const chosenMeta: Array<{ points_delta: number; label: string; tier: string | null }> = [];
      const rowsToInsert = Array.from({ length: spinsCount }, (_, seq) => {
        const sliceIndex = pickWeightedSliceIndex(slices);
        const chosen = slices[sliceIndex];
        const tier = getSlicePrizeTier(chosen);
        chosenMeta.push({
          points_delta: Number(chosen.points_delta || 0),
          label: chosen.label,
          tier,
        });
        return {
          wheel_id,
          slice_index: sliceIndex,
          slice_label: chosen.label,
          slice_color: chosen.bg_color || '#E11D48',
          trigger_source: 'admin_gift',
          donor_name: wallet.display_nick,
          amount_brl: null,
          external_event_id:
            spinsCount > 1 ? `${batchPrefix}#${seq + 1}` : batchPrefix,
          prize_tier: tier,
          status: 'queued',
          created_at: new Date(baseMs + seq).toISOString(),
        };
      });

      const { data: insertedSpins, error } = await supabaseAdmin
        .from('wheel_spins')
        .insert(rowsToInsert)
        .select('*');

      if (error || !insertedSpins || insertedSpins.length === 0) {
        return NextResponse.json(
          { error: 'Erro ao disparar giro presenteado.', details: error?.message },
          { status: 500 }
        );
      }

      let totalPointsDelta = 0;
      const labelCounts = new Map<string, number>();
      for (let i = 0; i < insertedSpins.length; i++) {
        const sp = insertedSpins[i];
        const meta = chosenMeta[i] || { points_delta: 0, label: sp.slice_label, tier: sp.prize_tier };
        labelCounts.set(meta.label, (labelCounts.get(meta.label) || 0) + 1);
        if (meta.points_delta !== 0) {
          const ptsRes = await applyWheelPointsForSpin({
            ownerId,
            donorName: wallet.display_nick,
            pointsDelta: meta.points_delta,
            spinId: sp.id,
            wheelTitle: wheel.title,
            sliceLabel: meta.label,
          });
          totalPointsDelta += Number(ptsRes.applied || 0);
        }
      }

      const summaryParts = Array.from(labelCounts.entries())
        .slice(0, 5)
        .map(([lbl, cnt]) => (cnt > 1 ? `${cnt}x ${lbl}` : lbl));
      const extraMore = labelCounts.size > 5 ? ` (+${labelCounts.size - 5} outro(s))` : '';
      const resultText = summaryParts.join(', ') + extraMore;
      const reasonPart = giftReason ? ` Motivo: ${giftReason}.` : '';
      const spinWord = spinsCount === 1 ? '1 giro' : `${spinsCount} giros`;

      await supabaseAdmin.from('supporter_admin_notifications').insert({
        owner_id: ownerId,
        supporter_id: wallet.id,
        kind: 'relic_gift',
        title: `Giro Presenteado (${wheel.title})`,
        message: `O streamer presenteou você com ${spinWord} na roleta "${wheel.title}".${reasonPart} Resultado: ${resultText}.`,
        points_delta: totalPointsDelta,
        relic_key: null,
        quantity: spinsCount,
      });

      void pruneOldWheelSpins(ownerId);

      return NextResponse.json(
        {
          spin: insertedSpins[0],
          spins: insertedSpins,
          count: insertedSpins.length,
          donor_name: wallet.display_nick,
          total_points_delta: totalPointsDelta,
        },
        { status: 201 }
      );
    }

    const isTestLivePix = action === 'test_livepix';

    const donorName = isTestLivePix
      ? String(body.donor_name || 'Apoiador Teste').trim().slice(0, 60)
      : null;
    const amountRaw = isTestLivePix ? Number(body.amount_brl ?? wheel.livepix_min_amount ?? 5) : null;
    const amountBrl =
      amountRaw !== null && Number.isFinite(amountRaw) && amountRaw > 0
        ? Math.round(amountRaw * 100) / 100
        : null;

    const minAmount = Number(wheel.livepix_min_amount ?? 0);
    let spinsToQueue = 1;
    if (isTestLivePix && wheel.livepix_multi_spin && amountBrl !== null && minAmount > 0) {
      spinsToQueue = Math.max(1, Math.min(200, Math.floor(amountBrl / minAmount)));
    }

    const baseMs = Date.now();
    const batchPrefix = isTestLivePix && spinsToQueue > 1 ? `test-${crypto.randomUUID()}` : null;
    const rowsToInsert = Array.from({ length: spinsToQueue }, (_, seq) => {
      const sliceIndex = pickWeightedSliceIndex(slices);
      const chosen = slices[sliceIndex];
      return {
        wheel_id,
        slice_index: sliceIndex,
        slice_label: chosen.label,
        slice_color: chosen.bg_color || '#E11D48',
        trigger_source: isTestLivePix ? 'test' : 'manual',
        donor_name: donorName,
        amount_brl: amountBrl,
        external_event_id: batchPrefix ? `${batchPrefix}#${seq + 1}` : null,
        prize_tier: getSlicePrizeTier(chosen),
        status: 'queued',
        created_at: new Date(baseMs + seq).toISOString(),
      };
    });

    const { data: insertedSpins, error } = await supabaseAdmin
      .from('wheel_spins')
      .insert(rowsToInsert)
      .select('*');

    if (error || !insertedSpins || insertedSpins.length === 0) {
      return NextResponse.json(
        { error: 'Erro ao disparar giro da roleta.', details: error?.message },
        { status: 500 }
      );
    }

    void pruneOldWheelSpins(ownerId);

    return NextResponse.json(
      { spin: insertedSpins[0], spins: insertedSpins, count: insertedSpins.length },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: 'Erro ao processar giro.' }, { status: 500 });
  }
}
