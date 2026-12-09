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
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PublicShopWheel, WheelSlice, WheelSpinRecord } from '@/lib/types';
import { drawSliceImageInWedge } from '@/lib/wheelMath';

const PRE_SPIN_HOLD_MS = 300;
const WINDUP_DURATION_MS = 700;
const WINDUP_ANGLE_RAD = 0.28;
const SPIN_DURATION_MS = 5600;
const REVEAL_HOLD_MS = 5000;
const BRONZE_PRIZE_HOLD_MS = 6200;
const GRAND_PRIZE_HOLD_MS = 7500;
const DIAMOND_PRIZE_HOLD_MS = 8800;
const CAROUSEL_INTERVAL_MS = 3200;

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
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const thumbsStripRef = useRef<HTMLDivElement | null>(null);
  const rotationRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);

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
        ctx.fillStyle = slice.bg_color || '#E11D48';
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
    const next = queueRef.current.shift();
    setQueueCount(queueRef.current.length);
    if (!next) {
      setActiveSpin(null);
      return;
    }

    const targetWheel = wheelsMapRef.current.get(next.wheel_id);
    if (!targetWheel || !Array.isArray(targetWheel.slices) || targetWheel.slices.length === 0) {
      processNextInQueue();
      return;
    }

    isBusyRef.current = true;
    activeWheelRef.current = targetWheel;
    setActiveSpin(next);
    setRevealedSpin(null);

    const slices = targetWheel.slices;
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
        setRevealedSpin(next);
        setLastCompletedSpin({ spin: next, wheelTitle: targetWheel.title });
        onSpinFinishedRef.current?.();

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
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [drawWheel]);

  const enqueueSpins = useCallback(
    (incoming: WheelSpinRecord[]) => {
      let added = false;
      const ordered = [...incoming].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      for (const s of ordered) {
        // Isolamento multi-tenant estrito: aceita APENAS giros de roletas pertencentes a esta loja
        if (!wheelsMapRef.current.has(s.wheel_id)) continue;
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

    const interval = window.setInterval(pollLight, 3000);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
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
    }

    return () => {
      window.clearInterval(interval);
      if (supabase && channel) supabase.removeChannel(channel);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
    };
  }, [shopKey, enqueueSpins]);

  const handleDismissReveal = () => {
    if (revealTimerRef.current) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    setRevealedSpin(null);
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

  const isLiveMode = Boolean(activeSpin || revealedSpin);
  const displayWheel = isLiveMode ? spinningWheel : featuredWheel;
  const activeAccent = displayWheel?.accent_color || '#E11D48';

  const revealedSlice = useMemo(() => {
    if (!revealedSpin || !spinningWheel) return null;
    return spinningWheel.slices[revealedSpin.slice_index] || null;
  }, [revealedSpin, spinningWheel]);

  const isDiamondReveal = Boolean(
    revealedSpin && (revealedSlice?.is_diamond_prize || revealedSpin.prize_tier === 'diamond')
  );
  const isGoldReveal = Boolean(
    revealedSpin &&
      !isDiamondReveal &&
      (revealedSlice?.is_grand_prize || revealedSpin.prize_tier === 'gold')
  );
  const isBronzeReveal = Boolean(
    revealedSpin &&
      !isDiamondReveal &&
      !isGoldReveal &&
      (revealedSlice?.is_bronze_prize || revealedSpin.prize_tier === 'bronze')
  );

  const featuredSlices = featuredWheel?.slices || [];
  const safeCarouselIndex =
    featuredSlices.length > 0 ? carouselIndex % featuredSlices.length : 0;

  // Reinicia índice quando muda a roleta exibida
  useEffect(() => {
    setCarouselIndex(0);
  }, [featuredWheel?.id]);

  // Auto-play suave do carrossel de imagens enquanto não está girando
  useEffect(() => {
    if (isLiveMode || carouselPaused || featuredSlices.length <= 1) return;
    const timer = window.setInterval(() => {
      setCarouselIndex((prev) => (prev + 1) % featuredSlices.length);
    }, CAROUSEL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isLiveMode, carouselPaused, featuredSlices.length]);

  // Centraliza suavemente a miniatura ativa dentro da faixa (sem rolar a página)
  useEffect(() => {
    const strip = thumbsStripRef.current;
    if (!strip || isLiveMode) return;
    const activeBtn = strip.children[safeCarouselIndex] as HTMLElement | undefined;
    if (!activeBtn) return;
    const targetLeft =
      activeBtn.offsetLeft - strip.clientWidth / 2 + activeBtn.clientWidth / 2;
    strip.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [safeCarouselIndex, isLiveMode]);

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
            <Disc3
              className={`w-5 h-5 shrink-0 ${
                isLiveMode && !revealedSpin ? 'animate-spin' : ''
              }`}
              style={{ color: activeAccent }}
            />
            <span className="truncate">
              {displayWheel?.title || 'Roleta da Live'}
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isLiveMode ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/70 text-[10px] font-extrabold uppercase tracking-wider text-lycoris-200 animate-pulse">
              <Radio className="w-3 h-3 text-lycoris-400" />
              {revealedSpin ? 'Resultado!' : 'Girando!'}
            </span>
          ) : (
            <>
              <span
                title="Quando qualquer roleta girar na live, ela aparece aqui automaticamente"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-[10px] font-bold text-emerald-300"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Ao Vivo
              </span>
              {featuredWheel && (
                <span className="text-[11px] font-semibold text-zinc-500">
                  {featuredSlices.length} itens
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* MODO 1: GIRO AO VIVO + EXIBIÇÃO DO RESULTADO */}
      {isLiveMode && spinningWheel ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 py-1">
          {/* Quem girou / fila */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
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
                isDiamondReveal
                  ? 'bg-gradient-to-br from-cyan-950/90 via-slate-950/95 to-indigo-950/85 border-cyan-400/75 shadow-[0_0_28px_-6px_rgba(34,211,238,0.6)]'
                  : isGoldReveal
                  ? 'bg-gradient-to-br from-amber-950/90 via-zinc-950/95 to-yellow-950/80 border-gothic-gold/80 shadow-[0_0_28px_-6px_rgba(218,175,55,0.55)]'
                  : isBronzeReveal
                  ? 'bg-gradient-to-br from-orange-950/85 via-zinc-950/95 to-amber-950/75 border-amber-600/75 shadow-[0_0_24px_-6px_rgba(217,119,6,0.45)]'
                  : 'bg-zinc-900/90 border-lycoris-500/60 shadow-[0_0_24px_-8px_rgba(225,29,72,0.45)]'
              }`}
            >
              <div className="flex items-center justify-center gap-1.5">
                {isDiamondReveal ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-950 border border-cyan-400/70 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                    <Gem className="w-3 h-3" /> Ganho Diamond
                  </span>
                ) : isGoldReveal ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950 border border-gothic-gold/80 text-[10px] font-extrabold uppercase tracking-wider text-gothic-gold">
                    <Trophy className="w-3 h-3" /> Ganho Ouro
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
              Sorteando prêmio ao vivo na roleta <strong className="text-zinc-200">{spinningWheel.title}</strong>...
            </p>
          )}
        </div>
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
            const currentSlice = featuredSlices[safeCarouselIndex];
            const isDiamond = Boolean(currentSlice?.is_diamond_prize);
            const isGold = !isDiamond && Boolean(currentSlice?.is_grand_prize);
            const isBronze = !isDiamond && !isGold && Boolean(currentSlice?.is_bronze_prize);
            const pointsDelta = Number(currentSlice?.points_delta || 0);
            const sliceColor = currentSlice?.bg_color || activeAccent;

            const cardBorderCls = isDiamond
              ? 'border-cyan-400/70 shadow-[0_0_26px_-8px_rgba(34,211,238,0.55)]'
              : isGold
              ? 'border-gothic-gold/75 shadow-[0_0_26px_-8px_rgba(218,175,55,0.5)]'
              : isBronze
              ? 'border-amber-600/70 shadow-[0_0_24px_-8px_rgba(217,119,6,0.45)]'
              : 'border-zinc-800/90';

            const goPrev = () =>
              setCarouselIndex(
                (prev) => (prev - 1 + featuredSlices.length) % featuredSlices.length
              );
            const goNext = () =>
              setCarouselIndex((prev) => (prev + 1) % featuredSlices.length);

            return (
              <div
                className="flex-1 flex flex-col justify-between gap-3"
                onMouseEnter={() => setCarouselPaused(true)}
                onMouseLeave={() => setCarouselPaused(false)}
              >
                <style>{`
                  @keyframes lycoris-carousel-progress {
                    from { transform: scaleX(0); }
                    to { transform: scaleX(1); }
                  }
                  @keyframes lycoris-carousel-fade {
                    from { opacity: 0.25; transform: scale(1.03); }
                    to { opacity: 1; transform: scale(1); }
                  }
                `}</style>

                {/* Slide Principal em Destaque */}
                <div
                  className={`relative w-full h-[270px] rounded-2xl overflow-hidden border bg-zinc-900/90 group transition-all duration-500 ${cardBorderCls}`}
                >
                  {/* Imagem ou Fundo Artístico da Fatia */}
                  <div
                    key={`slide-${safeCarouselIndex}-${currentSlice.id || currentSlice.label}`}
                    style={{ animation: 'lycoris-carousel-fade 420ms ease-out' }}
                    className="absolute inset-0"
                  >
                    {currentSlice.bg_image_url ? (
                      <>
                        {/* Fundo ambiente borrado para evitar bordas vazias */}
                        <img
                          src={currentSlice.bg_image_url}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-35"
                        />
                        <img
                          src={currentSlice.bg_image_url}
                          alt={currentSlice.label}
                          className={`relative z-10 w-full h-full ${
                            currentSlice.bg_image_fit === 'contain'
                              ? 'object-contain p-5 pb-16'
                              : 'object-cover'
                          }`}
                        />
                      </>
                    ) : (
                      <div
                        style={{
                          background: `radial-gradient(circle at 50% 38%, ${sliceColor}66 0%, #12121a 68%, #09090d 100%)`,
                        }}
                        className="w-full h-full flex items-center justify-center pb-12"
                      >
                        <div
                          style={{
                            borderColor: `${sliceColor}88`,
                            boxShadow: `0 0 36px -6px ${sliceColor}88`,
                          }}
                          className="w-20 h-20 rounded-2xl bg-black/55 border flex items-center justify-center backdrop-blur-sm"
                        >
                          {isDiamond ? (
                            <Gem className="w-10 h-10 text-cyan-300 drop-shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
                          ) : isGold ? (
                            <Trophy className="w-10 h-10 text-gothic-gold drop-shadow-[0_0_12px_rgba(218,175,55,0.8)]" />
                          ) : isBronze ? (
                            <Award className="w-10 h-10 text-amber-400 drop-shadow-[0_0_12px_rgba(217,119,6,0.8)]" />
                          ) : (
                            <Sparkles className="w-10 h-10 text-white/90" />
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Gradiente inferior para legibilidade do título */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/95 via-black/65 to-transparent z-20" />

                  {/* Selo Superior Esquerdo (Raridade) + Contador Superior Direito */}
                  <div className="absolute top-3 inset-x-3 z-30 flex items-center justify-between gap-2">
                    {isDiamond ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-400/70 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200 backdrop-blur-md shadow">
                        <Gem className="w-3 h-3" /> Diamond
                      </span>
                    ) : isGold ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/90 border border-gothic-gold/75 text-[10px] font-extrabold uppercase tracking-wider text-gothic-gold backdrop-blur-md shadow">
                        <Trophy className="w-3 h-3" /> Ouro
                      </span>
                    ) : isBronze ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-950/90 border border-amber-600/75 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 backdrop-blur-md shadow">
                        <Award className="w-3 h-3" /> Bronze
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/70 border border-white/15 text-[10px] font-bold text-zinc-200 backdrop-blur-md">
                        <Sparkles className="w-3 h-3 text-lycoris-400" /> Prêmio
                      </span>
                    )}

                    <span className="px-2 py-0.5 rounded-full bg-black/70 border border-white/15 text-[10px] font-mono font-bold text-zinc-300 backdrop-blur-md">
                      {safeCarouselIndex + 1} / {featuredSlices.length}
                    </span>
                  </div>

                  {/* Botões Anterior / Próximo */}
                  {featuredSlices.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={goPrev}
                        aria-label="Item anterior"
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 text-zinc-200 hover:text-white flex items-center justify-center backdrop-blur-md opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={goNext}
                        aria-label="Próximo item"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 text-zinc-200 hover:text-white flex items-center justify-center backdrop-blur-md opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  {/* Título e Pontos na Base do Slide */}
                  <div className="absolute inset-x-0 bottom-0 z-30 px-4 pb-3.5 pt-4 space-y-1">
                    <h3 className="font-serif text-lg font-black text-white leading-snug drop-shadow line-clamp-2">
                      {currentSlice.label}
                    </h3>
                    {pointsDelta !== 0 && (
                      <div
                        className={`inline-flex items-center gap-1 text-xs font-mono font-bold ${
                          pointsDelta > 0 ? 'text-emerald-300' : 'text-rose-400'
                        }`}
                      >
                        {pointsDelta > 0 ? (
                          <Coins className="w-3.5 h-3.5 text-gothic-gold" />
                        ) : null}
                        <span>
                          {pointsDelta > 0 ? '+' : ''}
                          {pointsDelta.toLocaleString('pt-BR')} {currency.currency_name}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Barra de progresso do auto-play na borda inferior */}
                  {featuredSlices.length > 1 && !carouselPaused && (
                    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10 z-30 overflow-hidden">
                      <div
                        key={`prog-${safeCarouselIndex}`}
                        style={{
                          backgroundColor: isDiamond
                            ? '#22D3EE'
                            : isGold
                            ? '#DAAF37'
                            : isBronze
                            ? '#F59E0B'
                            : sliceColor,
                          transformOrigin: 'left center',
                          animation: `lycoris-carousel-progress ${CAROUSEL_INTERVAL_MS}ms linear forwards`,
                        }}
                        className="h-full w-full"
                      />
                    </div>
                  )}
                </div>

                {/* Faixa de Miniaturas em Carrossel */}
                {featuredSlices.length > 1 && (
                  <div
                    ref={thumbsStripRef}
                    className="flex items-center gap-2 overflow-x-auto py-1 px-0.5 scroll-smooth"
                  >
                    {featuredSlices.map((slice, idx) => {
                      const isActive = idx === safeCarouselIndex;
                      const sDiamond = Boolean(slice.is_diamond_prize);
                      const sGold = !sDiamond && Boolean(slice.is_grand_prize);
                      const sBronze = !sDiamond && !sGold && Boolean(slice.is_bronze_prize);

                      const activeRing = sDiamond
                        ? 'ring-2 ring-cyan-400 border-cyan-300 scale-105 opacity-100'
                        : sGold
                        ? 'ring-2 ring-gothic-gold border-gothic-gold scale-105 opacity-100'
                        : sBronze
                        ? 'ring-2 ring-amber-500 border-amber-400 scale-105 opacity-100'
                        : 'ring-2 ring-lycoris-500 border-lycoris-400 scale-105 opacity-100';

                      return (
                        <button
                          key={slice.id || `thumb-${idx}-${slice.label}`}
                          type="button"
                          title={slice.label}
                          onClick={() => setCarouselIndex(idx)}
                          className={`relative w-12 h-12 rounded-xl overflow-hidden border shrink-0 transition-all duration-300 ${
                            isActive
                              ? activeRing
                              : 'border-zinc-800 opacity-55 hover:opacity-95 hover:border-zinc-600'
                          }`}
                        >
                          {slice.bg_image_url ? (
                            <img
                              src={slice.bg_image_url}
                              alt={slice.label}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span
                              style={{ backgroundColor: slice.bg_color || '#E11D48' }}
                              className="w-full h-full flex items-center justify-center"
                            >
                              {sDiamond ? (
                                <Gem className="w-4 h-4 text-cyan-100" />
                              ) : sGold ? (
                                <Trophy className="w-4 h-4 text-amber-100" />
                              ) : sBronze ? (
                                <Award className="w-4 h-4 text-orange-100" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 text-white/85" />
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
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
