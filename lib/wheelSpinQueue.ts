import { supabaseAdmin } from '@/lib/supabase';
import { getSlicePrizeTier, pickWeightedSliceIndex } from '@/lib/wheelMath';
import { applyWheelPointsForSpin } from '@/lib/points';
import { pruneOldWheelSpins } from '@/lib/wheelPrune';
import { WheelSlice } from '@/lib/types';

// Limite de segurança por único PIX (evita abuso caso valor mínimo seja R$ 0,01 por engano,
// permitindo facilmente PIX grandes como R$ 262,50 / R$ 10 = 26 giros ou até 200 giros)
export const MAX_MULTI_SPINS_PER_PIX = 200;

export interface QueueWheelSpinsParams {
  wheel: {
    id: string;
    title: string;
    slices: unknown;
    livepix_min_amount?: number | null;
    livepix_multi_spin?: boolean | null;
  };
  ownerId: string;
  donorName: string | null;
  amountBrl: number | null;
  externalId: string | null;
}

export interface QueuedSpinSummary {
  id: string;
  slice_index: number;
  slice_label: string;
}

export async function queueSpinsForSingleWheel(
  params: QueueWheelSpinsParams
): Promise<{ inserted: QueuedSpinSummary[]; duplicate: boolean }> {
  if (!supabaseAdmin) return { inserted: [], duplicate: false };

  const { wheel, ownerId, donorName, amountBrl, externalId } = params;
  const slices: WheelSlice[] = Array.isArray(wheel.slices) ? wheel.slices : [];
  if (slices.length < 2) return { inserted: [], duplicate: false };

  const minAmount = Number(wheel.livepix_min_amount ?? 0);
  if (amountBrl !== null && minAmount > 0 && amountBrl < minAmount) {
    return { inserted: [], duplicate: false };
  }

  let spinsToQueue = 1;
  if (wheel.livepix_multi_spin && amountBrl !== null && minAmount > 0) {
    spinsToQueue = Math.max(
      1,
      Math.min(MAX_MULTI_SPINS_PER_PIX, Math.floor(amountBrl / minAmount))
    );
  }

  const candidateExtIds = externalId
    ? Array.from({ length: spinsToQueue }, (_, seq) =>
        spinsToQueue > 1 ? `${externalId}#${seq + 1}` : externalId
      )
    : [];

  // Filtra giros já enfileirados (deduplicação segura para webhooks repetidos/re-sync)
  const existingSet = new Set<string>();
  if (candidateExtIds.length > 0) {
    const { data: existingRows } = await supabaseAdmin
      .from('wheel_spins')
      .select('external_event_id')
      .eq('wheel_id', wheel.id)
      .in('external_event_id', candidateExtIds);

    for (const row of existingRows || []) {
      if (row.external_event_id) existingSet.add(row.external_event_id);
    }

    if (existingSet.size >= candidateExtIds.length) {
      return { inserted: [], duplicate: true };
    }
  }

  const baseMs = Date.now();
  const safeDonor = donorName || 'Apoio LivePix';
  const rowsToInsert: Array<{
    wheel_id: string;
    slice_index: number;
    slice_label: string;
    slice_color: string;
    trigger_source: 'livepix';
    donor_name: string;
    amount_brl: number | null;
    external_event_id: string | null;
    prize_tier: 'bronze' | 'gold' | 'diamond' | 'legendary' | null;
    status: 'queued';
    created_at: string;
  }> = [];
  const chosenMeta: Array<{ points_delta: number; label: string }> = [];

  for (let seq = 0; seq < spinsToQueue; seq++) {
    const extId = candidateExtIds[seq] ?? null;
    if (extId && existingSet.has(extId)) continue;

    const sliceIndex = pickWeightedSliceIndex(slices);
    const chosen = slices[sliceIndex];
    rowsToInsert.push({
      wheel_id: wheel.id,
      slice_index: sliceIndex,
      slice_label: chosen.label,
      slice_color: chosen.bg_color || '#E11D48',
      trigger_source: 'livepix',
      donor_name: safeDonor,
      amount_brl: amountBrl,
      external_event_id: extId,
      prize_tier: getSlicePrizeTier(chosen),
      status: 'queued',
      // +1ms por giro garante ordem cronológica exata #1..#N na fila do overlay
      created_at: new Date(baseMs + seq).toISOString(),
    });
    chosenMeta.push({
      points_delta: Number(chosen.points_delta || 0),
      label: chosen.label,
    });
  }

  if (rowsToInsert.length === 0) {
    return { inserted: [], duplicate: existingSet.size > 0 };
  }

  let insertedRows: Array<{ id: string; slice_index: number; slice_label: string }> = [];
  const { data: batchData, error: batchError } = await supabaseAdmin
    .from('wheel_spins')
    .insert(rowsToInsert)
    .select('id, slice_index, slice_label');

  if (!batchError && Array.isArray(batchData)) {
    insertedRows = batchData;
  } else if (batchError?.code === '23505') {
    // Fallback em caso de corrida simultânea webhook + sync: insere apenas os que faltam
    for (const row of rowsToInsert) {
      const { data: singleRow, error: singleErr } = await supabaseAdmin
        .from('wheel_spins')
        .insert(row)
        .select('id, slice_index, slice_label')
        .maybeSingle();
      if (!singleErr && singleRow) {
        insertedRows.push(singleRow);
      }
    }
  }

  // Aplica bônus/penalidade de pontos das fatias que têm points_delta configurado
  for (let i = 0; i < insertedRows.length; i++) {
    const insertedSpin = insertedRows[i];
    const sliceObj = slices[insertedSpin.slice_index];
    const pointsDelta = Number(sliceObj?.points_delta || chosenMeta[i]?.points_delta || 0);
    if (pointsDelta !== 0) {
      await applyWheelPointsForSpin({
        ownerId,
        donorName: safeDonor,
        pointsDelta,
        spinId: insertedSpin.id,
        wheelTitle: wheel.title,
        sliceLabel: insertedSpin.slice_label,
      });
    }
  }

  return {
    inserted: insertedRows,
    duplicate: insertedRows.length === 0 && existingSet.size > 0,
  };
}

