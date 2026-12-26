"use client";

import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  KeyRound,
  Package,
  RotateCcw,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { WalletPrizeDeliveryItem } from '@/lib/types';
import {
  LycorisCrownIcon,
  LycorisDiamondIcon,
  LycorisGiftIcon,
  LycorisMedalIcon,
  LycorisTrophyIcon,
  LycorisWheelIcon,
} from './GrimoireIcons';

interface MyPrizesDeliveryCardProps {
  shopKey: string;
  prizes: WalletPrizeDeliveryItem[];
  walletNick?: string | null;
  onPrizesUpdated?: (nextArchivedIds: string[]) => void;
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

const WHEEL_STEPS = [
  { key: 'pending', label: 'Pendente', Icon: Clock },
  { key: 'preparing', label: 'Em preparo', Icon: Package },
  { key: 'shipped', label: 'Enviado', Icon: Truck },
  { key: 'delivered', label: 'Entregue', Icon: CheckCircle2 },
] as const;

const SHOP_STEPS = [
  { key: 'pending', label: 'Pendente', Icon: Clock },
  { key: 'delivered', label: 'Entregue', Icon: CheckCircle2 },
] as const;

const STATUS_INDEX: Record<string, number> = {
  pending: 0,
  preparing: 1,
  shipped: 2,
  delivered: 3,
};

export default function MyPrizesDeliveryCard({
  shopKey,
  prizes,
  walletNick,
  onPrizesUpdated,
  onNotify,
}: MyPrizesDeliveryCardProps) {
  const [viewTab, setViewTab] = useState<'active' | 'archived'>('active');
  const [expanded, setExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [showArchivedPanel, setShowArchivedPanel] = useState(false);
  const [localArchivedOverride, setLocalArchivedOverride] = useState<Record<string, boolean>>({});

  const normalizedPrizes = useMemo(
    () =>
      (prizes || []).map((p) => ({
        ...p,
        archived:
          Object.prototype.hasOwnProperty.call(localArchivedOverride, p.id)
            ? localArchivedOverride[p.id]
            : Boolean(p.archived),
      })),
    [prizes, localArchivedOverride]
  );

  if (normalizedPrizes.length === 0) return null;

  const activePrizes = normalizedPrizes.filter((p) => !p.archived);
  const archivedPrizes = normalizedPrizes.filter((p) => p.archived);
  const deliverableActiveIds = activePrizes
    .filter((p) => p.delivery_status === 'delivered')
    .map((p) => p.id);
  const inProgressCount = activePrizes.filter((p) => p.delivery_status !== 'delivered').length;

  const handleToggleArchive = async (ids: string[], archived: boolean) => {
    if (ids.length === 0) return;
    setBusyIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
    setLocalArchivedOverride((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        next[id] = archived;
      });
      return next;
    });

    try {
      const res = await fetch('/api/points/wallet/prizes/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          prize_ids: ids,
          archived,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLocalArchivedOverride((prev) => {
          const next = { ...prev };
          ids.forEach((id) => {
            delete next[id];
          });
          return next;
        });
        onNotify?.('error', json?.error || 'Não foi possível atualizar o arquivamento.');
        return;
      }
      if (Array.isArray(json?.archived_prize_ids)) {
        onPrizesUpdated?.(json.archived_prize_ids);
      }
      onNotify?.(
        'success',
        archived
          ? ids.length === 1
            ? 'Prêmio arquivado!'
            : `${ids.length} prêmios entregues arquivados!`
          : 'Prêmio restaurado para Ativos!'
      );
    } catch {
      setLocalArchivedOverride((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          delete next[id];
        });
        return next;
      });
      onNotify?.('error', 'Erro de conexão ao arquivar prêmio.');
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    }
  };

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // silencioso
    }
  };

  // Se todos os prêmios estiverem arquivados e o usuário não abriu os arquivados, recolhe em barra discreta
  if (activePrizes.length === 0 && archivedPrizes.length > 0 && !showArchivedPanel) {
    return (
      <section
        id="my-prizes-delivery-section"
        className="rounded-2xl bg-zinc-950/85 border border-gothic-gold/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 backdrop-blur-xl"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gothic-gold/15 border border-gothic-gold/35 flex items-center justify-center shrink-0">
            <LycorisGiftIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-sm font-bold text-zinc-100 truncate">Meus Prêmios</p>
            <p className="text-[11px] text-zinc-400">
              {archivedPrizes.length}{' '}
              {archivedPrizes.length === 1 ? 'prêmio entregue arquivado' : 'prêmios entregues arquivados'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setViewTab('archived');
            setShowArchivedPanel(true);
          }}
          className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/35 text-xs font-bold text-gothic-gold inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <Archive className="w-3.5 h-3.5" />
          Ver arquivados
        </button>
      </section>
    );
  }

  const currentList = viewTab === 'archived' ? archivedPrizes : activePrizes;
  const visiblePrizes = expanded ? currentList : currentList.slice(0, 4);

  return (
    <section
      id="my-prizes-delivery-section"
      className="rounded-3xl bg-gradient-to-br from-lycoris-950/35 via-zinc-950/92 to-amber-950/25 border border-gothic-gold/35 p-5 sm:p-6 space-y-4 backdrop-blur-xl shadow-[0_0_45px_-20px_rgba(218,175,55,0.35)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-gothic-gold/25 to-lycoris-600/25 border border-gothic-gold/50 flex items-center justify-center shrink-0">
            <LycorisGiftIcon className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-bold text-white flex items-center gap-2 flex-wrap">
              Meus Prêmios &amp; Acompanhamento de Envio
            </h2>
            <p className="text-xs text-zinc-400">
              {walletNick ? (
                <>
                  Prêmios conquistados por <strong className="text-gothic-gold">{walletNick}</strong>{' '}
                  — etapas atualizadas em tempo real pelo streamer.
                </>
              ) : (
                'Acompanhe seus prêmios recebidos e o andamento de entrega em tempo real.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {inProgressCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1">
              <Truck className="w-3.5 h-3.5 text-amber-400" />
              {inProgressCount} em andamento
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-zinc-900/90 border border-gothic-gold/35 text-[11px] font-mono font-bold text-gothic-gold">
            {activePrizes.length} {activePrizes.length === 1 ? 'ativo' : 'ativos'}
          </span>
        </div>
      </div>

      {/* Barra de abas Ativos / Arquivados + botão rápido Arquivar entregues */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
        <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-black/60 border border-zinc-800">
          <button
            type="button"
            onClick={() => {
              setViewTab('active');
              setExpanded(false);
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              viewTab === 'active'
                ? 'bg-gothic-gold text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Ativos ({activePrizes.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setViewTab('archived');
              setExpanded(false);
            }}
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              viewTab === 'archived'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Archive className="w-3 h-3" />
            Arquivados ({archivedPrizes.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {viewTab === 'active' && deliverableActiveIds.length >= 2 && (
            <button
              type="button"
              disabled={deliverableActiveIds.some((id) => busyIds.has(id))}
              onClick={() => handleToggleArchive(deliverableActiveIds, true)}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 hover:border-gothic-gold/45 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Archive className="w-3.5 h-3.5 text-gothic-gold" />
              Arquivar entregues ({deliverableActiveIds.length})
            </button>
          )}
          {activePrizes.length === 0 && showArchivedPanel && (
            <button
              type="button"
              onClick={() => setShowArchivedPanel(false)}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300 inline-flex items-center gap-1"
            >
              <ChevronUp className="w-3.5 h-3.5" /> Recolher
            </button>
          )}
        </div>
      </div>

      {currentList.length === 0 ? (
        <p className="text-xs text-zinc-500 text-center py-6">
          {viewTab === 'archived'
            ? 'Nenhum prêmio arquivado ainda.'
            : 'Todos os seus prêmios entregues foram arquivados.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {visiblePrizes.map((prize) => {
            const isWheel = prize.source === 'wheel';
            const steps = isWheel ? WHEEL_STEPS : SHOP_STEPS;
            const activeIdx = isWheel
              ? STATUS_INDEX[prize.delivery_status] ?? 0
              : prize.delivery_status === 'delivered'
              ? 1
              : 0;
            const isDelivered = prize.delivery_status === 'delivered';
            const isBusy = busyIds.has(prize.id);

            const renderTierIcon = (cls = 'w-3.5 h-3.5') => {
              if (prize.prize_tier === 'legendary') return <LycorisCrownIcon className={cls} />;
              if (prize.prize_tier === 'diamond') return <LycorisDiamondIcon className={cls} />;
              if (prize.prize_tier === 'gold') return <LycorisTrophyIcon className={cls} />;
              if (prize.prize_tier === 'bronze') return <LycorisMedalIcon rank={3} className={cls} />;
              return <ShoppingBag className={cls} />;
            };

            const tierBadge =
              prize.prize_tier === 'legendary'
                ? {
                    label: 'Legendary',
                    cls: 'lycoris-legendary-badge border-white/60',
                  }
                : prize.prize_tier === 'diamond'
                ? {
                    label: 'Diamond',
                    cls: 'bg-cyan-950/90 border-cyan-400/65 text-cyan-200',
                  }
                : prize.prize_tier === 'gold'
                ? {
                    label: 'Ouro',
                    cls: 'bg-amber-950/90 border-gothic-gold/75 text-gothic-gold',
                  }
                : prize.prize_tier === 'bronze'
                ? {
                    label: 'Bronze',
                    cls: 'bg-orange-950/90 border-amber-600/75 text-amber-300',
                  }
                : {
                    label: 'Loja',
                    cls: 'bg-lycoris-950/90 border-lycoris-500/70 text-lycoris-200',
                  };

            const statusPill =
              prize.delivery_status === 'delivered'
                ? {
                    label: 'Entregue',
                    cls: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
                    Icon: CheckCircle2,
                  }
                : prize.delivery_status === 'shipped'
                ? {
                    label: 'Enviado',
                    cls: 'bg-violet-950/80 border-violet-500/50 text-violet-200',
                    Icon: Truck,
                  }
                : prize.delivery_status === 'preparing'
                ? {
                    label: 'Em preparo',
                    cls: 'bg-sky-950/80 border-sky-500/50 text-sky-200',
                    Icon: Package,
                  }
                : {
                    label: 'Pendente',
                    cls: 'bg-amber-950/80 border-amber-500/50 text-amber-200',
                    Icon: Clock,
                  };
            const StatusIcon = statusPill.Icon;

            const progressPercent =
              steps.length > 1 ? Math.round((activeIdx / (steps.length - 1)) * 100) : 100;

            return (
              <div
                key={prize.id}
                className={`rounded-2xl bg-black/55 border p-3.5 sm:p-4 space-y-3 transition-colors ${
                  prize.prize_tier === 'legendary' && !prize.archived
                    ? 'lycoris-legendary-card'
                    : 'border-zinc-800/90 hover:border-gothic-gold/45'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden shrink-0 flex items-center justify-center relative">
                    {prize.image_url ? (
                      <img
                        src={prize.image_url}
                        alt={prize.prize_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black">
                        {renderTierIcon('w-8 h-8')}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${tierBadge.cls}`}
                      >
                        {renderTierIcon('w-3 h-3')}
                        {tierBadge.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusPill.cls}`}
                      >
                        <StatusIcon className="w-3 h-3" />
                        {statusPill.label}
                      </span>
                    </div>

                    <h3 className="font-serif text-sm sm:text-base font-bold text-white leading-snug break-words">
                      {prize.quantity && prize.quantity > 1 ? `${prize.quantity}× ` : ''}
                      {prize.prize_name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        {isWheel ? (
                          <>
                            <LycorisWheelIcon className="w-3.5 h-3.5" />
                            {prize.wheel_title || 'Roleta de Prêmios'}
                          </>
                        ) : (
                          <>
                            <ShoppingBag className="w-3 h-3 text-gothic-gold" />
                            Resgate na Loja
                          </>
                        )}
                      </span>
                      <span>•</span>
                      <span>
                        {new Date(prize.created_at).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Etapas de Envio */}
                <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                  <div className="relative flex items-center justify-between">
                    <div className="absolute left-3 right-3 top-3.5 h-0.5 bg-zinc-800 rounded-full" />
                    <div
                      className={`absolute left-3 top-3.5 h-0.5 rounded-full transition-all duration-500 ${
                        isDelivered
                          ? 'bg-emerald-400'
                          : 'bg-gradient-to-r from-amber-400 via-sky-400 to-violet-400'
                      }`}
                      style={{
                        width: `calc((100% - 1.5rem) * ${progressPercent / 100})`,
                      }}
                    />

                    {steps.map((step, idx) => {
                      const StepIcon = step.Icon;
                      const isCompleted = idx < activeIdx;
                      const isCurrent = idx === activeIdx;
                      const isDeliveredFinal = isDelivered && idx === steps.length - 1;

                      return (
                        <div
                          key={step.key}
                          className="relative z-10 flex flex-col items-center gap-1 min-w-0"
                        >
                          <div
                            className={`w-7 h-7 rounded-full border flex items-center justify-center transition-all ${
                              isDeliveredFinal || isCompleted
                                ? 'bg-emerald-950 border-emerald-400 text-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.35)]'
                                : isCurrent
                                ? 'bg-lycoris-950 border-gothic-gold text-gothic-gold shadow-[0_0_12px_rgba(218,175,55,0.45)]'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-600'
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <StepIcon className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-semibold text-center leading-tight ${
                              isDeliveredFinal || isCompleted
                                ? 'text-emerald-300'
                                : isCurrent
                                ? 'text-white font-bold'
                                : 'text-zinc-500'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {prize.delivery_updated_at ? (
                      <p className="text-[10px] text-zinc-500">
                        Atualizado em{' '}
                        {new Date(prize.delivery_updated_at).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    ) : (
                      <span />
                    )}

                    {isDelivered && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleArchive([prize.id], !prize.archived)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 hover:border-gothic-gold/45 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 transition-colors"
                      >
                        {prize.archived ? (
                          <>
                            <RotateCcw className="w-3 h-3 text-emerald-400" />
                            Restaurar
                          </>
                        ) : (
                          <>
                            <Archive className="w-3 h-3 text-gothic-gold" />
                            Arquivar
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {prize.delivery_code && (
                    <div className="rounded-xl bg-emerald-950/45 border border-emerald-500/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-[11px] text-emerald-200 font-semibold">Código:</span>
                        <code className="text-xs font-mono font-bold text-white bg-black/60 px-2 py-0.5 rounded border border-emerald-500/35 truncate max-w-[180px]">
                          {prize.delivery_code}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(prize.id, prize.delivery_code!)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold inline-flex items-center gap-1"
                      >
                        {copiedId === prize.id ? (
                          <>
                            <Check className="w-3 h-3" /> Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copiar
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {currentList.length > 4 && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/35 text-xs font-bold text-gothic-gold inline-flex items-center gap-1.5 transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-4 h-4" /> Mostrar menos
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" /> Ver todos ({currentList.length})
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
