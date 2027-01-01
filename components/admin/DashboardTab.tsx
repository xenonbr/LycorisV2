"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  MessageSquare,
  Calendar,
  BarChart3,
  Image as ImageIcon,
  ExternalLink,
  ArrowRight,
  Sparkles,
  Gift,
  Disc3,
  Zap,
  Layers,
  Coins,
  Terminal,
  ShoppingBag,
  Bell,
  Link2,
  Link2Off,
  CheckCircle2,
  XCircle,
  Trophy,
  MessageSquareHeart,
  Package,
  RefreshCw,
  KeyRound,
  BookOpen,
  Backpack,
  ScrollText,
  SlidersHorizontal,
  ShieldAlert,
  Ghost,
  EyeOff,
  History,
  Crown,
  Gem,
  Award,
  Truck,
  FlaskConical,
} from 'lucide-react';
import {
  GrimoireBookIcon,
  GrimoireRelicIcon,
  LycorisPetalIcon,
  LycorisWheelIcon,
} from '@/components/GrimoireIcons';
import {
  GrimoireConfig,
  GrimoireCurseRecord,
  GrimoireEventRecord,
  isValidRelicKey,
  stripEmojis,
} from '@/lib/grimoire';
import {
  AdminModuleKey,
  CommentItem,
  PendingGalleryPost,
  PixMessageRecord,
  PointsConfig,
  PointsShopConfig,
  PointsShopFeedback,
  PointsShopItem,
  PointsShopRedemption,
  PointsTransferRecord,
  SupporterAccountAdminItem,
  SupporterPointsRecord,
  VRChatEvent,
} from '@/lib/types';
import { getEventWindowStatus } from '@/lib/eventStatus';
import { groupSuperWinsByWindow } from '@/lib/superWinGroups';
import { AdminPollItem } from './PollsTab';
import { AdminGiveawayItem } from './GiveawaysTab';
import { AdminWheelItem } from './WheelTab';
import { PointsShopFocusSection } from './PointsShopManager';
import { PointsTabInitialView } from './PointsTab';
import { GrimoireAdminSubTab } from './GrimoireAdminPanel';
import { AdminTabKey, api } from './adminApi';

interface DashboardGrimoireEvent extends GrimoireEventRecord {
  real_actor_nick?: string | null;
  disguised_as_nick?: string | null;
  is_secret?: boolean;
}

interface DashboardGrimoireSummary {
  config: GrimoireConfig | null;
  pendingCurses: GrimoireCurseRecord[];
  recentEvents: DashboardGrimoireEvent[];
  activeBackpacksCount: number;
  totalItemsHeld: number;
}

