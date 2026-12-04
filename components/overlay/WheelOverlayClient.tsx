"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles, Zap, Trophy, Crown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { WheelConfig, WheelSlice, WheelSpinRecord } from '@/lib/types';
import { drawSliceImageInWedge } from '@/lib/wheelMath';

const PRE_SPIN_HOLD_MS = 350;
const WINDUP_DURATION_MS = 750;
const WINDUP_ANGLE_RAD = 0.28; // ~16° para trás (efeito de puxada / ameaça antes de girar)
const SPIN_DURATION_MS = 6000;
const REVEAL_HOLD_MS = 4500;
const GRAND_PRIZE_HOLD_MS = 7500;

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '225, 29, 72';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '225, 29, 72';
  return `${r}, ${g}, ${b}`;
}

function deterministicTurns(spinId: string): number {
  let hash = 0;
  for (let i = 0; i < spinId.length; i++) {
    hash = (hash * 31 + spinId.charCodeAt(i)) >>> 0;
  }
  return 5 + (hash % 3); // 5, 6 ou 7 voltas completas
}

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

class WheelSoundEngine {
  private ctx: AudioContext | null = null;

  private ensureCtx(): AudioContext | null {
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

  tick() {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(720, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.032);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.036);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch {
      // ignora bloqueio de autoplay
    }
  }

  win() {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + i * 0.085;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.58);
      });
    } catch {
      // ignora bloqueio de autoplay
    }
  }

  grandWin() {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      // Fanfarra triunfante de Grande Ganho (acorde ascendente + brilho agudo)
      const fanfare: Array<{ freq: number; delay: number; dur: number; type: OscillatorType; vol: number }> = [
        { freq: 523.25, delay: 0.0, dur: 0.25, type: 'triangle', vol: 0.11 },
        { freq: 659.25, delay: 0.1, dur: 0.25, type: 'triangle', vol: 0.11 },
        { freq: 783.99, delay: 0.2, dur: 0.28, type: 'triangle', vol: 0.12 },
        { freq: 1046.5, delay: 0.32, dur: 0.75, type: 'triangle', vol: 0.13 },
        { freq: 523.25, delay: 0.32, dur: 0.75, type: 'sine', vol: 0.08 },
        { freq: 783.99, delay: 0.32, dur: 0.75, type: 'sine', vol: 0.08 },
        { freq: 1318.5, delay: 0.48, dur: 0.85, type: 'sine', vol: 0.09 },
        { freq: 1567.98, delay: 0.62, dur: 0.95, type: 'sine', vol: 0.08 },
      ];
      fanfare.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + n.delay;
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(n.vol, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + n.dur + 0.04);
      });
    } catch {
      // ignora bloqueio de autoplay
    }
  }
}

