"use client";

import React, { useEffect, useRef, useState } from 'react';
import { Lock, RotateCw } from 'lucide-react';
import { TCG_ASSETS, TCG_RARITY_META, type TcgRarity } from '@/lib/tcg';
import { playCardFlipSfx } from '@/lib/tcgAudio';

interface TcgInteractiveCard3DProps {
  imageUrl: string | null;
  alt: string;
  rarity: TcgRarity;
  locked?: boolean;
  lockedLabel?: string;
  sizeClassName?: string;
  showHint?: boolean;
  initialFace?: 'front' | 'back';
  revealed?: boolean;
  onReveal?: () => void;
  onRequestReveal?: () => void;
  interactionDisabled?: boolean;
  customHintText?: string;
}

const RARITY_GLARE: Record<
  TcgRarity,
  {
    maxOpacity: number;
    foilOpacity: number;
    tint: string;
    prismGradient?: string;
  }
> = {
  common: {
    maxOpacity: 0.22,
    foilOpacity: 0,
    tint: 'rgba(255, 255, 255, 0.5)',
  },
  uncommon: {
    maxOpacity: 0.28,
    foilOpacity: 0.16,
    tint: 'rgba(110, 231, 183, 0.62)',
    prismGradient:
      'linear-gradient(125deg, transparent 15%, rgba(16,185,129,0.28) 42%, rgba(255,255,255,0.22) 50%, rgba(52,211,153,0.24) 58%, transparent 85%)',
  },
  rare: {
    maxOpacity: 0.36,
    foilOpacity: 0.28,
    tint: 'rgba(125, 211, 252, 0.72)',
    prismGradient:
      'linear-gradient(120deg, transparent 12%, rgba(56,189,248,0.34) 38%, rgba(255,255,255,0.32) 48%, rgba(129,140,248,0.3) 60%, transparent 88%)',
  },
  epic: {
    maxOpacity: 0.44,
    foilOpacity: 0.42,
    tint: 'rgba(216, 180, 254, 0.8)',
    prismGradient:
      'linear-gradient(115deg, transparent 8%, rgba(168,85,247,0.42) 30%, rgba(251,191,36,0.34) 48%, rgba(232,121,249,0.38) 64%, rgba(56,189,248,0.25) 78%, transparent 92%)',
  },
  legendary: {
    maxOpacity: 0.42,
    foilOpacity: 0.48,
    tint: 'rgba(255, 240, 210, 0.72)',
    prismGradient:
      'linear-gradient(122deg, transparent 4%, rgba(244,63,94,0.36) 18%, rgba(251,191,36,0.38) 32%, rgba(52,211,153,0.32) 46%, rgba(56,189,248,0.36) 60%, rgba(192,132,252,0.38) 74%, rgba(244,63,94,0.3) 86%, transparent 96%)',
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getFaceFromAngle(rotY: number): 0 | 1 {
  const turns = Math.round(rotY / 180);
  return Math.abs(turns) % 2 === 1 ? 1 : 0;
}

export default function TcgInteractiveCard3D({
  imageUrl,
  alt,
  rarity,
  locked = false,
  lockedLabel = 'Não descoberta',
  sizeClassName = 'w-[220px] sm:w-[248px]',
  showHint = true,
  initialFace = 'front',
  revealed = true,
  onReveal,
  onRequestReveal,
  interactionDisabled = false,
  customHintText,
}: TcgInteractiveCard3DProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const frontFaceRef = useRef<HTMLDivElement | null>(null);
  const backFaceRef = useRef<HTMLDivElement | null>(null);
  const frontGlareRef = useRef<HTMLDivElement | null>(null);
  const frontFoilRef = useRef<HTMLDivElement | null>(null);
  const backGlareRef = useRef<HTMLDivElement | null>(null);

  const revealedRef = useRef(revealed);
  const onRevealRef = useRef(onReveal);
  const onRequestRevealRef = useRef(onRequestReveal);
  const disabledRef = useRef(interactionDisabled);
  const hasNotifiedRevealRef = useRef(revealed);

  useEffect(() => {
    onRevealRef.current = onReveal;
  }, [onReveal]);

  useEffect(() => {
    onRequestRevealRef.current = onRequestReveal;
  }, [onRequestReveal]);

  useEffect(() => {
    disabledRef.current = interactionDisabled;
  }, [interactionDisabled]);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [draggingUi, setDraggingUi] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  // Estado físico da simulação em refs (zero re-render durante arraste 60/120fps)
  const simRef = useRef({
    rotX: initialFace === 'back' ? 4 : 8,
    rotY: initialFace === 'back' ? 180 : -28,
    targetX: 0,
    targetY: initialFace === 'back' ? 180 : 0,
    dragging: false,
    hovering: false,
    interacted: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    lastClientX: 0,
    lastClientY: 0,
    movedDist: 0,
    startFace: (initialFace === 'back' ? 1 : 0) as 0 | 1,
    revealedDuringDrag: false,
    idleStartMs: 0,
    lastFrameMs: 0,
    reduced: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReducedMotion(mq.matches);
      simRef.current.reduced = mq.matches;
      if (mq.matches) {
        simRef.current.rotX = 0;
        simRef.current.rotY = initialFace === 'back' && !revealedRef.current ? 180 : 0;
      }
    };
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, [initialFace]);

  // Reseta a entrada 3D quando troca a carta exibida
  useEffect(() => {
    const s = simRef.current;
    if (initialFace === 'back') {
      s.rotX = s.reduced ? 0 : 4;
      s.rotY = 180;
      s.targetX = 0;
      s.targetY = 180;
      s.startFace = 1;
      hasNotifiedRevealRef.current = revealedRef.current;
    } else {
      s.rotX = s.reduced ? 0 : 9;
      s.rotY = s.reduced ? 0 : -30;
      s.targetX = 0;
      s.targetY = 0;
      s.startFace = 0;
      hasNotifiedRevealRef.current = true;
    }
    s.dragging = false;
    s.interacted = false;
    s.revealedDuringDrag = false;
    s.idleStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
    s.lastFrameMs = s.idleStartMs;
    setHasInteracted(false);
    setDraggingUi(false);
  }, [imageUrl, alt, locked, initialFace]);

  // Sincroniza revelação externa (ex.: clique no botão "Virar Carta" após suspense)
  useEffect(() => {
    revealedRef.current = revealed;
    const s = simRef.current;
    if (revealed && initialFace === 'back') {
      hasNotifiedRevealRef.current = true;
      if (!s.dragging && getFaceFromAngle(s.rotY) === 1) {
        s.interacted = true;
        setHasInteracted(true);
        const turns = Math.round(s.rotY / 180);
        const frontTurns = Math.abs(turns) % 2 === 1 ? turns - 1 : turns;
        s.targetY = frontTurns * 180;
        s.targetX = 0;
      }
    }
  }, [revealed, initialFace]);

  useEffect(() => {
    const metaGlare = RARITY_GLARE[rarity];
    let rafId = 0;

    const applyVisuals = (rotX: number, rotY: number) => {
      const inner = innerRef.current;
      if (inner) {
        inner.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
      }

      const radY = (rotY * Math.PI) / 180;
      const radX = (rotX * Math.PI) / 180;
      const cosY = Math.cos(radY);
      const sinY = Math.sin(radY);
      const sinX = Math.sin(radX);

      // Dispara revelação ao vivo no exato momento em que o usuário arrasta além de 90°
      if (
        initialFace === 'back' &&
        !hasNotifiedRevealRef.current &&
        simRef.current.dragging &&
        cosY >= 0.02
      ) {
        hasNotifiedRevealRef.current = true;
        revealedRef.current = true;
        simRef.current.revealedDuringDrag = true;
        onRevealRef.current?.();
      }

      // Isola visibilidade de frente/verso (evita z-fighting/corte em GPUs mobile)
      if (frontFaceRef.current) {
        frontFaceRef.current.style.visibility = cosY >= -0.02 ? 'visible' : 'hidden';
      }
      if (backFaceRef.current) {
        backFaceRef.current.style.visibility = cosY <= 0.02 ? 'visible' : 'hidden';
      }

      // Glare contínuo 0–360° (nunca sai da carta nem sofre corte em ±50°)
      const glareX = 50 + sinY * 36;
      const glareY = 50 - sinX * 36;
      const angleWave = Math.min(1, Math.max(0.28, Math.hypot(sinY, sinX) * 0.92 + 0.28));

      if (frontGlareRef.current) {
        frontGlareRef.current.style.background = `radial-gradient(ellipse 85% 75% at ${glareX.toFixed(
          1
        )}% ${glareY.toFixed(1)}%, ${metaGlare.tint} 0%, rgba(255,255,255,0.08) 38%, transparent 72%)`;
        frontGlareRef.current.style.opacity = String(
          locked ? 0.12 : (metaGlare.maxOpacity * angleWave).toFixed(3)
        );
      }

      // Foil prismático contínuo via transform: translate3d (sem mix-blend-mode -> zero flattening mobile)
      if (frontFoilRef.current && metaGlare.prismGradient && !locked) {
        const shiftX = sinY * 18;
        const shiftY = -sinX * 14;
        const shiftDeg = sinY * 7;
        frontFoilRef.current.style.transform = `translate3d(${shiftX.toFixed(2)}%, ${shiftY.toFixed(
          2
        )}%, 0) rotate(${shiftDeg.toFixed(2)}deg)`;
        frontFoilRef.current.style.opacity = String(
          (metaGlare.foilOpacity * (0.48 + 0.52 * angleWave)).toFixed(3)
        );
      }

      if (backGlareRef.current) {
        const bx = 50 - sinY * 34;
        const by = 50 - sinX * 34;
        backGlareRef.current.style.background = `radial-gradient(circle at ${bx.toFixed(
          1
        )}% ${by.toFixed(1)}%, rgba(255,220,160,0.34) 0%, transparent 62%)`;
        backGlareRef.current.style.opacity = String((0.32 * angleWave).toFixed(3));
      }
    };

    const tick = (now: number) => {
      const s = simRef.current;
      const dt = s.lastFrameMs ? Math.min(48, Math.max(4, now - s.lastFrameMs)) : 16.67;
      s.lastFrameMs = now;
      const smooth = 1 - Math.pow(0.84, dt / 16.67);

      if (!s.dragging) {
        if (!s.interacted && !s.reduced) {
          const elapsed = (now - (s.idleStartMs || now)) / 1000;
          if (initialFace === 'back' && !revealedRef.current) {
            // Oscilação sutil entre 170°–190° mantendo sempre o verso (zero spoiler)
            const idleY = 180 + Math.sin(elapsed * 0.95) * 10;
            const idleX = Math.cos(elapsed * 0.68) * 4;
            s.rotY += (idleY - s.rotY) * (smooth * 0.55);
            s.rotX += (idleX - s.rotX) * (smooth * 0.55);
          } else {
            // Oscilação 3D lenta destacando brilho/foil sem virar as costas sozinha
            const idleY = Math.sin(elapsed * 0.95) * (locked ? 8 : 16);
            const idleX = Math.cos(elapsed * 0.68) * (locked ? 3.5 : 6.5);
            s.rotY += (idleY - s.rotY) * (smooth * 0.55);
            s.rotX += (idleX - s.rotX) * (smooth * 0.55);
          }
        } else {
          s.rotY += (s.targetY - s.rotY) * smooth;
          s.rotX += (s.targetX - s.rotX) * smooth;
        }
      }

      applyVisuals(s.rotX, s.rotY);
      rafId = window.requestAnimationFrame(tick);
    };

    simRef.current.idleStartMs = performance.now();
    simRef.current.lastFrameMs = simRef.current.idleStartMs;
    applyVisuals(simRef.current.rotX, simRef.current.rotY);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [rarity, locked, initialFace]);

  const markInteracted = () => {
    if (!simRef.current.interacted) {
      simRef.current.interacted = true;
      setHasInteracted(true);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabledRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const s = simRef.current;
    markInteracted();
    s.dragging = true;
    s.revealedDuringDrag = false;
    s.pointerId = e.pointerId;
    s.startClientX = e.clientX;
    s.startClientY = e.clientY;
    s.lastClientX = e.clientX;
    s.lastClientY = e.clientY;
    s.movedDist = 0;
    s.startFace = getFaceFromAngle(s.rotY);
    setDraggingUi(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues on older mobile webviews
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = simRef.current;
    if (s.dragging && e.pointerId === s.pointerId) {
      const dx = e.clientX - s.lastClientX;
      const dy = e.clientY - s.lastClientY;
      s.lastClientX = e.clientX;
      s.lastClientY = e.clientY;
      s.movedDist += Math.hypot(dx, dy);

      // Giro livre horizontal (360°) e inclinação vertical limitada (±35°)
      s.rotY += dx * 0.6;
      s.rotX = clamp(s.rotX - dy * 0.42, -35, 35);
      return;
    }

    // Hover suave no desktop quando não está arrastando
    if (e.pointerType === 'mouse' && !s.dragging && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      s.hovering = true;
      if (s.interacted) {
        const baseTurns = Math.round(s.targetY / 180) * 180;
        s.targetY = baseTurns + px * 22;
        s.targetX = -py * 16;
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = simRef.current;
    if (!s.dragging || e.pointerId !== s.pointerId) return;
    s.dragging = false;
    s.pointerId = -1;
    setDraggingUi(false);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // noop
    }

    if (s.movedDist < 8) {
      if (!revealedRef.current && onRequestRevealRef.current) {
        onRequestRevealRef.current();
        return;
      }
      // Toque/clique rápido: vira 180° entre frente e verso
      const nextTurns = Math.round(s.rotY / 180) + 1;
      s.targetY = nextTurns * 180;
      s.targetX = 0;
      playCardFlipSfx();
      return;
    }

    // Snap com mola para a face mais próxima (frente ou verso)
    const snappedTurns = Math.round(s.rotY / 180);
    s.targetY = snappedTurns * 180;
    s.targetX = 0;
    const endFace = getFaceFromAngle(s.targetY);
    if (endFace !== s.startFace && !s.revealedDuringDrag) {
      playCardFlipSfx();
    }
  };

  const handlePointerLeave = () => {
    const s = simRef.current;
    if (s.dragging) return;
    s.hovering = false;
    if (s.interacted) {
      s.targetY = Math.round(s.targetY / 180) * 180;
      s.targetX = 0;
    }
  };

  const handleFlipButton = () => {
    if (disabledRef.current) return;
    if (!revealedRef.current && onRequestRevealRef.current) {
      onRequestRevealRef.current();
      return;
    }
    const s = simRef.current;
    markInteracted();
    s.targetY = (Math.round(s.targetY / 180) + 1) * 180;
    s.targetX = 0;
    playCardFlipSfx();
  };

  const meta = TCG_RARITY_META[rarity];
  const glareCfg = RARITY_GLARE[rarity];
  const frontSrc = !locked && imageUrl ? imageUrl : TCG_ASSETS.cardBack;
  const startHiddenFront = initialFace === 'back' && !revealed;

  return (
    <div className="flex flex-col items-center gap-2.5 select-none">
      <div
        ref={wrapperRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={handlePointerLeave}
        className={`relative ${sizeClassName} aspect-[5/7] lycoris-tcg-perspective touch-none ${
          interactionDisabled
            ? 'cursor-default'
            : draggingUi
            ? 'cursor-grabbing'
            : 'cursor-grab'
        }`}
        aria-label={`Cartinha 3D interativa: ${alt}`}
      >
        <div
          ref={innerRef}
          className="relative w-full h-full"
          style={{
            transformStyle: 'preserve-3d',
            WebkitTransformStyle: 'preserve-3d',
            willChange: 'transform',
          }}
        >
          {/* FRENTE DA CARTA (0deg) */}
          <div
            ref={frontFaceRef}
            style={{
              position: 'absolute',
              inset: 0,
              boxShadow: !locked ? meta.glowShadow : undefined,
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(0deg) translateZ(1.5px)',
              visibility: startHiddenFront ? 'hidden' : 'visible',
            }}
            className={`lycoris-tcg-card-face rounded-2xl overflow-hidden border-2 bg-black ${
              !locked
                ? meta.isChameleon
                  ? 'lycoris-legendary-card'
                  : meta.borderCls
                : 'border-zinc-800'
            }`}
          >
            <img
              src={frontSrc}
              alt={alt}
              draggable={false}
              className={`w-full h-full object-cover pointer-events-none ${
                locked ? 'brightness-[0.38] saturate-75' : ''
              }`}
            />

            {locked && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/35 pointer-events-none">
                <Lock className="w-7 h-7 text-zinc-300/90" />
                <span className="text-[11px] font-bold text-zinc-200">{lockedLabel}</span>
              </div>
            )}

            {/* Foil holográfico contínuo via transform (zero mix-blend-mode -> zero corte 3D mobile) */}
            {!locked && glareCfg.prismGradient && (
              <div
                ref={frontFoilRef}
                className="pointer-events-none absolute"
                style={{
                  inset: '-38%',
                  backgroundImage: glareCfg.prismGradient,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: '100% 100%',
                  opacity: 0,
                  willChange: 'transform, opacity',
                }}
              />
            )}

            {/* Reflexo especular acompanhando ângulo */}
            <div
              ref={frontGlareRef}
              className="pointer-events-none absolute inset-0"
              style={{
                opacity: 0,
                willChange: 'opacity',
              }}
            />
          </div>

          {/* VERSO FÍSICO OFICIAL (180deg) */}
          <div
            ref={backFaceRef}
            style={{
              position: 'absolute',
              inset: 0,
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg) translateZ(1.5px)',
              visibility: startHiddenFront ? 'visible' : 'hidden',
            }}
            className={`lycoris-tcg-card-face rounded-2xl overflow-hidden border-2 bg-[#09060b] shadow-2xl ${
              !locked ? 'border-gothic-gold/55' : 'border-zinc-800'
            }`}
          >
            <img
              src={TCG_ASSETS.cardBack}
              alt="Verso da carta Lycoris TCG"
              draggable={false}
              className={`w-full h-full object-cover pointer-events-none ${
                locked ? 'brightness-[0.45] saturate-75' : ''
              }`}
            />
            <div
              ref={backGlareRef}
              className="pointer-events-none absolute inset-0"
              style={{
                opacity: 0,
                willChange: 'opacity',
              }}
            />
          </div>
        </div>
      </div>

      {showHint && (
        <button
          type="button"
          onClick={handleFlipButton}
          disabled={interactionDisabled}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900/75 hover:bg-zinc-800 disabled:opacity-60 border border-zinc-800 text-[10px] font-bold text-zinc-400 hover:text-gothic-gold transition-colors"
        >
          <RotateCw className="w-3 h-3 shrink-0" />
          <span>
            {customHintText
              ? customHintText
              : reducedMotion
              ? 'Toque para virar frente/verso'
              : hasInteracted
              ? 'Arraste 360° · toque para virar'
              : 'Arraste para girar em 3D · toque para virar'}
          </span>
        </button>
      )}
    </div>
  );
}
