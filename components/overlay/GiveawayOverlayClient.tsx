"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Crown, Gift, Sparkles, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Giveaway, GiveawayEntry } from '@/lib/types';

const SPIN_DURATION_MS = 10500;
const REVEAL_PAUSE_MS = 650;

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '225, 29, 72';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '225, 29, 72';
  return `${r}, ${g}, ${b}`;
}

function hashSpinSeed(spinId: string, salt = 0): number {
  let hash = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < spinId.length; i++) {
    hash ^= spinId.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function deterministicSpinProfile(spinId: string, sliceCount: number): {
  fullTurns: number;
  landingFrac: number;
  pegBounce: boolean;
} {
  const h1 = hashSpinSeed(spinId, 11);
  const h2 = hashSpinSeed(spinId, 37);
  const h3 = hashSpinSeed(spinId, 73);

  const fullTurns = 7 + (h1 % 4); // 7 a 10 voltas completas
  const roll = h2 % 100;

  if (sliceCount <= 1) {
    return { fullTurns, landingFrac: 0.5, pegBounce: false };
  }

  // Como a roleta gira em sentido horário (angleRad crescente), o ponteiro no topo percorre cada fatia
  // de 1.00 -> 0.00 (entra por ~0.99 vindo do vizinho anterior e sai por ~0.00 para o próximo vizinho).
  if (roll < 50) {
    // 50%: "Virada no último centímetro" — entra na fatia vencedora quase parando no limite da anterior!
    const frac = 0.86 + (h3 % 8) / 100; // 0.86..0.93
    return { fullTurns, landingFrac: frac, pegBounce: false };
  }
  if (roll < 85) {
    // 35%: "Quase escapou pro vizinho!" — percorre quase toda a fatia e trava milímetros antes de trocar!
    const frac = 0.06 + (h3 % 8) / 100; // 0.06..0.13
    return { fullTurns, landingFrac: frac, pegBounce: (h3 & 1) === 1 && sliceCount >= 3 };
  }
  // 15%: Parada clássica com leve variação natural
  const frac = 0.32 + (h3 % 37) / 100; // 0.32..0.68
  return { fullTurns, landingFrac: frac, pegBounce: false };
}

/**
 * Curva de desaceleração dramática com arrasto gradual nos últimos ~3 segundos:
 * mantém ~45° nos últimos 2s e ~10° no último 1s para criar suspense real na borda das fatias.
 */
function dramaticSuspenseEase(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  // Leve ganho de embalo no primeiro 4% + desaceleração combinada longa e suave
  const oneMinus = 1 - x;
  const decel = 0.75 * (1 - Math.pow(oneMinus, 3.4)) + 0.25 * (1 - Math.pow(oneMinus, 1.9));
  return decel;
}

// Web Audio API leve (apenas quando ?sound=1)
class SubtleWheelAudio {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTick(progress = 0) {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      // Tom fica mais grave e marcante durante o arrasto final de suspense
      const suspenseFactor = Math.min(1, Math.max(0, (progress - 0.55) / 0.45));
      const startFreq = 720 - suspenseFactor * 240;
      const endFreq = 240 - suspenseFactor * 90;
      const volume = 0.055 + suspenseFactor * 0.04;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.055);
    } catch {
      // ignora restrição de autoplay do navegador
    }
  }

  playWinChime() {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + idx * 0.09;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.6);
      });
    } catch {
      // ignora restrição de autoplay
    }
  }
}

