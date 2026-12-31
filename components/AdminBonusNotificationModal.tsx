"use client";

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowDownLeft, Coins, RotateCcw, Sparkles, Tag, X } from 'lucide-react';
import { AdminWalletNotification } from '@/lib/types';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey, stripEmojis } from '@/lib/grimoire';
import { GrimoireRelicIcon, LycorisGiftIcon } from './GrimoireIcons';

interface AdminBonusNotificationModalProps {
  open: boolean;
  notifications: AdminWalletNotification[];
  currencyName: string;
  currentBalance: number | null;
  dismissing: boolean;
  onDismiss: () => void;
}

export default function AdminBonusNotificationModal({
  open,
  notifications,
  currencyName,
  currentBalance,
  dismissing,
  onDismiss,
}: AdminBonusNotificationModalProps) {
  const isVisible = Boolean(open && notifications.length > 0);

  // Trava completa de scroll do fundo (desktop + mobile/iOS)
  useEffect(() => {
    if (!isVisible || typeof window === 'undefined' || typeof document === 'undefined') return;
    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevHtmlScrollBehavior = html.style.scrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.overscrollBehavior = prevBodyOverscroll;
      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, scrollY);
      html.style.scrollBehavior = prevHtmlScrollBehavior;
    };
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible || dismissing || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, dismissing, onDismiss]);

  if (!isVisible || typeof document === 'undefined') return null;

  const hasAdminPositive = notifications.some(
    (n) =>
      n.kind === 'points_bonus' ||
      n.kind === 'relic_gift' ||
      n.kind === 'ticket_gift' ||
      n.kind === 'tcg_pack_gift' ||
      n.kind === 'tcg_card_gift'
  );
  const hasNegative = notifications.some((n) => n.kind === 'points_deduct');
  const hasTransfer = notifications.some((n) => n.kind === 'transfer_received');
  const hasRefund = notifications.some((n) => n.kind === 'shop_refund');
  const hasAdminAny = hasAdminPositive || hasNegative;

  const onlyTransfers = hasTransfer && !hasRefund && !hasAdminAny;
  const onlyRefunds = hasRefund && !hasTransfer && !hasAdminAny;
  const isMixed = [hasAdminAny, hasTransfer, hasRefund].filter(Boolean).length > 1;

  const eyebrowLabel = onlyTransfers
    ? 'Transferência entre Jogadores'
    : onlyRefunds
    ? 'Atualização da Loja'
    : isMixed
    ? 'Atualização da Carteira'
    : 'Aviso do Administrador';

  const headerTitle = onlyTransfers
    ? notifications.length > 1
      ? 'Transferências Recebidas!'
      : 'Pontos Recebidos!'
    : onlyRefunds
    ? notifications.length > 1
      ? 'Resgates Estornados'
      : 'Resgate Estornado'
    : isMixed || (hasAdminPositive && hasNegative)
    ? 'Novidades na sua Carteira'
    : hasNegative
    ? 'Ajuste na sua Carteira'
    : notifications.length > 1
    ? 'Bonificações Recebidas!'
    : 'Bonificação Recebida!';

  const headerAccent = onlyTransfers
    ? '#10B981'
    : onlyRefunds
    ? '#38BDF8'
    : hasNegative && !hasAdminPositive && !hasTransfer && !hasRefund
    ? '#F43F5E'
    : '#DAAF37';

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overscroll-none touch-none lycoris-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !dismissing) onDismiss();
      }}
    >
      <div
        style={{
          borderColor: `${headerAccent}88`,
          boxShadow: `0 0 60px -15px ${headerAccent}80`,
        }}
        className="relative w-full max-w-md max-h-[88vh] flex flex-col rounded-3xl bg-gradient-to-b from-[#170b14] via-[#0d0911] to-[#08080c] border-2 overflow-hidden lycoris-modal-panel"
      >
        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                onlyTransfers
                  ? 'bg-emerald-950/85 border-emerald-500/60 text-emerald-300'
                  : onlyRefunds
                  ? 'bg-sky-950/85 border-sky-500/60 text-sky-300'
                  : hasNegative && !hasAdminPositive && !hasTransfer && !hasRefund
                  ? 'bg-rose-950/80 border-rose-500/60 text-rose-300'
                  : 'bg-amber-950/80 border-gothic-gold/60 text-gothic-gold'
              }`}
            >
              {onlyTransfers ? (
                <ArrowDownLeft className="w-5 h-5" />
              ) : onlyRefunds ? (
                <RotateCcw className="w-5 h-5" />
              ) : hasNegative && !hasAdminPositive && !hasTransfer && !hasRefund ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <LycorisGiftIcon className="w-7 h-7" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-gothic-gold shrink-0" />
                {eyebrowLabel}
              </p>
              <h3 className="font-serif text-base sm:text-lg font-black text-white leading-tight">
                {headerTitle}
              </h3>
            </div>
          </div>
          <button
            type="button"
            disabled={dismissing}
            onClick={onDismiss}
            aria-label="Fechar"
            className="w-8 h-8 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Lista Agrupada */}
        <div className="p-4 sm:p-5 space-y-2.5 overflow-y-auto overscroll-contain touch-pan-y">
          {notifications.map((n) => {
            const isDeduct = n.kind === 'points_deduct';
            const isTicket = n.kind === 'ticket_gift';
            const isRelic = n.kind === 'relic_gift';
            const isTcgPack = n.kind === 'tcg_pack_gift';
            const isTcgCard = n.kind === 'tcg_card_gift';
            const isTransfer = n.kind === 'transfer_received';
            const isRefund = n.kind === 'shop_refund';
            const relicMeta =
              n.relic_key && isValidRelicKey(n.relic_key)
                ? GRIMOIRE_RELIC_MAP[n.relic_key]
                : null;

            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-3.5 flex items-start gap-3 ${
                  isDeduct
                    ? 'bg-rose-950/35 border-rose-500/45'
                    : isRefund
                    ? 'bg-sky-950/35 border-sky-500/45'
                    : isTicket || isRelic || isTcgPack || isTcgCard
                    ? 'bg-amber-950/30 border-gothic-gold/45'
                    : 'bg-emerald-950/35 border-emerald-500/45'
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center overflow-hidden shrink-0 ${
                    isDeduct
                      ? 'bg-rose-950/90 border-rose-500/50 text-rose-300'
                      : isRefund
                      ? 'bg-sky-950/90 border-sky-500/50 text-sky-300'
                      : isTicket || isRelic || isTcgPack || isTcgCard
                      ? 'bg-black border-gothic-gold/50 text-gothic-gold'
                      : 'bg-emerald-950/90 border-emerald-500/50 text-emerald-300'
                  }`}
                >
                  {isTcgPack ? (
                    <img
                      src={n.tcg_pack_image_url || '/icons/grimoire/tcg/tcg_pack_closed.webp'}
                      alt="Pacotinho Lycoris TCG"
                      className="w-full h-full object-contain p-0.5"
                    />
                  ) : isTcgCard ? (
                    <Sparkles className="w-4 h-4 text-gothic-gold" />
                  ) : isRelic && n.relic_key ? (
                    <GrimoireRelicIcon
                      relicKey={n.relic_key}
                      className="w-full h-full object-cover"
                    />
                  ) : isTicket ? (
                    <Tag className="w-4 h-4 text-gothic-gold" />
                  ) : isTransfer ? (
                    <ArrowDownLeft className="w-4 h-4 text-emerald-300" />
                  ) : isRefund ? (
                    <RotateCcw className="w-4 h-4 text-sky-300" />
                  ) : isDeduct ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <Coins className="w-4 h-4" />
                  )}
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-white">{stripEmojis(n.title)}</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {n.points_delta !== 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-black border ${
                            n.points_delta > 0
                              ? isRefund
                                ? 'bg-sky-950/90 border-sky-400/55 text-sky-200'
                                : 'bg-emerald-950/90 border-emerald-400/55 text-emerald-300'
                              : 'bg-rose-950/90 border-rose-400/55 text-rose-300'
                          }`}
                        >
                          {n.points_delta > 0 ? '+' : ''}
                          {n.points_delta.toLocaleString('pt-BR')} {currencyName}
                        </span>
                      )}
                      {isTcgPack ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-amber-950/90 border border-gothic-gold/60 text-gothic-gold">
                          +{n.quantity || 1}x {n.tcg_set_name ? `Pacote (${n.tcg_set_name})` : 'Pacotinho TCG'}
                        </span>
                      ) : isTcgCard ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-purple-950/90 border border-purple-400/60 text-purple-100">
                          +{n.quantity || 1}x Carta TCG
                        </span>
                      ) : (isTicket || isRefund) && n.discount_percent ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-amber-950/90 border border-gothic-gold/60 text-gothic-gold">
                          {isTicket && n.quantity && n.quantity > 1 ? `${n.quantity}x ` : ''}-
                          {n.discount_percent}% OFF{isRefund ? ' devolvido' : ''}
                        </span>
                      ) : isRelic ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-amber-950/90 border border-gothic-gold/60 text-gothic-gold">
                          +{n.quantity || 1}x {relicMeta?.shortName || 'Relíquia'}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {n.message && (
                    <p className="text-xs text-zinc-200 leading-snug">{stripEmojis(n.message)}</p>
                  )}
                  <p className="text-[10px] font-mono text-zinc-500">
                    {new Date(n.created_at).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Rodapé com Saldo Atualizado */}
        <div className="px-5 py-4 border-t border-zinc-800/90 bg-black/45 space-y-3 shrink-0">
          {currentBalance !== null && (
            <div className="rounded-xl bg-zinc-950/90 border border-gothic-gold/40 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-400 font-semibold">Saldo atual da carteira:</span>
              <span className="font-mono font-black text-sm text-gothic-gold">
                {currentBalance.toLocaleString('pt-BR')} {currencyName}
              </span>
            </div>
          )}
          <button
            type="button"
            disabled={dismissing}
            onClick={onDismiss}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider shadow-lg transition-all"
          >
            {dismissing ? 'Fechando...' : 'Entendido!'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