interface DashboardTabProps {
  events: VRChatEvent[];
  pendingPosts: PendingGalleryPost[];
  allComments: CommentItem[];
  polls: AdminPollItem[];
  giveaways?: AdminGiveawayItem[];
  wheels?: AdminWheelItem[];
  pixMessages?: PixMessageRecord[];
  supporterPoints?: SupporterPointsRecord[];
  pointsConfig?: PointsConfig | null;
  shopConfig?: PointsShopConfig | null;
  shopItems?: PointsShopItem[];
  shopRedemptions?: PointsShopRedemption[];
  shopFeedbacks?: PointsShopFeedback[];
  supporterAccounts?: SupporterAccountAdminItem[];
  pointsTransfers?: PointsTransferRecord[];
  canAccess: (mod: AdminModuleKey) => boolean;
  onNavigateTab: (tab: AdminTabKey) => void;
  onNavigatePointsSection?: (
    view: PointsTabInitialView,
    section?: PointsShopFocusSection | null,
    grimoireSubTab?: GrimoireAdminSubTab
  ) => void;
  onNavigateWheelSubTab?: (subTab: 'wheels' | 'prizes' | 'history') => void;
  commentsSeenAt?: string | null;
  onReloadDashboard?: () => Promise<void> | void;
  showToast?: (msg: string) => void;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  return new Date(ts).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type DashboardSliceLike = {
  label?: string | null;
  bg_image_url?: string | null;
  image_url?: string | null;
};

function normalizeSliceLookup(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function resolveDashboardSliceImage(
  slices: DashboardSliceLike[] | undefined | null,
  sliceLabel?: string | null,
  sliceIndex?: number | null
): string | null {
  if (!Array.isArray(slices) || slices.length === 0) return null;
  const getImg = (sl?: DashboardSliceLike | null) => {
    const raw = sl?.bg_image_url || sl?.image_url;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  };
  const norm = normalizeSliceLookup(String(sliceLabel || ''));
  if (norm) {
    const byLabel = slices.find(
      (sl) => getImg(sl) && normalizeSliceLookup(String(sl.label || '')) === norm
    );
    const url = getImg(byLabel);
    if (url) return url;
  }
  if (
    typeof sliceIndex === 'number' &&
    Number.isInteger(sliceIndex) &&
    sliceIndex >= 0 &&
    sliceIndex < slices.length
  ) {
    const byIdx = getImg(slices[sliceIndex]);
    if (byIdx) return byIdx;
  }
  const compact = norm.replace(/[^a-z0-9]/g, '');
  if (compact.length >= 3) {
    const byCompact = slices.find(
      (sl) =>
        getImg(sl) &&
        normalizeSliceLookup(String(sl.label || '')).replace(/[^a-z0-9]/g, '') === compact
    );
    const url = getImg(byCompact);
    if (url) return url;
  }
  return null;
}

export default function DashboardTab({
  events,
  pendingPosts,
  allComments,
  polls,
  giveaways = [],
  wheels = [],
  pixMessages = [],
  supporterPoints = [],
  pointsConfig = null,
  shopConfig = null,
  shopItems = [],
  shopRedemptions = [],
  shopFeedbacks = [],
  supporterAccounts = [],
  pointsTransfers = [],
  canAccess,
  onNavigateTab,
  onNavigatePointsSection,
  onNavigateWheelSubTab,
  onReloadDashboard,
  showToast,
}: DashboardTabProps) {
  const [busyRedemptionId, setBusyRedemptionId] = useState<string | null>(null);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [grimoireSummary, setGrimoireSummary] = useState<DashboardGrimoireSummary>({
    config: null,
    pendingCurses: [],
    recentEvents: [],
    activeBackpacksCount: 0,
    totalItemsHeld: 0,
  });
  const [grimoireLoaded, setGrimoireLoaded] = useState(false);

  const nowMs = Date.now();

  const canSubmissions = canAccess('submissions');
  const canComments = canAccess('comments');
  const canEvents = canAccess('events');
  const canPolls = canAccess('polls');
  const canGiveaways = canAccess('giveaways');
  const canWheels = canAccess('wheels');
  const canPixMessages = canAccess('pix_messages');
  const canPoints = canAccess('points');
  const canOverlays = canAccess('overlays');
  const canChatCommands = canAccess('chat_commands');

  useEffect(() => {
    if (!canPoints) return;
    let active = true;
    const loadGrimoire = async () => {
      try {
        const res = await api('/api/points/grimoire?events_limit=20');
        if (!res.ok || !active) return;
        const json = await res.json();
        const backpacks = Array.isArray(json?.backpacks) ? json.backpacks : [];
        let activeBackpacksCount = 0;
        let totalItemsHeld = 0;
        for (const bp of backpacks) {
          const count = Number(bp?.totalItems || 0);
          if (count > 0) activeBackpacksCount += 1;
          totalItemsHeld += count;
        }
        if (active) {
          setGrimoireSummary({
            config: json?.config || null,
            pendingCurses: Array.isArray(json?.pendingCurses) ? json.pendingCurses : [],
            recentEvents: Array.isArray(json?.recentEvents) ? json.recentEvents : [],
            activeBackpacksCount,
            totalItemsHeld,
          });
          setGrimoireLoaded(true);
        }
      } catch {
        // fallback silencioso
      }
    };
    loadGrimoire();
    return () => {
      active = false;
    };
  }, [canPoints]);

  const jumpToPoints = (
    view: PointsTabInitialView,
    section: PointsShopFocusSection | null = null,
    grimoireSubTab?: GrimoireAdminSubTab
  ) => {
    if (onNavigatePointsSection) {
      onNavigatePointsSection(view, section, grimoireSubTab);
    } else {
      onNavigateTab('points');
    }
  };

  const jumpToWheel = (subTab: 'wheels' | 'prizes' | 'history') => {
    if (onNavigateWheelSubTab) {
      onNavigateWheelSubTab(subTab);
    } else {
      onNavigateTab('wheels');
    }
  };

  const handleManualReload = async () => {
    if (!onReloadDashboard || reloading) return;
    setReloading(true);
    try {
      await onReloadDashboard();
      if (canPoints) {
        const res = await api('/api/points/grimoire?events_limit=20');
        if (res.ok) {
          const json = await res.json();
          const backpacks = Array.isArray(json?.backpacks) ? json.backpacks : [];
          let activeBackpacksCount = 0;
          let totalItemsHeld = 0;
          for (const bp of backpacks) {
            const count = Number(bp?.totalItems || 0);
            if (count > 0) activeBackpacksCount += 1;
            totalItemsHeld += count;
          }
          setGrimoireSummary({
            config: json?.config || null,
            pendingCurses: Array.isArray(json?.pendingCurses) ? json.pendingCurses : [],
            recentEvents: Array.isArray(json?.recentEvents) ? json.recentEvents : [],
            activeBackpacksCount,
            totalItemsHeld,
          });
          setGrimoireLoaded(true);
        }
      }
    } catch {
      // ignora oscilação
    } finally {
      setReloading(false);
    }
  };

  // Pendências de Pontos / Loja
  const pendingRedemptions = useMemo(
    () => (canPoints ? shopRedemptions.filter((r) => r.status === 'pending') : []),
    [canPoints, shopRedemptions]
  );

  const pendingWalletLinks = useMemo(
    () => (canPoints ? supporterAccounts.filter((a) => a.link_status === 'pending') : []),
    [canPoints, supporterAccounts]
  );

  const linkedWalletsCount = useMemo(
    () => supporterPoints.filter((w) => w.wallet_link_status === 'linked').length,
    [supporterPoints]
  );
  const unlinkedWalletsCount = Math.max(0, supporterPoints.length - linkedWalletsCount);

  // Novos comentários ainda não visualizados no banco (global entre todos os dispositivos/admins)
  const newCommentsCount = useMemo(() => {
    if (!canComments || allComments.length === 0) return 0;
    return allComments.filter((c) => !c.admin_seen_at).length;
  }, [canComments, allComments]);

  // Superprêmios da Roleta
  const wheelSuperWinStats = useMemo(() => {
    if (!canWheels) return { totalGroups: 0, pendingGroups: 0, preparingGroups: 0, recentSpins: 0 };
    let totalGroups = 0;
    let pendingGroups = 0;
    let preparingGroups = 0;
    let recentSpins = 0;
    for (const w of wheels) {
      recentSpins += Array.isArray(w.spins) ? w.spins.length : 0;
      const groups = groupSuperWinsByWindow(w.super_wins || [], {
        fallbackDonor: 'Giro Manual',
      });
      totalGroups += groups.length;
      for (const g of groups) {
        if (g.delivery_status === 'pending') pendingGroups += 1;
        else if (g.delivery_status === 'preparing') preparingGroups += 1;
      }
    }
    return { totalGroups, pendingGroups, preparingGroups, recentSpins };
  }, [canWheels, wheels]);

  // Destaque do último ganho com foto (prioriza superprêmio; fallback último giro comum)
  const latestWheelHighlight = useMemo(() => {
    if (!canWheels || wheels.length === 0) return null;
    type HighlightItem = {
      isSuperWin: boolean;
      sliceLabel: string;
      donorName: string;
      wheelTitle: string;
      prizeTier: 'legendary' | 'diamond' | 'gold' | 'bronze' | null;
      deliveryStatus: 'pending' | 'preparing' | 'shipped' | 'delivered' | null;
      imageUrl: string | null;
      createdAt: string;
      ts: number;
    };
    let bestSuper: HighlightItem | null = null;
    let bestSpin: HighlightItem | null = null;

    for (const w of wheels) {
      const slices = Array.isArray(w.slices) ? (w.slices as DashboardSliceLike[]) : [];
      for (const sw of w.super_wins || []) {
        const ts = Date.parse(sw.created_at || '');
        if (!Number.isFinite(ts)) continue;
        if (!bestSuper || ts > bestSuper.ts) {
          bestSuper = {
            isSuperWin: true,
            sliceLabel: sw.slice_label || 'Superprêmio',
            donorName: sw.donor_name || 'Giro Manual',
            wheelTitle: w.title || 'Roleta',
            prizeTier:
              sw.prize_tier === 'legendary' ||
              sw.prize_tier === 'diamond' ||
              sw.prize_tier === 'gold' ||
              sw.prize_tier === 'bronze'
                ? sw.prize_tier
                : 'gold',
            deliveryStatus:
              sw.delivery_status === 'preparing' ||
              sw.delivery_status === 'shipped' ||
              sw.delivery_status === 'delivered'
                ? sw.delivery_status
                : 'pending',
            imageUrl: resolveDashboardSliceImage(
              slices,
              sw.slice_label,
              typeof sw.slice_index === 'number' ? sw.slice_index : null
            ),
            createdAt: sw.created_at,
            ts,
          };
        }
      }
      for (const sp of w.spins || []) {
        const ts = Date.parse(sp.created_at || '');
        if (!Number.isFinite(ts)) continue;
        if (!bestSpin || ts > bestSpin.ts) {
          bestSpin = {
            isSuperWin: Boolean(sp.prize_tier),
            sliceLabel: sp.slice_label || 'Giro',
            donorName: sp.donor_name || 'Giro na Live',
            wheelTitle: w.title || 'Roleta',
            prizeTier:
              sp.prize_tier === 'legendary' ||
              sp.prize_tier === 'diamond' ||
              sp.prize_tier === 'gold' ||
              sp.prize_tier === 'bronze'
                ? sp.prize_tier
                : null,
            deliveryStatus: null,
            imageUrl: resolveDashboardSliceImage(
              slices,
              sp.slice_label,
              typeof sp.slice_index === 'number' ? sp.slice_index : null
            ),
            createdAt: sp.created_at,
            ts,
          };
        }
      }
    }
    return bestSuper || bestSpin;
  }, [canWheels, wheels]);

  // Próximo evento
  const nextEvent = useMemo(() => {
    if (!canEvents || events.length === 0) return null;
    const ranked = [...events].sort((a, b) => {
      const rank = { live: 0, upcoming: 1, ended: 2 } as const;
      const sa = getEventWindowStatus(a, nowMs);
      const sb = getEventWindowStatus(b, nowMs);
      if (rank[sa.status] !== rank[sb.status]) return rank[sa.status] - rank[sb.status];
      return (sa.startMs ?? 0) - (sb.startMs ?? 0);
    });
    return ranked[0] || null;
  }, [canEvents, events, nowMs]);
  const nextEventWin = nextEvent ? getEventWindowStatus(nextEvent, nowMs) : null;

  // Enquetes ativas
  const activePolls = useMemo(
    () =>
      canPolls
        ? polls.filter(
            (p) =>
              p.status !== 'draft' &&
              (p.effectivelyActive ?? p.active) &&
              p.show_on_home !== false
          )
        : [],
    [canPolls, polls]
  );
  const activePoll = activePolls[0] || null;
  const leadingOption = useMemo(() => {
    if (!activePoll || !activePoll.options || activePoll.options.length === 0) return null;
    return [...activePoll.options].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))[0] || null;
  }, [activePoll]);

