import { WheelDeliveryStatus } from './types';

export const SUPER_WIN_GROUP_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 horas

export type SuperWinTier = 'legendary' | 'diamond' | 'gold' | 'bronze';

export interface SuperWinInputItem {
  id: string;
  donor_name?: string | null;
  slice_label: string;
  slice_image_url?: string | null;
  prize_tier?: SuperWinTier | null;
  delivery_status?: WheelDeliveryStatus | null;
  delivery_updated_at?: string | null;
  amount_brl?: number | null;
  external_event_id?: string | null;
  wheel_title?: string;
  created_at: string;
}

export interface GroupedSuperWinPrize {
  key: string;
  label: string;
  tier: SuperWinTier;
  count: number;
  image_url?: string | null;
}

export interface GroupedSuperWin {
  id: string;
  spinIds: string[];
  donor_name: string;
  donor_key: string;
  wheel_titles: string[];
  prizes: GroupedSuperWinPrize[];
  totalPrizes: number;
  highestTier: SuperWinTier;
  tiers: SuperWinTier[];
  delivery_status: WheelDeliveryStatus;
  latestAt: string;
  earliestAt: string;
  totalAmountBrl: number | null;
}

const TIER_PRIORITY: Record<SuperWinTier, number> = {
  legendary: 4,
  diamond: 3,
  gold: 2,
  bronze: 1,
};

const DELIVERY_PROGRESS: Record<WheelDeliveryStatus, number> = {
  pending: 0,
  preparing: 1,
  shipped: 2,
  delivered: 3,
};

function normalizeText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Unifica todos os Superprêmios ganhos pela mesma pessoa dentro de uma janela de 2 horas
 * em um único card, mantendo os prêmios detalhados (com contagem ×N quando repetidos),
 * o maior tier e o andamento de entrega consolidado.
 */
