"use client";

import React, { useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Disc3,
  Gem,
  Gift,
  KeyRound,
  Package,
  ShoppingBag,
  Truck,
  Trophy,
} from 'lucide-react';
import { WalletPrizeDeliveryItem } from '@/lib/types';

interface MyPrizesDeliveryCardProps {
  prizes: WalletPrizeDeliveryItem[];
  walletNick?: string | null;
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
  prizes,
  walletNick,
}: MyPrizesDeliveryCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!prizes || prizes.length === 0) return null;

  const visiblePrizes = expanded ? prizes : prizes.slice(0, 4);
  const inProgressCount = prizes.filter((p) => p.delivery_status !== 'delivered').length;

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // silencioso
    }
  };

  return (
    <section
      id="my-prizes-delivery-section"
      className="rounded-3xl bg-gradient-to-br from-lycoris-950/35 via-zinc-950/92 to-amber-950/25 border border-gothic-gold/35 p-5 sm:p-6 space-y-4 backdrop-blur-xl shadow-[0_0_45px_-20px_rgba(218,175,55,0.35)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-gothic-gold/25 to-lycoris-600/25 border border-gothic-gold/50 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5 text-gothic-gold" />
          </div>
          <div>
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

        <div className="flex items-center gap-1.5">
          {inProgressCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1">
              <Truck className="w-3.5 h-3.5 text-amber-400" />
              {inProgressCount} em andamento
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-zinc-900/90 border border-gothic-gold/35 text-[11px] font-mono font-bold text-gothic-gold">
            {prizes.length} {prizes.length === 1 ? 'prêmio' : 'prêmios'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {visiblePrizes.map((prize) => {
          const isWheel = prize.source === 'wheel';
          const steps = isWheel ? WHEEL_STEPS : SHOP_STEPS;
          const activeIdx = isWheel
            ? STATUS_INDEX[prize.delivery_status] ?? 0
            : prize.delivery_status === 'delivered'
            ? 1
            : 0;

          const tierBadge =
            prize.prize_tier === 'diamond'
              ? {
                  label: 'Diamond',
                  cls: 'bg-cyan-950/90 border-cyan-400/65 text-cyan-200',
                  Icon: Gem,
                }
              : prize.prize_tier === 'gold'
              ? {
                  label: 'Ouro',
                  cls: 'bg-amber-950/90 border-gothic-gold/75 text-gothic-gold',
                  Icon: Trophy,
                }
              : prize.prize_tier === 'bronze'
              ? {
                  label: 'Bronze',
                  cls: 'bg-orange-950/90 border-amber-600/75 text-amber-300',
                  Icon: Award,
                }
              : {
                  label: 'Loja',
                  cls: 'bg-lycoris-950/90 border-lycoris-500/70 text-lycoris-200',
                  Icon: ShoppingBag,
                };
          const TierIcon = tierBadge.Icon;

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
              className="rounded-2xl bg-black/55 border border-zinc-800/90 hover:border-gothic-gold/45 p-3.5 sm:p-4 space-y-3 transition-colors"
            >
              <div className="flex items-start gap-3.5">
                {/* Foto do prêmio */}
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden shrink-0 flex items-center justify-center relative">
                  {prize.image_url ? (
                    <img
                      src={prize.image_url}
                      alt={prize.prize_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black">
                      <TierIcon className="w-7 h-7 text-gothic-gold/80" />
                    </div>
                  )}
                </div>

                {/* Título, Origem e Status atual */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${tierBadge.cls}`}
                    >
                      <TierIcon className="w-3 h-3" />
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
                          <Disc3 className="w-3 h-3 text-lycoris-400" />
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

              {/* Etapas de Envio (Stepper visual) */}
              <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                <div className="relative flex items-center justify-between">
                  {/* Linha de fundo */}
                  <div className="absolute left-3 right-3 top-3.5 h-0.5 bg-zinc-800 rounded-full" />
                  {/* Linha de progresso */}
                  <div
                    className={`absolute left-3 top-3.5 h-0.5 rounded-full transition-all duration-500 ${
                      prize.delivery_status === 'delivered'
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
                    const isDeliveredFinal =
                      prize.delivery_status === 'delivered' && idx === steps.length - 1;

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

                {prize.delivery_updated_at && (
                  <p className="text-[10px] text-zinc-500 text-right">
                    Atualizado em{' '}
                    {new Date(prize.delivery_updated_at).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                )}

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

      {prizes.length > 4 && (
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
                <ChevronDown className="w-4 h-4" /> Ver todos os meus prêmios ({prizes.length})
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
