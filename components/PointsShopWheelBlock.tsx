"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Gem,
  Trophy,
  Award,
  Sparkles,
  Zap,
  Coins,
  Radio,
  RotateCcw,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PublicShopWheel, WheelSlice, WheelSpinRecord } from '@/lib/types';
import { drawSliceImageInWedge } from '@/lib/wheelMath';
import {
  buildGachaBatchSummary,
  GACHA_BATCH_COLLECT_MS,
  GachaBatchSummary,
  takeNextRunFromQueue,
} from '@/lib/gachaBatch';
import {
  LycorisCrownIcon,
  LycorisTrophyIcon,
  LycorisWheelIcon,
} from './GrimoireIcons';

const PRE_SPIN_HOLD_MS = 300;
const WINDUP_DURATION_MS = 700;
const WINDUP_ANGLE_RAD = 0.28;
const SPIN_DURATION_MS = 5600;
const REVEAL_HOLD_MS = 5000;
const BRONZE_PRIZE_HOLD_MS = 6200;
const GRAND_PRIZE_HOLD_MS = 7500;
const DIAMOND_PRIZE_HOLD_MS = 8800;
const LEGENDARY_PRIZE_HOLD_MS = 10200;
const GACHA_REVEAL_HOLD_MS = 11500;
const GACHA_SUPER_REVEAL_HOLD_MS = 13500;

interface PointsShopWheelBlockProps {
  shopKey: string;
  initialWheels: PublicShopWheel[];
  initialFeaturedWheelId: string | null;
  initialRecentSpins: WheelSpinRecord[];
  currency: {
    currency_name: string;
    currency_symbol: string;
    currency_icon_url?: string | null;
  };
  onSpinFinished?: () => void;
}

function hexToRgb(hex: string): string {
  const clean = (hex || '').replace('#', '');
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
  return 5 + (hashSpinId(spinId) % 3);
}

