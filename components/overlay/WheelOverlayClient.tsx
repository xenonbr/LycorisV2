"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles, Zap, Trophy, Crown, Gem, Coins, Award } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { WheelConfig, WheelSlice, WheelSpinRecord } from '@/lib/types';
import { drawSliceImageInWedge } from '@/lib/wheelMath';
import {
  buildGachaBatchSummary,
  GACHA_BATCH_COLLECT_MS,
  GachaBatchSummary,
  takeNextRunFromQueue,
} from '@/lib/gachaBatch';
import { LycorisCrownIcon, LycorisGiftIcon, LycorisTrophyIcon } from '@/components/GrimoireIcons';

const PRE_SPIN_HOLD_MS = 350;
const WINDUP_DURATION_MS = 750;
const WINDUP_ANGLE_RAD = 0.28; // ~16° para trás (efeito de puxada / ameaça antes de girar)
const SPIN_DURATION_MS = 6000;
const REVEAL_HOLD_MS = 4500;
const BRONZE_PRIZE_HOLD_MS = 6000;
const GRAND_PRIZE_HOLD_MS = 7500;
const DIAMOND_PRIZE_HOLD_MS = 9000;
const LEGENDARY_PRIZE_HOLD_MS = 10500;
const GACHA_REVEAL_HOLD_MS = 11500;
const GACHA_SUPER_REVEAL_HOLD_MS = 13500;

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '225, 29, 72';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '225, 29, 72';
  return `${r}, ${g}, ${b}`;
}

