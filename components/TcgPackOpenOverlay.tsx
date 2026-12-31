"use client";

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Layers,
  PackageCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  TCG_ASSETS,
  TCG_RARITY_META,
  getTcgLimitedBadgeMeta,
  type TcgOpenedCard,
} from '@/lib/tcg';
import {
  getHighestRarity,
  isTcgAudioMuted,
  playCardFlipSfx,
  playCardRevealSfx,
  playCardSuspenseSfx,
  playPackTearSfx,
  setTcgAudioMuted,
  subscribeTcgAudioMuted,
} from '@/lib/tcgAudio';
import TcgInteractiveCard3D from './TcgInteractiveCard3D';

export interface TcgPackOpenOverlayProps {
  open: boolean;
  packId: string | null;
  packLabel?: string;
  packClosedUrl?: string | null;
  packOpenUrl?: string | null;
  cardsCount?: number;
  shopKey: string;
  currencyName: string;
  remainingPacksCount?: number;
  onClose: () => void;
  onOpened?: (cards: TcgOpenedCard[]) => void;
  onOpenNext?: () => void;
  onQuickDisenchant?: (card: TcgOpenedCard) => Promise<void> | void;
}

type OverlayPhase = 'sealed' | 'tearing' | 'stack' | 'summary';

export default function TcgPackOpenOverlay({
  open,
  packId,
  packLabel = 'Pacotinho Lycoris TCG',
  packClosedUrl,
  packOpenUrl,
  cardsCount = 3,
  shopKey,
  currencyName,
  remainingPacksCount = 0,
  onClose,
  onOpened,
  onOpenNext,
  onQuickDisenchant,
}: TcgPackOpenOverlayProps) {
  const [phase, setPhase] = useState<OverlayPhase>('sealed');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openedCards, setOpenedCards] = useState<TcgOpenedCard[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealedFlags, setRevealedFlags] = useState<boolean[]>([]);
  const [suspenseRarity, setSuspenseRarity] = useState<string | null>(null);
  const [disenchantingId, setDisenchantingId] = useState<string | null>(null);
  const [disenchantedIds, setDisenchantedIds] = useState<Record<string, boolean>>({});
  const [reducedMotion, setReducedMotion] = useState(false);
  const [muted, setMuted] = useState(false);
  const revealTimerRef = useRef<number | null>(null);
  const cancelSuspenseSfxRef = useRef<(() => void) | null>(null);

  const clearPendingReveal = () => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (cancelSuspenseSfxRef.current) {
      cancelSuspenseSfxRef.current();
      cancelSuspenseSfxRef.current = null;
    }
  };

  useEffect(() => {
    setMuted(isTcgAudioMuted());
    return subscribeTcgAudioMuted(setMuted);
  }, []);

  useEffect(() => {
    return () => {
      clearPendingReveal();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  useEffect(() => {
    clearPendingReveal();
    if (!open || !packId) {
      setPhase('sealed');
      setErrorMsg(null);
      setOpenedCards([]);
      setCurrentIdx(0);
      setRevealedFlags([]);
      setSuspenseRarity(null);
      setDisenchantingId(null);
      setDisenchantedIds({});
      return;
    }
    setPhase('sealed');
    setErrorMsg(null);
    setOpenedCards([]);
    setCurrentIdx(0);
    setRevealedFlags([]);
    setSuspenseRarity(null);
    setDisenchantedIds({});
  }, [open, packId]);

  // Trava scroll atrás (desktop + mobile / iOS Safari)
  useEffect(() => {
    if (!open || !packId || typeof window === 'undefined') return;
    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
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
      window.scrollTo(0, scrollY);
    };
  }, [open, packId]);

  if (!open || !packId || typeof document === 'undefined') return null;

  const handleTearPack = async () => {
    if (phase !== 'sealed') return;
    playPackTearSfx();
    setPhase('tearing');
    setErrorMsg(null);

    try {
      const [res] = await Promise.all([
        fetch('/api/points/wallet/tcg/open-pack', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shop_key: shopKey, pack_id: packId }),
        }),
        new Promise((r) => setTimeout(r, reducedMotion ? 120 : 620)),
      ]);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok || !Array.isArray(json?.cards)) {
        setErrorMsg(json?.error || 'Não foi possível abrir o pacotinho.');
        setPhase('sealed');
        return;
      }

      const cards = json.cards as TcgOpenedCard[];
      // Preload das artes reveladas apenas DEPOIS do rasgo (zero spoiler antes!)
      cards.forEach((c) => {
        if (!c.image_url) return;
        const img = new window.Image();
        img.src = c.image_url;
      });

      setOpenedCards(cards);
      setRevealedFlags(cards.map(() => false));
      setCurrentIdx(0);
      setPhase('stack');
      onOpened?.(cards);
    } catch {
      setErrorMsg('Erro de conexão ao abrir o pacotinho.');
      setPhase('sealed');
    }
  };

  const currentCard = openedCards[currentIdx] || null;
  const isCurrentRevealed = Boolean(revealedFlags[currentIdx]);

  const handleFlipCurrent = () => {
    if (!currentCard || isCurrentRevealed || suspenseRarity) return;
    const meta = TCG_RARITY_META[currentCard.rarity];
    const delay = reducedMotion ? 0 : meta.revealDelayMs;
    playCardFlipSfx();

    if (delay > 0) {
      clearPendingReveal();
      setSuspenseRarity(currentCard.rarity);
      cancelSuspenseSfxRef.current = playCardSuspenseSfx(currentCard.rarity, delay);
      revealTimerRef.current = window.setTimeout(() => {
        revealTimerRef.current = null;
        cancelSuspenseSfxRef.current = null;
        setSuspenseRarity(null);
        setRevealedFlags((prev) => prev.map((v, i) => (i === currentIdx ? true : v)));
        playCardRevealSfx(currentCard.rarity);
      }, delay);
    } else {
      setRevealedFlags((prev) => prev.map((v, i) => (i === currentIdx ? true : v)));
      playCardRevealSfx(currentCard.rarity);
    }
  };

  const handleManualRevealCurrent = () => {
    if (!currentCard || isCurrentRevealed) return;
    clearPendingReveal();
    setSuspenseRarity(null);
    setRevealedFlags((prev) => prev.map((v, i) => (i === currentIdx ? true : v)));
    playCardRevealSfx(currentCard.rarity);
  };

  const handleNextCard = () => {
    playCardFlipSfx();
    if (currentIdx + 1 < openedCards.length) {
      setCurrentIdx((i) => i + 1);
    } else {
      setPhase('summary');
    }
  };

  const handleRevealAll = () => {
    clearPendingReveal();
    const unrevealedRarities = openedCards
      .filter((_, i) => !revealedFlags[i])
      .map((c) => c.rarity);
    const pool =
      unrevealedRarities.length > 0
        ? unrevealedRarities
        : openedCards.map((c) => c.rarity);
    if (pool.length > 0) {
      playCardRevealSfx(getHighestRarity(pool));
    }
    setSuspenseRarity(null);
    setRevealedFlags(openedCards.map(() => true));
    setPhase('summary');
  };

  const handleQuickDisenchant = async (card: TcgOpenedCard) => {
    if (!onQuickDisenchant || disenchantingId || disenchantedIds[card.id]) return;
    setDisenchantingId(card.id);
    try {
      await onQuickDisenchant(card);
      setDisenchantedIds((prev) => ({ ...prev, [card.id]: true }));
    } finally {
      setDisenchantingId(null);
    }
  };

  const currentMeta = currentCard ? TCG_RARITY_META[currentCard.rarity] : null;
  const revealAnimCls =
    currentCard && isCurrentRevealed
      ? currentCard.rarity === 'legendary'
        ? 'lycoris-tcg-reveal-legendary'
        : currentCard.rarity === 'epic'
        ? 'lycoris-tcg-reveal-epic'
        : currentCard.rarity === 'rare'
        ? 'lycoris-tcg-reveal-rare'
        : ''
      : '';

  const canClose = phase !== 'tearing';

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-md overscroll-none touch-none lycoris-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose && phase !== 'stack') onClose();
      }}
    >
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto overscroll-contain touch-pan-y rounded-3xl bg-gradient-to-b from-[#140912] via-[#0b0810] to-[#07070b] border border-gothic-gold/40 p-5 sm:p-6 shadow-[0_0_80px_-20px_rgba(225,29,72,0.65)]">
        <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTcgAudioMuted(!muted)}
            aria-label={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
            title={muted ? 'Ativar som' : 'Silenciar som'}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
              muted
                ? 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-700 text-zinc-500'
                : 'bg-zinc-900/90 hover:bg-zinc-800 border-gothic-gold/45 text-gothic-gold'
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          {canClose && (
            <button
              type="button"
              onClick={() => {
                clearPendingReveal();
                onClose();
              }}
              aria-label="Fechar"
              className="w-8 h-8 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* FASE 1 & 2: PACOTINHO LACRADO / RASGANDO (NEUTRO — ZERO SPOILER) */}
        {(phase === 'sealed' || phase === 'tearing') && (
          <div className="flex flex-col items-center text-center space-y-4 py-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lycoris-950/85 border border-lycoris-500/50 text-[10px] font-black uppercase tracking-widest text-lycoris-200">
              <Layers className="w-3.5 h-3.5 text-gothic-gold" />
              {packLabel}
            </span>

            <button
              type="button"
              disabled={phase === 'tearing'}
              onClick={handleTearPack}
              className="relative w-[220px] sm:w-[260px] aspect-[3/4] flex items-center justify-center focus:outline-none group"
              aria-label="Rasgar pacotinho"
            >
              <div className="pointer-events-none absolute inset-6 rounded-full bg-lycoris-600/20 blur-3xl group-hover:bg-gothic-gold/25 transition-colors" />
              <img
                src={
                  phase === 'tearing'
                    ? packOpenUrl || packClosedUrl || TCG_ASSETS.packOpen
                    : packClosedUrl || TCG_ASSETS.packClosed
                }
                alt={phase === 'tearing' ? 'Pacotinho abrindo' : 'Pacotinho fechado'}
                draggable={false}
                className={`relative z-10 w-full h-full object-contain drop-shadow-[0_22px_36px_rgba(0,0,0,0.85)] transition-transform ${
                  phase === 'tearing'
                    ? 'lycoris-tcg-pack-tear'
                    : 'lycoris-tcg-pack-float group-hover:scale-[1.04]'
                }`}
              />
            </button>

            {errorMsg && (
              <div className="w-full max-w-sm rounded-xl bg-rose-950/75 border border-rose-500/55 px-3.5 py-2 text-xs text-rose-200 inline-flex items-center justify-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-1">
              <h3 className="font-serif text-xl sm:text-2xl font-black text-white">
                {phase === 'tearing' ? 'Rasgando o lacre carmesim...' : 'Seu pacotinho está lacrado'}
              </h3>
              <p className="text-xs text-zinc-400">
                {phase === 'tearing'
                  ? 'Preparando as cartas do destino.'
                  : `Contém ${cardsCount} ${cardsCount === 1 ? 'carta misteriosa' : 'cartas misteriosas'}. Toque para revelar.`}
              </p>
            </div>

            <button
              type="button"
              disabled={phase === 'tearing'}
              onClick={handleTearPack}
              className="w-full max-w-xs py-3 px-6 rounded-2xl bg-gradient-to-r from-amber-600 via-lycoris-600 to-amber-600 hover:brightness-110 disabled:opacity-60 text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg"
            >
              <Sparkles className="w-4 h-4" />
              {phase === 'tearing' ? 'Abrindo...' : 'Rasgar Pacotinho'}
            </button>
          </div>
        )}

        {/* FASE 3: REVELAÇÃO CARTA-A-CARTA COM GIRO 3D 360° & EFEITO POR RARIDADE */}
        {phase === 'stack' && currentCard && currentMeta && (() => {
          const currentLimited = getTcgLimitedBadgeMeta(currentCard);
          return (
            <div className="flex flex-col items-center text-center space-y-4 py-1">
              <div className="w-full flex items-center justify-between gap-2 pr-20">
                <span className="px-3 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-[11px] font-mono font-bold text-zinc-200">
                  Carta {currentIdx + 1} / {openedCards.length}
                </span>
                <button
                  type="button"
                  onClick={handleRevealAll}
                  className="text-[11px] font-bold text-zinc-400 hover:text-gothic-gold transition-colors underline underline-offset-4"
                >
                  Revelar todas
                </button>
              </div>

              {/* Palco 3D interativo da carta (arte limpa, zero overlay sobre a foto) */}
              <div className="relative flex items-center justify-center py-2">
                {isCurrentRevealed && (
                  <div
                    className="pointer-events-none absolute inset-4 rounded-3xl blur-3xl opacity-55 transition-all duration-500"
                    style={{
                      background: currentMeta.isChameleon
                        ? 'conic-gradient(from 45deg, #f43f5e, #fbbf24, #34d399, #38bdf8, #a855f7, #f43f5e)'
                        : currentMeta.colorHex,
                    }}
                  />
                )}

                <div
                  className={`relative z-10 ${
                    suspenseRarity ? 'animate-pulse scale-[1.03]' : ''
                  } ${revealAnimCls}`}
                >
                  <TcgInteractiveCard3D
                    key={`${currentCard.id}-${currentIdx}`}
                    imageUrl={currentCard.image_url}
                    alt={isCurrentRevealed ? currentCard.name : 'Carta misteriosa Lycoris TCG'}
                    rarity={currentCard.rarity}
                    initialFace="back"
                    revealed={isCurrentRevealed}
                    interactionDisabled={Boolean(suspenseRarity)}
                    onReveal={handleManualRevealCurrent}
                    onRequestReveal={handleFlipCurrent}
                    sizeClassName="w-[235px] sm:w-[270px]"
                    customHintText={
                      suspenseRarity
                        ? 'Revelando aura...'
                        : isCurrentRevealed
                        ? 'Arraste 360° · toque para virar'
                        : 'Arraste para virar em 3D · ou toque'
                    }
                  />
                </div>
              </div>

              <div className="space-y-3 w-full max-w-sm">
                {!isCurrentRevealed ? (
                  <button
                    type="button"
                    onClick={handleFlipCurrent}
                    disabled={Boolean(suspenseRarity)}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 disabled:opacity-70 text-white text-sm font-black uppercase tracking-wider shadow-lg"
                  >
                    {suspenseRarity ? 'Revelando aura...' : 'Virar Carta'}
                  </button>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${currentMeta.badgeCls}`}
                        >
                          {currentMeta.label}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-zinc-400">
                          #{String(currentCard.card_number).padStart(3, '0')}
                        </span>
                        {currentCard.is_new ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/90 text-zinc-950 text-[10px] font-black uppercase tracking-wider">
                            Nova
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-zinc-800/90 border border-amber-400/35 text-amber-200 text-[10px] font-bold">
                            Repetida
                          </span>
                        )}
                        {currentLimited && (
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-black ${currentLimited.badgeCls}`}
                          >
                            {currentLimited.label}
                          </span>
                        )}
                      </div>
                      <h3
                        className={`font-serif text-lg sm:text-xl font-black leading-tight ${
                          currentMeta.isChameleon ? 'lycoris-legendary-text' : 'text-white'
                        }`}
                      >
                        {currentCard.name}
                      </h3>
                      {(currentCard.set_name || currentCard.element_tag) && (
                        <p className="text-[11px] text-zinc-400">
                          {currentCard.set_name}
                          {currentCard.set_name && currentCard.element_tag ? ' · ' : ''}
                          {currentCard.element_tag}
                        </p>
                      )}
                      {currentCard.flavor_text && (
                        <p className="text-[11px] text-zinc-300 italic leading-snug pt-0.5">
                          {currentCard.flavor_text}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleNextCard}
                      className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-gothic-gold hover:brightness-110 text-zinc-950 text-sm font-black uppercase tracking-wider shadow-lg"
                    >
                      {currentIdx + 1 < openedCards.length
                        ? 'Próxima Carta'
                        : 'Ver Resumo do Pacotinho'}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })()}

        {/* FASE 4: RESUMO DO PACOTINHO */}
        {phase === 'summary' && (
          <div className="space-y-4">
            <div className="text-center space-y-1 px-16">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/45 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Pacotinho Aberto
              </span>
              <h3 className="font-serif text-xl font-black text-white">
                Cartas Guardadas no seu Álbum
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {openedCards.map((card) => {
                const meta = TCG_RARITY_META[card.rarity];
                const limited = getTcgLimitedBadgeMeta(card);
                const isDup = !card.is_new;
                const alreadySold = Boolean(disenchantedIds[card.id]);
                const busy = disenchantingId === card.id;
                return (
                  <div
                    key={`${card.slot}-${card.id}`}
                    className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-2 space-y-2 flex flex-col"
                  >
                    <div
                      className={`relative aspect-[5/7] rounded-xl overflow-hidden border-2 ${
                        meta.isChameleon ? 'lycoris-legendary-card' : meta.borderCls
                      } ${
                        card.rarity === 'legendary'
                          ? 'lycoris-tcg-foil-legendary'
                          : card.rarity === 'epic'
                          ? 'lycoris-tcg-foil-epic'
                          : ''
                      }`}
                    >
                      <img
                        src={card.image_url || TCG_ASSETS.cardBack}
                        alt={card.name}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full border text-[9px] font-black uppercase ${meta.badgeCls}`}
                      >
                        {meta.shortLabel}
                      </span>
                      {card.is_new && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-500 text-zinc-950 text-[9px] font-black uppercase">
                          Nova
                        </span>
                      )}
                      {limited && (
                        <span
                          className={`absolute bottom-1.5 left-1.5 right-1.5 px-1.5 py-0.5 rounded-full border text-[9px] font-mono font-black text-center ${limited.badgeCls}`}
                        >
                          {limited.label}
                        </span>
                      )}
                    </div>
                    <div className="text-center space-y-0.5">
                      <p className="text-xs font-bold text-white truncate">{card.name}</p>
                      <p className="text-[10px] font-mono text-zinc-400">
                        #{String(card.card_number).padStart(3, '0')} · {card.element_tag}
                      </p>
                    </div>
                    {isDup && !limited && onQuickDisenchant && card.disenchant_value > 0 && (
                      <button
                        type="button"
                        disabled={busy || alreadySold}
                        onClick={() => handleQuickDisenchant(card)}
                        className="mt-auto w-full py-1.5 rounded-lg bg-amber-950/75 hover:bg-amber-900/80 disabled:opacity-50 border border-gothic-gold/50 text-gothic-gold text-[10px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Coins className="w-3 h-3 shrink-0" />
                        {alreadySold
                          ? 'Trocada!'
                          : busy
                          ? 'Trocando...'
                          : `Trocar (+${card.disenchant_value} ${currencyName})`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              {remainingPacksCount > 0 && onOpenNext && (
                <button
                  type="button"
                  onClick={onOpenNext}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 via-lycoris-600 to-amber-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-lg"
                >
                  <Layers className="w-4 h-4" />
                  Abrir Próximo ({remainingPacksCount})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5"
              >
                <PackageCheck className="w-4 h-4 text-emerald-400" />
                Guardar no Álbum
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
