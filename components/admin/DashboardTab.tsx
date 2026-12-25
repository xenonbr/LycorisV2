"use client";

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  MessageSquare,
  Calendar,
  BarChart3,
  Plus,
  Image as ImageIcon,
  ExternalLink,
  ArrowRight,
  FileEdit,
  Globe,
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
  CheckCircle2,
  XCircle,
  Trophy,
  MessageSquareHeart,
  Package,
  Send,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import { LycorisPetalIcon } from '@/components/GrimoireIcons';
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
import { AdminTabKey, api } from './adminApi';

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
    view: 'wallets' | 'ledger' | 'shop',
    section?: PointsShopFocusSection | null
  ) => void;
  onReloadDashboard?: () => Promise<void> | void;
  showToast?: (msg: string) => void;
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
  onReloadDashboard,
  showToast,
}: DashboardTabProps) {
  const [busyRedemptionId, setBusyRedemptionId] = useState<string | null>(null);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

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
  const canGallery = canAccess('gallery');

  const jumpToPoints = (
    view: 'wallets' | 'ledger' | 'shop',
    section: PointsShopFocusSection | null = null
  ) => {
    if (onNavigatePointsSection) {
      onNavigatePointsSection(view, section);
    } else {
      onNavigateTab('points');
    }
  };

  // Pendências do Sistema de Pontos (Resgates + Vínculos de Carteira)
  const pendingRedemptions = useMemo(
    () => (canPoints ? shopRedemptions.filter((r) => r.status === 'pending') : []),
    [canPoints, shopRedemptions]
  );

  const pendingWalletLinks = useMemo(
    () => (canPoints ? supporterAccounts.filter((a) => a.link_status === 'pending') : []),
    [canPoints, supporterAccounts]
  );

  const linkedAccountsCount = useMemo(
    () => supporterAccounts.filter((a) => a.link_status === 'linked').length,
    [supporterAccounts]
  );

  // Superganhos da Roleta unificados em janelas de 2h aguardando envio
  const wheelSuperWinStats = useMemo(() => {
    if (!canWheels) return { totalGroups: 0, pendingGroups: 0, preparingGroups: 0 };
    let totalGroups = 0;
    let pendingGroups = 0;
    let preparingGroups = 0;
    for (const w of wheels) {
      const groups = groupSuperWinsByWindow(w.super_wins || [], {
        fallbackDonor: 'Giro Manual',
      });
      totalGroups += groups.length;
      for (const g of groups) {
        if (g.delivery_status === 'pending') pendingGroups += 1;
        else if (g.delivery_status === 'preparing') preparingGroups += 1;
      }
    }
    return { totalGroups, pendingGroups, preparingGroups };
  }, [canWheels, wheels]);

  // Próximo evento (prioriza ao vivo, depois próximo futuro; fallback para o mais recente)
  const nextEvent = (() => {
    if (!canEvents || events.length === 0) return null;
    const ranked = [...events].sort((a, b) => {
      const rank = { live: 0, upcoming: 1, ended: 2 } as const;
      const sa = getEventWindowStatus(a, nowMs);
      const sb = getEventWindowStatus(b, nowMs);
      if (rank[sa.status] !== rank[sb.status]) return rank[sa.status] - rank[sb.status];
      return (sa.startMs ?? 0) - (sb.startMs ?? 0);
    });
    return ranked[0] || null;
  })();

  const nextEventWin = nextEvent ? getEventWindowStatus(nextEvent, nowMs) : null;

  // Enquete ativa na Home
  const activePoll = canPolls
    ? polls.find(
        (p) =>
          p.status !== 'draft' &&
          (p.effectivelyActive ?? p.active) &&
          p.show_on_home !== false
      ) || null
    : null;

  const leadingOption = (() => {
    if (!activePoll || !activePoll.options || activePoll.options.length === 0) return null;
    return [...activePoll.options].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))[0] || null;
  })();

  // Sorteio aberto mais recente
  const openGiveaways = canGiveaways ? giveaways.filter((g) => g.status === 'open') : [];
  const latestGiveaway = openGiveaways[0] || giveaways[0] || null;
  const latestWheel = canWheels ? wheels[0] || null : null;
  const latestPix = canPixMessages ? pixMessages[0] || null : null;

  // Total PIX de hoje
  const todayPixStats = useMemo(() => {
    if (!canPixMessages) return { count: 0, total: 0 };
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startMs = startOfToday.getTime();
    let count = 0;
    let total = 0;
    for (const m of pixMessages) {
      const ts = Date.parse(m.created_at);
      if (!Number.isNaN(ts) && ts >= startMs) {
        count += 1;
        total += m.amount_brl != null ? Number(m.amount_brl) : 0;
      }
    }
    return { count, total };
  }, [canPixMessages, pixMessages]);

  const totalPointsInCirculation = supporterPoints.reduce(
    (acc, s) => acc + (Number(s.balance) || 0),
    0
  );
  const topPointHolder = canPoints ? supporterPoints[0] || null : null;
  const currencyName = pointsConfig?.currency_name || 'Pétalas';

  const activeShopItems = useMemo(
    () => shopItems.filter((it) => it.is_active !== false),
    [shopItems]
  );
  const wheelSpinItemsCount = useMemo(
    () => activeShopItems.filter((it) => it.reward_type === 'wheel_spin').length,
    [activeShopItems]
  );
  const variantItemsCount = useMemo(
    () =>
      activeShopItems.filter(
        (it) => it.reward_type !== 'wheel_spin' && Array.isArray(it.variants) && it.variants.length > 0
      ).length,
    [activeShopItems]
  );

  const publicShopHref = shopConfig?.shop_key
    ? `/loja-pontos/${encodeURIComponent(shopConfig.shop_key)}`
    : null;

  const hasPriorityAlerts =
    pendingWalletLinks.length > 0 ||
    pendingRedemptions.length > 0 ||
    wheelSuperWinStats.pendingGroups > 0;

  // Ações rápidas direto no Dashboard (1 clique)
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

  const hasAnyCard =
    canSubmissions ||
    canComments ||
    canEvents ||
    canPolls ||
    canGiveaways ||
    canWheels ||
    canPixMessages ||
    canPoints ||
    canOverlays ||
    canChatCommands;

  return (
    <div className="space-y-6">
      {/* CENTRAL DE NOTIFICAÇÕES & PENDÊNCIAS (Vínculos de Carteira, Resgates Pendentes e Superprêmios) */}
      {hasPriorityAlerts && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-lycoris-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-lycoris-500" />
              </span>
              <h2 className="font-serif text-sm font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-gothic-gold" />
                Notificações &amp; Pendências
              </h2>
            </div>
            <span className="text-[11px] text-zinc-400">
              Resolva em 1 clique ou abra o atalho direto
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* NOTIFICAÇÕES DE VÍNCULO DE CARTEIRA DE PONTOS */}
            {canPoints && pendingWalletLinks.length > 0 && (
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-lycoris-950/60 via-zinc-950/95 to-zinc-950/95 border border-lycoris-500/50 p-5 space-y-3.5 shadow-[0_0_32px_-12px_rgba(225,29,72,0.45)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-lycoris-950 border border-lycoris-500/50 flex items-center justify-center text-lycoris-300 shrink-0">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                        Vínculos de Carteira Pendentes
                        <span className="px-2 py-0.5 rounded-full bg-lycoris-600 text-white text-[10px] font-mono font-extrabold">
                          {pendingWalletLinks.length}
                        </span>
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Apoiadores aguardando aprovação para conectar a carteira de {currencyName}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                  {pendingWalletLinks.slice(0, 5).map((acc) => {
                    const isBusy = busyAccountId === acc.id;
                    return (
                      <div
                        key={acc.id}
                        className="rounded-xl bg-black/55 border border-zinc-800/90 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-white break-words">@{acc.username}</span>
                            <span className="text-zinc-500">→</span>
                            <span className="font-semibold text-gothic-gold break-words">
                              {acc.requested_nick || 'Nick informado'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                            {acc.requested_balance !== null &&
                            acc.requested_balance !== undefined ? (
                              <span className="font-mono text-emerald-300 font-semibold">
                                Saldo: {Number(acc.requested_balance).toLocaleString('pt-BR')}{' '}
                                {currencyName}
                              </span>
                            ) : (
                              <span className="text-amber-300">
                                Selecione a carteira manualmente no painel
                              </span>
                            )}
                            <span>•</span>
                            <span>
                              {new Date(acc.created_at).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickApproveLink(acc)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 disabled:opacity-45 border border-emerald-500/50 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            {acc.requested_supporter_id ? 'Aprovar' : 'Vincular'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickRejectLink(acc)}
                            title="Recusar pedido de vínculo"
                            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/70 disabled:opacity-45 border border-zinc-800 hover:border-red-500/50 text-zinc-400 hover:text-red-300 transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px]">
                  <span className="text-zinc-500">
                    {pendingWalletLinks.length > 5
                      ? `+${pendingWalletLinks.length - 5} outro(s) na fila`
                      : 'Loja de Pontos › Contas & Vínculos'}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToPoints('shop', 'accounts')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-lycoris-300 hover:text-lycoris-200 transition-colors"
                  >
                    <span>Gerenciar vínculos</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* ATALHOS PARA RESGATES DO SISTEMA DE PONTOS PENDENTES */}
            {canPoints && pendingRedemptions.length > 0 && (
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-950/45 via-zinc-950/95 to-zinc-950/95 border border-gothic-gold/55 p-5 space-y-3.5 shadow-[0_0_32px_-12px_rgba(218,175,55,0.4)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-amber-950/80 border border-gothic-gold/50 flex items-center justify-center text-gothic-gold shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                        Resgates Pendentes na Loja
                        <span className="px-2 py-0.5 rounded-full bg-gothic-gold text-black text-[10px] font-mono font-extrabold">
                          {pendingRedemptions.length}
                        </span>
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Prêmios resgatados aguardando entrega para os apoiadores
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                  {pendingRedemptions.slice(0, 5).map((rec) => {
                    const isBusy = busyRedemptionId === rec.id;
                    return (
                      <div
                        key={rec.id}
                        className="rounded-xl bg-black/55 border border-zinc-800/90 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-white break-words">
                              {rec.supporter_nick}
                            </span>
                            <span className="text-zinc-500">→</span>
                            <span className="font-semibold text-gothic-gold break-words">
                              {rec.item_name}
                            </span>
                            {rec.source === 'self_service' && (
                              <span className="px-1.5 py-0.5 rounded-full bg-lycoris-950/80 border border-lycoris-500/45 text-lycoris-200 text-[9px] font-bold">
                                Auto-resgate
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                            <span className="font-mono text-zinc-300">
                              -{Number(rec.price_points || 0).toLocaleString('pt-BR')}{' '}
                              {currencyName}
                            </span>
                            <span>•</span>
                            <span>
                              {new Date(rec.created_at).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {rec.note && (
                              <>
                                <span>•</span>
                                <span className="text-zinc-300 italic break-words">
                                  {rec.note}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => jumpToPoints('shop', 'redemptions')}
                            title="Abrir Histórico de Resgates para enviar código de resgate"
                            className="px-2.5 py-1.5 rounded-lg bg-amber-950/70 hover:bg-amber-900/70 border border-gothic-gold/45 text-gothic-gold text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
                          >
                            <KeyRound className="w-3 h-3" />
                            Código
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickDeliverRedemption(rec)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 disabled:opacity-45 border border-emerald-500/50 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            Entregue
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px]">
                  <span className="text-zinc-500">
                    {pendingRedemptions.length > 5
                      ? `+${pendingRedemptions.length - 5} outro(s) pendente(s)`
                      : 'Loja de Pontos › Histórico de Resgates'}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToPoints('shop', 'redemptions')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-gothic-gold hover:text-amber-300 transition-colors"
                  >
                    <span>Ver todos os pendentes</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* SUPERPRÊMIOS DA ROLETA AGUARDANDO ENTREGA (AGRUPADOS POR 2H) */}
            {canWheels && wheelSuperWinStats.pendingGroups > 0 && (
              <div className="lg:col-span-2 rounded-2xl bg-gradient-to-r from-cyan-950/35 via-zinc-950/95 to-amber-950/30 border border-cyan-500/40 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-cyan-950/80 border border-cyan-400/45 flex items-center justify-center text-cyan-200 shrink-0">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white flex flex-wrap items-center gap-2">
                      <span>
                        {wheelSuperWinStats.pendingGroups}{' '}
                        {wheelSuperWinStats.pendingGroups === 1
                          ? 'pacote de Superprêmio aguardando envio'
                          : 'pacotes de Superprêmios aguardando envio'}
                      </span>
                      {wheelSuperWinStats.preparingGroups > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-950/80 border border-sky-500/40 text-sky-300 text-[10px] font-semibold">
                          +{wheelSuperWinStats.preparingGroups} em preparo
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Ganhos da mesma pessoa em até 2h já estão agrupados em um único pacote na
                      Wheel of Fortune.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('wheels')}
                  className="px-3.5 py-2 rounded-xl bg-cyan-950/80 hover:bg-cyan-900/75 border border-cyan-400/50 text-cyan-100 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <span>Atualizar entregas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Grade de Cards de Resumo (exibe somente módulos ativos para o usuário) */}
      {hasAnyCard && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. Loja de Pontos (NOVIDADES: Resgates, Variações, Spin c/ Limite Diário e Feedbacks) */}
          {canPoints && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/55 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-gothic-gold/10 blur-2xl" />
              <div className="relative z-10 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Loja de Pontos
                      </span>
                      {pendingRedemptions.length > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/85 border border-gothic-gold/60 text-gothic-gold text-[10px] font-bold uppercase">
                          <Clock className="w-2.5 h-2.5" />
                          {pendingRedemptions.length} pendente
                          {pendingRedemptions.length > 1 ? 's' : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/75 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                          Resgates em dia
                        </span>
                      )}
                    </div>
                    <h3 className="font-serif text-lg font-bold text-white truncate">
                      {shopConfig?.shop_title || 'Loja de Pontos'}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      <strong className="text-zinc-200">{activeShopItems.length}</strong>{' '}
                      {activeShopItems.length === 1 ? 'item ativo' : 'itens ativos'}
                      {variantItemsCount > 0 ? ` • ${variantItemsCount} c/ variações` : ''}
                      {wheelSpinItemsCount > 0 ? ` • ${wheelSpinItemsCount} giro roleta` : ''}
                      {' • '}
                      <strong className="text-zinc-200">{shopFeedbacks.length}</strong>{' '}
                      {shopFeedbacks.length === 1 ? 'feedback' : 'feedbacks'}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/45 flex items-center justify-center text-gothic-gold shrink-0">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                </div>

                {/* Mini-atalhos internos da Loja */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => jumpToPoints('shop', 'redemptions')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      pendingRedemptions.length > 0
                        ? 'bg-amber-950/75 hover:bg-amber-900/75 border-gothic-gold/55 text-gothic-gold'
                        : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                    }`}
                  >
                    <Package className="w-3 h-3" />
                    Resgates ({pendingRedemptions.length} pend.)
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToPoints('shop', 'feedbacks')}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    <MessageSquareHeart className="w-3 h-3 text-lycoris-400" />
                    Feedbacks ({shopFeedbacks.length})
                  </button>
                  {publicShopHref && (
                    <Link
                      href={publicShopHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3 text-gothic-gold" />
                      Ver Loja
                    </Link>
                  )}
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500 font-mono truncate">
                  {shopConfig?.shop_key ? `/loja-pontos/${shopConfig.shop_key}` : 'Loja de Pontos'}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToPoints('shop', 'catalog')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors shrink-0"
                >
                  <span>Gerenciar loja</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 2. Sistema de Pontos, Carteiras & Transferências P2P */}
          {canPoints && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Sistema de Pontos &amp; Carteiras
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/40 text-gothic-gold text-[10px] font-bold uppercase">
                        {supporterPoints.length}{' '}
                        {supporterPoints.length === 1 ? 'carteira' : 'carteiras'}
                      </span>
                      {pendingWalletLinks.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/60 text-lycoris-200 text-[10px] font-bold uppercase">
                          <Bell className="w-2.5 h-2.5" />
                          {pendingWalletLinks.length} vínculo
                          {pendingWalletLinks.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <h3 className="font-serif text-lg font-bold text-gothic-gold truncate flex items-center gap-1.5">
                      {pointsConfig?.currency_icon_url ? (
                        <img
                          src={pointsConfig.currency_icon_url}
                          alt={currencyName}
                          className="w-5 h-5 object-contain shrink-0"
                        />
                      ) : (
                        <LycorisPetalIcon className="w-4 h-4" />
                      )}
                      <span className="truncate">
                        {totalPointsInCirculation.toLocaleString('pt-BR')} {currencyName}
                      </span>
                    </h3>
                    <p className="text-xs text-zinc-400 truncate">
                      {topPointHolder
                        ? `Líder: ${topPointHolder.display_nick} (${Number(
                            topPointHolder.balance
                          ).toLocaleString('pt-BR')})`
                        : 'Converta PIX em pontos para sua Loja de Pontos.'}
                      {' • '}
                      {linkedAccountsCount} conta{linkedAccountsCount === 1 ? '' : 's'} vinculada
                      {linkedAccountsCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold shrink-0">
                    <Coins className="w-5 h-5" />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => jumpToPoints('shop', 'accounts')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      pendingWalletLinks.length > 0
                        ? 'bg-lycoris-950/80 hover:bg-lycoris-900/75 border-lycoris-500/60 text-lycoris-200'
                        : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                    Vínculos ({pendingWalletLinks.length} pend.)
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToPoints('shop', 'accounts')}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    <Send className="w-3 h-3 text-sky-400" />
                    P2P ({pointsTransfers.length})
                  </button>
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Sistema de Pontos
                </span>
                <button
                  type="button"
                  onClick={() => jumpToPoints('wallets', null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Gerenciar carteiras</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 3. Wheel of Fortune (com status de Superprêmios agrupados 2h) */}
          {canWheels && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Wheel of Fortune
                    </span>
                    {latestWheel?.livepix_enabled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                        LivePix ON
                      </span>
                    )}
                    {wheelSuperWinStats.pendingGroups > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold text-[10px] font-bold uppercase">
                        <Trophy className="w-2.5 h-2.5" />
                        {wheelSuperWinStats.pendingGroups} entrega
                        {wheelSuperWinStats.pendingGroups > 1 ? 's' : ''} pend.
                      </span>
                    )}
                  </div>
                  {latestWheel ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {latestWheel.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {latestWheel.slices.length} fatias • {wheels.length}{' '}
                        {wheels.length === 1 ? 'roleta' : 'roletas'}
                        {wheelSuperWinStats.totalGroups > 0
                          ? ` • ${wheelSuperWinStats.totalGroups} pacote(s) de Superganhos (2h)`
                          : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">
                      Nenhuma Wheel of Fortune criada ainda.
                    </p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/45 flex items-center justify-center text-gothic-gold shrink-0">
                  <Disc3 className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Multi-Giro Gacha • Trava de % • Entregas 2h
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('wheels')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors shrink-0"
                >
                  <span>Gerenciar roletas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 4. Mensagens PIX (com resumo de hoje + filtro de intervalo) */}
          {canPixMessages && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-emerald-500/45 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Mensagens PIX
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                      {pixMessages.length} {pixMessages.length === 1 ? 'registro' : 'registros'}
                    </span>
                    {todayPixStats.count > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/75 border border-gothic-gold/45 text-gothic-gold text-[10px] font-mono font-bold">
                        Hoje: R$ {todayPixStats.total.toFixed(2).replace('.', ',')}
                      </span>
                    )}
                  </div>
                  {latestPix ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {latestPix.sender_nick}
                        {latestPix.amount_brl != null
                          ? ` • R$ ${Number(latestPix.amount_brl).toFixed(2).replace('.', ',')}`
                          : ''}
                      </h3>
                      <p className="text-xs text-zinc-400 truncate">
                        {latestPix.message || '(Apoio sem mensagem de texto)'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">
                      Nenhuma mensagem PIX registrada ainda.
                    </p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Zap className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Filtro por intervalo de datas e exportação CSV
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('pix_messages')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors shrink-0"
                >
                  <span>Ver mensagens</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 5. Fotos aguardando aprovação */}
          {canSubmissions && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-lycoris-600/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-lycoris-600/10 blur-2xl" />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Fotos aguardando aprovação
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-serif text-3xl sm:text-4xl font-bold text-white">
                      {pendingPosts.length}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        pendingPosts.length > 0 ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {pendingPosts.length > 0 ? 'pendentes de revisão' : 'tudo em dia'}
                    </span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-lycoris-950/80 border border-lycoris-700/50 flex items-center justify-center text-lycoris-400 shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">Galeria &rsaquo; Aprovar Fotos</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('submissions')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-lycoris-400 hover:text-lycoris-300 transition-colors"
                >
                  <span>Revisar fila</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 6. Comentários na moderação */}
          {canComments && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/45 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-gothic-gold/10 blur-2xl" />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Comentários na moderação
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-serif text-3xl sm:text-4xl font-bold text-white">
                      {allComments.length}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {allComments.length === 1
                        ? 'comentário registrado'
                        : 'comentários registrados'}
                    </span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold shrink-0">
                  <MessageSquare className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">Galeria &rsaquo; Moderação</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('comments')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Abrir moderação</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 7. Próximo evento */}
          {canEvents && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-lycoris-600/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Próximo Evento
                    </span>
                    {nextEvent &&
                      (nextEvent.status === 'draft' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-300 text-[10px] font-bold uppercase">
                          <FileEdit className="w-2.5 h-2.5" /> Rascunho
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                          <Globe className="w-2.5 h-2.5" /> Publicado
                        </span>
                      ))}
                  </div>

                  {nextEvent ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {nextEvent.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {nextEvent.date} • {nextEventWin?.timeRangeLabel || nextEvent.time}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">Nenhum evento cadastrado ainda.</p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-lycoris-950/80 border border-lycoris-700/50 flex items-center justify-center text-lycoris-400 shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  {events.length} {events.length === 1 ? 'evento no total' : 'eventos no total'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('events')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-lycoris-400 hover:text-lycoris-300 transition-colors"
                >
                  <span>Gerenciar eventos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 8. Enquete ativa na Home */}
          {canPolls && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-emerald-500/45 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Enquete ativa na Home
                      </span>
                      {activePoll && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Ativa
                        </span>
                      )}
                    </div>
                    {activePoll ? (
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {activePoll.title}
                      </h3>
                    ) : (
                      <p className="text-sm text-zinc-500 pt-1">
                        Nenhuma enquete ativa na página inicial.
                      </p>
                    )}
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                </div>

                {activePoll && leadingOption && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300 truncate">
                        Líder: <strong className="text-white">{leadingOption.label}</strong>
                      </span>
                      <span className="font-mono text-zinc-400 shrink-0">
                        {leadingOption.percentage ?? 0}% • {activePoll.totalVotes ?? 0}{' '}
                        {(activePoll.totalVotes ?? 0) === 1 ? 'voto' : 'votos'}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-lycoris-600 to-lycoris-400 transition-all duration-500"
                        style={{ width: `${leadingOption.percentage ?? 0}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Enquete / Votação
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('polls')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors"
                >
                  <span>Gerenciar enquetes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 9. Sorteios & Giveaways */}
          {canGiveaways && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Sorteios &amp; Roleta OBS
                    </span>
                    {openGiveaways.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {openGiveaways.length} aberto{openGiveaways.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  {latestGiveaway ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {latestGiveaway.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {latestGiveaway.eligible_count ?? 0}{' '}
                        {(latestGiveaway.eligible_count ?? 0) === 1
                          ? 'participante elegível'
                          : 'participantes elegíveis'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">Nenhum sorteio criado ainda.</p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/45 flex items-center justify-center text-gothic-gold shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Giro dramático com suspense • Anti-clone
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('giveaways')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Gerenciar sorteios</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 10. Galeria de Overlays OBS */}
          {canOverlays && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-lycoris-500/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Galeria de Overlays OBS
                  </span>
                  <h3 className="font-serif text-lg font-bold text-white truncate">
                    Metas, Timer, Alertas &amp; Widgets
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Personalize cores ao vivo, simule PIX com nome/valor e copie links OBS.
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-lycoris-950/70 border border-lycoris-600/50 flex items-center justify-center text-gothic-gold shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Galeria de Overlays
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('overlays')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Abrir galeria</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 11. Comandos de Chat (TikTok Live) */}
          {canChatCommands && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-pink-500/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Comandos de Chat
                  </span>
                  <h3 className="font-serif text-lg font-bold text-white truncate">
                    !pontos &amp; !rank no Chat da Live
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Configure gatilhos do chat, cooldown anti-spam, tempo na tela e teste no OBS.
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-pink-950/70 border border-pink-600/50 flex items-center justify-center text-pink-300 shrink-0">
                  <Terminal className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Comandos de Chat
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('chat_commands')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Configurar comandos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bloco Compacto de Ações Rápidas (somente módulos liberados para a conta) */}
      <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-5 backdrop-blur-md space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-300">
          <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
          <span>Ações Rápidas</span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {canPoints && (
            <>
              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'redemptions')}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-all ${
                  pendingRedemptions.length > 0
                    ? 'bg-amber-950/70 hover:bg-amber-900/75 border-gothic-gold/65 text-gothic-gold shadow-[0_0_20px_-8px_rgba(218,175,55,0.65)]'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                Resgates Pendentes
                {pendingRedemptions.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-gothic-gold text-black text-[10px] font-mono font-extrabold leading-none">
                    {pendingRedemptions.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'accounts')}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-all ${
                  pendingWalletLinks.length > 0
                    ? 'bg-lycoris-950/80 hover:bg-lycoris-900/80 border-lycoris-500/70 text-lycoris-100 shadow-[0_0_20px_-8px_rgba(225,29,72,0.7)]'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                }`}
              >
                <Link2 className="w-3.5 h-3.5 text-lycoris-400" />
                Vínculos de Carteira
                {pendingWalletLinks.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-lycoris-500 text-white text-[10px] font-mono font-extrabold leading-none">
                    {pendingWalletLinks.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'catalog')}
                className="px-4 py-2.5 rounded-xl bg-amber-950/45 hover:bg-amber-900/60 border border-gothic-gold/45 text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-all"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Loja de Pontos
              </button>

              <button
                type="button"
                onClick={() => jumpToPoints('shop', 'feedbacks')}
                className="px-4 py-2.5 rounded-xl bg-lycoris-950/45 hover:bg-lycoris-900/60 border border-lycoris-500/45 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
              >
                <MessageSquareHeart className="w-3.5 h-3.5 text-gothic-gold" />
                Feedbacks de Prêmios
              </button>
            </>
          )}

          {canEvents && (
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="px-4 py-2.5 rounded-xl bg-lycoris-600/20 hover:bg-lycoris-600/35 border border-lycoris-500/50 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Plus className="w-3.5 h-3.5 text-lycoris-400" />
              Novo Evento
            </button>
          )}
          {canPolls && (
            <button
              type="button"
              onClick={() => onNavigateTab('polls')}
              className="px-4 py-2.5 rounded-xl bg-amber-950/50 hover:bg-amber-900/60 border border-gothic-gold/45 text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Nova Enquete
            </button>
          )}
          {canGiveaways && (
            <button
              type="button"
              onClick={() => onNavigateTab('giveaways')}
              className="px-4 py-2.5 rounded-xl bg-amber-950/40 hover:bg-amber-900/55 border border-gothic-gold/45 text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Gift className="w-3.5 h-3.5" />
              Novo Sorteio
            </button>
          )}
          {canWheels && (
            <button
              type="button"
              onClick={() => onNavigateTab('wheels')}
              className="px-4 py-2.5 rounded-xl bg-lycoris-950/50 hover:bg-lycoris-900/60 border border-lycoris-500/50 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Disc3 className="w-3.5 h-3.5 text-gothic-gold" />
              Wheel of Fortune
            </button>
          )}
          {canPixMessages && (
            <button
              type="button"
              onClick={() => onNavigateTab('pix_messages')}
              className="px-4 py-2.5 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-500/45 text-emerald-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Zap className="w-3.5 h-3.5 text-emerald-400" />
              Mensagens PIX
            </button>
          )}
          {canOverlays && (
            <button
              type="button"
              onClick={() => onNavigateTab('overlays')}
              className="px-4 py-2.5 rounded-xl bg-lycoris-950/50 hover:bg-lycoris-900/60 border border-lycoris-500/50 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Layers className="w-3.5 h-3.5 text-gothic-gold" />
              Galeria de Overlays
            </button>
          )}
          {canGallery && (
            <button
              type="button"
              onClick={() => onNavigateTab('gallery')}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <ImageIcon className="w-3.5 h-3.5 text-rose-300" />
              Adicionar Foto
            </button>
          )}
          {canPoints && publicShopHref && (
            <Link
              href={publicShopHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/40 hover:border-gothic-gold text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir Loja Pública
            </Link>
          )}
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white text-xs font-semibold inline-flex items-center gap-2 transition-all"
          >
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
            Ver Site Público
          </Link>
        </div>
      </div>
    </div>
  );
}