export default function GiveawayOverlayClient({ giveawayId }: { giveawayId: string }) {
  const searchParams = useSearchParams();
  const soundEnabled = searchParams.get('sound') === '1';

  const [giveaway, setGiveaway] = useState<Giveaway | null>(null);
  const [eligibleEntries, setEligibleEntries] = useState<GiveawayEntry[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [revealedWinner, setRevealedWinner] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const rotationRef = useRef<number>(0);
  const pointerTiltRef = useRef<number>(0);
  const highlightSliceRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const revealTimeoutRef = useRef<number | null>(null);
  const activeSpinIdRef = useRef<string | null>(null);
  const audioRef = useRef<SubtleWheelAudio | null>(null);

  useEffect(() => {
    if (soundEnabled && !audioRef.current) {
      audioRef.current = new SubtleWheelAudio();
    }
  }, [soundEnabled]);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch(`/api/giveaways?id=${encodeURIComponent(giveawayId)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.giveaway) {
        setGiveaway(data.giveaway);
        setNotFound(false);
      }
      if (Array.isArray(data?.eligibleEntries)) {
        setEligibleEntries(data.eligibleEntries);
      }
    } catch {
      // mantém estado atual durante oscilação de rede
    }
  }, [giveawayId]);

  useEffect(() => {
    fetchState();

    // Fallback de polling a cada 2 segundos
    const interval = window.setInterval(fetchState, 2000);

    // Supabase Realtime (Broadcast + fallback postgres_changes) para atualizações instantâneas
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`giveaway-events-${giveawayId}`)
        .on('broadcast', { event: 'giveaway-updated' }, () => fetchState())
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'giveaways',
            filter: `id=eq.${giveawayId}`,
          },
          () => fetchState()
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'giveaway_entries',
            filter: `giveaway_id=eq.${giveawayId}`,
          },
          () => fetchState()
        )
        .subscribe();
    }

    return () => {
      window.clearInterval(interval);
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [giveawayId, fetchState]);

  const accent = giveaway?.accent_color || '#E11D48';
  const accentRgb = useMemo(() => hexToRgb(accent), [accent]);

  // Desenha a roleta no Canvas com suporte HiDPI e legibilidade adaptativa
  const drawWheel = useCallback(
    (angleRad: number, highlightedIdx: number | null = highlightSliceRef.current) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssSize = 520;
      if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
        canvas.width = cssSize * dpr;
        canvas.height = cssSize * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2;
      const radius = cssSize / 2 - 18;
      const count = eligibleEntries.length;

      // Halo externo sutil
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, 0.55)`;
      ctx.lineWidth = 5;
      ctx.shadowColor = `rgba(${accentRgb}, 0.65)`;
      ctx.shadowBlur = 22;
      ctx.stroke();
      ctx.restore();

      // Anel dourado fino
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(218, 175, 55, 0.72)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (count === 0) {
        // Estado sem participantes ainda
        const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, radius);
        grad.addColorStop(0, '#18181f');
        grad.addColorStop(1, '#09090d');
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.fillStyle = '#a1a1aa';
        ctx.font = '600 15px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Aguardando participantes...', cx, cy + 56);
      } else {
        const sliceAngle = (Math.PI * 2) / count;
        const palette = [
          '#12121a',
          accent,
          '#1b161c',
          '#B48B22',
          '#161018',
          '#9F1239',
        ];

        for (let i = 0; i < count; i++) {
          const startA = angleRad + i * sliceAngle;
          const endA = startA + sliceAngle;
          const isWinnerHighlight = highlightedIdx === i;
          let fillColor = palette[i % palette.length];
          // Evita fatia 0 e última fatia com a mesma cor
          if (i === count - 1 && count > 1 && fillColor === palette[0]) {
            fillColor = palette[2];
          }

          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startA, endA);
          ctx.closePath();
          ctx.fillStyle = fillColor;
          ctx.fill();

          if (isWinnerHighlight) {
            ctx.save();
            ctx.fillStyle = 'rgba(218, 175, 55, 0.28)';
            ctx.fill();
            ctx.strokeStyle = '#FACC15';
            ctx.lineWidth = 3;
            ctx.shadowColor = 'rgba(250, 204, 21, 0.9)';
            ctx.shadowBlur = 14;
            ctx.stroke();
            ctx.restore();
          } else {
            // Linha divisória
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = count > 40 ? 0.7 : 1.3;
            ctx.stroke();
          }

          // Pinos metálicos na borda externa entre fatias (realça visualmente a passagem pelo ponteiro)
          if (count <= 48) {
            const pegX = cx + Math.cos(startA) * (radius - 4);
            const pegY = cy + Math.sin(startA) * (radius - 4);
            ctx.beginPath();
            ctx.arc(pegX, pegY, count > 24 ? 2.1 : 3, 0, Math.PI * 2);
            ctx.fillStyle = '#FDE68A';
            ctx.fill();
          }

          // Texto do participante adaptado à quantidade de fatias
          const midA = startA + sliceAngle / 2;
          const fontSize =
            count <= 10 ? 15 : count <= 20 ? 13 : count <= 35 ? 11 : count <= 60 ? 9 : 7.5;
          const showLabel = count <= 90 || i % 2 === 0;

          if (showLabel) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(midA);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;

            const rawNick = eligibleEntries[i].participant_nick;
            const maxChars = count <= 16 ? 18 : count <= 36 ? 14 : 11;
            const label =
              rawNick.length > maxChars ? `${rawNick.slice(0, maxChars - 1)}…` : rawNick;

            ctx.fillStyle = isWinnerHighlight ? '#FEF08A' : '#ffffff';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
            ctx.shadowBlur = 4;
            ctx.fillText(label, radius - 14, 0);
            ctx.restore();
          }
        }
      }

      // Miolo central (medalhão escuro com borda dourada)
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      ctx.fillStyle = '#09090d';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#DAAF37';
      ctx.shadowColor = 'rgba(218, 175, 55, 0.65)';
      ctx.shadowBlur = 14;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 31, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, 0.7)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#DAAF37';
      ctx.font = '700 11px Cinzel, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LYCORIS', cx, cy - 5);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 8px Inter, system-ui, sans-serif';
      ctx.fillText('GARDEN', cx, cy + 8);
      ctx.restore();

      ctx.restore();
    },
    [eligibleEntries, accent, accentRgb]
  );

  // Redesenha quando lista de participantes ou cor muda (em idle)
  useEffect(() => {
    drawWheel(rotationRef.current);
  }, [drawWheel]);

  // Gerencia transições de spin_state (idle / spinning / revealed)
  useEffect(() => {
    if (!giveaway) return;

    if (giveaway.spin_state === 'idle') {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if (revealTimeoutRef.current) {
        window.clearTimeout(revealTimeoutRef.current);
        revealTimeoutRef.current = null;
      }
      activeSpinIdRef.current = null;
      highlightSliceRef.current = null;
      pointerTiltRef.current = 0;
      if (pointerRef.current) {
        pointerRef.current.style.transform = 'translateX(-50%) rotate(0deg)';
      }
      setRevealedWinner(null);
      drawWheel(rotationRef.current, null);
      return;
    }

    if (giveaway.spin_state === 'revealed') {
      setRevealedWinner(giveaway.winner_nick || 'Vencedor');
      return;
    }

    if (
      giveaway.spin_state === 'spinning' &&
      giveaway.spin_id &&
      giveaway.spin_id !== activeSpinIdRef.current &&
      eligibleEntries.length > 0
    ) {
      const count = eligibleEntries.length;
      let targetIdx =
        typeof giveaway.winner_index === 'number' &&
        giveaway.winner_index >= 0 &&
        giveaway.winner_index < count
          ? giveaway.winner_index
          : 0;

      // Confirma pelo winner_entry_id se presente
      if (giveaway.winner_entry_id) {
        const byId = eligibleEntries.findIndex((e) => e.id === giveaway.winner_entry_id);
        if (byId !== -1) targetIdx = byId;
      }

      const winnerNick =
        eligibleEntries[targetIdx]?.participant_nick || giveaway.winner_nick || 'Vencedor';

      activeSpinIdRef.current = giveaway.spin_id;
      highlightSliceRef.current = null;
      setRevealedWinner(null);

      const twoPi = Math.PI * 2;
      const sliceAngle = twoPi / count;
      const startAngle = rotationRef.current;
      const startMod = ((startAngle % twoPi) + twoPi) % twoPi;

      const { fullTurns, landingFrac, pegBounce } = deterministicSpinProfile(
        giveaway.spin_id,
        count
      );

      const targetMod =
        (((-Math.PI / 2 - (targetIdx + landingFrac) * sliceAngle) % twoPi) + twoPi) % twoPi;
      let delta = targetMod - startMod;
      if (delta <= 0) delta += twoPi;

      const finalAngle = startAngle + fullTurns * twoPi + delta;

      // Se o OBS abriu depois de o giro já ter terminado, vai direto ao resultado
      const startedMs = giveaway.spin_started_at ? Date.parse(giveaway.spin_started_at) : NaN;
      const alreadyElapsed = !Number.isNaN(startedMs) ? Math.max(0, Date.now() - startedMs) : 0;
      if (alreadyElapsed >= SPIN_DURATION_MS + REVEAL_PAUSE_MS) {
        rotationRef.current = finalAngle;
        highlightSliceRef.current = targetIdx;
        drawWheel(finalAngle, targetIdx);
        setRevealedWinner(winnerNick);
        return;
      }

      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (revealTimeoutRef.current) {
        window.clearTimeout(revealTimeoutRef.current);
        revealTimeoutRef.current = null;
      }

      const animStart = performance.now() - alreadyElapsed;
      let lastSlicePassed = -1;

      const tick = (now: number) => {
        const elapsed = now - animStart;
        const progress = Math.min(1, Math.max(0, elapsed / SPIN_DURATION_MS));
        const eased = dramaticSuspenseEase(progress);
        let currentAngle = startAngle + (finalAngle - startAngle) * eased;

        // Micro-recuo sutil de tensão contra o pino na reta final (sem sair da fatia vencedora)
        if (pegBounce && progress > 0.88 && progress < 1) {
          const bouncePhase = (progress - 0.88) / 0.12;
          const nudge = Math.sin(bouncePhase * Math.PI) * sliceAngle * 0.032;
          currentAngle += nudge;
        }

        rotationRef.current = currentAngle;
        drawWheel(currentAngle, null);

        const currentSlice = Math.floor(
          ((((-Math.PI / 2 - currentAngle) % twoPi) + twoPi) % twoPi) / sliceAngle
        );
        if (currentSlice !== lastSlicePassed) {
          if (lastSlicePassed !== -1) {
            // Deflexão física do ponteiro ao bater no pino divisor da fatia
            const kickStrength = progress > 0.72 ? -18 : -13;
            pointerTiltRef.current = kickStrength;
            if (soundEnabled && audioRef.current) {
              audioRef.current.playTick(progress);
            }
          }
          lastSlicePassed = currentSlice;
        } else {
          // Retorno elástico suave do ponteiro
          pointerTiltRef.current *= 0.84;
          if (Math.abs(pointerTiltRef.current) < 0.15) pointerTiltRef.current = 0;
        }

        if (pointerRef.current) {
          pointerRef.current.style.transform = `translateX(-50%) rotate(${pointerTiltRef.current.toFixed(1)}deg)`;
        }

        if (progress < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          animFrameRef.current = null;
          pointerTiltRef.current = 0;
          if (pointerRef.current) {
            pointerRef.current.style.transform = 'translateX(-50%) rotate(0deg)';
          }
          rotationRef.current = finalAngle;
          highlightSliceRef.current = targetIdx;
          drawWheel(finalAngle, targetIdx);

          // Breve pausa de suspense mostrando a fatia vencedora destacada sob o ponteiro antes do card central
          revealTimeoutRef.current = window.setTimeout(() => {
            revealTimeoutRef.current = null;
            setRevealedWinner(winnerNick);
            if (soundEnabled && audioRef.current) {
              audioRef.current.playWinChime();
            }
          }, REVEAL_PAUSE_MS);
        }
      };

      animFrameRef.current = requestAnimationFrame(tick);
    }
  }, [giveaway, eligibleEntries, drawWheel, soundEnabled]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (revealTimeoutRef.current) window.clearTimeout(revealTimeoutRef.current);
    };
  }, []);

  // Partículas leves de celebração (carmesim e dourado)
  const celebrationPetals = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: `${6 + ((i * 53) % 88)}%`,
        delay: `${(i % 6) * 0.22}s`,
        duration: `${2.2 + (i % 4) * 0.5}s`,
        isGold: i % 2 === 0,
        size: 8 + (i % 4) * 3,
      })),
    []
  );

  if (notFound) {
    return (
      <div className="w-full h-full flex items-center justify-center p-4 bg-transparent">
        <div className="rounded-2xl bg-zinc-950/85 backdrop-blur-xl border border-lycoris-500/40 px-6 py-4 text-center max-w-sm">
          <p className="font-serif text-sm font-bold text-white">Sorteio indisponível</p>
          <p className="text-[11px] text-zinc-400 mt-1">
            Publique ou abra o sorteio no painel administrativo para exibir a roleta.
          </p>
        </div>
      </div>
    );
  }

  if (!giveaway) {
    return <div className="w-full h-full bg-transparent" />;
  }

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center p-4 bg-transparent overflow-hidden">
      <style>{`
        @keyframes lycoris-confetti-fall {
          0% { transform: translateY(-20px) rotate(0deg) scale(0.8); opacity: 0; }
          15% { opacity: 1; }
          100% { transform: translateY(340px) rotate(320deg) scale(1); opacity: 0; }
        }
      `}</style>

      {/* Cabeçalho compacto acima da roleta */}
      <div
        style={{
          borderColor: `rgba(${accentRgb}, 0.55)`,
          boxShadow: `0 0 28px -8px rgba(${accentRgb}, 0.5)`,
        }}
        className="mb-3 px-5 py-2.5 rounded-2xl bg-[#09090d]/88 backdrop-blur-xl border flex items-center gap-4 max-w-[540px]"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 shrink-0" style={{ color: accent }} />
            <h1 className="font-serif text-base font-bold text-white truncate">
              {giveaway.title}
            </h1>
          </div>
          {giveaway.prize_description && (
            <p className="text-xs text-gothic-gold truncate mt-0.5">
              {giveaway.prize_description}
            </p>
          )}
        </div>
        <div className="shrink-0 pl-3 border-l border-zinc-800 flex items-center gap-1.5 text-xs font-bold text-zinc-200">
          <Users className="w-4 h-4 text-gothic-gold" />
          <span>{eligibleEntries.length}</span>
        </div>
      </div>

      {/* Container da Roleta + Ponteiro Fixo no Topo */}
      <div className="relative flex items-center justify-center w-[520px] h-[520px] max-w-[92vmin] max-h-[78vmin]">
        {/* Ponteiro fixo no topo (12h) com deflexão física ao passar pelos pinos */}
        <div
          ref={pointerRef}
          style={{ transformOrigin: '50% 6px', transform: 'translateX(-50%) rotate(0deg)' }}
          className="pointer-events-none absolute -top-2 left-1/2 z-20 flex flex-col items-center will-change-transform"
        >
          <svg
            width="38"
            height="42"
            viewBox="0 0 38 42"
            className="drop-shadow-[0_4px_12px_rgba(225,29,72,0.85)]"
          >
            <polygon
              points="19,40 3,6 19,12 35,6"
              fill="#DAAF37"
              stroke="#09090d"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx="19" cy="12" r="4" fill={accent} />
          </svg>
        </div>

        {/* Canvas da Roleta */}
        <canvas
          ref={canvasRef}
          className="w-full h-full object-contain"
        />

        {/* Card Comemorativo Central ao Revelar o Vencedor */}
        {revealedWinner && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6">
            <div className="relative w-full max-w-[420px] overflow-hidden rounded-3xl bg-[#09090d]/95 backdrop-blur-2xl border-2 border-gothic-gold/85 p-7 text-center space-y-3 shadow-[0_0_55px_-6px_rgba(218,175,55,0.7)] lycoris-podium-pop">
              {/* Partículas carmesim e douradas */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {celebrationPetals.map((p) => (
                  <span
                    key={p.id}
                    style={{
                      left: p.left,
                      width: p.size,
                      height: p.size * 0.65,
                      backgroundColor: p.isGold ? '#DAAF37' : accent,
                      animation: `lycoris-confetti-fall ${p.duration} ease-in ${p.delay} infinite`,
                    }}
                    className="absolute -top-4 rounded-full opacity-90 shadow-sm"
                  />
                ))}
              </div>

              <div className="relative z-10 space-y-2.5">
                <div className="w-14 h-14 rounded-2xl bg-amber-950/70 border border-gothic-gold/70 mx-auto flex items-center justify-center shadow-gold-glow">
                  <Crown className="w-8 h-8 text-gothic-gold" />
                </div>

                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-gothic-gold/15 border border-gothic-gold/50 text-[11px] font-bold uppercase tracking-widest text-gothic-gold">
                  <Sparkles className="w-3 h-3" />
                  Vencedor do Sorteio
                </div>

                <h2 className="font-serif text-3xl sm:text-4xl font-black text-white gold-glow break-words">
                  {revealedWinner}
                </h2>

                {giveaway.prize_description && (
                  <p className="text-sm font-medium text-amber-200/95 pt-1">
                    {giveaway.prize_description}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