function isSuperPrizeSlice(slice?: WheelSlice | null): boolean {
  return Boolean(slice?.is_bronze_prize || slice?.is_grand_prize || slice?.is_diamond_prize);
}

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export default function PointsShopWheelBlock({
  shopKey,
  initialWheels,
  initialFeaturedWheelId,
  initialRecentSpins,
  currency,
  onSpinFinished,
}: PointsShopWheelBlockProps) {
  const [wheels, setWheels] = useState<PublicShopWheel[]>(initialWheels);
  const [featuredWheelId, setFeaturedWheelId] = useState<string | null>(initialFeaturedWheelId);
  const [activeSpin, setActiveSpin] = useState<WheelSpinRecord | null>(null);
  const [revealedSpin, setRevealedSpin] = useState<WheelSpinRecord | null>(null);
  const [activeBatch, setActiveBatch] = useState<GachaBatchSummary | null>(null);
  const [revealedBatch, setRevealedBatch] = useState<GachaBatchSummary | null>(null);
  const [lastCompletedSpin, setLastCompletedSpin] = useState<{
    spin: WheelSpinRecord;
    wheelTitle: string;
  } | null>(() => {
    const latest = initialRecentSpins[0];
    if (!latest) return null;
    const w = initialWheels.find((item) => item.id === latest.wheel_id);
    return {
      spin: latest,
      wheelTitle: w?.title || 'Roleta',
    };
  });
  const [queueCount, setQueueCount] = useState(0);
  const [imagesVersion, setImagesVersion] = useState(0);
  const [frontSliceIndex, setFrontSliceIndex] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const orbitAngleRef = useRef<number>(0);
  const orbitTargetRef = useRef<number | null>(null);
  const orbitPausedRef = useRef<boolean>(false);
  const orbitSpeedFactorRef = useRef<number>(1);
  const frontIndexRef = useRef<number>(0);

  const rotationRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const collectTimerRef = useRef<number | null>(null);

  const initializedRef = useRef(false);
  const seenSpinIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<WheelSpinRecord[]>([]);
  const isBusyRef = useRef(false);
  const wheelsMapRef = useRef<Map<string, PublicShopWheel>>(
    new Map(initialWheels.map((w) => [w.id, w]))
  );
  const activeWheelRef = useRef<PublicShopWheel | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const onSpinFinishedRef = useRef(onSpinFinished);

  useEffect(() => {
    onSpinFinishedRef.current = onSpinFinished;
  }, [onSpinFinished]);

  // Sincroniza quando o pai recarrega dados completos
  useEffect(() => {
    setWheels(initialWheels);
  }, [initialWheels]);

  useEffect(() => {
    setFeaturedWheelId(initialFeaturedWheelId);
  }, [initialFeaturedWheelId]);

  useEffect(() => {
    const map = new Map<string, PublicShopWheel>();
    for (const w of wheels) {
      map.set(w.id, w);
    }
    wheelsMapRef.current = map;
  }, [wheels]);

  const featuredWheel = useMemo(() => {
    if (wheels.length === 0) return null;
    if (featuredWheelId) {
      const found = wheels.find((w) => w.id === featuredWheelId);
      if (found) return found;
    }
    return wheels[0];
  }, [wheels, featuredWheelId]);

  const spinningWheel = useMemo(() => {
    const spin = activeSpin || revealedSpin;
    if (!spin) return null;
    return wheels.find((w) => w.id === spin.wheel_id) || featuredWheel;
  }, [activeSpin, revealedSpin, wheels, featuredWheel]);

  useEffect(() => {
    activeWheelRef.current = spinningWheel;
  }, [spinningWheel]);

  // Pré-carrega imagens de fundo das fatias (para renderizar com nitidez no Canvas)
  useEffect(() => {
    const listToPreload = spinningWheel ? [spinningWheel] : featuredWheel ? [featuredWheel] : [];
    for (const w of listToPreload) {
      for (const slice of w.slices || []) {
        const url = slice.bg_image_url?.trim();
        if (!url || imageCacheRef.current.has(url)) continue;
        const img = new Image();
        img.onload = () => {
          imageCacheRef.current.set(url, img);
          setImagesVersion((v) => v + 1);
        };
        img.src = url;
      }
    }
  }, [spinningWheel, featuredWheel]);

  const drawWheel = useCallback((angleRad: number, targetWheel?: PublicShopWheel | null) => {
    const canvas = canvasRef.current;
    const wheelObj = targetWheel || activeWheelRef.current;
    const slices = wheelObj?.slices || [];
    if (!canvas || !wheelObj) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accentRgb = hexToRgb(wheelObj.accent_color || '#E11D48');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = 300;
    if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
      canvas.width = cssSize * dpr;
      canvas.height = cssSize * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const radius = cssSize / 2 - 14;
    const count = slices.length;

    // Halo externo
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${accentRgb}, 0.65)`;
    ctx.lineWidth = 4;
    ctx.shadowColor = `rgba(${accentRgb}, 0.75)`;
    ctx.shadowBlur = 16;
    ctx.stroke();
    ctx.restore();

    // Aro dourado
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(218, 175, 55, 0.85)';
    ctx.lineWidth = 2;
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

        const imgUrl = slice.bg_image_url?.trim();
        const loadedImg = imgUrl ? imageCacheRef.current.get(imgUrl) : undefined;
        if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
          ctx.clip();
          drawSliceImageInWedge(ctx, loadedImg, slice, cx, cy, radius, midA, sliceAngle);
        }
        ctx.restore();

        // Divisória
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, startA, endA);
        ctx.closePath();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = count > 16 ? 0.9 : 1.4;
        ctx.stroke();

        // Texto da fatia
        const fontSize = count <= 6 ? 11.5 : count <= 10 ? 10 : count <= 16 ? 8.5 : 7.5;
        const maxChars = count <= 8 ? 16 : count <= 14 ? 13 : 10;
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
        ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
        ctx.shadowBlur = 4;
        ctx.fillText(label, radius - 11, 0);
        ctx.restore();
      }
    }

    // Pinos dourados
    if (count > 0 && count <= 24) {
      const sliceAngle = (Math.PI * 2) / count;
      for (let i = 0; i < count; i++) {
        const a = angleRad + i * sliceAngle;
        const px = cx + Math.cos(a) * (radius - 3);
        const py = cy + Math.sin(a) * (radius - 3);
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = '#DAAF37';
        ctx.fill();
      }
    }

    // Medalhão central
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fillStyle = '#09090d';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#DAAF37';
    ctx.shadowColor = 'rgba(218, 175, 55, 0.6)';
    ctx.shadowBlur = 10;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${accentRgb}, 0.75)`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#DAAF37';
    ctx.font = '700 6.5px Cinzel, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LYCORIS', cx, cy - 3.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 6.5px Cinzel, Georgia, serif';
    ctx.fillText('WHEEL', cx, cy + 4.5);
    ctx.restore();

    ctx.restore();
  }, []);

  // Redesenha o canvas quando a roleta ativa ou suas imagens carregam
  useEffect(() => {
    if (spinningWheel) {
      drawWheel(rotationRef.current, spinningWheel);
    }
  }, [spinningWheel, imagesVersion, drawWheel]);

  const processNextInQueue = useCallback(() => {
    if (isBusyRef.current) return;
    const run = takeNextRunFromQueue(queueRef.current);
    setQueueCount(queueRef.current.length);
    if (run.spins.length === 0) {
      setActiveSpin(null);
      setActiveBatch(null);
      return;
    }

    const firstSpin = run.spins[0];
    const targetWheel = wheelsMapRef.current.get(firstSpin.wheel_id);
    if (!targetWheel || !Array.isArray(targetWheel.slices) || targetWheel.slices.length === 0) {
      processNextInQueue();
      return;
    }

    const slices = targetWheel.slices;
    const batchSummary = run.isGachaBatch
      ? buildGachaBatchSummary(run.spins, slices)
      : null;
    const next = batchSummary ? batchSummary.leadSpin : firstSpin;

    isBusyRef.current = true;
    activeWheelRef.current = targetWheel;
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

    // Mesma física de suspense determinística do Overlay OBS
    const h = hashSpinId(next.id);
    const dramaRoll = (h >>> 8) % 100;
    const targetSlice = slices[targetIdx];
    const prevIdx = (targetIdx - 1 + count) % count;
    const nextIdx = (targetIdx + 1) % count;
    const targetIsSuper = isSuperPrizeSlice(targetSlice);
    const prevIsSuper = isSuperPrizeSlice(slices[prevIdx]);
    const nextIsSuper = isSuperPrizeSlice(slices[nextIdx]);

    let peakU = 0.5;
    let finalU = 0.5;
    let suspenseDurationMs = 0;

    if (targetIsSuper) {
      if (dramaRoll < 55) {
        peakU = -0.14;
        finalU = 0.24;
        suspenseDurationMs = 1100;
      } else if (dramaRoll < 80) {
        peakU = 0.08;
        finalU = 0.08;
      } else {
        const naturalU = 0.35 + (h % 31) / 100;
        peakU = naturalU;
        finalU = naturalU;
      }
    } else {
      if (prevIsSuper && dramaRoll < 60) {
        peakU = 0.03;
        finalU = 0.09;
        suspenseDurationMs = 680;
      } else if (nextIsSuper && dramaRoll < 60) {
        peakU = 0.93;
        finalU = 0.93;
      } else {
        const naturalU = 0.25 + (h % 51) / 100;
        peakU = naturalU;
        finalU = naturalU;
      }
    }

    const peakMod =
      (((-Math.PI / 2 - (targetIdx + peakU) * sliceAngle) % twoPi) + twoPi) % twoPi;
    let delta = peakMod - launchMod;
    if (delta <= 0) delta += twoPi;

    const fullTurns = deterministicTurns(next.id);
    const peakAngle = launchAngle + fullTurns * twoPi + delta;
    const finalAngle = peakAngle + (peakU - finalU) * sliceAngle;

    const totalLeadMs = PRE_SPIN_HOLD_MS + WINDUP_DURATION_MS;
    const spinEndMs = totalLeadMs + SPIN_DURATION_MS;
    const totalAnimMs = spinEndMs + suspenseDurationMs;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;

      if (elapsed < PRE_SPIN_HOLD_MS) {
        rotationRef.current = baseStart;
        drawWheel(baseStart, targetWheel);
        animFrameRef.current = requestAnimationFrame(step);
        return;
      }

      if (elapsed < totalLeadMs) {
        const w = (elapsed - PRE_SPIN_HOLD_MS) / WINDUP_DURATION_MS;
        const easedW = w < 0.5 ? 2 * w * w : 1 - Math.pow(-2 * w + 2, 2) / 2;
        const currentAngle = baseStart - WINDUP_ANGLE_RAD * easedW;
        rotationRef.current = currentAngle;
        drawWheel(currentAngle, targetWheel);
        animFrameRef.current = requestAnimationFrame(step);
        return;
      }

      let currentAngle = finalAngle;
      if (elapsed < spinEndMs) {
        const spinElapsed = elapsed - totalLeadMs;
        const progress = Math.min(1, Math.max(0, spinElapsed / SPIN_DURATION_MS));
        const eased = easeOutQuint(progress);
        currentAngle = launchAngle + (peakAngle - launchAngle) * eased;
      } else if (suspenseDurationMs > 0 && elapsed < totalAnimMs) {
        const suspProgress = Math.min(
          1,
          Math.max(0, (elapsed - spinEndMs) / suspenseDurationMs)
        );
        if (suspProgress < 0.32) {
          const tremble = Math.sin(suspProgress * Math.PI * 10) * 0.004 * (1 - suspProgress);
          currentAngle = peakAngle + tremble;
        } else {
          const backT = (suspProgress - 0.32) / 0.68;
          currentAngle = peakAngle + (finalAngle - peakAngle) * easeInOutCubic(backT);
        }
      }

      rotationRef.current = currentAngle;
      drawWheel(currentAngle, targetWheel);

      if (elapsed < totalAnimMs) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        rotationRef.current = finalAngle;
        drawWheel(finalAngle, targetWheel);
        setLastCompletedSpin({ spin: next, wheelTitle: targetWheel.title });
        onSpinFinishedRef.current?.();

        if (batchSummary) {
          setRevealedBatch(batchSummary);
          const isSuper =
            batchSummary.highestTier === 'diamond' || batchSummary.highestTier === 'gold';
          revealTimerRef.current = window.setTimeout(() => {
            setRevealedBatch(null);
            setActiveBatch(null);
            isBusyRef.current = false;
            processNextInQueue();
          }, isSuper ? GACHA_SUPER_REVEAL_HOLD_MS : GACHA_REVEAL_HOLD_MS);
        } else {
          setRevealedSpin(next);

          const winningSlice = targetWheel.slices[targetIdx];
          const isDiamond = Boolean(winningSlice?.is_diamond_prize);
          const isGrand = !isDiamond && Boolean(winningSlice?.is_grand_prize);
          const isBronze = !isDiamond && !isGrand && Boolean(winningSlice?.is_bronze_prize);

          const holdMs = isDiamond
            ? DIAMOND_PRIZE_HOLD_MS
            : isGrand
            ? GRAND_PRIZE_HOLD_MS
            : isBronze
            ? BRONZE_PRIZE_HOLD_MS
            : REVEAL_HOLD_MS;

          revealTimerRef.current = window.setTimeout(() => {
            setRevealedSpin(null);
            isBusyRef.current = false;
            processNextInQueue();
          }, holdMs);
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [drawWheel]);

  const enqueueSpins = useCallback(
    (incoming: WheelSpinRecord[]) => {
      let added = false;
      let looksLikeMultiBatch = incoming.length > 1;
      const ordered = [...incoming].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      for (const s of ordered) {
        // Isolamento multi-tenant estrito: aceita APENAS giros de roletas pertencentes a esta loja
        if (!wheelsMapRef.current.has(s.wheel_id)) continue;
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

  // Marca histórico inicial como visto (exceto giro disparado nos últimos 5s)
  useEffect(() => {
    if (initializedRef.current) return;
    const now = Date.now();
    const fresh: WheelSpinRecord[] = [];
    for (const s of initialRecentSpins) {
      const ageMs = now - Date.parse(s.created_at);
      if (ageMs >= 0 && ageMs < 5000) {
        fresh.push(s);
      } else {
        seenSpinIdsRef.current.add(s.id);
      }
    }
    initializedRef.current = true;
    if (fresh.length > 0) {
      enqueueSpins(fresh);
    }
  }, [initialRecentSpins, enqueueSpins]);

  // Escuta em tempo real (Supabase Realtime + fallback leve a cada 3s)
  useEffect(() => {
    const pollLight = async () => {
      try {
        const res = await fetch(
          `/api/points/shop/public?key=${encodeURIComponent(shopKey)}&spins_only=1`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const json = await res.json();
        if (Array.isArray(json?.wheels)) {
          const nextWheels: PublicShopWheel[] = json.wheels;
          const map = new Map<string, PublicShopWheel>();
          for (const w of nextWheels) map.set(w.id, w);
          wheelsMapRef.current = map;
          setWheels(nextWheels);
        }
        if (json?.featured_wheel_id !== undefined) {
          setFeaturedWheelId(json.featured_wheel_id || null);
        }
        if (Array.isArray(json?.recentSpins) && json.recentSpins.length > 0) {
          enqueueSpins(json.recentSpins as WheelSpinRecord[]);
        }
      } catch {
        // ignora oscilação temporária de rede
      }
    };

    const interval = window.setInterval(() => {
      if (!document.hidden) pollLight();
    }, 12000);
    const onVisible = () => {
      if (!document.hidden) pollLight();
    };
    document.addEventListener('visibilitychange', onVisible);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      try {
        channel = supabase
          .channel(`points-shop-wheels-${shopKey}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'wheel_spins',
            },
            (payload) => {
              const newRow = payload.new as WheelSpinRecord | undefined;
              if (!newRow || !newRow.id) return;
              if (wheelsMapRef.current.has(newRow.wheel_id)) {
                enqueueSpins([newRow]);
              }
            }
          )
          .subscribe();
      } catch {
        // Fallback automático via polling HTTP de 3s caso WebSocket esteja bloqueado no dispositivo
        channel = null;
      }
    }

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      if (supabase && channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao encerrar canal
        }
      }
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
      if (collectTimerRef.current) window.clearTimeout(collectTimerRef.current);
    };
  }, [shopKey, enqueueSpins]);

  const handleDismissReveal = () => {
    if (revealTimerRef.current) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    setRevealedSpin(null);
    setRevealedBatch(null);
    setActiveBatch(null);
    isBusyRef.current = false;
    processNextInQueue();
  };

  const renderCurrencyIcon = (sizeClass = 'w-3.5 h-3.5') =>
    currency.currency_icon_url ? (
      <img
        src={currency.currency_icon_url}
        alt={currency.currency_name}
        className={`${sizeClass} object-contain inline-block shrink-0`}
      />
    ) : (
      <span className="leading-none">{currency.currency_symbol || '🌸'}</span>
    );

  const isLiveMode = Boolean(activeSpin || revealedSpin || activeBatch || revealedBatch);
  const displayWheel = isLiveMode ? spinningWheel : featuredWheel;
  const activeAccent = displayWheel?.accent_color || '#E11D48';

  const revealedSlice = useMemo(() => {
    if (!revealedSpin || !spinningWheel) return null;
    return spinningWheel.slices[revealedSpin.slice_index] || null;
  }, [revealedSpin, spinningWheel]);

  const isLegendaryReveal = Boolean(
    (revealedSpin && (revealedSlice?.is_legendary_prize || revealedSpin.prize_tier === 'legendary')) ||
      revealedBatch?.highestTier === 'legendary'
  );
  const isDiamondReveal = Boolean(
    !isLegendaryReveal &&
      ((revealedSpin && (revealedSlice?.is_diamond_prize || revealedSpin.prize_tier === 'diamond')) ||
        revealedBatch?.highestTier === 'diamond')
  );
  const isGoldReveal = Boolean(
    !isLegendaryReveal &&
      !isDiamondReveal &&
      ((revealedSpin && (revealedSlice?.is_grand_prize || revealedSpin.prize_tier === 'gold')) ||
        revealedBatch?.highestTier === 'gold')
  );
  const isBronzeReveal = Boolean(
    !isLegendaryReveal &&
      !isDiamondReveal &&
      !isGoldReveal &&
      ((revealedSpin &&
        (revealedSlice?.is_bronze_prize || revealedSpin.prize_tier === 'bronze')) ||
        revealedBatch?.highestTier === 'bronze')
  );

  const featuredSlices = featuredWheel?.slices || [];
  const safeFrontIndex =
    featuredSlices.length > 0 ? frontSliceIndex % featuredSlices.length : 0;

  // Reinicia órbita quando troca a roleta exibida
  useEffect(() => {
    orbitAngleRef.current = 0;
    orbitTargetRef.current = null;
    frontIndexRef.current = 0;
    setFrontSliceIndex(0);
  }, [featuredWheel?.id]);

  // Loop 3D contínuo (60fps reais via DOM refs) com itens passando gradativamente para frente e recuando atrás
  useEffect(() => {
    const count = featuredSlices.length;
    if (isLiveMode || count === 0) return;

    let rafId: number | null = null;
    let lastTime = performance.now();
    const twoPi = Math.PI * 2;
    const stepAngle = twoPi / count;
    // Cada item atravessa o destaque central em ~2,6s em fluxo contínuo
    const baseOmega = twoPi / (Math.max(count, 3) * 2.6);

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (count > 1) {
        if (orbitTargetRef.current !== null) {
          const diff = orbitTargetRef.current - orbitAngleRef.current;
          if (Math.abs(diff) < 0.004) {
            orbitAngleRef.current = orbitTargetRef.current;
            orbitTargetRef.current = null;
          } else {
            orbitAngleRef.current += diff * Math.min(1, dt * 7.5);
          }
        } else {
          const targetFactor = orbitPausedRef.current ? 0 : 1;
          orbitSpeedFactorRef.current +=
            (targetFactor - orbitSpeedFactorRef.current) * Math.min(1, dt * 6);
          orbitAngleRef.current += baseOmega * orbitSpeedFactorRef.current * dt;
        }
      }

      const stageWidth = stageRef.current?.clientWidth || 320;
      const radiusX = count === 1 ? 0 : Math.min(118, Math.max(78, stageWidth * 0.31));

      let bestIdx = 0;
      let bestCos = -2;

      for (let i = 0; i < count; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;

        const rawAngle = i * stepAngle - orbitAngleRef.current;
        const sinA = count === 1 ? 0 : Math.sin(rawAngle);
        const cosA = count === 1 ? 1 : Math.cos(rawAngle);

        if (cosA > bestCos) {
          bestCos = cosA;
          bestIdx = i;
        }

        // depth: 1.0 na frente, 0.0 totalmente atrás
        const depth = (cosA + 1) / 2;
        const tx = sinA * radiusX;
        const ty = (1 - depth) * -18;
        const scale = count === 1 ? 1 : 0.56 + depth * 0.44;
        const rotY = count === 1 ? 0 : -sinA * 38;
        const opacity =
          count === 1 ? 1 : depth >= 0.82 ? 1 : 0.12 + Math.pow(depth / 0.82, 1.45) * 0.88;
        const brightness = count === 1 ? 1 : 0.36 + depth * 0.64;
        const blurPx = count === 1 || depth >= 0.5 ? 0 : (0.5 - depth) * 3.0;

        // Perspectiva aplicada individualmente em cada card (sem preserve-3d) para o z-index
        // ordenar 100% corretamente sem um card atravessar ou cortar o outro no meio
        el.style.transform = `translate3d(-50%, -50%, 0) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) perspective(920px) rotateY(${rotY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(10 + Math.round(depth * 1000));
        el.style.filter =
          blurPx > 0.1
            ? `brightness(${brightness.toFixed(2)}) blur(${blurPx.toFixed(1)}px)`
            : `brightness(${brightness.toFixed(2)})`;
        el.style.pointerEvents = depth > 0.25 ? 'auto' : 'none';
      }

      if (bestIdx !== frontIndexRef.current) {
        frontIndexRef.current = bestIdx;
        setFrontSliceIndex(bestIdx);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [featuredSlices.length, featuredWheel?.id, isLiveMode]);

  const handleFocusSlice = useCallback(
    (idx: number) => {
      const count = featuredSlices.length;
      if (count <= 1) return;
      const twoPi = Math.PI * 2;
      const desiredMod = (idx * twoPi) / count;
      const current = orbitAngleRef.current;
      const currentMod = ((current % twoPi) + twoPi) % twoPi;
      let diff = desiredMod - currentMod;
      if (diff > Math.PI) diff -= twoPi;
      if (diff < -Math.PI) diff += twoPi;
      orbitTargetRef.current = current + diff;
    },
    [featuredSlices.length]
  );

  const borderStyle = useMemo(() => {
    if (isDiamondReveal) {
      return {
        borderColor: 'rgba(34, 211, 238, 0.75)',
        boxShadow: '0 0 38px -10px rgba(34, 211, 238, 0.55)',
      };
    }
    if (isGoldReveal) {
      return {
        borderColor: 'rgba(218, 175, 55, 0.8)',
        boxShadow: '0 0 38px -10px rgba(218, 175, 55, 0.5)',
      };
    }
    if (isBronzeReveal) {
      return {
        borderColor: 'rgba(217, 119, 6, 0.75)',
        boxShadow: '0 0 34px -10px rgba(217, 119, 6, 0.45)',
      };
    }
    if (isLiveMode) {
      return {
        borderColor: `${activeAccent}aa`,
        boxShadow: `0 0 36px -10px ${activeAccent}66`,
      };
    }
    return {
      borderColor: `${activeAccent}45`,
    };
  }, [isDiamondReveal, isGoldReveal, isBronzeReveal, isLiveMode, activeAccent]);

  return (
    <div
      style={borderStyle}
      className="rounded-3xl bg-zinc-950/90 border p-6 space-y-4 backdrop-blur-xl transition-all duration-500 flex flex-col"
    >
      {/* Cabeçalho do Bloco */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-xl font-bold text-white flex items-center gap-2 min-w-0">
            <LycorisWheelIcon
              className={`w-7 h-7 rounded-xl shrink-0 ${
                isLiveMode && !revealedSpin && !revealedBatch ? 'animate-spin' : ''
              }`}
            />
            <span className="truncate">
              {displayWheel?.title || 'Roleta da Live'}
            </span>
          </h2>
        </div>

        {isLiveMode && (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/70 text-[10px] font-extrabold uppercase tracking-wider text-lycoris-200 animate-pulse">
              <Radio className="w-3 h-3 text-lycoris-400" />
              {revealedBatch
                ? `Multi ×${revealedBatch.totalSpins}`
                : revealedSpin
                ? 'Resultado!'
                : activeBatch
                ? `Multi ×${activeBatch.totalSpins}`
                : 'Girando!'}
            </span>
          </div>
        )}
      </div>

      {/* MODO 1: GIRO AO VIVO + EXIBIÇÃO DO RESULTADO (INDIVIDUAL OU GACHA MULTI-PULL) */}
      {isLiveMode && spinningWheel ? (
        revealedBatch ? (
          <div className="flex-1 flex flex-col gap-3 min-h-0">
            {/* Cabeçalho do Lote Gacha */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {revealedBatch.donorName && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-gothic-gold/55 text-[11px] font-bold text-white">
                    <Zap className="w-3 h-3 text-gothic-gold" />
                    {revealedBatch.donorName}
                    {revealedBatch.amountBrl
                      ? ` • R$ ${revealedBatch.amountBrl.toLocaleString('pt-BR', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      : ''}
                  </span>
                )}
              </div>

              {revealedBatch.totalPointsDelta !== 0 && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-mono font-bold ${
                    revealedBatch.totalPointsDelta > 0
                      ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-300'
                      : 'bg-rose-950/80 border-rose-500/50 text-rose-300'
                  }`}
                >
                  {renderCurrencyIcon('w-3 h-3')}
                  {revealedBatch.totalPointsDelta > 0 ? '+' : ''}
                  {revealedBatch.totalPointsDelta.toLocaleString('pt-BR')}
                </span>
              )}
            </div>

            {/* Grade Gacha Compacta */}
            <div className="grid grid-cols-2 gap-2.5 max-h-[345px] overflow-y-auto pr-1">
              {revealedBatch.cards.map((card) => {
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
                  : card.color || activeAccent;

                const cardCls = cLeg
                  ? 'lycoris-legendary-card'
                  : cDia
                  ? 'border-cyan-400/80 bg-gradient-to-b from-cyan-950/70 to-[#08121f]'
                  : cGold
                  ? 'border-gothic-gold/85 bg-gradient-to-b from-amber-950/70 to-[#0e0b06]'
                  : cBrz
                  ? 'border-amber-600/80 bg-gradient-to-b from-orange-950/60 to-[#0e0907]'
                  : 'border-zinc-800 bg-zinc-900/85';

                return (
                  <div
                    key={card.key}
                    className={`relative rounded-xl border overflow-hidden flex flex-col justify-between min-h-[138px] ${cardCls}`}
                  >
                    <div className="p-1.5 flex items-start justify-between gap-1 relative z-10">
                      {cLeg ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded lycoris-legendary-badge text-[8px] font-black uppercase">
                          <LycorisCrownIcon className="w-3 h-3" /> Legendary
                        </span>
                      ) : cDia ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-400/60 text-[8px] font-black uppercase text-cyan-200">
                          <Gem className="w-2.5 h-2.5" /> Diamond
                        </span>
                      ) : cGold ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-950/90 border border-gothic-gold/70 text-[8px] font-black uppercase text-gothic-gold">
                          <LycorisTrophyIcon className="w-3 h-3" /> Ouro
                        </span>
                      ) : cBrz ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-950/90 border border-amber-600/70 text-[8px] font-black uppercase text-amber-300">
                          <Award className="w-2.5 h-2.5" /> Bronze
                        </span>
                      ) : (
                        <span />
                      )}

                      {card.count > 1 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-black ${
                            cLeg
                              ? 'lycoris-legendary-badge border-white/60'
                              : cDia
                              ? 'bg-cyan-400 text-slate-950 border-white/60'
                              : cGold
                              ? 'bg-gothic-gold text-zinc-950 border-amber-200'
                              : 'bg-black/80 text-white border-white/20'
                          }`}
                        >
                          ×{card.count}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 flex items-center justify-center px-2 py-1">
                      {card.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt={card.label}
                          className="w-16 h-16 object-contain drop-shadow"
                        />
                      ) : (
                        <span
                          style={{ backgroundColor: `${barColor}30`, borderColor: `${barColor}80` }}
                          className="w-11 h-11 rounded-xl border flex items-center justify-center p-1"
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
                            <Sparkles className="w-4 h-4 text-white/85" />
                          )}
                        </span>
                      )}
                    </div>

                    <div className="px-2 pb-1.5 pt-1 bg-gradient-to-t from-black/90 to-transparent">
                      <p className="font-serif text-[11px] font-bold text-white leading-tight line-clamp-2">
                        {card.label}
                      </p>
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
                        className="text-[9px] tracking-widest leading-none"
                      >
                        {'✦'.repeat(starCount)}
                      </span>
                    </div>

                    <div style={{ backgroundColor: barColor }} className="h-[2.5px] w-full shrink-0" />
                  </div>
                );
              })}
            </div>

            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={handleDismissReveal}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Voltar aos itens
              </button>
            </div>
          </div>
        ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 py-1">
          {/* Quem girou / fila */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {activeBatch && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-lycoris-500 text-zinc-950 text-[11px] font-black uppercase tracking-wider shadow">
                ✦ Multi-Giro ×{activeBatch.totalSpins}
              </span>
            )}
            {(activeSpin || revealedSpin)?.donor_name && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900/95 border border-gothic-gold/50 text-xs font-bold text-white shadow">
                <Zap className="w-3.5 h-3.5 text-gothic-gold" />
                <span>{(activeSpin || revealedSpin)?.donor_name}</span>
                {Number((activeSpin || revealedSpin)?.amount_brl || 0) > 0 && (
                  <span className="text-[11px] font-mono text-emerald-300">
                    R${' '}
                    {Number((activeSpin || revealedSpin)?.amount_brl).toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                )}
              </span>
            )}
            {queueCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-mono font-bold text-zinc-300">
                +{queueCount} na fila
              </span>
            )}
          </div>

          {/* Canvas da Roleta com Ponteiro Dourado no topo */}
          <div className="relative flex items-center justify-center">
            {/* Ponteiro superior */}
            <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none drop-shadow-[0_3px_8px_rgba(218,175,55,0.8)]">
              <svg width="26" height="24" viewBox="0 0 26 24">
                <polygon
                  points="13,22 2,2 24,2"
                  fill="#DAAF37"
                  stroke="#09090D"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <circle cx="13" cy="6" r="2.2" fill="#FFFBEB" />
              </svg>
            </div>

            <canvas
              ref={canvasRef}
              style={{ width: 268, height: 268 }}
              className="max-w-full aspect-square rounded-full"
            />
          </div>

          {/* Card do Resultado ao finalizar o giro */}
          {revealedSpin ? (
            <div
              className={`w-full rounded-2xl border p-3.5 text-center space-y-2 transition-all ${
                isLegendaryReveal
                  ? 'lycoris-legendary-card'
                  : isDiamondReveal
                  ? 'bg-gradient-to-br from-cyan-950/90 via-slate-950/95 to-indigo-950/85 border-cyan-400/75 shadow-[0_0_28px_-6px_rgba(34,211,238,0.6)]'
                  : isGoldReveal
                  ? 'bg-gradient-to-br from-amber-950/90 via-zinc-950/95 to-yellow-950/80 border-gothic-gold/80 shadow-[0_0_28px_-6px_rgba(218,175,55,0.55)]'
                  : isBronzeReveal
                  ? 'bg-gradient-to-br from-orange-950/85 via-zinc-950/95 to-amber-950/75 border-amber-600/75 shadow-[0_0_24px_-6px_rgba(217,119,6,0.45)]'
                  : 'bg-zinc-900/90 border-lycoris-500/60 shadow-[0_0_24px_-8px_rgba(225,29,72,0.45)]'
              }`}
            >
              <div className="flex items-center justify-center gap-1.5">
                {isLegendaryReveal ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full lycoris-legendary-badge border border-white/60 text-[10px] font-extrabold uppercase tracking-wider">
                    <LycorisCrownIcon className="w-3.5 h-3.5" /> Legendary
                  </span>
                ) : isDiamondReveal ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-950 border border-cyan-400/70 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                    <Gem className="w-3 h-3" /> Ganho Diamond
                  </span>
                ) : isGoldReveal ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950 border border-gothic-gold/80 text-[10px] font-extrabold uppercase tracking-wider text-gothic-gold">
                    <LycorisTrophyIcon className="w-3.5 h-3.5" /> Ganho Ouro
                  </span>
                ) : isBronzeReveal ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-950 border border-amber-600/80 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    <Award className="w-3 h-3" /> Ganho Bronze
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/60 text-[10px] font-extrabold uppercase tracking-wider text-lycoris-200">
                    <Sparkles className="w-3 h-3" /> Resultado do Giro
                  </span>
                )}
              </div>

              <div className="flex items-center justify-center gap-2.5">
                {revealedSlice?.bg_image_url && (
                  <img
                    src={revealedSlice.bg_image_url}
                    alt={revealedSpin.slice_label}
                    className="w-11 h-11 rounded-xl object-cover border border-white/20 shrink-0"
                  />
                )}
                <div className="min-w-0 text-left">
                  <p className="font-serif text-lg font-black text-white leading-tight break-words">
                    {revealedSpin.slice_label}
                  </p>
                  {Number(revealedSlice?.points_delta || 0) !== 0 && (
                    <span
                      className={`inline-flex items-center gap-1 mt-0.5 text-xs font-mono font-bold ${
                        Number(revealedSlice?.points_delta) > 0
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {renderCurrencyIcon('w-3.5 h-3.5')}
                      {Number(revealedSlice?.points_delta) > 0 ? '+' : ''}
                      {Number(revealedSlice?.points_delta).toLocaleString('pt-BR')}{' '}
                      {currency.currency_name}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleDismissReveal}
                className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-white transition-colors pt-0.5"
              >
                <RotateCcw className="w-3 h-3" />
                Voltar aos itens
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-zinc-400 text-center">
              {activeBatch ? (
                <>
                  Revelando <strong className="text-gothic-gold">{activeBatch.totalSpins} prêmios</strong> em{' '}
                  <strong className="text-zinc-200">{spinningWheel.title}</strong>...
                </>
              ) : (
                <>
                  Sorteando prêmio ao vivo na roleta{' '}
                  <strong className="text-zinc-200">{spinningWheel.title}</strong>...
                </>
              )}
            </p>
          )}
        </div>
        )
      ) : (
        /* MODO 2: VITRINE DE TODOS OS ITENS DA ROLETA ESCOLHIDA */
        <div className="flex-1 flex flex-col space-y-3 min-h-0">
          {/* Info rápida (LivePix mínimo e último giro) */}
          {(featuredWheel?.livepix_enabled && featuredWheel.livepix_min_amount > 0) ||
          lastCompletedSpin ? (
            <div className="space-y-1.5">
              {featuredWheel?.livepix_enabled && featuredWheel.livepix_min_amount > 0 && (
                <div className="rounded-xl bg-zinc-900/75 border border-zinc-800/90 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-400 inline-flex items-center gap-1">
                    <Zap className="w-3 h-3 text-gothic-gold" />
                    Giro automático via PIX
                  </span>
                  <span className="font-mono font-bold text-emerald-300">
                    R${' '}
                    {Number(featuredWheel.livepix_min_amount).toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                    +
                  </span>
                </div>
              )}

              {lastCompletedSpin && (
                <div className="rounded-xl bg-lycoris-950/25 border border-lycoris-500/30 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: lastCompletedSpin.spin.slice_color || '#E11D48' }}
                    />
                    <span className="text-zinc-400 shrink-0">Último:</span>
                    <span className="font-bold text-white truncate">
                      {lastCompletedSpin.spin.slice_label}
                    </span>
                  </div>
                  {lastCompletedSpin.spin.donor_name && (
                    <span className="text-[10px] text-zinc-400 truncate max-w-[100px] shrink-0">
                      {lastCompletedSpin.spin.donor_name}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {!featuredWheel || featuredSlices.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-8">
              Nenhum item configurado nesta roleta ainda.
            </p>
          ) : (() => {
            const frontSlice = featuredSlices[safeFrontIndex];
            const frontLegendary = Boolean(frontSlice?.is_legendary_prize);
            const frontDiamond = !frontLegendary && Boolean(frontSlice?.is_diamond_prize);
            const frontGold =
              !frontLegendary && !frontDiamond && Boolean(frontSlice?.is_grand_prize);
            const frontBronze =
              !frontLegendary &&
              !frontDiamond &&
              !frontGold &&
              Boolean(frontSlice?.is_bronze_prize);
            const frontPoints = Number(frontSlice?.points_delta || 0);
            const frontGlowColor = frontLegendary
              ? 'rgba(236, 72, 153, 0.42)'
              : frontDiamond
              ? 'rgba(34, 211, 238, 0.35)'
              : frontGold
              ? 'rgba(218, 175, 55, 0.35)'
              : frontBronze
              ? 'rgba(217, 119, 6, 0.32)'
              : `${frontSlice?.bg_color || activeAccent}44`;

            return (
              <div
                className="flex-1 flex flex-col justify-between gap-2 select-none"
                onMouseEnter={() => {
                  orbitPausedRef.current = true;
                }}
                onMouseLeave={() => {
                  orbitPausedRef.current = false;
                }}
              >
                {/* Palco 3D em Looping Contínuo */}
                <div
                  ref={stageRef}
                  className="relative w-full h-[290px] overflow-hidden rounded-2xl isolate"
                >
                  {/* Luz ambiente de palco acompanhando o item em primeiro plano */}
                  <div
                    style={{
                      background: `radial-gradient(ellipse at 50% 82%, ${frontGlowColor} 0%, transparent 70%)`,
                    }}
                    className="pointer-events-none absolute inset-0 transition-all duration-700"
                  />

                  {/* Cards 3D orbitando em looping */}
                  <div className="relative w-full h-full">
                    {featuredSlices.map((slice, idx) => {
                      const isLegendary = Boolean(slice.is_legendary_prize);
                      const isDiamond = !isLegendary && Boolean(slice.is_diamond_prize);
                      const isGold =
                        !isLegendary && !isDiamond && Boolean(slice.is_grand_prize);
                      const isBronze =
                        !isLegendary &&
                        !isDiamond &&
                        !isGold &&
                        Boolean(slice.is_bronze_prize);
                      const sliceColor = slice.bg_color || activeAccent;
                      const isFront = idx === safeFrontIndex;

                      const cardBorderCls = isLegendary
                        ? 'lycoris-legendary-card'
                        : isDiamond
                        ? isFront
                          ? 'border-cyan-400/90 shadow-[0_14px_36px_-8px_rgba(34,211,238,0.55)]'
                          : 'border-cyan-500/45'
                        : isGold
                        ? isFront
                          ? 'border-gothic-gold/90 shadow-[0_14px_36px_-8px_rgba(218,175,55,0.5)]'
                          : 'border-gothic-gold/45'
                        : isBronze
                        ? isFront
                          ? 'border-amber-500/85 shadow-[0_14px_34px_-8px_rgba(217,119,6,0.45)]'
                          : 'border-amber-600/45'
                        : isFront
                        ? 'border-lycoris-500/75 shadow-[0_14px_34px_-8px_rgba(225,29,72,0.45)]'
                        : 'border-zinc-700/70';

                      return (
                        <button
                          key={slice.id || `orbit-${idx}-${slice.label}`}
                          ref={(el) => {
                            cardRefs.current[idx] = el;
                          }}
                          type="button"
                          onClick={() => handleFocusSlice(idx)}
                          style={{
                            top: '53%',
                            left: '50%',
                            willChange: 'transform, opacity, filter',
                            backfaceVisibility: 'hidden',
                          }}
                          className={`absolute w-[178px] h-[224px] sm:w-[188px] sm:h-[234px] rounded-2xl overflow-hidden border bg-[#0b0b11] text-left focus:outline-none ${cardBorderCls}`}
                        >
                          {slice.bg_image_url ? (
                            <>
                              <img
                                src={slice.bg_image_url}
                                alt=""
                                aria-hidden="true"
                                className="absolute inset-0 w-full h-full object-cover blur-2xl scale-125 opacity-35"
                              />
                              <img
                                src={slice.bg_image_url}
                                alt={slice.label}
                                className="relative z-10 w-full h-full object-contain p-3 pb-12"
                              />
                            </>
                          ) : (
                            <div
                              style={{
                                background: `radial-gradient(circle at 50% 38%, ${sliceColor}70 0%, #12121a 68%, #09090d 100%)`,
                              }}
                              className="w-full h-full flex items-center justify-center pb-10"
                            >
                              <div
                                style={{
                                  borderColor: `${sliceColor}88`,
                                  boxShadow: `0 0 28px -6px ${sliceColor}88`,
                                }}
                                className="w-16 h-16 rounded-2xl bg-black/55 border flex items-center justify-center backdrop-blur-sm"
                              >
                                {isLegendary ? (
                                  <LycorisCrownIcon className="w-10 h-10" />
                                ) : isDiamond ? (
                                  <Gem className="w-8 h-8 text-cyan-300" />
                                ) : isGold ? (
                                  <LycorisTrophyIcon className="w-9 h-9" />
                                ) : isBronze ? (
                                  <Award className="w-8 h-8 text-amber-400" />
                                ) : (
                                  <Sparkles className="w-8 h-8 text-white/90" />
                                )}
                              </div>
                            </div>
                          )}

                          {/* Reflexo sutil no topo do card */}
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-white/10 to-transparent z-20" />

                          {/* Selo de raridade (somente para Superprêmios) */}
                          {(isLegendary || isDiamond || isGold || isBronze) && (
                            <div className="absolute top-2.5 left-2.5 z-30">
                              {isLegendary ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full lycoris-legendary-badge border border-white/60 text-[9px] font-extrabold uppercase tracking-wider shadow-lg">
                                  <LycorisCrownIcon className="w-3 h-3" /> Legendary
                                </span>
                              ) : isDiamond ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-400/70 text-[9px] font-extrabold uppercase tracking-wider text-cyan-200 backdrop-blur-md">
                                  <Gem className="w-2.5 h-2.5" /> Diamond
                                </span>
                              ) : isGold ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/90 border border-gothic-gold/75 text-[9px] font-extrabold uppercase tracking-wider text-gothic-gold backdrop-blur-md">
                                  <LycorisTrophyIcon className="w-3 h-3" /> Ouro
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-950/90 border border-amber-600/75 text-[9px] font-extrabold uppercase tracking-wider text-amber-300 backdrop-blur-md">
                                  <Award className="w-2.5 h-2.5" /> Bronze
                                </span>
                              )}
                            </div>
                          )}

                          {/* Nome na base do card */}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent z-20" />
                          <div className="absolute inset-x-0 bottom-0 z-30 px-3 pb-2.5 pt-4">
                            <p className="font-serif text-xs sm:text-sm font-bold text-white leading-tight line-clamp-2 drop-shadow">
                              {slice.label}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Destaque sutil do item em primeiro plano (somente nome) */}
                {frontSlice && (
                  <div className="text-center px-2 space-y-1 min-h-[42px] flex flex-col items-center justify-center">
                    <span className="font-serif text-base font-bold text-white truncate max-w-full">
                      {frontSlice.label}
                    </span>

                    {frontPoints !== 0 && (
                      <div
                        className={`inline-flex items-center gap-1 text-xs font-mono font-bold ${
                          frontPoints > 0 ? 'text-emerald-300' : 'text-rose-400'
                        }`}
                      >
                        {frontPoints > 0 ? (
                          <Coins className="w-3.5 h-3.5 text-gothic-gold" />
                        ) : null}
                        <span>
                          {frontPoints > 0 ? '+' : ''}
                          {frontPoints.toLocaleString('pt-BR')} {currency.currency_name}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