  // Sorteios
  const openGiveaways = canGiveaways ? giveaways.filter((g) => g.status === 'open') : [];
  const latestGiveaway = openGiveaways[0] || giveaways[0] || null;

  // PIX hoje e neste mês
  const pixStats = useMemo(() => {
    if (!canPixMessages) return { todayCount: 0, todayTotal: 0, monthCount: 0, monthTotal: 0 };
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    let todayCount = 0;
    let todayTotal = 0;
    let monthCount = 0;
    let monthTotal = 0;
    for (const m of pixMessages) {
      const ts = Date.parse(m.created_at);
      if (Number.isNaN(ts)) continue;
      const amount = m.amount_brl != null ? Number(m.amount_brl) : 0;
      if (ts >= startOfMonth) {
        monthCount += 1;
        monthTotal += amount;
      }
      if (ts >= startOfToday) {
        todayCount += 1;
        todayTotal += amount;
      }
    }
    return { todayCount, todayTotal, monthCount, monthTotal };
  }, [canPixMessages, pixMessages]);

  const latestPix = canPixMessages ? pixMessages[0] || null : null;
  const totalPointsInCirculation = supporterPoints.reduce(
    (acc, s) => acc + (Number(s.balance) || 0),
    0
  );
  const topPointHolder = canPoints ? supporterPoints[0] || null : null;
  const currencyName = pointsConfig?.currency_name || 'Lycoris';
  const activeShopItems = useMemo(
    () => shopItems.filter((it) => it.is_active !== false),
    [shopItems]
  );
  const publicShopHref = shopConfig?.shop_key
    ? `/loja-pontos/${encodeURIComponent(shopConfig.shop_key)}`
    : null;

  const hasDynamicAlerts =
    pendingWalletLinks.length > 0 ||
    pendingRedemptions.length > 0 ||
    wheelSuperWinStats.pendingGroups > 0 ||
    (canSubmissions && pendingPosts.length > 0) ||
    (canComments && newCommentsCount > 0) ||
    (canPolls && activePolls.length > 0);