function hashSpinId(spinId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < spinId.length; i++) {
    hash ^= spinId.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function deterministicTurns(spinId: string): number {
  return 5 + (hashSpinId(spinId) % 3); // 5, 6 ou 7 voltas completas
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

  bronzeWin() {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      // Fanfarra quente de Ganho Bronze (tríade metálica suave)
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + i * 0.095;
        osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.1, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.7);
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

  diamondWin() {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      // Arpejo cristalino de joias + acorde majestoso + sinos brilhantes
      const crystalNotes: Array<{ freq: number; delay: number; dur: number; type: OscillatorType; vol: number }> = [
        { freq: 587.33, delay: 0.0, dur: 0.35, type: 'sine', vol: 0.09 },
        { freq: 739.99, delay: 0.07, dur: 0.35, type: 'sine', vol: 0.09 },
        { freq: 880.0, delay: 0.14, dur: 0.4, type: 'sine', vol: 0.1 },
        { freq: 1174.66, delay: 0.21, dur: 0.55, type: 'triangle', vol: 0.11 },
        { freq: 1479.98, delay: 0.29, dur: 0.7, type: 'sine', vol: 0.1 },
        { freq: 1760.0, delay: 0.37, dur: 0.9, type: 'sine', vol: 0.09 },
        { freq: 2349.32, delay: 0.46, dur: 1.15, type: 'sine', vol: 0.08 },
        // Acorde grave brilhante de sustentação
        { freq: 293.66, delay: 0.36, dur: 1.1, type: 'triangle', vol: 0.08 },
        { freq: 440.0, delay: 0.36, dur: 1.1, type: 'sine', vol: 0.07 },
        // Cintilações agudas finais
        { freq: 2959.96, delay: 0.65, dur: 0.6, type: 'sine', vol: 0.05 },
        { freq: 3520.0, delay: 0.82, dur: 0.75, type: 'sine', vol: 0.045 },
      ];
      crystalNotes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + n.delay;
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(n.vol, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + n.dur + 0.05);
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
  const [activeBatch, setActiveBatch] = useState<GachaBatchSummary | null>(null);
  const [revealedBatch, setRevealedBatch] = useState<GachaBatchSummary | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [imagesVersion, setImagesVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const collectTimerRef = useRef<number | null>(null);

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

          // Fatia base (cor de fundo personalizada ou gradiente Camaleão para Legendary)
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startA, endA);
          ctx.closePath();
          if (slice.is_legendary_prize) {
            const hueBase = ((performance.now() * 0.055) + i * 28) % 360;
            const gx = cx + Math.cos(midA) * radius;
            const gy = cy + Math.sin(midA) * radius;
            const chameleonGrad = ctx.createLinearGradient(cx, cy, gx, gy);
            chameleonGrad.addColorStop(0, `hsl(${hueBase}, 88%, 42%)`);
            chameleonGrad.addColorStop(0.5, `hsl(${(hueBase + 75) % 360}, 92%, 50%)`);
            chameleonGrad.addColorStop(1, `hsl(${(hueBase + 150) % 360}, 88%, 44%)`);
            ctx.fillStyle = chameleonGrad;
          } else {
            ctx.fillStyle = slice.bg_color || '#E11D48';
          }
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

          // Texto do campo da fatia (inverte no hemisfério esquerdo para nunca ficar de cabeça para baixo)
          const normalizedA = ((midA % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const isLeftHalf = normalizedA > Math.PI / 2 && normalizedA < (Math.PI * 3) / 2;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.fillStyle = slice.text_color || '#FFFFFF';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = 5;
          if (isLeftHalf) {
            ctx.rotate(midA + Math.PI);
            ctx.textAlign = 'left';
            ctx.fillText(label, -(radius - 16), 0);
          } else {
            ctx.rotate(midA);
            ctx.textAlign = 'right';
            ctx.fillText(label, radius - 16, 0);
          }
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
    const slices = wheelRef.current?.slices || [];
    if (slices.length === 0) {
      if (queueRef.current.length === 0) {
        setActiveSpin(null);
        setActiveBatch(null);
      }
      return;
    }

    const run = takeNextRunFromQueue(queueRef.current);
    setQueueCount(queueRef.current.length);
    if (run.spins.length === 0) {
      setActiveSpin(null);
      setActiveBatch(null);
      return;
    }

    const batchSummary = run.isGachaBatch
      ? buildGachaBatchSummary(run.spins, slices)
      : null;
    const next = batchSummary ? batchSummary.leadSpin : run.spins[0];

    isBusyRef.current = true;
    setActiveBatch(batchSummary);
    setActiveSpin(next);
    setRevealedSpin(null);
    setRevealedBatch(null);

    const count = slices.length;
    const targetIdx =
      next.slice_index >= 0 && next.slice_index < count ? next.slice_index : 0;

    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / count;
    const baseStart = rotationRef.current;
    const launchAngle = baseStart - WINDUP_ANGLE_RAD;
    const launchMod = ((launchAngle % twoPi) + twoPi) % twoPi;

    // Parada limpa e direta dentro da fatia sorteada pelo servidor (sem fake spin / recuo)
    const h = hashSpinId(next.id);
    const finalU = 0.25 + ((h % 51) / 100); // sempre centralizado em [0.25, 0.75] da fatia sorteada

    const finalMod =
      (((-Math.PI / 2 - (targetIdx + finalU) * sliceAngle) % twoPi) + twoPi) % twoPi;
    let delta = finalMod - launchMod;
    if (delta <= 0) delta += twoPi;

    const fullTurns = deterministicTurns(next.id);
    const finalAngle = launchAngle + fullTurns * twoPi + delta;

    const totalLeadMs = PRE_SPIN_HOLD_MS + WINDUP_DURATION_MS;
    const totalAnimMs = totalLeadMs + SPIN_DURATION_MS;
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

      // Fase 2: puxada inicial suave antes de lançar o giro (750ms)
      if (elapsed < totalLeadMs) {
        const w = (elapsed - PRE_SPIN_HOLD_MS) / WINDUP_DURATION_MS;
        const easedW = w < 0.5 ? 2 * w * w : 1 - Math.pow(-2 * w + 2, 2) / 2;
        const currentAngle = baseStart - WINDUP_ANGLE_RAD * easedW;
        rotationRef.current = currentAngle;
        drawWheel(currentAngle);
        animFrameRef.current = requestAnimationFrame(step);
        return;
      }

      // Fase 3: giro completo de 5–7 voltas parando diretamente na fatia sorteada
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

      if (elapsed < totalAnimMs) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        rotationRef.current = finalAngle;
        drawWheel(finalAngle);

        if (batchSummary) {
          setRevealedBatch(batchSummary);
          const isLegendary = batchSummary.highestTier === 'legendary';
          const isDiamond = batchSummary.highestTier === 'diamond';
          const isGrand = batchSummary.highestTier === 'gold';
          const isBronze = batchSummary.highestTier === 'bronze';
          if (soundEnabled && soundRef.current) {
            if (isLegendary || isDiamond) soundRef.current.diamondWin();
            else if (isGrand) soundRef.current.grandWin();
            else if (isBronze) soundRef.current.bronzeWin();
            else soundRef.current.win();
          }

          revealTimerRef.current = window.setTimeout(() => {
            setRevealedBatch(null);
            setActiveBatch(null);
            isBusyRef.current = false;
            processNextInQueue();
          }, isLegendary || isDiamond || isGrand ? GACHA_SUPER_REVEAL_HOLD_MS : GACHA_REVEAL_HOLD_MS);
        } else {
          setRevealedSpin(next);
          const winningSlice = (wheelRef.current?.slices || [])[targetIdx];
          const isLegendary = Boolean(winningSlice?.is_legendary_prize || next.prize_tier === 'legendary');
          const isDiamond = !isLegendary && Boolean(winningSlice?.is_diamond_prize);
          const isGrand = !isLegendary && !isDiamond && Boolean(winningSlice?.is_grand_prize);
          const isBronze =
            !isLegendary && !isDiamond && !isGrand && Boolean(winningSlice?.is_bronze_prize);
          if (soundEnabled && soundRef.current) {
            if (isLegendary || isDiamond) {
              soundRef.current.diamondWin();
            } else if (isGrand) {
              soundRef.current.grandWin();
            } else if (isBronze) {
              soundRef.current.bronzeWin();
            } else {
              soundRef.current.win();
            }
          }

          revealTimerRef.current = window.setTimeout(() => {
            setRevealedSpin(null);
            isBusyRef.current = false;
            processNextInQueue();
          }, isLegendary ? LEGENDARY_PRIZE_HOLD_MS : isDiamond ? DIAMOND_PRIZE_HOLD_MS : isGrand ? GRAND_PRIZE_HOLD_MS : isBronze ? BRONZE_PRIZE_HOLD_MS : REVEAL_HOLD_MS);
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [drawWheel, soundEnabled]);

  const enqueueSpins = useCallback(
    (incoming: WheelSpinRecord[]) => {
      let added = false;
      let looksLikeMultiBatch = incoming.length > 1;
      // Ordena do mais antigo para o mais recente
      const ordered = [...incoming].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      for (const s of ordered) {
        if (s.external_event_id && s.external_event_id.includes('#')) {
          looksLikeMultiBatch = true;
        }
        if (!seenSpinIdsRef.current.has(s.id)) {
          seenSpinIdsRef.current.add(s.id);
          queueRef.current.push(s);
          added = true;
        }
      }
      if (added) {
        setQueueCount(queueRef.current.length);
        if (!isBusyRef.current) {
          if (looksLikeMultiBatch) {
            if (collectTimerRef.current) window.clearTimeout(collectTimerRef.current);
            collectTimerRef.current = window.setTimeout(() => {
              collectTimerRef.current = null;
              processNextInQueue();
            }, GACHA_BATCH_COLLECT_MS);
          } else {
            processNextInQueue();
          }
        }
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
      if (collectTimerRef.current) window.clearTimeout(collectTimerRef.current);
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

  // Chuva de diamantes facetados + brilhos de joias para a animação de Ganho Diamond
  const diamondRain = useMemo(() => {
    const gemThemes = [
      { top: '#E0F2FE', left: '#38BDF8', right: '#0284C7', glow: 'rgba(56, 189, 248, 0.85)' }, // Diamante Azul
      { top: '#FFFFFF', left: '#A5F3FC', right: '#22D3EE', glow: 'rgba(165, 243, 252, 0.9)' }, // Diamante Cristal
      { top: '#F5F3FF', left: '#C084FC', right: '#7C3AED', glow: 'rgba(192, 132, 252, 0.85)' }, // Ametista
      { top: '#FDF2F8', left: '#F472B6', right: '#DB2777', glow: 'rgba(244, 114, 182, 0.8)' }, // Quartzo Rosa
      { top: '#ECFEFF', left: '#67E8F9', right: '#0891B2', glow: 'rgba(103, 232, 249, 0.9)' }, // Água-Marinha
    ];
    return Array.from({ length: 34 }, (_, i) => {
      const theme = gemThemes[i % gemThemes.length];
      return {
        id: i,
        left: `${3 + ((i * 29 + 7) % 94)}%`,
        dx: `${((i % 7) - 3) * 24}px`,
        rot: `${((i * 47) % 240) - 120}deg`,
        delay: `${(i % 11) * 0.28}s`,
        duration: `${2.8 + (i % 5) * 0.55}s`,
        size: i % 3 === 0 ? 30 + (i % 3) * 6 : 20 + (i % 4) * 4,
        isSparkle: i % 4 === 3,
        theme,
      };
    });
  }, []);

  // Animação contínua do gradiente Camaleão para fatias Legendary mesmo quando a roleta está parada
  const hasLegendarySlice = Boolean(wheel?.slices?.some((s) => s.is_legendary_prize));
  useEffect(() => {
    if (!hasLegendarySlice) return;
    let rafId = 0;
    let lastDraw = 0;
    const tick = (now: number) => {
      if (!animFrameRef.current && now - lastDraw >= 36) {
        lastDraw = now;
        drawWheel(rotationRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasLegendarySlice, drawWheel]);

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

  const isRunningOrRevealing = Boolean(activeSpin || revealedSpin || activeBatch || revealedBatch);
  const shouldHide = hideIdle && !isRunningOrRevealing;
  const revealedSlice = revealedSpin ? wheel.slices[revealedSpin.slice_index] : undefined;
  const isLegendaryPrizeReveal = Boolean(
    revealedSpin && (revealedSlice?.is_legendary_prize || revealedSpin.prize_tier === 'legendary')
  );
  const isDiamondPrizeReveal = Boolean(
    revealedSpin && !isLegendaryPrizeReveal && revealedSlice?.is_diamond_prize
  );
  const isGrandPrizeReveal = Boolean(
    revealedSpin &&
      !isLegendaryPrizeReveal &&
      !isDiamondPrizeReveal &&
      revealedSlice?.is_grand_prize
  );
  const isBronzePrizeReveal = Boolean(
    revealedSpin &&
      !isLegendaryPrizeReveal &&
      !isDiamondPrizeReveal &&
      !isGrandPrizeReveal &&
      revealedSlice?.is_bronze_prize
  );
  const showDiamondRain =
    isLegendaryPrizeReveal ||
    isDiamondPrizeReveal ||
    revealedBatch?.highestTier === 'legendary' ||
    revealedBatch?.highestTier === 'diamond';
  const showGrandConfetti =
    isLegendaryPrizeReveal ||
    isGrandPrizeReveal ||
    revealedBatch?.highestTier === 'legendary' ||
    revealedBatch?.highestTier === 'gold';
  const revealedImageUrl = revealedSlice?.bg_image_url?.trim() || '';
  const revealedPointsDelta = Number(revealedSlice?.points_delta || 0);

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
        @keyframes lycoris-diamond-fall {
          0% { transform: translate3d(0, -50px, 0) rotate(0deg) scale(0.75); opacity: 0; }
          12% { opacity: 1; }
          82% { opacity: 0.95; }
          100% { transform: translate3d(var(--dx), 106vh, 0) rotate(var(--rot)) scale(1.05); opacity: 0; }
        }
        @keyframes lycoris-diamond-sweep {
          0% { transform: translateX(-140%) skewX(-24deg); }
          55%, 100% { transform: translateX(240%) skewX(-24deg); }
        }
        @keyframes lycoris-diamond-float {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-7px) scale(1.06); }
        }
        @keyframes lycoris-diamond-twinkle {
          0%, 100% { opacity: 0.35; transform: scale(0.75) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.25) rotate(45deg); }
        }
        @keyframes lycoris-gacha-card-in {
          0% { opacity: 0; transform: translateY(22px) scale(0.86); }
          65% { opacity: 1; transform: translateY(-3px) scale(1.02); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes lycoris-gacha-timer {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
      `}</style>

      {/* Chuva de diamantes facetados e brilhos cristalinos para Ganho Diamond */}
      {showDiamondRain && (
        <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
          {diamondRain.map((d) => (
            <div
              key={d.id}
              style={
                {
                  left: d.left,
                  top: '-48px',
                  width: d.size,
                  height: d.size,
                  '--dx': d.dx,
                  '--rot': d.rot,
                  filter: `drop-shadow(0 0 10px ${d.theme.glow})`,
                  animation: `lycoris-diamond-fall ${d.duration} ease-in ${d.delay} infinite`,
                } as React.CSSProperties
              }
              className="absolute"
            >
              {d.isSparkle ? (
                <svg viewBox="0 0 32 32" className="w-full h-full">
                  <path
                    d="M16 1 L19.5 12.5 L31 16 L19.5 19.5 L16 31 L12.5 19.5 L1 16 L12.5 12.5 Z"
                    fill={d.theme.top}
                    stroke={d.theme.left}
                    strokeWidth="1"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 40 36" className="w-full h-full">
                  {/* Coroa superior do diamante */}
                  <polygon points="10,2 30,2 38,12 2,12" fill={d.theme.top} />
                  <polygon points="10,2 20,12 2,12" fill={d.theme.left} opacity="0.65" />
                  <polygon points="30,2 38,12 20,12" fill={d.theme.left} opacity="0.85" />
                  {/* Pavilhão inferior facetado */}
                  <polygon points="2,12 20,12 20,34" fill={d.theme.left} />
                  <polygon points="38,12 20,12 20,34" fill={d.theme.right} />
                  <polygon points="12,12 28,12 20,34" fill={d.theme.top} opacity="0.55" />
                  {/* Brilho de contorno */}
                  <polygon
                    points="10,2 30,2 38,12 20,34 2,12"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                    strokeOpacity="0.85"
                  />
                </svg>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Confetes em tela inteira quando cair em um item marcado como Grande Ganho */}
      {showGrandConfetti && (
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
        className={`mb-3 px-5 py-2 rounded-2xl bg-[#09090d]/88 backdrop-blur-xl border flex flex-wrap items-center justify-center gap-2.5 max-w-[600px] transition-opacity duration-300 ${
          revealedBatch ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <Sparkles className="w-4 h-4 shrink-0 text-gothic-gold" />
        <h1 className="font-serif text-base font-bold text-white truncate">{wheel.title}</h1>

        {activeBatch && (
          <span
            style={{
              backgroundImage: 'linear-gradient(90deg, #B45309, #FDE047, #E11D48, #FDE047, #B45309)',
              backgroundSize: '220% 220%',
              animation: 'lycoris-grand-shimmer 2.8s ease infinite',
            }}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-zinc-950 text-[11px] font-black uppercase tracking-wider shrink-0 shadow-[0_0_16px_rgba(253,224,71,0.55)]"
          >
            ✦ MULTI-GIRO ×{activeBatch.totalSpins}
          </span>
        )}

        {activeSpin?.donor_name && (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold shrink-0 ${
              activeSpin.trigger_source === 'admin_gift'
                ? 'bg-amber-950/90 border-gothic-gold/75 text-amber-200'
                : 'bg-emerald-950/85 border-emerald-500/50 text-emerald-300'
            }`}
          >
            {activeSpin.trigger_source === 'admin_gift' ? (
              <>
                <LycorisGiftIcon className="w-3.5 h-3.5" />
                <span className="uppercase tracking-wider text-[10px] text-gothic-gold">Presente</span>
                <span className="opacity-60">•</span>
              </>
            ) : (
              <Zap className="w-3 h-3" />
            )}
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
        {revealedSpin &&
          !isLegendaryPrizeReveal &&
          !isGrandPrizeReveal &&
          !isDiamondPrizeReveal &&
          !isBronzePrizeReveal && (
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
                <div className="w-14 h-14 rounded-2xl bg-amber-950/70 border border-gothic-gold/70 mx-auto flex items-center justify-center shadow-gold-glow p-1.5">
                  <LycorisTrophyIcon className="w-10 h-10" />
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

                {revealedPointsDelta !== 0 && revealedSpin.donor_name && (
                  <div
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-xs font-black tracking-wide ${
                      revealedPointsDelta > 0
                        ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-300 shadow-[0_0_18px_rgba(52,211,153,0.4)]'
                        : 'bg-rose-950/85 border-rose-500/70 text-rose-300 shadow-[0_0_18px_rgba(244,63,94,0.4)]'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>
                      {revealedPointsDelta > 0 ? '+' : ''}
                      {revealedPointsDelta.toLocaleString('pt-BR')} pontos
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Animação Especial de GANHO BRONZE */}
        {revealedSpin && isBronzePrizeReveal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="pointer-events-none absolute w-[420px] h-[420px] rounded-full opacity-45 blur-2xl"
              style={{
                background:
                  'conic-gradient(from 0deg, rgba(217,119,6,0.6), rgba(180,83,9,0.55), rgba(251,191,36,0.5), rgba(146,64,14,0.6), rgba(217,119,6,0.6))',
                animation: 'lycoris-grand-sunburst 11s linear infinite',
              }}
            />

            <div
              style={{
                borderColor: '#D97706',
                boxShadow:
                  '0 0 55px -6px rgba(217, 119, 6, 0.75), 0 0 90px -16px rgba(180, 83, 9, 0.6)',
              }}
              className="relative w-full max-w-[440px] overflow-hidden rounded-3xl bg-[#110b07]/96 backdrop-blur-2xl border-2 p-6 text-center space-y-3 lycoris-podium-pop"
            >
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {celebrationPetals.map((p) => (
                  <span
                    key={p.id}
                    style={{
                      left: p.left,
                      width: p.size,
                      height: p.size * 0.65,
                      backgroundColor: p.isGold ? '#F59E0B' : '#B45309',
                      animation: `lycoris-wheel-confetti ${p.duration} ease-in ${p.delay} infinite`,
                    }}
                    className="absolute -top-4 rounded-full opacity-90"
                  />
                ))}
              </div>

              <div
                style={{
                  backgroundImage:
                    'linear-gradient(90deg, #92400E, #F59E0B, #D97706, #FCD34D, #B45309, #92400E)',
                  backgroundSize: '240% 240%',
                  animation: 'lycoris-grand-shimmer 3.2s ease infinite',
                }}
                className="relative z-10 inline-flex items-center gap-2 px-4 py-1 rounded-full text-zinc-950 font-black text-xs uppercase tracking-[0.2em] shadow-[0_0_20px_rgba(217,119,6,0.6)]"
              >
                <Award className="w-4 h-4" />
                Ganho Bronze!
                <Award className="w-4 h-4" />
              </div>

              <p className="relative z-10 text-xs font-bold uppercase tracking-[0.16em] text-amber-300/90">
                {revealedSpin.donor_name
                  ? `${revealedSpin.donor_name} conquistou um prêmio Bronze!`
                  : 'Conquistou um prêmio Bronze!'}
              </p>

              {revealedImageUrl ? (
                <div className="relative z-10 mx-auto w-full max-w-[320px] rounded-2xl overflow-hidden border-2 border-amber-600/80 bg-black/60 shadow-[0_0_26px_rgba(217,119,6,0.45)] p-1.5">
                  <img
                    src={revealedImageUrl}
                    alt={revealedSpin.slice_label}
                    className="w-full max-h-[195px] object-contain rounded-xl mx-auto"
                  />
                </div>
              ) : (
                <div className="relative z-10 w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-700/35 to-orange-900/40 border-2 border-amber-600 mx-auto flex items-center justify-center shadow-[0_0_24px_rgba(217,119,6,0.55)]">
                  <Award className="w-9 h-9 text-amber-400 animate-bounce" />
                </div>
              )}

              {revealedSpin.donor_name && revealedSpin.amount_brl && (
                <div className="relative z-10 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-[11px] font-bold text-emerald-300">
                  <Zap className="w-3 h-3" />
                  {revealedSpin.donor_name} • R${' '}
                  {Number(revealedSpin.amount_brl).toFixed(2).replace('.', ',')}
                </div>
              )}

              <h2 className="relative z-10 font-serif text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-orange-400 to-amber-200 drop-shadow-[0_2px_14px_rgba(217,119,6,0.65)] break-words">
                {revealedSpin.slice_label}
              </h2>

              {revealedPointsDelta !== 0 && revealedSpin.donor_name && (
                <div
                  className={`relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-xs font-black tracking-wide ${
                    revealedPointsDelta > 0
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-300'
                      : 'bg-rose-950/85 border-rose-500/70 text-rose-300'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>
                    {revealedPointsDelta > 0 ? '+' : ''}
                    {revealedPointsDelta.toLocaleString('pt-BR')} pontos
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Animação Especial de GANHO OURO */}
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
                <LycorisCrownIcon className="w-4 h-4" />
                Ganho Ouro!
                <LycorisCrownIcon className="w-4 h-4" />
              </div>

              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200">
                {revealedSpin.donor_name
                  ? `${revealedSpin.donor_name} ganhou um prêmio Ouro!`
                  : 'Ganhou um prêmio Ouro!'}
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
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500/30 to-lycoris-600/30 border-2 border-gothic-gold mx-auto flex items-center justify-center shadow-[0_0_30px_rgba(218,175,55,0.6)] p-1.5">
                  <LycorisTrophyIcon className="w-11 h-11 animate-bounce" />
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

              {revealedPointsDelta !== 0 && revealedSpin.donor_name && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-xs font-black tracking-wide ${
                    revealedPointsDelta > 0
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-300'
                      : 'bg-rose-950/85 border-rose-500/70 text-rose-300'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>
                    {revealedPointsDelta > 0 ? '+' : ''}
                    {revealedPointsDelta.toLocaleString('pt-BR')} pontos
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Animação Suprema de GANHO DIAMOND (Tema Joias & Diamantes) */}
        {revealedSpin && isDiamondPrizeReveal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
            {/* Aura prismática de diamante giratória atrás do card */}
            <div
              className="pointer-events-none absolute w-[500px] h-[500px] rounded-full opacity-60 blur-2xl"
              style={{
                background:
                  'conic-gradient(from 0deg, rgba(103,232,249,0.8), rgba(192,132,252,0.7), rgba(240,249,255,0.9), rgba(56,189,248,0.75), rgba(244,114,182,0.55), rgba(103,232,249,0.8))',
                animation: 'lycoris-grand-sunburst 7s linear infinite',
              }}
            />

            <div
              style={{
                borderColor: '#67E8F9',
                boxShadow:
                  '0 0 80px -4px rgba(103, 232, 249, 0.85), 0 0 120px -10px rgba(168, 85, 247, 0.7), inset 0 0 36px rgba(224, 242, 254, 0.16)',
                background:
                  'linear-gradient(145deg, rgba(8, 16, 30, 0.96), rgba(16, 12, 34, 0.97), rgba(7, 22, 34, 0.96))',
              }}
              className="relative w-full max-w-[470px] overflow-hidden rounded-3xl backdrop-blur-2xl border-2 p-6 text-center space-y-3 lycoris-podium-pop"
            >
              {/* Feixe de luz cristalino varrendo o card */}
              <div
                className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                style={{ animation: 'lycoris-diamond-sweep 2.8s ease-in-out infinite' }}
              />

              {/* Estrelas cintilantes nos cantos do card */}
              <Sparkles
                className="pointer-events-none absolute top-4 left-4 w-5 h-5 text-cyan-200"
                style={{ animation: 'lycoris-diamond-twinkle 1.8s ease-in-out infinite' }}
              />
              <Sparkles
                className="pointer-events-none absolute top-4 right-4 w-5 h-5 text-violet-200"
                style={{ animation: 'lycoris-diamond-twinkle 1.8s ease-in-out 0.6s infinite' }}
              />
              <Sparkles
                className="pointer-events-none absolute bottom-4 left-5 w-4 h-4 text-sky-300"
                style={{ animation: 'lycoris-diamond-twinkle 2.1s ease-in-out 0.3s infinite' }}
              />
              <Sparkles
                className="pointer-events-none absolute bottom-4 right-5 w-4 h-4 text-pink-200"
                style={{ animation: 'lycoris-diamond-twinkle 2.1s ease-in-out 0.9s infinite' }}
              />

              {/* Faixa superior prismática de joia */}
              <div
                style={{
                  backgroundImage:
                    'linear-gradient(90deg, #06B6D4, #E0F2FE, #67E8F9, #C084FC, #FFFFFF, #38BDF8, #06B6D4)',
                  backgroundSize: '260% 260%',
                  animation: 'lycoris-grand-shimmer 2.6s ease infinite',
                }}
                className="relative z-10 inline-flex items-center gap-2 px-5 py-1.5 rounded-full text-slate-950 font-black text-xs uppercase tracking-[0.22em] shadow-[0_0_28px_rgba(103,232,249,0.85)]"
              >
                <Gem className="w-4 h-4" />
                Ganho Diamond!
                <Gem className="w-4 h-4" />
              </div>

              <p className="relative z-10 text-xs font-bold uppercase tracking-[0.18em] text-cyan-200">
                {revealedSpin.donor_name
                  ? `${revealedSpin.donor_name} conquistou o prêmio Diamond!`
                  : 'Conquistou o prêmio Diamond!'}
              </p>

              {/* Destaque da imagem de fundo da fatia em moldura de joia, ou diamante 3D SVG */}
              {revealedImageUrl ? (
                <div className="relative z-10 mx-auto w-full max-w-[350px] rounded-2xl overflow-hidden border-2 border-cyan-300/90 bg-slate-950/75 shadow-[0_0_40px_rgba(56,189,248,0.55),inset_0_0_18px_rgba(255,255,255,0.2)] p-1.5">
                  <img
                    src={revealedImageUrl}
                    alt={revealedSpin.slice_label}
                    className="w-full max-h-[215px] object-contain rounded-xl mx-auto"
                  />
                </div>
              ) : (
                <div
                  className="relative z-10 w-24 h-24 mx-auto flex items-center justify-center rounded-3xl border-2 border-cyan-300/80 bg-gradient-to-br from-cyan-400/25 via-white/15 to-violet-500/25 shadow-[0_0_40px_rgba(103,232,249,0.75)]"
                  style={{ animation: 'lycoris-diamond-float 2.2s ease-in-out infinite' }}
                >
                  <svg viewBox="0 0 40 36" className="w-14 h-14 drop-shadow-[0_0_14px_rgba(165,243,252,0.95)]">
                    <polygon points="10,2 30,2 38,12 2,12" fill="#E0F2FE" />
                    <polygon points="10,2 20,12 2,12" fill="#67E8F9" />
                    <polygon points="30,2 38,12 20,12" fill="#C084FC" opacity="0.85" />
                    <polygon points="2,12 20,12 20,34" fill="#38BDF8" />
                    <polygon points="38,12 20,12 20,34" fill="#0284C7" />
                    <polygon points="12,12 28,12 20,34" fill="#FFFFFF" opacity="0.65" />
                    <polygon points="10,2 30,2 38,12 20,34 2,12" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
                  </svg>
                </div>
              )}

              {revealedSpin.donor_name && revealedSpin.amount_brl && (
                <div className="relative z-10 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-cyan-950/85 border border-cyan-400/60 text-[11px] font-bold text-cyan-200">
                  <Zap className="w-3 h-3 text-cyan-300" />
                  {revealedSpin.donor_name} • R${' '}
                  {Number(revealedSpin.amount_brl).toFixed(2).replace('.', ',')}
                </div>
              )}

              <h2 className="relative z-10 font-serif text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-100 via-white to-violet-200 drop-shadow-[0_2px_20px_rgba(103,232,249,0.85)] break-words">
                {revealedSpin.slice_label}
              </h2>

              {revealedPointsDelta !== 0 && revealedSpin.donor_name && (
                <div
                  className={`relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-xs font-black tracking-wide ${
                    revealedPointsDelta > 0
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-300'
                      : 'bg-rose-950/85 border-rose-500/70 text-rose-300'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>
                    {revealedPointsDelta > 0 ? '+' : ''}
                    {revealedPointsDelta.toLocaleString('pt-BR')} pontos
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Animação Especial de GANHO LEGENDARY (Camaleão Iridescente) */}
        {revealedSpin && isLegendaryPrizeReveal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="pointer-events-none absolute w-[480px] h-[480px] rounded-full opacity-60 blur-3xl"
              style={{
                background:
                  'conic-gradient(from 0deg, #f43f5e, #f59e0b, #10b981, #06b6d4, #8b5cf6, #ec4899, #f43f5e)',
                animation: 'lycoris-grand-sunburst 7s linear infinite',
              }}
            />
            <div className="relative w-full max-w-[440px] overflow-hidden rounded-3xl p-6 text-center space-y-3 lycoris-podium-pop lycoris-legendary-card">
              <div
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                style={{ animation: 'lycoris-diamond-sweep 2.2s ease-in-out infinite' }}
              />
              <div className="relative z-10 inline-flex items-center gap-1.5 px-4 py-1 rounded-full lycoris-legendary-badge text-xs font-black uppercase tracking-[0.2em] shadow-xl">
                <LycorisCrownIcon className="w-4 h-4" />
                <span>LEGENDARY</span>
                <LycorisCrownIcon className="w-4 h-4" />
              </div>

              <div className="relative z-10 flex items-center justify-center">
                {revealedImageUrl ? (
                  <img
                    src={revealedImageUrl}
                    alt={revealedSpin.slice_label}
                    className="w-32 h-32 object-contain rounded-2xl drop-shadow-[0_0_24px_rgba(236,72,153,0.75)]"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-2xl bg-black/60 border border-white/30 flex items-center justify-center p-2 shadow-2xl">
                    <LycorisCrownIcon className="w-14 h-14 animate-bounce" />
                  </div>
                )}
              </div>

              {revealedSpin.donor_name && (
                <div className="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-black/65 border border-white/30 text-xs font-extrabold text-white">
                  <Zap className="w-3.5 h-3.5 text-amber-300" />
                  {revealedSpin.donor_name}
                  {revealedSpin.amount_brl
                    ? ` • R$ ${Number(revealedSpin.amount_brl).toFixed(2).replace('.', ',')}`
                    : ''}
                </div>
              )}

              <h2 className="relative z-10 font-serif text-3xl sm:text-4xl font-black lycoris-legendary-text break-words drop-shadow">
                {revealedSpin.slice_label}
              </h2>

              {revealedPointsDelta !== 0 && revealedSpin.donor_name && (
                <div
                  className={`relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-xs font-black tracking-wide ${
                    revealedPointsDelta > 0
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-300'
                      : 'bg-rose-950/85 border-rose-500/70 text-rose-300'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>
                    {revealedPointsDelta > 0 ? '+' : ''}
                    {revealedPointsDelta.toLocaleString('pt-BR')} pontos
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Tela Gacha Multi-Pull (ativada automaticamente ao passar de 10 giros) */}
      {revealedBatch && (() => {
        const isLeg = revealedBatch.highestTier === 'legendary';
        const isDia = revealedBatch.highestTier === 'diamond';
        const isGold = revealedBatch.highestTier === 'gold';
        const isBrz = revealedBatch.highestTier === 'bronze';
        const holdDurationMs = isLeg || isDia || isGold ? GACHA_SUPER_REVEAL_HOLD_MS : GACHA_REVEAL_HOLD_MS;

        const panelBorder = isLeg
          ? '#F472B6'
          : isDia
          ? '#67E8F9'
          : isGold
          ? '#DAAF37'
          : isBrz
          ? '#D97706'
          : accent;
        const panelGlow = isLeg
          ? '0 0 90px -10px rgba(236, 72, 153, 0.75), 0 0 130px -18px rgba(6, 182, 212, 0.65)'
          : isDia
          ? '0 0 80px -12px rgba(103, 232, 249, 0.7), 0 0 120px -20px rgba(168, 85, 247, 0.55)'
          : isGold
          ? '0 0 80px -12px rgba(218, 175, 55, 0.72), 0 0 120px -20px rgba(225, 29, 72, 0.5)'
          : isBrz
          ? '0 0 70px -12px rgba(217, 119, 6, 0.65)'
          : `0 0 70px -14px rgba(${accentRgb}, 0.65)`;

        const cards = revealedBatch.cards;
        const gridColsCls =
          cards.length === 1
            ? 'grid-cols-1 max-w-[200px] mx-auto'
            : cards.length === 2
            ? 'grid-cols-2 max-w-[360px] mx-auto'
            : cards.length <= 6
            ? 'grid-cols-2 sm:grid-cols-3'
            : 'grid-cols-3 sm:grid-cols-4';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4">
            <div
              style={{
                borderColor: `${panelBorder}cc`,
                boxShadow: panelGlow,
              }}
              className={`relative w-full max-w-[min(540px,94vw)] max-h-[86vh] overflow-hidden rounded-2xl bg-[#09090d]/95 backdrop-blur-2xl border-2 flex flex-col lycoris-podium-pop ${
                isLeg ? 'lycoris-legendary-card' : ''
              }`}
            >
              {/* Barra superior compacta estilo Gacha (compatível com modo retrato) */}
              <div className="px-3.5 py-2.5 border-b border-white/10 bg-gradient-to-r from-black/70 via-zinc-950/70 to-black/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span
                    style={{
                      backgroundImage: isLeg
                        ? 'linear-gradient(90deg, #f43f5e, #f59e0b, #10b981, #06b6d4, #8b5cf6, #ec4899, #f43f5e)'
                        : isDia
                        ? 'linear-gradient(90deg, #06B6D4, #E0F2FE, #67E8F9, #C084FC, #06B6D4)'
                        : 'linear-gradient(90deg, #B45309, #FDE047, #DAAF37, #E11D48, #FDE047, #B45309)',
                      backgroundSize: '280% 280%',
                      animation: 'lycoris-grand-shimmer 2.8s ease infinite',
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-black text-[10px] uppercase tracking-[0.14em] shadow ${
                      isLeg ? 'text-white' : 'text-zinc-950'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    Multi-Giro ×{revealedBatch.totalSpins}
                  </span>

                  <h2 className="font-serif text-sm sm:text-base font-black text-white truncate">
                    {wheel.title}
                  </h2>

                  {revealedBatch.donorName && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold">
                      <Zap className="w-3 h-3" />
                      {revealedBatch.donorName}
                      {revealedBatch.amountBrl
                        ? ` • R$ ${revealedBatch.amountBrl.toFixed(2).replace('.', ',')}`
                        : ''}
                    </span>
                  )}
                </div>

                {/* Extra Rewards (Superprêmios & Pontos Totais) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {revealedBatch.tierCounts.legendary > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg lycoris-legendary-badge text-[11px] font-extrabold">
                      <LycorisCrownIcon className="w-3.5 h-3.5" /> {revealedBatch.tierCounts.legendary}
                    </span>
                  )}
                  {revealedBatch.tierCounts.diamond > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-950/85 border border-cyan-400/65 text-cyan-200 text-[11px] font-extrabold">
                      <Gem className="w-3 h-3" /> {revealedBatch.tierCounts.diamond}
                    </span>
                  )}
                  {revealedBatch.tierCounts.gold > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-950/85 border border-gothic-gold/75 text-gothic-gold text-[11px] font-extrabold">
                      <LycorisTrophyIcon className="w-3.5 h-3.5" /> {revealedBatch.tierCounts.gold}
                    </span>
                  )}
                  {revealedBatch.tierCounts.bronze > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-950/85 border border-amber-600/75 text-amber-300 text-[11px] font-extrabold">
                      <Award className="w-3 h-3" /> {revealedBatch.tierCounts.bronze}
                    </span>
                  )}
                  {revealedBatch.totalPointsDelta !== 0 && revealedBatch.donorName && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-black font-mono ${
                        revealedBatch.totalPointsDelta > 0
                          ? 'bg-emerald-950/85 border-emerald-400/65 text-emerald-300'
                          : 'bg-rose-950/85 border-rose-500/65 text-rose-300'
                      }`}
                    >
                      <Coins className="w-3 h-3" />
                      {revealedBatch.totalPointsDelta > 0 ? '+' : ''}
                      {revealedBatch.totalPointsDelta.toLocaleString('pt-BR')} pts
                    </span>
                  )}
                </div>
              </div>

              {/* Grade compacta de Cards Gacha */}
              <div className="p-3 overflow-y-auto">
                <div className={`grid ${gridColsCls} gap-2`}>
                  {cards.map((card, idx) => {
                    const cLeg = card.tier === 'legendary';
                    const cDia = card.tier === 'diamond';
                    const cGold = card.tier === 'gold';
                    const cBrz = card.tier === 'bronze';
                    const starCount = cLeg ? 6 : cDia ? 5 : cGold ? 4 : cBrz ? 3 : 2;
                    const barColor = cLeg
                      ? '#EC4899'
                      : cDia
                      ? '#22D3EE'
                      : cGold
                      ? '#FDE047'
                      : cBrz
                      ? '#F59E0B'
                      : card.color || '#E11D48';

                    const cardCls = cLeg
                      ? 'lycoris-legendary-card'
                      : cDia
                      ? 'border-cyan-300/90 bg-gradient-to-b from-cyan-950/75 via-[#0b1322] to-[#08121f] shadow-[0_0_24px_-6px_rgba(34,211,238,0.7)]'
                      : cGold
                      ? 'border-gothic-gold/95 bg-gradient-to-b from-amber-950/75 via-[#181207] to-[#0d0a06] shadow-[0_0_24px_-6px_rgba(250,204,21,0.72)]'
                      : cBrz
                      ? 'border-amber-600/85 bg-gradient-to-b from-orange-950/65 via-[#170f09] to-[#0d0907] shadow-[0_0_18px_-6px_rgba(217,119,6,0.55)]'
                      : 'border-zinc-700/75 bg-gradient-to-b from-zinc-900/90 via-[#101018] to-[#09090d]';

                    return (
                      <div
                        key={card.key}
                        style={{
                          animation: `lycoris-gacha-card-in 480ms cubic-bezier(0.22, 1, 0.36, 1) ${Math.min(
                            idx * 65,
                            650
                          )}ms both`,
                        }}
                        className={`relative aspect-[3/3.7] rounded-xl border overflow-hidden flex flex-col justify-between ${cardCls}`}
                      >
                        {/* Brilho superior/aura da raridade */}
                        <div
                          style={{
                            background: `radial-gradient(circle at 50% 34%, ${barColor}45 0%, transparent 68%)`,
                          }}
                          className="pointer-events-none absolute inset-0"
                        />

                        {/* Shimmer varrendo cards Legendary, Diamond e Ouro */}
                        {(cLeg || cDia || cGold) && (
                          <div
                            className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent z-20"
                            style={{ animation: 'lycoris-diamond-sweep 2.8s ease-in-out infinite' }}
                          />
                        )}

                        {/* Topo do card: selo de raridade + quantidade ×N */}
                        <div className="relative z-20 p-1.5 flex items-start justify-between gap-1">
                          {cLeg ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded lycoris-legendary-badge text-[8px] font-black uppercase tracking-wider">
                              <LycorisCrownIcon className="w-3 h-3" /> Legendary
                            </span>
                          ) : cDia ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-300/80 text-[8px] font-black uppercase tracking-wider text-cyan-100">
                              <Gem className="w-2.5 h-2.5" /> Diamond
                            </span>
                          ) : cGold ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-950/90 border border-gothic-gold/85 text-[8px] font-black uppercase tracking-wider text-amber-200">
                              <LycorisCrownIcon className="w-3 h-3" /> Ouro
                            </span>
                          ) : cBrz ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-950/90 border border-amber-600/80 text-[8px] font-black uppercase tracking-wider text-amber-300">
                              <Award className="w-2.5 h-2.5" /> Bronze
                            </span>
                          ) : (
                            <span />
                          )}

                          {card.count > 1 && (
                            <span
                              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-black shadow-md ${
                                cLeg
                                  ? 'lycoris-legendary-badge border-white/70'
                                  : cDia
                                  ? 'bg-cyan-400 text-slate-950 border-white/70'
                                  : cGold
                                  ? 'bg-gothic-gold text-zinc-950 border-amber-200'
                                  : 'bg-black/80 text-white border-white/25'
                              }`}
                            >
                              ×{card.count}
                            </span>
                          )}
                        </div>

                        {/* Centro do card: Imagem ou Emblema */}
                        <div className="relative z-10 flex-1 flex items-center justify-center px-2 min-h-0">
                          {card.imageUrl ? (
                            <img
                              src={card.imageUrl}
                              alt={card.label}
                              className="w-full h-full max-h-[96px] object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]"
                            />
                          ) : (
                            <div
                              style={{
                                borderColor: `${barColor}90`,
                                boxShadow: `0 0 22px -4px ${barColor}70`,
                              }}
                              className="w-11 h-11 rounded-xl bg-black/55 border flex items-center justify-center p-1"
                            >
                              {cLeg ? (
                                <LycorisCrownIcon className="w-7 h-7" />
                              ) : cDia ? (
                                <Gem className="w-5 h-5 text-cyan-200" />
                              ) : cGold ? (
                                <LycorisTrophyIcon className="w-7 h-7" />
                              ) : cBrz ? (
                                <Award className="w-5 h-5 text-amber-400" />
                              ) : (
                                <Sparkles className="w-5 h-5 text-white/85" />
                              )}
                            </div>
                          )}
                        </div>

                        {/* Base do card: Nome + Estrelas + Barra Luminosa */}
                        <div className="relative z-20 px-2 pb-2 pt-2.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent space-y-0.5">
                          <p className="font-serif text-[11px] font-bold text-white leading-tight line-clamp-2 drop-shadow">
                            {card.label}
                          </p>
                          <div className="flex items-center justify-between gap-1">
                            <span
                              style={{
                                color: cLeg
                                  ? '#F472B6'
                                  : cDia
                                  ? '#67E8F9'
                                  : cGold
                                  ? '#FDE047'
                                  : cBrz
                                  ? '#F59E0B'
                                  : '#A1A1AA',
                              }}
                              className="text-[10px] tracking-widest leading-none drop-shadow"
                            >
                              {'✦'.repeat(starCount)}
                            </span>
                            {card.totalPointsDelta !== 0 && (
                              <span
                                className={`text-[9px] font-mono font-bold ${
                                  card.totalPointsDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                {card.totalPointsDelta > 0 ? '+' : ''}
                                {card.totalPointsDelta.toLocaleString('pt-BR')}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Barra luminosa na borda inferior (assinatura Gacha) */}
                        <div
                          style={{
                            backgroundColor: barColor,
                            boxShadow: `0 0 12px ${barColor}`,
                          }}
                          className="h-[3px] w-full shrink-0"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Barra sutil de tempo restante */}
              <div className="h-[3px] w-full bg-white/10 overflow-hidden">
                <div
                  key={`gacha-timer-${revealedBatch.leadSpin.id}`}
                  style={{
                    backgroundColor: panelBorder,
                    transformOrigin: 'left center',
                    animation: `lycoris-gacha-timer ${holdDurationMs}ms linear forwards`,
                  }}
                  className="h-full w-full"
                />
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