export function groupSuperWinsByWindow<T extends SuperWinInputItem>(
  items: T[],
  options?: { windowMs?: number; fallbackDonor?: string }
): GroupedSuperWin[] {
  const windowMs = options?.windowMs ?? SUPER_WIN_GROUP_WINDOW_MS;
  const fallbackDonor = options?.fallbackDonor ?? 'Giro na Live';

  if (!Array.isArray(items) || items.length === 0) return [];

  const sorted = [...items].sort((a, b) => {
    const tb = new Date(b.created_at).getTime();
    const ta = new Date(a.created_at).getTime();
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });

  interface MutableGroup {
    id: string;
    spinIds: string[];
    donor_name: string;
    donor_key: string;
    wheelTitlesSet: Set<string>;
    prizeMap: Map<string, GroupedSuperWinPrize>;
    totalPrizes: number;
    highestTier: SuperWinTier;
    tiersSet: Set<SuperWinTier>;
    delivery_status: WheelDeliveryStatus;
    latestMs: number;
    earliestMs: number;
    latestAt: string;
    earliestAt: string;
    amountByBatch: Map<string, number>;
  }

  const groups: MutableGroup[] = [];

  for (const sp of sorted) {
    const donorDisplay = (sp.donor_name || '').trim() || fallbackDonor;
    const donorKey = normalizeText(donorDisplay);
    const ts = new Date(sp.created_at).getTime();
    const itemMs = Number.isFinite(ts) ? ts : Date.now();
    const tier: SuperWinTier =
      sp.prize_tier === 'legendary' ||
      sp.prize_tier === 'diamond' ||
      sp.prize_tier === 'gold' ||
      sp.prize_tier === 'bronze'
        ? sp.prize_tier
        : 'gold';
    const delivery: WheelDeliveryStatus =
      sp.delivery_status === 'preparing' ||
      sp.delivery_status === 'shipped' ||
      sp.delivery_status === 'delivered'
        ? sp.delivery_status
        : 'pending';

    // Procura grupo existente do mesmo ganhador cuja janela (latest - item) <= 2h
    let target: MutableGroup | undefined;
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      if (g.donor_key === donorKey && g.latestMs - itemMs <= windowMs) {
        target = g;
        break;
      }
    }

    const cleanLabel = (sp.slice_label || 'Prêmio').trim() || 'Prêmio';
    const cleanImg =
      typeof sp.slice_image_url === 'string' && sp.slice_image_url.trim()
        ? sp.slice_image_url.trim()
        : null;
    const prizeKey = `${tier}::${normalizeText(cleanLabel)}`;

    if (!target) {
      const g: MutableGroup = {
        id: sp.id,
        spinIds: [sp.id],
        donor_name: donorDisplay,
        donor_key: donorKey,
        wheelTitlesSet: new Set(sp.wheel_title ? [sp.wheel_title] : []),
        prizeMap: new Map([
          [prizeKey, { key: prizeKey, label: cleanLabel, tier, count: 1, image_url: cleanImg }],
        ]),
        totalPrizes: 1,
        highestTier: tier,
        tiersSet: new Set([tier]),
        delivery_status: delivery,
        latestMs: itemMs,
        earliestMs: itemMs,
        latestAt: sp.created_at,
        earliestAt: sp.created_at,
        amountByBatch: new Map(),
      };
      if (sp.amount_brl != null && Number.isFinite(Number(sp.amount_brl)) && Number(sp.amount_brl) > 0) {
        const batchKey = sp.external_event_id ? sp.external_event_id.split('#')[0] : sp.id;
        g.amountByBatch.set(batchKey, Number(sp.amount_brl));
      }
      groups.push(g);
    } else {
      target.spinIds.push(sp.id);
      target.totalPrizes += 1;
      target.tiersSet.add(tier);
      if (TIER_PRIORITY[tier] > TIER_PRIORITY[target.highestTier]) {
        target.highestTier = tier;
      }
      if (DELIVERY_PROGRESS[delivery] < DELIVERY_PROGRESS[target.delivery_status]) {
        target.delivery_status = delivery;
      }
      if (sp.wheel_title) target.wheelTitlesSet.add(sp.wheel_title);
      if (itemMs < target.earliestMs) {
        target.earliestMs = itemMs;
        target.earliestAt = sp.created_at;
      }
      const existingPrize = target.prizeMap.get(prizeKey);
      if (existingPrize) {
        existingPrize.count += 1;
        if (!existingPrize.image_url && cleanImg) existingPrize.image_url = cleanImg;
      } else {
        target.prizeMap.set(prizeKey, {
          key: prizeKey,
          label: cleanLabel,
          tier,
          count: 1,
          image_url: cleanImg,
        });
      }
      if (sp.amount_brl != null && Number.isFinite(Number(sp.amount_brl)) && Number(sp.amount_brl) > 0) {
        const batchKey = sp.external_event_id ? sp.external_event_id.split('#')[0] : sp.id;
        if (!target.amountByBatch.has(batchKey)) {
          target.amountByBatch.set(batchKey, Number(sp.amount_brl));
        }
      }
    }
  }

  return groups.map((g) => {
    const prizes = Array.from(g.prizeMap.values()).sort((a, b) => {
      if (TIER_PRIORITY[b.tier] !== TIER_PRIORITY[a.tier]) {
        return TIER_PRIORITY[b.tier] - TIER_PRIORITY[a.tier];
      }
      return b.count - a.count;
    });

    let totalAmountBrl: number | null = null;
    if (g.amountByBatch.size > 0) {
      let sum = 0;
      g.amountByBatch.forEach((v) => {
        sum += v;
      });
      totalAmountBrl = Math.round(sum * 100) / 100;
    }

    return {
      id: g.id,
      spinIds: g.spinIds,
      donor_name: g.donor_name,
      donor_key: g.donor_key,
      wheel_titles: Array.from(g.wheelTitlesSet),
      prizes,
      totalPrizes: g.totalPrizes,
      highestTier: g.highestTier,
      tiers: Array.from(g.tiersSet),
      delivery_status: g.delivery_status,
      latestAt: g.latestAt,
      earliestAt: g.earliestAt,
      totalAmountBrl,
    };
  });
}

export function formatSuperWinTimeWindow(earliestAt: string, latestAt: string): string {
  const latestDate = new Date(latestAt);
  const earliestDate = new Date(earliestAt);
  const latestFull = latestDate.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const earliestTime = earliestDate.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const latestTime = latestDate.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (earliestTime === latestTime) {
    return latestFull;
  }

  const dayStr = latestDate.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });
  return `${dayStr}, ${earliestTime} – ${latestTime}`;
}