  // Ações rápidas 1 clique
  const handleQuickApproveLink = async (acc: SupporterAccountAdminItem) => {
    if (!acc.requested_supporter_id) {
      jumpToPoints('shop', 'accounts');
      return;
    }
    setBusyAccountId(acc.id);
    try {
      const res = await api('/api/points/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'approve_link',
          account_id: acc.id,
          supporter_id: acc.requested_supporter_id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast?.(data?.message || `Vínculo de @${acc.username} aprovado!`);
        await onReloadDashboard?.();
      } else {
        showToast?.(data?.error || 'Não foi possível aprovar o vínculo.');
      }
    } catch {
      showToast?.('Erro de conexão ao aprovar vínculo.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleQuickRejectLink = async (acc: SupporterAccountAdminItem) => {
    setBusyAccountId(acc.id);
    try {
      const res = await api('/api/points/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject_link',
          account_id: acc.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast?.(`Pedido de vínculo de @${acc.username} recusado.`);
        await onReloadDashboard?.();
      } else {
        showToast?.(data?.error || 'Não foi possível recusar o vínculo.');
      }
    } catch {
      showToast?.('Erro de conexão ao recusar vínculo.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleQuickDeliverRedemption = async (rec: PointsShopRedemption) => {
    setBusyRedemptionId(rec.id);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_redemption_status',
          id: rec.id,
          status: 'delivered',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast?.(`Resgate de ${rec.supporter_nick} marcado como entregue!`);
        await onReloadDashboard?.();
      } else {
        showToast?.(data?.error || 'Não foi possível atualizar o resgate.');
      }
    } catch {
      showToast?.('Erro de conexão ao atualizar resgate.');
    } finally {
      setBusyRedemptionId(null);
    }
  };

  const shortcuts: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    tone: string;
  }> = [];

  if (canPoints) {
    shortcuts.push(
      {
        id: 'gift',
        label: 'Presentear Relíquia',
        icon: <Gift className="w-3.5 h-3.5 shrink-0" />,
        onClick: () => jumpToPoints('grimoire', null, 'gift'),
        tone: 'bg-amber-950/50 border-gothic-gold/45 text-gothic-gold hover:bg-amber-900/50',
      },
      {
        id: 'backpacks',
        label: 'Mochilas',
        icon: <Backpack className="w-3.5 h-3.5 shrink-0" />,
        onClick: () => jumpToPoints('grimoire', null, 'backpacks'),
        tone: 'bg-purple-950/45 border-purple-500/40 text-purple-200 hover:bg-purple-900/50',
      },
      {
        id: 'chronicles',
        label: 'Crônicas',
        icon: <ScrollText className="w-3.5 h-3.5 shrink-0" />,
        onClick: () => jumpToPoints('grimoire', null, 'chronicles'),
        tone: 'bg-rose-950/45 border-rose-500/40 text-rose-200 hover:bg-rose-900/50',
      },
      {
        id: 'shop_items',
        label: 'Loja & Catálogo',
        icon: <ShoppingBag className="w-3.5 h-3.5 shrink-0" />,
        onClick: () => jumpToPoints('shop', 'catalog'),
        tone: 'bg-zinc-900/90 border-zinc-700 text-zinc-200 hover:border-lycoris-500/60',
      },
      {
        id: 'checkin',
        label: 'Check-in & Enigma',
        icon: <KeyRound className="w-3.5 h-3.5 shrink-0" />,
        onClick: () => jumpToPoints('checkin'),
        tone: 'bg-orange-950/45 border-orange-500/40 text-orange-200 hover:bg-orange-900/50',
      }
    );
  }
  if (canWheels) {
    shortcuts.push({
      id: 'wheel_prizes',
      label: 'Prêmios da Roleta',
      icon: <Trophy className="w-3.5 h-3.5 shrink-0" />,
      onClick: () => jumpToWheel('prizes'),
      tone: 'bg-lycoris-950/55 border-lycoris-500/45 text-lycoris-200 hover:bg-lycoris-900/55',
    });
  }
  if (canPixMessages) {
    shortcuts.push({
      id: 'pix_messages',
      label: 'Mensagens PIX',
      icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
      onClick: () => onNavigateTab('pix_messages'),
      tone: 'bg-emerald-950/45 border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/50',
    });
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Visão Geral */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-black text-white flex items-center gap-2.5">
            <LycorisPetalIcon className="w-7 h-7 shrink-0" />
            <span>Central da Lycoris</span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            Resumo ao vivo do Grimório, Loja, Carteiras, PIX e Roletas — com alertas que sobem só
            quando há novidades.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {publicShopHref && (
            <Link
              href={publicShopHref}
              target="_blank"
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-gothic-gold" />
              <span>Abrir Loja</span>
            </Link>
          )}
          {onReloadDashboard && (
            <button
              type="button"
              onClick={handleManualReload}
              disabled={reloading}
              className="px-3 py-2 rounded-xl bg-lycoris-950/70 hover:bg-lycoris-900/70 border border-lycoris-500/45 text-xs font-bold text-lycoris-100 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* FAIXA 1: ALERTAS DINÂMICOS & ATALHOS RÁPIDOS                      */}
      {/* ================================================================= */}
      <section className="space-y-3">
        {hasDynamicAlerts && (
          <div className="rounded-3xl bg-gradient-to-br from-rose-950/40 via-zinc-950/95 to-amber-950/25 border border-rose-500/40 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-rose-200 flex items-center gap-2">
                <Bell className="w-4 h-4 text-rose-400 animate-pulse shrink-0" />
                <span>Atenção &amp; Novidades Pendentes</span>
              </h2>
              <span className="text-[11px] font-mono text-zinc-400">
                Só aparece quando há ação nova
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {pendingWalletLinks.length > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToPoints('shop', 'accounts')}
                  className="text-left rounded-2xl bg-amber-950/40 hover:bg-amber-950/60 border border-amber-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-amber-900/60 border border-amber-400/50 flex items-center justify-center shrink-0">
                      <Link2 className="w-4 h-4 text-amber-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Vínculos de carteira</p>
                      <p className="text-[11px] text-amber-200/90 truncate">
                        {pendingWalletLinks.length} solicitação(ões) aguardando aprovação
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-amber-300 shrink-0" />
                </button>
              )}

              {pendingRedemptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToPoints('shop', 'redemptions')}
                  className="text-left rounded-2xl bg-purple-950/45 hover:bg-purple-950/65 border border-purple-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-purple-900/60 border border-purple-400/50 flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4 text-purple-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Resgates da Loja</p>
                      <p className="text-[11px] text-purple-200/90 truncate">
                        {pendingRedemptions.length} entrega(s) pendente(s)
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-purple-300 shrink-0" />
                </button>
              )}

              {wheelSuperWinStats.pendingGroups > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToWheel('prizes')}
                  className="text-left rounded-2xl bg-rose-950/45 hover:bg-rose-950/65 border border-rose-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-rose-900/60 border border-rose-400/50 flex items-center justify-center shrink-0">
                      <Trophy className="w-4 h-4 text-rose-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Superprêmios da Roleta</p>
                      <p className="text-[11px] text-rose-200/90 truncate">
                        {wheelSuperWinStats.pendingGroups} prêmio(s) aguardando envio
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-rose-300 shrink-0" />
                </button>
              )}