export default function WheelOverlayClient({ wheelId }: { wheelId: string }) {
  const searchParams = useSearchParams();
  const soundEnabled = searchParams.get('sound') === '1';
  const hideIdle = searchParams.get('hide_idle') === '1';

  const [wheel, setWheel] = useState<WheelConfig | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [activeSpin, setActiveSpin] = useState<WheelSpinRecord | null>(null);
  const [revealedSpin, setRevealedSpin] = useState<WheelSpinRecord | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [imagesVersion, setImagesVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);

  const initializedRef = useRef(false);
  const seenSpinIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<WheelSpinRecord[]>([]);
  const isBusyRef = useRef(false);
  const wheelRef = useRef<WheelConfig | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const soundRef = useRef<WheelSoundEngine | null>(null);

  useEffect(() => {
    wheelRef.current = wheel;
  }, [wheel]);

  useEffect(() => {
    if (soundEnabled && !soundRef.current) {
      soundRef.current = new WheelSoundEngine();
    }
  }, [soundEnabled]);

  // Pré-carrega imagens de fundo personalizadas de cada fatia
  useEffect(() => {
    if (!wheel?.slices) return;
    for (const slice of wheel.slices) {
      const url = slice.bg_image_url?.trim();
      if (!url || imageCacheRef.current.has(url)) continue;
      const img = new Image();
      img.onload = () => {
        imageCacheRef.current.set(url, img);
        setImagesVersion((v) => v + 1);
      };
      img.src = url;
    }
  }, [wheel?.slices]);

  const accent = wheel?.accent_color || '#E11D48';
  const accentRgb = useMemo(() => hexToRgb(accent), [accent]);

  const drawWheel = useCallback(
    (angleRad: number, customSlices?: WheelSlice[]) => {
      const canvas = canvasRef.current;
      const slices = customSlices || wheelRef.current?.slices || [];
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssSize = 540;
      if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
        canvas.width = cssSize * dpr;
        canvas.height = cssSize * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2;
      const radius = cssSize / 2 - 20;
      const count = slices.length;

      // Halo luminoso externo
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, 0.6)`;
      ctx.lineWidth = 5;
      ctx.shadowColor = `rgba(${accentRgb}, 0.7)`;
      ctx.shadowBlur = 24;
      ctx.stroke();
      ctx.restore();

      // Aro dourado
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(218, 175, 55, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      if (count === 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#0c0c12';
        ctx.fill();
      } else {
        const sliceAngle = (Math.PI * 2) / count;

        for (let i = 0; i < count; i++) {
          const slice = slices[i];
          const startA = angleRad + i * sliceAngle;
          const endA = startA + sliceAngle;
          const midA = startA + sliceAngle / 2;

          // Fatia base (cor de fundo personalizada)
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startA, endA);
          ctx.closePath();
          ctx.fillStyle = slice.bg_color || '#E11D48';
          ctx.fill();

          // Imagem de fundo personalizada recortada na fatia (respeitando fit, rotação, zoom e posição)
          const imgUrl = slice.bg_image_url?.trim();
          const loadedImg = imgUrl ? imageCacheRef.current.get(imgUrl) : undefined;
          if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
            ctx.clip();
            drawSliceImageInWedge(ctx, loadedImg, slice, cx, cy, radius, midA, sliceAngle);
          }

          ctx.restore();

          // Divisória entre fatias
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startA, endA);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.lineWidth = count > 16 ? 1 : 1.8;
          ctx.stroke();

          // Texto do campo da fatia
          const fontSize =
            count <= 6 ? 16 : count <= 10 ? 14 : count <= 16 ? 12 : 10;
          const maxChars = count <= 8 ? 20 : count <= 14 ? 16 : 12;
          const label =
            slice.label.length > maxChars
              ? `${slice.label.slice(0, maxChars - 1)}…`
              : slice.label;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(midA);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.fillStyle = slice.text_color || '#FFFFFF';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = 5;
          ctx.fillText(label, radius - 16, 0);
          ctx.restore();
        }
      }

      // Pinos dourados na borda entre fatias
      if (count > 0 && count <= 24) {
        const sliceAngle = (Math.PI * 2) / count;
        for (let i = 0; i < count; i++) {
          const a = angleRad + i * sliceAngle;
          const px = cx + Math.cos(a) * (radius - 4);
          const py = cy + Math.sin(a) * (radius - 4);
          ctx.beginPath();
          ctx.arc(px, py, 3, 0, Math.PI * 2);
          ctx.fillStyle = '#DAAF37';
          ctx.fill();
        }
      }

      // Medalhão Central
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.fillStyle = '#09090d';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#DAAF37';
      ctx.shadowColor = 'rgba(218, 175, 55, 0.65)';
      ctx.shadowBlur = 14;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 33, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, 0.75)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#DAAF37';
      ctx.font = '700 10px Cinzel, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WHEEL OF', cx, cy - 6);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10px Cinzel, Georgia, serif';
      ctx.fillText('FORTUNE', cx, cy + 7);
      ctx.restore();

      ctx.restore();
    },
    [accentRgb]
  );

  // Redesenha sempre que fatias ou imagens carregarem
  useEffect(() => {
    drawWheel(rotationRef.current);
  }, [wheel?.slices, imagesVersion, drawWheel]);

  const processNextInQueue = useCallback(() => {
    if (isBusyRef.current) return;
    const next = queueRef.current.shift();
    setQueueCount(queueRef.current.length);
    if (!next) {
      setActiveSpin(null);
      return;
    }

    const slices = wheelRef.current?.slices || [];
    if (slices.length === 0) {
      processNextInQueue();
      return;
    }

    isBusyRef.current = true;
    setActiveSpin(next);
    setRevealedSpin(null);

    const count = slices.length;
    const targetIdx =
      next.slice_index >= 0 && next.slice_index < count ? next.slice_index : 0;

    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / count;
    const baseStart = rotationRef.current;
    const launchAngle = baseStart - WINDUP_ANGLE_RAD;
    const launchMod = ((launchAngle % twoPi) + twoPi) % twoPi;
    const targetMod =
      (((-Math.PI / 2 - (targetIdx + 0.5) * sliceAngle) % twoPi) + twoPi) % twoPi;
    let delta = targetMod - launchMod;
    if (delta <= 0) delta += twoPi;

    const fullTurns = deterministicTurns(next.id);
    const finalAngle = launchAngle + fullTurns * twoPi + delta;

    const totalLeadMs = PRE_SPIN_HOLD_MS + WINDUP_DURATION_MS;
    const startTime = performance.now();
    let lastSlice = -1;

    const step = (now: number) => {
      const elapsed = now - startTime;

      // Fase 1: pequena pausa inicial (350ms) para a roleta aparecer/chamar atenção
      if (elapsed < PRE_SPIN_HOLD_MS) {
        rotationRef.current = baseStart;
        drawWheel(baseStart);
        animFrameRef.current = requestAnimationFrame(step);
        return;
      }

      // Fase 2: "ameaça começar" — puxa levemente para trás com desaceleração suave (750ms)
      if (elapsed < totalLeadMs) {
        const w = (elapsed - PRE_SPIN_HOLD_MS) / WINDUP_DURATION_MS;
        const easedW = w < 0.5 ? 2 * w * w : 1 - Math.pow(-2 * w + 2, 2) / 2;
        const currentAngle = baseStart - WINDUP_ANGLE_RAD * easedW;
        rotationRef.current = currentAngle;
        drawWheel(currentAngle);
        animFrameRef.current = requestAnimationFrame(step);
        return;
      }

      // Fase 3: giro completo de 5–7 voltas parando exatamente no centro da fatia sorteada
      const spinElapsed = elapsed - totalLeadMs;
      const progress = Math.min(1, Math.max(0, spinElapsed / SPIN_DURATION_MS));
      const eased = easeOutQuint(progress);
      const currentAngle = launchAngle + (finalAngle - launchAngle) * eased;

      rotationRef.current = currentAngle;
      drawWheel(currentAngle);

      if (soundEnabled && soundRef.current) {
        const curSlice = Math.floor(
          ((((-Math.PI / 2 - currentAngle) % twoPi) + twoPi) % twoPi) / sliceAngle
        );
        if (curSlice !== lastSlice) {
          lastSlice = curSlice;
          soundRef.current.tick();
        }
      }

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        rotationRef.current = finalAngle;
        drawWheel(finalAngle);
        setRevealedSpin(next);
        const winningSlice = (wheelRef.current?.slices || [])[targetIdx];
        const isGrand = Boolean(winningSlice?.is_grand_prize);
        if (soundEnabled && soundRef.current) {
          if (isGrand) {
            soundRef.current.grandWin();
          } else {
            soundRef.current.win();
          }
        }

        revealTimerRef.current = window.setTimeout(() => {
          setRevealedSpin(null);
          isBusyRef.current = false;
          processNextInQueue();
        }, isGrand ? GRAND_PRIZE_HOLD_MS : REVEAL_HOLD_MS);
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [drawWheel, soundEnabled]);

  const enqueueSpins = useCallback(
    (incoming: WheelSpinRecord[]) => {
      let added = false;
      // Ordena do mais antigo para o mais recente
      const ordered = [...incoming].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      for (const s of ordered) {
        if (!seenSpinIdsRef.current.has(s.id)) {
          seenSpinIdsRef.current.add(s.id);
          queueRef.current.push(s);
          added = true;
        }
      }
      if (added) {
        setQueueCount(queueRef.current.length);
        processNextInQueue();
      }
    },
    [processNextInQueue]
  );

  const fetchWheelData = useCallback(async () => {
    try {
      const res = await fetch(`/api/wheels?id=${encodeURIComponent(wheelId)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.wheel) {
        setWheel(data.wheel);
        setNotFound(false);
      }
      const spins: WheelSpinRecord[] = Array.isArray(data?.spins) ? data.spins : [];

      if (!initializedRef.current) {
        // Primeira carga: marca histórico antigo como visto (exceto se disparado nos últimos 4 segundos)
        const now = Date.now();
        const fresh: WheelSpinRecord[] = [];
        for (const s of spins) {
          const ageMs = now - Date.parse(s.created_at);
          if (ageMs >= 0 && ageMs < 4000) {
            fresh.push(s);
          } else {
            seenSpinIdsRef.current.add(s.id);
          }
        }
        initializedRef.current = true;
        if (fresh.length > 0) enqueueSpins(fresh);
      } else {
        enqueueSpins(spins);
      }
    } catch {
      // mantém último estado válido
    }
  }, [wheelId, enqueueSpins]);

  useEffect(() => {
    fetchWheelData();

    // Fallback de polling a cada 2s (também mantém fatias atualizadas caso o streamer edite ao vivo)
    const interval = window.setInterval(fetchWheelData, 2000);

    // Supabase Realtime na tabela wheel_spins
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`wheel-overlay-${wheelId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'wheel_spins',
            filter: `wheel_id=eq.${wheelId}`,
          },
          (payload) => {
            const newRow = payload.new as WheelSpinRecord | undefined;
            if (newRow && newRow.id) {
              enqueueSpins([newRow]);
            }
          }
        )
        .subscribe();
    }

    return () => {
      window.clearInterval(interval);
      if (supabase && channel) supabase.removeChannel(channel);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
    };
  }, [wheelId, fetchWheelData, enqueueSpins]);

  const celebrationPetals = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: `${6 + ((i * 53) % 88)}%`,
        delay: `${(i % 6) * 0.2}s`,
        duration: `${2 + (i % 4) * 0.45}s`,
        isGold: i % 2 === 0,
        size: 8 + (i % 4) * 3,
      })),
    []
  );

  // Explosão de confetes em tela inteira para a animação de Grande Ganho
  const grandConfetti = useMemo(() => {
    const palette = ['#DAAF37', '#FDE047', '#E11D48', '#FB7185', '#FFFFFF', '#F59E0B', '#A855F7', '#34D399'];
    return Array.from({ length: 56 }, (_, i) => {
      const seed = (i * 37 + 13) % 100;
      const isBurst = i < 24;
      const side = i % 2 === 0 ? -1 : 1;
      return {
        id: i,
        isBurst,
        left: isBurst ? (side < 0 ? `${4 + (i % 12)}%` : `${84 + (i % 12)}%`) : `${(i * 19 + 5) % 94}%`,
        dx: isBurst ? `${side * (90 + ((i * 29) % 210))}px` : `${((i % 7) - 3) * 28}px`,
        dy: isBurst ? `${-(180 + ((i * 31) % 230))}px` : '0px',
        rot: `${((i * 73) % 540) - 270}deg`,
        delay: isBurst ? `${(i % 6) * 0.06}s` : `${(i % 10) * 0.24}s`,
        duration: isBurst ? `${1.8 + (i % 4) * 0.35}s` : `${2.4 + (i % 5) * 0.45}s`,
        color: palette[i % palette.length],
        width: 7 + (i % 4) * 3,
        height: i % 3 === 0 ? 7 + (i % 4) * 3 : 12 + (i % 4) * 4,
        isRound: i % 4 === 0,
      };
    });
  }, []);

  if (notFound) {
    return (
      <div className="w-full h-full flex items-center justify-center p-4 bg-transparent">
        <div className="rounded-2xl bg-zinc-950/85 backdrop-blur-xl border border-lycoris-500/40 px-6 py-4 text-center max-w-sm">
          <p className="font-serif text-sm font-bold text-white">Wheel of Fortune não encontrada</p>
        </div>
      </div>
    );
  }

  if (!wheel) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const isRunningOrRevealing = Boolean(activeSpin || revealedSpin);
  const shouldHide = hideIdle && !isRunningOrRevealing;
  const revealedSlice = revealedSpin ? wheel.slices[revealedSpin.slice_index] : undefined;
  const isGrandPrizeReveal = Boolean(revealedSpin && revealedSlice?.is_grand_prize);
  const revealedImageUrl = revealedSlice?.bg_image_url?.trim() || '';

  return (
    <div
      className={`relative w-full h-full flex flex-col items-center justify-center p-4 bg-transparent overflow-hidden transition-opacity duration-500 ${
        shouldHide ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <style>{`
        @keyframes lycoris-wheel-confetti {
          0% { transform: translateY(-18px) rotate(0deg) scale(0.8); opacity: 0; }
          15% { opacity: 1; }
          100% { transform: translateY(340px) rotate(320deg) scale(1); opacity: 0; }
        }
        @keyframes lycoris-grand-confetti-fall {
          0% { transform: translate3d(0, -30px, 0) rotate(0deg) scale(0.85); opacity: 0; }
          12% { opacity: 1; }
          85% { opacity: 0.95; }
          100% { transform: translate3d(var(--dx), 105vh, 0) rotate(var(--rot)) scale(1); opacity: 0; }
        }
        @keyframes lycoris-grand-confetti-burst {
          0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(0.5); opacity: 0; }
          12% { opacity: 1; }
          55% { transform: translate3d(var(--dx), var(--dy), 0) rotate(calc(var(--rot) * 0.5)) scale(1.1); opacity: 1; }
          100% { transform: translate3d(calc(var(--dx) * 1.25), 140px, 0) rotate(var(--rot)) scale(0.9); opacity: 0; }
        }
        @keyframes lycoris-grand-sunburst {
          0% { transform: rotate(0deg) scale(0.96); }
          50% { transform: rotate(180deg) scale(1.06); }
          100% { transform: rotate(360deg) scale(0.96); }
        }
        @keyframes lycoris-grand-shimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
      `}</style>

      {/* Confetes em tela inteira quando cair em um item marcado como Grande Ganho */}
      {isGrandPrizeReveal && (
        <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
          {grandConfetti.map((c) => (
            <span
              key={c.id}
              style={
                {
                  left: c.left,
                  top: c.isBurst ? '78%' : '-20px',
                  width: c.width,
                  height: c.height,
                  backgroundColor: c.color,
                  borderRadius: c.isRound ? '9999px' : '2px',
                  boxShadow: `0 0 8px ${c.color}88`,
                  '--dx': c.dx,
                  '--dy': c.dy,
                  '--rot': c.rot,
                  animation: `${
                    c.isBurst ? 'lycoris-grand-confetti-burst' : 'lycoris-grand-confetti-fall'
                  } ${c.duration} cubic-bezier(0.22, 1, 0.36, 1) ${c.delay} infinite`,
                } as React.CSSProperties
              }
              className="absolute"
            />
          ))}
        </div>
      )}

      {/* Cabeçalho compacto acima da roleta */}
      <div
        style={{
          borderColor: `rgba(${accentRgb}, 0.55)`,
          boxShadow: `0 0 28px -8px rgba(${accentRgb}, 0.5)`,
        }}
        className="mb-3 px-5 py-2 rounded-2xl bg-[#09090d]/88 backdrop-blur-xl border flex items-center gap-3 max-w-[540px]"
      >
        <Sparkles className="w-4 h-4 shrink-0 text-gothic-gold" />
        <h1 className="font-serif text-base font-bold text-white truncate">{wheel.title}</h1>

        {activeSpin?.donor_name && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-[11px] font-bold shrink-0">
            <Zap className="w-3 h-3" />
            {activeSpin.donor_name}
            {activeSpin.amount_brl ? ` • R$ ${Number(activeSpin.amount_brl).toFixed(2).replace('.', ',')}` : ''}
          </span>
        )}

        {queueCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-amber-950/85 border border-gothic-gold/60 text-gothic-gold text-[10px] font-bold shrink-0">
            +{queueCount} na fila
          </span>
        )}
      </div>

      {/* Container da Roleta + Ponteiro Fixo */}
      <div className="relative flex items-center justify-center w-[540px] h-[540px] max-w-[92vmin] max-h-[80vmin]">
        {/* Ponteiro fixo no topo (12h) */}
        <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
          <svg
            width="40"
            height="44"
            viewBox="0 0 38 42"
            className="drop-shadow-[0_4px_14px_rgba(225,29,72,0.85)]"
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

        <canvas ref={canvasRef} className="w-full h-full object-contain" />

        {/* Card Comemorativo Central */}
        {revealedSpin && !isGrandPrizeReveal && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6">
            <div
              style={{
                borderColor: revealedSpin.slice_color || '#DAAF37',
                boxShadow: `0 0 55px -6px ${revealedSpin.slice_color || '#DAAF37'}99`,
              }}
              className="relative w-full max-w-[420px] overflow-hidden rounded-3xl bg-[#09090d]/95 backdrop-blur-2xl border-2 p-7 text-center space-y-3 lycoris-podium-pop"
            >
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {celebrationPetals.map((p) => (
                  <span
                    key={p.id}
                    style={{
                      left: p.left,
                      width: p.size,
                      height: p.size * 0.65,
                      backgroundColor: p.isGold
                        ? '#DAAF37'
                        : revealedSpin.slice_color || accent,
                      animation: `lycoris-wheel-confetti ${p.duration} ease-in ${p.delay} infinite`,
                    }}
                    className="absolute -top-4 rounded-full opacity-90"
                  />
                ))}
              </div>

              <div className="relative z-10 space-y-2.5">
                <div className="w-14 h-14 rounded-2xl bg-amber-950/70 border border-gothic-gold/70 mx-auto flex items-center justify-center shadow-gold-glow">
                  <Trophy className="w-7 h-7 text-gothic-gold" />
                </div>

                {revealedSpin.donor_name && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-[11px] font-bold text-emerald-300">
                    <Zap className="w-3 h-3" />
                    {revealedSpin.donor_name}
                    {revealedSpin.amount_brl
                      ? ` • R$ ${Number(revealedSpin.amount_brl).toFixed(2).replace('.', ',')}`
                      : ''}
                  </div>
                )}

                <h2 className="font-serif text-3xl sm:text-4xl font-black text-white gold-glow break-words">
                  {revealedSpin.slice_label}
                </h2>
              </div>
            </div>
          </div>
        )}

        {/* Animação Especial de GRANDE GANHO */}
        {revealedSpin && isGrandPrizeReveal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
            {/* Aura dourada giratória atrás do card */}
            <div
              className="pointer-events-none absolute w-[460px] h-[460px] rounded-full opacity-50 blur-2xl"
              style={{
                background:
                  'conic-gradient(from 0deg, rgba(218,175,55,0.65), rgba(225,29,72,0.55), rgba(253,224,71,0.75), rgba(225,29,72,0.45), rgba(218,175,55,0.65))',
                animation: 'lycoris-grand-sunburst 9s linear infinite',
              }}
            />

            <div
              style={{
                borderColor: '#DAAF37',
                boxShadow:
                  '0 0 70px -4px rgba(218, 175, 55, 0.85), 0 0 110px -12px rgba(225, 29, 72, 0.7)',
              }}
              className="relative w-full max-w-[460px] overflow-hidden rounded-3xl bg-[#09090d]/96 backdrop-blur-2xl border-2 p-6 text-center space-y-3 lycoris-podium-pop"
            >
              {/* Faixa superior dourada cintilante */}
              <div
                style={{
                  backgroundImage:
                    'linear-gradient(90deg, #B45309, #FDE047, #DAAF37, #E11D48, #FDE047, #B45309)',
                  backgroundSize: '240% 240%',
                  animation: 'lycoris-grand-shimmer 3s ease infinite',
                }}
                className="inline-flex items-center gap-2 px-4 py-1 rounded-full text-zinc-950 font-black text-xs uppercase tracking-[0.2em] shadow-[0_0_24px_rgba(253,224,71,0.65)]"
              >
                <Crown className="w-4 h-4" />
                Grande Ganho!
                <Crown className="w-4 h-4" />
              </div>

              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200">
                {revealedSpin.donor_name
                  ? `${revealedSpin.donor_name} ganhou o grande prêmio!`
                  : 'Ganhou o grande prêmio!'}
              </p>

              {/* Destaque da imagem de fundo da fatia, caso possua */}
              {revealedImageUrl ? (
                <div className="relative mx-auto w-full max-w-[340px] rounded-2xl overflow-hidden border-2 border-gothic-gold/80 bg-black/60 shadow-[0_0_32px_rgba(218,175,55,0.45)] p-1.5">
                  <img
                    src={revealedImageUrl}
                    alt={revealedSpin.slice_label}
                    className="w-full max-h-[210px] object-contain rounded-xl mx-auto"
                  />
                </div>
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500/30 to-lycoris-600/30 border-2 border-gothic-gold mx-auto flex items-center justify-center shadow-[0_0_30px_rgba(218,175,55,0.6)]">
                  <Trophy className="w-9 h-9 text-gothic-gold animate-bounce" />
                </div>
              )}

              {revealedSpin.donor_name && revealedSpin.amount_brl && (
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-[11px] font-bold text-emerald-300">
                  <Zap className="w-3 h-3" />
                  {revealedSpin.donor_name} • R${' '}
                  {Number(revealedSpin.amount_brl).toFixed(2).replace('.', ',')}
                </div>
              )}

              <h2 className="font-serif text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-200 drop-shadow-[0_2px_18px_rgba(218,175,55,0.7)] break-words">
                {revealedSpin.slice_label}
              </h2>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