export async function queueShopRedeemWheelSpins(params: {
  ownerId: string;
  wheelId: string;
  supporterNick: string;
  spinCount: number;
  redemptionId?: string | null;
}): Promise<{
  ok: boolean;
  error?: string;
  wheelTitle?: string;
  inserted: QueuedSpinSummary[];
}> {
  if (!supabaseAdmin) {
    return { ok: false, error: 'Supabase não configurado.', inserted: [] };
  }

  const cleanOwner = (params.ownerId || 'master').trim();
  const safeCount = Math.max(1, Math.min(50, Math.trunc(Number(params.spinCount || 1))));
  const safeDonor = (params.supporterNick || 'Resgate Loja').trim().slice(0, 60) || 'Resgate Loja';

  const { data: wheel } = await supabaseAdmin
    .from('wheel_configs')
    .select('id, title, slices, created_by_id')
    .eq('id', params.wheelId)
    .maybeSingle();

  if (!wheel || (wheel.created_by_id || 'master') !== cleanOwner) {
    return { ok: false, error: 'Roleta vinculada não encontrada nesta conta.', inserted: [] };
  }

  const slices: WheelSlice[] = Array.isArray(wheel.slices) ? wheel.slices : [];
  if (slices.length < 2) {
    return {
      ok: false,
      error: 'A roleta vinculada precisa ter pelo menos 2 fatias configuradas.',
      inserted: [],
    };
  }

  const baseMs = Date.now();
  const batchKey = params.redemptionId
    ? `shop-redeem-${params.redemptionId}`
    : `shop-redeem-${crypto.randomUUID()}`;

  const rowsToInsert = Array.from({ length: safeCount }, (_, seq) => {
    const sliceIndex = pickWeightedSliceIndex(slices);
    const chosen = slices[sliceIndex];
    return {
      wheel_id: wheel.id,
      slice_index: sliceIndex,
      slice_label: chosen.label,
      slice_color: chosen.bg_color || '#E11D48',
      trigger_source: 'shop_redeem' as const,
      donor_name: safeDonor,
      amount_brl: null,
      external_event_id: safeCount > 1 ? `${batchKey}#${seq + 1}` : batchKey,
      prize_tier: getSlicePrizeTier(chosen),
      status: 'queued' as const,
      created_at: new Date(baseMs + seq).toISOString(),
    };
  });

  const { data: insertedData, error: insertErr } = await supabaseAdmin
    .from('wheel_spins')
    .insert(rowsToInsert)
    .select('id, slice_index, slice_label');

  if (insertErr || !insertedData || insertedData.length === 0) {
    return {
      ok: false,
      error: insertErr?.message || 'Não foi possível enfileirar o giro na roleta.',
      inserted: [],
    };
  }

  void pruneOldWheelSpins(cleanOwner);

  // Aplica bônus/penalidade de pontos das fatias sorteadas (se configuradas)
  for (const sp of insertedData) {
    const sliceObj = slices[sp.slice_index];
    const pointsDelta = Number(sliceObj?.points_delta || 0);
    if (pointsDelta !== 0) {
      await applyWheelPointsForSpin({
        ownerId: cleanOwner,
        donorName: safeDonor,
        pointsDelta,
        spinId: sp.id,
        wheelTitle: wheel.title,
        sliceLabel: sp.slice_label,
      });
    }
  }

  // Marca automaticamente o resgate como entregue/concluído com resumo do giro disparado
  if (params.redemptionId) {
    const nowIso = new Date().toISOString();
    const spinNote =
      safeCount === 1
        ? `Giro disparado na roleta "${wheel.title}"`
        : `${safeCount} giros disparados na roleta "${wheel.title}"`;
    await supabaseAdmin
      .from('points_shop_redemptions')
      .update({
        status: 'delivered',
        delivered_at: nowIso,
        note: spinNote,
        updated_at: nowIso,
      })
      .eq('id', params.redemptionId)
      .eq('owner_id', cleanOwner);
  }

  return {
    ok: true,
    wheelTitle: wheel.title,
    inserted: insertedData as QueuedSpinSummary[],
  };
}

