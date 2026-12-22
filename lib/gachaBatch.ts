import { WheelSlice, WheelSpinRecord } from '@/lib/types';

// A partir de 11 giros (mais de 10), a roleta gira 1 única vez e revela todos os prêmios em grade Gacha
export const GACHA_MULTI_THRESHOLD = 10;

// Tempo curto para agrupar todos os giros de um mesmo batch insert que chegam pelo Realtime
export const GACHA_BATCH_COLLECT_MS = 450;

export type GachaPrizeTier = 'legendary' | 'diamond' | 'gold' | 'bronze' | null;

export interface GachaResultCard {
  key: string;
  sliceIndex: number;
  label: string;
  color: string;
  imageUrl: string;
  tier: GachaPrizeTier;
  count: number;
  pointsDeltaEach: number;
  totalPointsDelta: number;
}

export interface GachaBatchSummary {
  spins: WheelSpinRecord[];
  leadSpin: WheelSpinRecord;
  totalSpins: number;
  donorName: string | null;
  amountBrl: number | null;
  highestTier: GachaPrizeTier;
  tierCounts: {
    legendary: number;
    diamond: number;
    gold: number;
    bronze: number;
  };
  totalPointsDelta: number;
  cards: GachaResultCard[];
}

export function getBatchGroupKey(spin: WheelSpinRecord): string | null {
  const ext = (spin.external_event_id || '').trim();
  if (!ext) return null;
  const hashIdx = ext.lastIndexOf('#');
  if (hashIdx > 0) return ext.slice(0, hashIdx);
  return ext;
}

export function tierRank(tier: GachaPrizeTier): number {
  if (tier === 'legendary') return 4;
  if (tier === 'diamond') return 3;
  if (tier === 'gold') return 2;
  if (tier === 'bronze') return 1;
  return 0;
}

export function resolveSpinTier(
  spin: WheelSpinRecord,
  slices: WheelSlice[]
): GachaPrizeTier {
  const slice = slices[spin.slice_index];
  if (slice?.is_legendary_prize || spin.prize_tier === 'legendary') return 'legendary';
  if (slice?.is_diamond_prize || spin.prize_tier === 'diamond') return 'diamond';
  if (slice?.is_grand_prize || spin.prize_tier === 'gold') return 'gold';
  if (slice?.is_bronze_prize || spin.prize_tier === 'bronze') return 'bronze';
  return null;
}

/**
 * Retira da fila o próximo giro individual OU um lote Gacha completo quando houver > 10 giros
 * consecutivos para a mesma roleta (ex.: PIX de R$ 262,50 = 26 giros).
 */
export function takeNextRunFromQueue(queue: WheelSpinRecord[]): {
  isGachaBatch: boolean;
  spins: WheelSpinRecord[];
} {
  if (queue.length === 0) {
    return { isGachaBatch: false, spins: [] };
  }

  const first = queue[0];
  const firstGroup = getBatchGroupKey(first);

  // 1) Se o primeiro giro faz parte de um mesmo PIX multi-spin (external_event_id = "<id>#1..#N")
  if (firstGroup) {
    const sameGroupIndices: number[] = [];
    for (let i = 0; i < queue.length; i++) {
      if (
        queue[i].wheel_id === first.wheel_id &&
        getBatchGroupKey(queue[i]) === firstGroup
      ) {
        sameGroupIndices.push(i);
      }
    }
    if (sameGroupIndices.length > GACHA_MULTI_THRESHOLD) {
      const idxSet = new Set(sameGroupIndices);
      const batch: WheelSpinRecord[] = [];
      const remaining: WheelSpinRecord[] = [];
      for (let i = 0; i < queue.length; i++) {
        if (idxSet.has(i)) batch.push(queue[i]);
        else remaining.push(queue[i]);
      }
      queue.length = 0;
      queue.push(...remaining);
      return { isGachaBatch: true, spins: batch };
    }
  }

  // 2) Fallback: se acumulou > 10 giros consecutivos na mesma roleta (mesmo sem external_event_id)
  let consecutiveSameWheel = 0;
  while (
    consecutiveSameWheel < queue.length &&
    queue[consecutiveSameWheel].wheel_id === first.wheel_id
  ) {
    consecutiveSameWheel++;
  }

  if (consecutiveSameWheel > GACHA_MULTI_THRESHOLD) {
    const batch = queue.splice(0, consecutiveSameWheel);
    return { isGachaBatch: true, spins: batch };
  }

  const single = queue.shift()!;
  return { isGachaBatch: false, spins: [single] };
}

export function buildGachaBatchSummary(
  spins: WheelSpinRecord[],
  slices: WheelSlice[]
): GachaBatchSummary {
  const cardMap = new Map<string, GachaResultCard>();
  let leadSpin = spins[0];
  let bestTierRank = -1;
  let totalPointsDelta = 0;
  const tierCounts = { legendary: 0, diamond: 0, gold: 0, bronze: 0 };

  let donorName: string | null = null;
  let amountBrl: number | null = null;

  for (const sp of spins) {
    if (!donorName && sp.donor_name) donorName = sp.donor_name;
    if (amountBrl === null && sp.amount_brl != null && Number(sp.amount_brl) > 0) {
      amountBrl = Number(sp.amount_brl);
    }

    const slice = slices[sp.slice_index];
    const tier = resolveSpinTier(sp, slices);
    const tRank = tierRank(tier);

    if (tier === 'legendary') tierCounts.legendary += 1;
    else if (tier === 'diamond') tierCounts.diamond += 1;
    else if (tier === 'gold') tierCounts.gold += 1;
    else if (tier === 'bronze') tierCounts.bronze += 1;

    if (tRank > bestTierRank) {
      bestTierRank = tRank;
      leadSpin = sp;
    }

    const ptsEach = Number(slice?.points_delta || 0);
    totalPointsDelta += ptsEach;

    const normalizedLabel = String(sp.slice_label || '')
      .trim()
      .replace(/\s+/g, ' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const key = normalizedLabel || `slice-${sp.slice_index}`;
    const imgUrl = slice?.bg_image_url?.trim() || '';
    const existing = cardMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalPointsDelta += ptsEach;
      if (tierRank(tier) > tierRank(existing.tier)) {
        existing.tier = tier;
      }
      if (!existing.imageUrl && imgUrl) {
        existing.imageUrl = imgUrl;
      }
    } else {
      cardMap.set(key, {
        key,
        sliceIndex: sp.slice_index,
        label: String(sp.slice_label || '').trim(),
        color: slice?.bg_color || sp.slice_color || '#E11D48',
        imageUrl: imgUrl,
        tier,
        count: 1,
        pointsDeltaEach: ptsEach,
        totalPointsDelta: ptsEach,
      });
    }
  }

  // Ordena por raridade (Legendary -> Diamond -> Ouro -> Bronze -> Comum) e depois por quantidade (desc)
  const cards = Array.from(cardMap.values()).sort((a, b) => {
    const rDiff = tierRank(b.tier) - tierRank(a.tier);
    if (rDiff !== 0) return rDiff;
    if (b.count !== a.count) return b.count - a.count;
    return a.sliceIndex - b.sliceIndex;
  });

  const highestTier: GachaPrizeTier =
    tierCounts.legendary > 0
      ? 'legendary'
      : tierCounts.diamond > 0
      ? 'diamond'
      : tierCounts.gold > 0
      ? 'gold'
      : tierCounts.bronze > 0
      ? 'bronze'
      : null;

  return {
    spins,
    leadSpin,
    totalSpins: spins.length,
    donorName,
    amountBrl,
    highestTier,
    tierCounts,
    totalPointsDelta,
    cards,
  };
}