              {canSubmissions && pendingPosts.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('submissions')}
                  className="text-left rounded-2xl bg-sky-950/45 hover:bg-sky-950/65 border border-sky-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-sky-900/60 border border-sky-400/50 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-4 h-4 text-sky-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Fotos para aprovar</p>
                      <p className="text-[11px] text-sky-200/90 truncate">
                        {pendingPosts.length} envio(s) na fila de moderação
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-sky-300 shrink-0" />
                </button>
              )}

              {canComments && newCommentsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('comments')}
                  className="text-left rounded-2xl bg-emerald-950/45 hover:bg-emerald-950/65 border border-emerald-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-900/60 border border-emerald-400/50 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-emerald-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Novos comentários</p>
                      <p className="text-[11px] text-emerald-200/90 truncate">
                        {newCommentsCount} comentário(s) desde sua última visita
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-emerald-300 shrink-0" />
                </button>
              )}

              {canPolls && activePolls.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('polls')}
                  className="text-left rounded-2xl bg-indigo-950/45 hover:bg-indigo-950/65 border border-indigo-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-indigo-900/60 border border-indigo-400/50 flex items-center justify-center shrink-0">
                      <BarChart3 className="w-4 h-4 text-indigo-200" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">Enquete ativa na Home</p>
                      <p className="text-[11px] text-indigo-200/90 truncate">
                        {activePoll?.title || `${activePolls.length} enquete(s) aberta(s)`}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-indigo-300 shrink-0" />
                </button>
              )}
            </div>

            {/* Ações rápidas inline para vínculos e resgates pendentes */}
            {(pendingWalletLinks.length > 0 || pendingRedemptions.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-800/70">
                {pendingWalletLinks.slice(0, 2).map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-xl bg-black/55 border border-amber-500/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-white">@{acc.username}</span>
                      <span className="text-zinc-400 ml-1.5">
                        pede vínculo com{' '}
                        <strong className="text-gothic-gold">
                          {acc.requested_nick || 'nova carteira'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyAccountId === acc.id}
                        onClick={() => handleQuickApproveLink(acc)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/45 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Aprovar
                      </button>
                      <button
                        type="button"
                        disabled={busyAccountId === acc.id}
                        onClick={() => handleQuickRejectLink(acc)}
                        className="px-2.5 py-1 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/45 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <XCircle className="w-3 h-3" /> Recusar
                      </button>
                    </div>
                  </div>
                ))}

                {pendingRedemptions.slice(0, 2).map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl bg-black/55 border border-purple-500/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-white">{rec.supporter_nick}</span>
                      <span className="text-zinc-400 ml-1.5">
                        resgatou <strong className="text-purple-200">{rec.item_name}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busyRedemptionId === rec.id}
                      onClick={() => handleQuickDeliverRedemption(rec)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/45 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50 shrink-0"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Marcar entregue
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Atalhos rápidos */}
        {shortcuts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {shortcuts.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={s.onClick}
                className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${s.tone}`}
              >
                {s.icon}
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* FAIXA 2: 5 CARDS DE DESTAQUE PRINCIPAIS                           */}
      {/* ================================================================= */}
      <section className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* 1. Grimório da Lycoris (Card Completo) */}
        {canPoints && (
          <div className="lg:col-span-2 rounded-3xl bg-gradient-to-br from-[#160b16] via-zinc-950/95 to-lycoris-950/40 border border-lycoris-500/45 p-5 flex flex-col justify-between gap-4 shadow-[0_0_40px_-20px_rgba(225,29,72,0.5)]">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl overflow-hidden border border-lycoris-500/50 bg-black shrink-0">
                    <GrimoireBookIcon className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-serif text-lg font-black text-white flex flex-wrap items-center gap-2">
                      <span>Grimório da Lycoris</span>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-sans font-bold ${
                          grimoireSummary.config?.is_enabled
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {grimoireLoaded
                          ? grimoireSummary.config?.is_enabled
                            ? 'Ativo'
                            : 'Pausado'
                          : 'Carregando...'}
                      </span>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Visão de Mestre: maldições, baú de check-in, eventos aleatórios e mochilas.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-black/50 border border-rose-500/30 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-rose-300/80 font-bold flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 shrink-0" />
                    Pairando
                  </p>
                  <p className="text-xl font-mono font-black text-white mt-0.5">
                    {grimoireSummary.pendingCurses.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/50 border border-amber-500/30 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-gothic-gold/90 font-bold flex items-center gap-1">
                    <Gift className="w-3 h-3 shrink-0" />
                    Baú Check-in
                  </p>
                  <p className="text-xs font-bold text-white mt-1.5">
                    {grimoireSummary.config?.checkin_drop_enabled
                      ? `A cada ${grimoireSummary.config.checkin_drop_every_days}d`
                      : 'Desativado'}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/50 border border-purple-500/30 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-purple-300/90 font-bold flex items-center gap-1">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    Eventos
                  </p>
                  <p className="text-xs font-bold text-white mt-1.5">
                    {grimoireSummary.config?.random_events_enabled
                      ? `${grimoireSummary.config.random_events_chance_percent}% chance`
                      : 'Desativados'}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/50 border border-sky-500/30 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-sky-300/90 font-bold flex items-center gap-1">
                    <Backpack className="w-3 h-3 shrink-0" />
                    Mochilas
                  </p>
                  <p className="text-xl font-mono font-black text-white mt-0.5">
                    {grimoireSummary.activeBackpacksCount}
                    <span className="text-[10px] text-zinc-400 font-normal ml-1">
                      ({grimoireSummary.totalItemsHeld} itens)
                    </span>
                  </p>
                </div>
              </div>

              {/* Últimas 3 crônicas (Visão Master) */}
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400 flex items-center gap-1.5">
                  <ScrollText className="w-3.5 h-3.5 text-gothic-gold" />
                  <span>Últimas 3 crônicas (Visão de Mestre)</span>
                </p>
                {grimoireSummary.recentEvents.length === 0 ? (
                  <p className="text-xs text-zinc-500 bg-black/40 border border-zinc-800/80 rounded-xl px-3 py-2.5">
                    Nenhuma crônica recente registrada no Grimório.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {grimoireSummary.recentEvents.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-xl bg-black/55 border border-zinc-800/90 px-3 py-2 flex items-start gap-2.5 text-[11px]"
                      >
                        <span className="w-6 h-6 rounded-md overflow-hidden border border-zinc-700/80 bg-zinc-950 shrink-0 flex items-center justify-center mt-0.5">
                          {isValidRelicKey(ev.relic_key) ? (
                            <GrimoireRelicIcon
                              relicKey={ev.relic_key}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <BookOpen className="w-3.5 h-3.5 text-gothic-gold" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ev.is_secret && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-400/50 text-purple-200 text-[9px] font-bold">
                                <EyeOff className="w-2.5 h-2.5" /> Secreto
                              </span>
                            )}
                            {ev.real_actor_nick && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                                  ev.disguised_as_nick
                                    ? 'bg-rose-950/90 border-rose-400/50 text-rose-200'
                                    : 'bg-indigo-950/90 border-indigo-400/50 text-indigo-200'
                                }`}
                              >
                                <Ghost className="w-2.5 h-2.5" />
                                {ev.disguised_as_nick
                                  ? `Real: ${ev.real_actor_nick} (como ${ev.disguised_as_nick})`
                                  : `Real: ${ev.real_actor_nick}`}
                              </span>
                            )}
                            <span className="font-semibold text-white truncate">
                              {stripEmojis(ev.headline)}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                          {formatShortTime(ev.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-zinc-800/80">
              {(
                [
                  { id: 'rules', label: 'Regras', icon: SlidersHorizontal },
                  { id: 'relics', label: 'Relíquias', icon: Sparkles },
                  { id: 'gift', label: 'Presentear', icon: Gift },
                  { id: 'chronicles', label: 'Crônicas', icon: ScrollText },
                  { id: 'backpacks', label: 'Mochilas', icon: Backpack },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => jumpToPoints('grimoire', null, id)}
                  className="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 transition-colors bg-zinc-900/90 hover:bg-lycoris-950/70 border-zinc-800 hover:border-lycoris-500/50 text-zinc-200"
                >
                  <Icon className="w-3 h-3 text-lycoris-400" />
                  <span>{label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => jumpToPoints('tcg')}
                className="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 transition-colors bg-lycoris-950/65 hover:bg-lycoris-900/70 border-lycoris-500/50 text-lycoris-100"
              >
                <Layers className="w-3 h-3 text-lycoris-400" />
                <span>Lycoris TCG</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Sistema de Pontos & Carteiras (Total Lycoris) */}
        {canPoints && (
          <div className="rounded-3xl bg-zinc-950/90 border border-amber-500/35 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-black text-white flex items-center gap-2">
                    <Coins className="w-5 h-5 text-gothic-gold shrink-0" />
                    <span>Pontos &amp; Carteiras</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Saldo em circulação e gestão de apoiadores.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-gothic-gold/40 text-[10px] font-bold text-gothic-gold">
                  {currencyName}
                </span>
              </div>

              <div className="rounded-2xl bg-black/55 border border-gothic-gold/30 p-3.5">
                <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                  Total de {currencyName} em circulação
                </p>
                <p className="text-2xl font-mono font-black text-gothic-gold mt-0.5">
                  {totalPointsInCirculation.toLocaleString('pt-BR')}
                </p>
                {topPointHolder && (
                  <p className="text-[11px] text-zinc-400 mt-1 truncate">
                    Líder: <strong className="text-white">{topPointHolder.display_nick}</strong> (
                    {Number(topPointHolder.balance || 0).toLocaleString('pt-BR')})
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-black/45 border border-zinc-800 px-3 py-2">
                  <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                    <Link2 className="w-3 h-3 text-emerald-400" /> Vinculadas
                  </span>
                  <span className="font-mono font-black text-emerald-300 text-base">
                    {linkedWalletsCount}
                  </span>
                </div>
                <div className="rounded-xl bg-black/45 border border-zinc-800 px-3 py-2">
                  <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                    <Link2Off className="w-3 h-3 text-rose-400" /> Sem vínculo
                  </span>
                  <span className="font-mono font-black text-rose-300 text-base">
                    {unlinkedWalletsCount}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Check-in:{' '}
                  <strong className={pointsConfig?.checkin_enabled ? 'text-emerald-300' : 'text-zinc-500'}>
                    {pointsConfig?.checkin_enabled ? 'Ativo' : 'Pausado'}
                  </strong>
                </span>
                <span>
                  Enigma:{' '}
                  <strong className={pointsConfig?.checkin_secret_enabled ? 'text-amber-300' : 'text-zinc-500'}>
                    {pointsConfig?.checkin_secret_enabled ? 'Travado' : 'Livre'}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => jumpToPoints('wallets')}
                className="flex-1 px-3 py-2 rounded-xl bg-amber-950/60 hover:bg-amber-900/60 border border-gothic-gold/45 text-xs font-bold text-gothic-gold inline-flex items-center justify-center gap-1.5"
              >
                <span>Gerenciar Carteiras</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToPoints('ledger')}
                className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200"
              >
                Extrato
              </button>
              <button
                type="button"
                onClick={() => jumpToPoints('jar')}
                className="px-3 py-2 rounded-xl bg-lycoris-950/65 hover:bg-lycoris-900/70 border border-lycoris-500/45 text-xs font-bold text-lycoris-200 inline-flex items-center gap-1"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>Jarro</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToPoints('tcg')}
                className="px-3 py-2 rounded-xl bg-lycoris-950/65 hover:bg-lycoris-900/70 border border-lycoris-500/45 text-xs font-bold text-lycoris-200 inline-flex items-center gap-1"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Lycoris TCG</span>
              </button>
            </div>
          </div>
        )}

        {/* 3. Loja de Pontos */}
        {canPoints && (
          <div className="rounded-3xl bg-zinc-950/90 border border-purple-500/35 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-black text-white flex items-center gap-2">
                    <ShoppingBag className="w-5 h-5 text-purple-300 shrink-0" />
                    <span>Loja de Pontos</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Catálogo, entregas, contas e feedbacks.
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                    shopConfig?.is_active
                      ? 'bg-emerald-950/80 border-emerald-500/45 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  {shopConfig?.is_active ? 'Online' : 'Pausada'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400">Itens ativos</p>
                  <p className="text-lg font-mono font-black text-white">{activeShopItems.length}</p>
                </div>
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400">Resgates pendentes</p>
                  <p className={`text-lg font-mono font-black ${pendingRedemptions.length > 0 ? 'text-purple-300' : 'text-zinc-300'}`}>
                    {pendingRedemptions.length}
                  </p>
                </div>
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400">Vínculos pendentes</p>
                  <p className={`text-lg font-mono font-black ${pendingWalletLinks.length > 0 ? 'text-amber-300' : 'text-zinc-300'}`}>
                    {pendingWalletLinks.length}
                  </p>
                </div>
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400 flex items-center gap-1">
                    <MessageSquareHeart className="w-3 h-3 text-rose-400" /> Feedbacks
                  </p>
                  <p className="text-lg font-mono font-black text-white">{shopFeedbacks.length}</p>
                </div>
              </div>
              {pointsTransfers.length > 0 && (
                <p className="text-[11px] text-zinc-400">
                  {pointsTransfers.length} transferência(s) P2P recente(s) registradas.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'catalog')}
                className="px-2.5 py-1.5 rounded-xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-500/45 text-[11px] font-bold text-purple-200"
              >
                Catálogo
              </button>
              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'redemptions')}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200"
              >
                Histórico
              </button>
              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'accounts')}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200"
              >
                Contas
              </button>
              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'feedbacks')}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200"
              >
                Feedbacks
              </button>
            </div>
          </div>
        )}

        {/* 4. Mensagens PIX */}
        {canPixMessages && (
          <div className="rounded-3xl bg-zinc-950/90 border border-emerald-500/35 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-black text-white flex items-center gap-2">
                    <Zap className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span>Mensagens PIX</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Apoios LivePix de hoje, do mês e mais recente.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/75 border border-emerald-500/40 text-[10px] font-mono font-bold text-emerald-300 whitespace-nowrap shrink-0">
                  {pixMessages.length} total
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-black/55 border border-emerald-500/25 p-3 min-w-0">
                  <p className="text-[10px] text-zinc-400">Arrecadado hoje</p>
                  <p className="text-base sm:text-lg font-mono font-black text-white truncate">
                    R${' '}
                    {pixStats.todayTotal.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                    {pixStats.todayCount} PIX
                  </p>
                </div>
                <div className="rounded-xl bg-black/55 border border-emerald-500/25 p-3 min-w-0">
                  <p className="text-[10px] text-zinc-400">Arrecadado neste mês</p>
                  <p className="text-base sm:text-lg font-mono font-black text-emerald-300 truncate">
                    R${' '}
                    {pixStats.monthTotal.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[10px] font-mono text-emerald-400/70 mt-0.5">
                    {pixStats.monthCount} PIX
                  </p>
                </div>
              </div>

              {latestPix ? (
                <div className="rounded-2xl bg-black/50 border border-zinc-800 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white truncate">{latestPix.sender_nick}</span>
                    <span className="font-mono font-bold text-emerald-300 shrink-0">
                      {latestPix.amount_brl != null
                        ? `R$ ${Number(latestPix.amount_brl).toFixed(2).replace('.', ',')}`
                        : 'PIX'}
                    </span>
                  </div>
                  {latestPix.message && (
                    <p className="text-[11px] text-zinc-400 line-clamp-2">{latestPix.message}</p>
                  )}
                  <p className="text-[10px] font-mono text-zinc-500">
                    {formatShortTime(latestPix.created_at)}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-zinc-500 bg-black/40 border border-zinc-800 rounded-xl p-3">
                  Nenhuma mensagem PIX recebida ainda.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('pix_messages')}
              className="w-full px-3 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/45 text-xs font-bold text-emerald-200 inline-flex items-center justify-center gap-1.5"
            >
              <span>Ver todas as mensagens PIX</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 5. Wheel of Spin */}
        {canWheels && (
          <div className="rounded-3xl bg-zinc-950/90 border border-lycoris-500/35 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-black text-white flex items-center gap-2">
                    <LycorisWheelIcon className="w-6 h-6 rounded-lg shrink-0" />
                    <span>Wheel of Spin</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Roletas ativas, giros e entregas de prêmios.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-lycoris-950/80 border border-lycoris-500/45 text-[10px] font-mono font-bold text-lycoris-200 whitespace-nowrap shrink-0">
                  {wheels.length} roleta(s)
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400">Pendentes</p>
                  <p
                    className={`text-lg font-mono font-black ${
                      wheelSuperWinStats.pendingGroups > 0 ? 'text-rose-300' : 'text-zinc-300'
                    }`}
                  >
                    {wheelSuperWinStats.pendingGroups}
                  </p>
                </div>
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400">Preparo</p>
                  <p className="text-lg font-mono font-black text-amber-300">
                    {wheelSuperWinStats.preparingGroups}
                  </p>
                </div>
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-2.5">
                  <p className="text-[10px] text-zinc-400">Giros</p>
                  <p className="text-lg font-mono font-black text-white">
                    {wheelSuperWinStats.recentSpins}
                  </p>
                </div>
              </div>

              {/* Último ganho com foto em destaque preenchendo a área livre */}
              {latestWheelHighlight ? (() => {
                const h = latestWheelHighlight;
                const isLeg = h.prizeTier === 'legendary';
                const isDia = h.prizeTier === 'diamond';
                const isGold = h.prizeTier === 'gold';
                const isBrz = h.prizeTier === 'bronze';
                const TierIcon = isLeg ? Crown : isDia ? Gem : isGold ? Trophy : Award;
                const cardCls = isLeg
                  ? 'border-white/45 bg-gradient-to-br from-fuchsia-950/35 via-black/70 to-cyan-950/30 hover:border-white/70'
                  : isDia
                  ? 'border-cyan-400/45 bg-gradient-to-br from-cyan-950/35 via-black/70 to-zinc-950/80 hover:border-cyan-300/70'
                  : isGold
                  ? 'border-gothic-gold/50 bg-gradient-to-br from-amber-950/30 via-black/70 to-zinc-950/80 hover:border-gothic-gold/80'
                  : isBrz
                  ? 'border-orange-500/45 bg-gradient-to-br from-orange-950/25 via-black/70 to-zinc-950/80 hover:border-orange-400/70'
                  : 'border-zinc-800 bg-black/45 hover:border-zinc-600';
                const badgeCls = isLeg
                  ? 'lycoris-legendary-badge border-white/50 text-white'
                  : isDia
                  ? 'bg-cyan-950/90 border-cyan-400/60 text-cyan-200'
                  : isGold
                  ? 'bg-amber-950/90 border-gothic-gold/60 text-gothic-gold'
                  : isBrz
                  ? 'bg-orange-950/90 border-orange-500/55 text-orange-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-300';
                const tierLabel = isLeg
                  ? 'Legendary'
                  : isDia
                  ? 'Diamond'
                  : isGold
                  ? 'Ouro'
                  : isBrz
                  ? 'Bronze'
                  : 'Comum';
                const deliveryMeta =
                  h.deliveryStatus === 'delivered'
                    ? { label: 'Entregue', cls: 'text-emerald-300 border-emerald-500/45 bg-emerald-950/75', Icon: CheckCircle2 }
                    : h.deliveryStatus === 'shipped'
                    ? { label: 'Enviado', cls: 'text-violet-300 border-violet-500/45 bg-violet-950/75', Icon: Truck }
                    : h.deliveryStatus === 'preparing'
                    ? { label: 'Em preparo', cls: 'text-sky-300 border-sky-500/45 bg-sky-950/75', Icon: Package }
                    : h.deliveryStatus === 'pending'
                    ? { label: 'Pendente', cls: 'text-amber-300 border-amber-500/45 bg-amber-950/75', Icon: Clock }
                    : null;
                const DelIcon = deliveryMeta?.Icon;

                return (
                  <button
                    type="button"
                    onClick={() => jumpToWheel(h.isSuperWin ? 'prizes' : 'history')}
                    className={`w-full text-left rounded-2xl border p-3 flex items-center gap-3 transition-all ${cardCls}`}
                  >
                    {h.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={h.imageUrl}
                        alt={h.sliceLabel}
                        className="w-16 h-16 rounded-xl object-cover border border-white/15 bg-black/70 shrink-0 shadow-md"
                      />
                    ) : (
                      <div className={`w-16 h-16 rounded-xl border flex items-center justify-center shrink-0 ${badgeCls}`}>
                        <TierIcon className="w-7 h-7" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[9px] font-black uppercase tracking-wider text-zinc-400">
                          Último ganho
                        </span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-black uppercase ${badgeCls}`}>
                          <TierIcon className="w-2.5 h-2.5" />
                          {tierLabel}
                        </span>
                        {deliveryMeta && DelIcon && (
                          <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-[9px] font-bold ${deliveryMeta.cls}`}>
                            <DelIcon className="w-2.5 h-2.5" />
                            {deliveryMeta.label}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-white truncate leading-tight">
                        {h.sliceLabel}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-zinc-400">
                        <span className="truncate">
                          <strong className="text-zinc-200">{h.donorName}</strong> • {h.wheelTitle}
                        </span>
                        <span className="font-mono text-[10px] shrink-0">
                          {formatShortTime(h.createdAt)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })() : (
                <div className="rounded-2xl bg-black/40 border border-dashed border-zinc-800 px-3.5 py-4 text-center text-[11px] text-zinc-500">
                  Nenhum ganho registrado nas roletas ainda.
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => jumpToWheel('wheels')}
                className="flex-1 min-w-[90px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-1.5"
              >
                <Disc3 className="w-3.5 h-3.5 text-lycoris-400" />
                <span>Roletas</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToWheel('prizes')}
                className="flex-1 min-w-[90px] px-3 py-2 rounded-xl bg-lycoris-950/70 hover:bg-lycoris-900/70 border border-lycoris-500/45 text-xs font-bold text-lycoris-100 inline-flex items-center justify-center gap-1.5"
              >
                <Trophy className="w-3.5 h-3.5 text-gothic-gold" />
                <span>Prêmios</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToWheel('history')}
                className="flex-1 min-w-[95px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-1.5"
              >
                <History className="w-3.5 h-3.5 text-sky-400" />
                <span>Histórico</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* FAIXA 3: COMUNIDADE & SITE (compacto / mais apagado sem novidade) */}
      {/* ================================================================= */}
      <section className="space-y-2.5">
        <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 px-1">
          Comunidade &amp; Site
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {canSubmissions && (
            <button
              type="button"
              onClick={() => onNavigateTab('submissions')}
              className={`rounded-2xl border p-3 text-left transition-all ${
                pendingPosts.length > 0
                  ? 'bg-sky-950/40 border-sky-500/55 text-white'
                  : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700'
              }`}
            >
              <ImageIcon className="w-4 h-4 mb-1.5 text-sky-400" />
              <p className="text-xs font-bold truncate">Fotos</p>
              <p className="text-[11px] font-mono">
                {pendingPosts.length > 0 ? `${pendingPosts.length} pendente(s)` : 'Tudo em dia'}
              </p>
            </button>
          )}

          {canComments && (
            <button
              type="button"
              onClick={() => onNavigateTab('comments')}
              className={`rounded-2xl border p-3 text-left transition-all ${
                newCommentsCount > 0
                  ? 'bg-emerald-950/40 border-emerald-500/55 text-white'
                  : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700'
              }`}
            >
              <MessageSquare className="w-4 h-4 mb-1.5 text-emerald-400" />
              <p className="text-xs font-bold truncate">Comentários</p>
              <p className="text-[11px] font-mono">
                {newCommentsCount > 0 ? `${newCommentsCount} novo(s)` : `${allComments.length} total`}
              </p>
            </button>
          )}

          {canPolls && (
            <button
              type="button"
              onClick={() => onNavigateTab('polls')}
              className={`rounded-2xl border p-3 text-left transition-all ${
                activePolls.length > 0
                  ? 'bg-indigo-950/40 border-indigo-500/55 text-white'
                  : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700'
              }`}
            >
              <BarChart3 className="w-4 h-4 mb-1.5 text-indigo-400" />
              <p className="text-xs font-bold truncate">Enquetes</p>
              <p className="text-[11px] font-mono truncate">
                {activePoll
                  ? leadingOption
                    ? `Líder: ${leadingOption.label}`
                    : 'Ativa na Home'
                  : 'Nenhuma ativa'}
              </p>
            </button>
          )}

          {canEvents && (
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className={`rounded-2xl border p-3 text-left transition-all ${
                nextEventWin?.status === 'live'
                  ? 'bg-rose-950/40 border-rose-500/55 text-white'
                  : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700'
              }`}
            >
              <Calendar className="w-4 h-4 mb-1.5 text-rose-400" />
              <p className="text-xs font-bold truncate">Eventos</p>
              <p className="text-[11px] font-mono truncate">
                {nextEventWin?.status === 'live'
                  ? 'Ao vivo agora'
                  : nextEvent
                  ? nextEvent.title
                  : `${events.length} total`}
              </p>
            </button>
          )}

          {canGiveaways && (
            <button
              type="button"
              onClick={() => onNavigateTab('giveaways')}
              className={`rounded-2xl border p-3 text-left transition-all ${
                openGiveaways.length > 0
                  ? 'bg-amber-950/35 border-amber-500/45 text-white'
                  : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700'
              }`}
            >
              <Gift className="w-4 h-4 mb-1.5 text-gothic-gold" />
              <p className="text-xs font-bold truncate">Sorteios</p>
              <p className="text-[11px] font-mono truncate">
                {openGiveaways.length > 0
                  ? `${openGiveaways.length} aberto(s)`
                  : latestGiveaway
                  ? latestGiveaway.title
                  : 'Nenhum aberto'}
              </p>
            </button>
          )}

          {canOverlays && (
            <button
              type="button"
              onClick={() => onNavigateTab('overlays')}
              className="rounded-2xl border p-3 text-left transition-all bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700"
            >
              <Layers className="w-4 h-4 mb-1.5 text-purple-400" />
              <p className="text-xs font-bold truncate">Overlays OBS</p>
              <p className="text-[11px] font-mono">Galeria ao vivo</p>
            </button>
          )}

          {canChatCommands && (
            <button
              type="button"
              onClick={() => onNavigateTab('chat_commands')}
              className="rounded-2xl border p-3 text-left transition-all bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-70 hover:opacity-100 hover:border-zinc-700"
            >
              <Terminal className="w-4 h-4 mb-1.5 text-zinc-300" />
              <p className="text-xs font-bold truncate">Chat Bot</p>
              <p className="text-[11px] font-mono">Comandos</p>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
