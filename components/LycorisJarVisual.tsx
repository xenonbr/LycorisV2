"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  Compass,
  FlaskConical,
  Link2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { PublicPointsJarSummary } from '@/lib/types';

export type JarAnimationPhase = 'idle' | 'filling' | 'breaking';

export interface JarBreakCelebration {
  jar_name?: string;
  total_pool_before?: number;
  distributed_total?: number;
  recipients_count?: number;
  points_per_recipient?: number;
  remainder_points?: number;
  trigger_mode?: 'auto' | 'manual';
}

type MotionPermState = 'unknown' | 'granted' | 'denied';
type MotionEventWithPerm = { requestPermission?: () => Promise<'granted' | 'denied'> };

let iosMotionState: MotionPermState = 'unknown';
const iosMotionListeners = new Set<(state: MotionPermState) => void>();

function notifyIosMotionState(next: MotionPermState) {
  iosMotionState = next;
  iosMotionListeners.forEach((fn) => fn(next));
}

function needsIosMotionApi(): boolean {
  if (typeof window === 'undefined') return false;
  const doe = (window as unknown as { DeviceOrientationEvent?: MotionEventWithPerm })
    .DeviceOrientationEvent;
  const dme = (window as unknown as { DeviceMotionEvent?: MotionEventWithPerm })
    .DeviceMotionEvent;
  return (
    typeof doe?.requestPermission === 'function' ||
    typeof dme?.requestPermission === 'function'
  );
}

/**
 * Solicita permissão de sensores no iOS (Safari / PWA).
 * IMPORTANTE: precisa ser chamada de forma síncrona dentro de um gesto de toque/clique
 * antes de qualquer `await`.
 */
export function requestJarMotionPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined') return Promise.resolve('unsupported');
  const doe = (window as unknown as { DeviceOrientationEvent?: MotionEventWithPerm })
    .DeviceOrientationEvent;
  const dme = (window as unknown as { DeviceMotionEvent?: MotionEventWithPerm })
    .DeviceMotionEvent;
  const hasOri = typeof doe?.requestPermission === 'function';
  const hasMot = typeof dme?.requestPermission === 'function';

  if (!hasOri && !hasMot) {
    return Promise.resolve('unsupported');
  }
  if (iosMotionState === 'granted') {
    return Promise.resolve('granted');
  }

  const reqs: Array<Promise<'granted' | 'denied'>> = [];
  if (hasOri && doe?.requestPermission) {
    try {
      reqs.push(doe.requestPermission());
    } catch {
      // ignora erro síncrono
    }
  }
  if (hasMot && dme?.requestPermission) {
    try {
      reqs.push(dme.requestPermission());
    } catch {
      // ignora erro síncrono
    }
  }

  if (reqs.length === 0) {
    notifyIosMotionState('denied');
    return Promise.resolve('denied');
  }

  return Promise.allSettled(reqs).then((results) => {
    const anyGranted = results.some(
      (r) => r.status === 'fulfilled' && r.value === 'granted'
    );
    const next: MotionPermState = anyGranted ? 'granted' : 'denied';
    notifyIosMotionState(next);
    return next;
  });
}

export function useIosMotionPermissionNeeded(): boolean {
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    const sync = () => {
      setNeeded(needsIosMotionApi() && iosMotionState !== 'granted');
    };
    sync();
    iosMotionListeners.add(sync);
    return () => {
      iosMotionListeners.delete(sync);
    };
  }, []);

  return needed;
}

const FLOAT_FLOWERS = [
  { left: '22%', bottomBase: 6, size: 22, delay: '0s', dur: '4.1s', rot: -14 },
  { left: '46%', bottomBase: 14, size: 26, delay: '-1.3s', dur: '4.8s', rot: 12 },
  { left: '66%', bottomBase: 8, size: 21, delay: '-2.2s', dur: '3.9s', rot: -6 },
  { left: '34%', bottomBase: 28, size: 20, delay: '-0.8s', dur: '5.1s', rot: 18 },
  { left: '58%', bottomBase: 32, size: 24, delay: '-2.9s', dur: '4.4s', rot: -18 },
  { left: '27%', bottomBase: 48, size: 19, delay: '-1.7s', dur: '4.6s', rot: 8 },
  { left: '52%', bottomBase: 54, size: 22, delay: '-3.1s', dur: '5.0s', rot: -11 },
  { left: '64%', bottomBase: 62, size: 18, delay: '-0.4s', dur: '4.0s', rot: 15 },
];

const DROP_FLOWERS = [
  { dropX: '-14px', dropEndX: '-18px', dropY: '36px', delay: '0s', size: 24 },
  { dropX: '8px', dropEndX: '14px', dropY: '42px', delay: '0.16s', size: 22 },
  { dropX: '-4px', dropEndX: '-2px', dropY: '28px', delay: '0.3s', size: 26 },
  { dropX: '16px', dropEndX: '22px', dropY: '50px', delay: '0.44s', size: 20 },
  { dropX: '-18px', dropEndX: '-26px', dropY: '46px', delay: '0.58s', size: 21 },
  { dropX: '2px', dropEndX: '6px', dropY: '34px', delay: '0.72s', size: 23 },
];

const BURST_ITEMS = [
  { x: '-110px', y: '-85px', rot: '-210deg', kind: 'flower' as const, size: 26, delay: '0s' },
  { x: '115px', y: '-75px', rot: '240deg', kind: 'flower' as const, size: 24, delay: '0.04s' },
  { x: '-95px', y: '55px', rot: '-160deg', kind: 'flower' as const, size: 22, delay: '0.08s' },
  { x: '98px', y: '62px', rot: '185deg', kind: 'flower' as const, size: 26, delay: '0.05s' },
  { x: '0px', y: '-120px', rot: '140deg', kind: 'flower' as const, size: 28, delay: '0.02s' },
  { x: '-135px', y: '-10px', rot: '-280deg', kind: 'flower' as const, size: 20, delay: '0.09s' },
  { x: '132px', y: '-8px', rot: '260deg', kind: 'flower' as const, size: 22, delay: '0.07s' },
  { x: '-65px', y: '-95px', rot: '120deg', kind: 'shard' as const, size: 18, delay: '0s' },
  { x: '68px', y: '-100px', rot: '-135deg', kind: 'shard' as const, size: 16, delay: '0.03s' },
  { x: '-82px', y: '18px', rot: '95deg', kind: 'shard' as const, size: 20, delay: '0.06s' },
  { x: '84px', y: '22px', rot: '-110deg', kind: 'shard' as const, size: 17, delay: '0.02s' },
  { x: '14px', y: '86px', rot: '165deg', kind: 'shard' as const, size: 14, delay: '0.05s' },
];

const clampNum = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function buildWavePaths(
  surfaceY: number,
  slopePx: number,
  waveAmp: number,
  phase: number,
  crestOnly = false
): string {
  const segs = 12;
  const pts: string[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = t * 160;
    const tiltOffset = (t - 0.5) * slopePx * 2;
    const ripple =
      Math.sin(t * Math.PI * 2.2 + phase) * waveAmp +
      Math.cos(t * Math.PI * 4.1 - phase * 1.45) * (waveAmp * 0.36);
    const y = clampNum(surfaceY + tiltOffset + ripple, 4, 198);
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  if (crestOnly) return pts.join(' ');
  return `${pts.join(' ')} L 160 205 L 0 205 Z`;
}

export function LycorisJarGraphic({
  fillPercent,
  animationPhase = 'idle',
  currencyIconUrl,
  size = 'lg',
  animKey = 0,
  interactive,
}: {
  fillPercent: number;
  animationPhase?: JarAnimationPhase;
  currencyIconUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  animKey?: number;
  interactive?: boolean;
}) {
  const clampedPct = Math.max(0, Math.min(100, Number.isFinite(fillPercent) ? fillPercent : 0));
  const isInteractive = interactive ?? size !== 'sm';
  const iconSrc = currencyIconUrl?.trim() || '/icons/lycoris-petal.webp';
  const showCracks = clampedPct >= 80 || animationPhase === 'breaking';
  const isNearFull = clampedPct >= 85;
  const visibleFlowersCount =
    clampedPct <= 0
      ? 0
      : Math.min(
          FLOAT_FLOWERS.length,
          Math.max(1, Math.ceil((clampedPct / 100) * FLOAT_FLOWERS.length))
        );

  const dims =
    size === 'sm'
      ? 'w-24 h-28'
      : size === 'md'
      ? 'w-36 h-44'
      : 'w-44 h-56 sm:w-48 sm:h-60';

  const liquidHeightPct = clampedPct <= 0 ? 0 : Math.max(8, Math.min(92, clampedPct * 0.88 + 4));
  const baseSurfaceY = 200 - (liquidHeightPct / 100) * 200;

  const gradSuffix = size === 'sm' ? 'sm' : size === 'md' ? 'md' : 'lg';
  const frontGradId = `lycoris-jar-front-${gradSuffix}`;
  const backGradId = `lycoris-jar-back-${gradSuffix}`;

  const backWaveRef = useRef<SVGPathElement | null>(null);
  const frontWaveRef = useRef<SVGPathElement | null>(null);
  const crestRef = useRef<SVGPathElement | null>(null);
  const flowerWrapRefs = useRef<Array<HTMLDivElement | null>>([]);
  const jarBodyRef = useRef<HTMLDivElement | null>(null);

  const physicsRef = useRef({
    targetTilt: 0,
    tiltDeg: 0,
    tiltVel: 0,
    sloshDeg: 0,
    sloshVel: 0,
    agitation: 0,
    swirlAngle: 0,
    phase: 0,
    lastVibeAt: 0,
    gravX: 0,
    gravY: 0,
    hasGrav: false,
    reducedMotion: false,
    surfaceY: baseSurfaceY,
  });

  physicsRef.current.surfaceY = baseSurfaceY;

  const injectImpulse = useCallback((strength = 1, side?: number) => {
    const p = physicsRef.current;
    if (p.reducedMotion) return;
    const dir = side !== undefined ? side : Math.random() > 0.5 ? 1 : -1;
    p.sloshVel += dir * (48 * strength);
    p.agitation = Math.min(1, p.agitation + 0.58 * strength);
    p.swirlAngle += dir * (45 * strength);
  }, []);

  useEffect(() => {
    if (animationPhase === 'filling') {
      injectImpulse(0.95);
    } else if (animationPhase === 'breaking') {
      injectImpulse(1.35);
    }
  }, [animationPhase, animKey, injectImpulse]);

  useEffect(() => {
    if (!isInteractive || liquidHeightPct <= 0 || typeof window === 'undefined') return;

    const p = physicsRef.current;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    p.reducedMotion = Boolean(mq?.matches);

    const onMotionPref = () => {
      p.reducedMotion = Boolean(mq?.matches);
    };
    if (mq) {
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMotionPref);
      else mq.addListener(onMotionPref);
    }

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (p.reducedMotion) return;
      const gamma = typeof ev.gamma === 'number' && Number.isFinite(ev.gamma) ? ev.gamma : 0;
      const beta = typeof ev.beta === 'number' && Number.isFinite(ev.beta) ? ev.beta : 0;
      const screenAngle =
        typeof window.screen?.orientation?.angle === 'number'
          ? window.screen.orientation.angle
          : typeof (window as unknown as { orientation?: number }).orientation === 'number'
          ? Number((window as unknown as { orientation?: number }).orientation)
          : 0;

      let rawTilt = gamma;
      if (screenAngle === 90) rawTilt = -beta;
      else if (screenAngle === -90 || screenAngle === 270) rawTilt = beta;
      else if (screenAngle === 180) rawTilt = -gamma;

      // Mantém a superfície do líquido nivelada conforme a gravidade ao inclinar o celular
      p.targetTilt = clampNum(-rawTilt * 0.78, -34, 34);
    };

    const onMotion = (ev: DeviceMotionEvent) => {
      if (p.reducedMotion) return;
      let ax = 0;
      let ay = 0;
      if (ev.acceleration && ev.acceleration.x !== null && ev.acceleration.y !== null) {
        ax = Number(ev.acceleration.x || 0);
        ay = Number(ev.acceleration.y || 0);
      } else if (ev.accelerationIncludingGravity) {
        const rawX = Number(ev.accelerationIncludingGravity.x || 0);
        const rawY = Number(ev.accelerationIncludingGravity.y || 0);
        if (!p.hasGrav) {
          p.gravX = rawX;
          p.gravY = rawY;
          p.hasGrav = true;
        }
        p.gravX = 0.84 * p.gravX + 0.16 * rawX;
        p.gravY = 0.84 * p.gravY + 0.16 * rawY;
        ax = rawX - p.gravX;
        ay = rawY - p.gravY;
      }

      const mag = Math.hypot(ax, ay);
      if (mag > 2.2) {
        const clampedAx = clampNum(ax, -22, 22);
        p.sloshVel += -clampedAx * 5.2;
        p.agitation = Math.min(1, p.agitation + Math.min(0.42, (mag - 2) * 0.045));
        p.swirlAngle += clampedAx * 2.4;

        if (mag > 11 && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          const now = Date.now();
          if (now - p.lastVibeAt >= 500) {
            p.lastVibeAt = now;
            try {
              navigator.vibrate(16);
            } catch {
              // iOS ou navegador sem suporte a vibração
            }
          }
        }
      }
    };

    let sensorsBound = false;
    const attachSensors = () => {
      if (sensorsBound) return;
      if (needsIosMotionApi() && iosMotionState !== 'granted') return;
      sensorsBound = true;
      window.addEventListener('deviceorientation', onOrientation, true);
      window.addEventListener('devicemotion', onMotion, true);
    };

    attachSensors();
    const onPermChange = (state: MotionPermState) => {
      if (state === 'granted') attachSensors();
    };
    iosMotionListeners.add(onPermChange);

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      if (document.hidden) {
        lastTs = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      // Mola amortecida para inclinação + onda de inércia (slosh)
      const tiltForce = (p.targetTilt - p.tiltDeg) * 28 - p.tiltVel * 7.2;
      p.tiltVel += tiltForce * dt;
      p.tiltDeg = clampNum(p.tiltDeg + p.tiltVel * dt, -36, 36);

      const sloshForce = -p.sloshDeg * 34 - p.sloshVel * 3.4;
      p.sloshVel += sloshForce * dt;
      p.sloshDeg = clampNum(p.sloshDeg + p.sloshVel * dt, -28, 28);

      p.agitation = Math.max(0, p.agitation - dt * 0.65);
      p.phase += dt * (p.reducedMotion ? 0.9 : 2.1 + p.agitation * 5.2);
      p.swirlAngle *= Math.pow(0.28, dt);

      const totalTiltDeg = p.reducedMotion ? 0 : clampNum(p.tiltDeg + p.sloshDeg, -38, 38);
      const slopePx = Math.tan((totalTiltDeg * Math.PI) / 180) * 68;
      const frontAmp = p.reducedMotion ? 2 : 3.4 + p.agitation * 10.5;
      const backAmp = p.reducedMotion ? 1.8 : 2.8 + p.agitation * 8.2;

      if (backWaveRef.current) {
        backWaveRef.current.setAttribute(
          'd',
          buildWavePaths(p.surfaceY - 2, slopePx * 0.88, backAmp, p.phase * 0.86 + 1.9)
        );
      }
      if (frontWaveRef.current) {
        frontWaveRef.current.setAttribute(
          'd',
          buildWavePaths(p.surfaceY, slopePx, frontAmp, p.phase)
        );
      }
      if (crestRef.current) {
        crestRef.current.setAttribute(
          'd',
          buildWavePaths(p.surfaceY, slopePx, frontAmp, p.phase, true)
        );
      }

      const count = flowerWrapRefs.current.length;
      for (let i = 0; i < count; i++) {
        const el = flowerWrapRefs.current[i];
        if (!el) continue;
        if (p.reducedMotion) {
          el.style.transform = 'translate3d(0,0,0)';
          continue;
        }
        const swirlWave = Math.sin(p.phase * 1.15 + i * 1.35);
        const swirlLift = Math.cos(p.phase * 0.95 + i * 1.7);
        const shiftX = totalTiltDeg * (0.42 + (i % 3) * 0.14) + swirlWave * (1.6 + p.agitation * 11);
        const shiftY = -Math.abs(totalTiltDeg) * 0.08 + swirlLift * (1 + p.agitation * 7.5);
        const rot = p.swirlAngle * (i % 2 === 0 ? 1 : -1) * (0.55 + (i % 3) * 0.25) + totalTiltDeg * 0.4;
        el.style.transform = `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      iosMotionListeners.delete(onPermChange);
      if (sensorsBound) {
        window.removeEventListener('deviceorientation', onOrientation, true);
        window.removeEventListener('devicemotion', onMotion, true);
      }
      if (mq) {
        if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onMotionPref);
        else mq.removeListener(onMotionPref);
      }
    };
  }, [isInteractive, liquidHeightPct]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive || e.pointerType !== 'mouse' || !jarBodyRef.current) return;
    const rect = jarBodyRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    physicsRef.current.targetTilt = clampNum(relX * 28, -14, 14);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    physicsRef.current.targetTilt = 0;
  };

  const handleJarClick = () => {
    if (!isInteractive) return;
    injectImpulse(1.0);
  };

  const initialBackPath = buildWavePaths(baseSurfaceY - 2, 0, 2.8, 1.9);
  const initialFrontPath = buildWavePaths(baseSurfaceY, 0, 3.4, 0);
  const initialCrestPath = buildWavePaths(baseSurfaceY, 0, 3.4, 0, true);

  return (
    <div
      className={`relative ${dims} mx-auto flex items-center justify-center select-none ${
        animationPhase === 'breaking' ? 'lycoris-jar-shake' : ''
      }`}
    >
      {/* Aura externa de vidro/carmesim */}
      <div
        className={`pointer-events-none absolute inset-2 rounded-full blur-2xl transition-all duration-700 ${
          animationPhase === 'breaking'
            ? 'bg-gradient-to-t from-rose-500/55 via-amber-400/45 to-rose-400/40 scale-125'
            : isNearFull
            ? 'bg-gradient-to-t from-rose-600/45 via-lycoris-500/30 to-gothic-gold/25 animate-pulse'
            : clampedPct > 0
            ? 'bg-gradient-to-t from-lycoris-700/35 via-rose-600/15 to-transparent'
            : 'bg-zinc-700/10'
        }`}
      />

      {/* Camada de queda das Lycoris entrando pelo gargalo */}
      {animationPhase === 'filling' && (
        <div key={`fill-${animKey}`} className="pointer-events-none absolute inset-0 z-30 overflow-visible">
          {DROP_FLOWERS.map((fl, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={iconSrc}
              alt=""
              style={
                {
                  width: fl.size,
                  height: fl.size,
                  left: '50%',
                  top: '18%',
                  marginLeft: -fl.size / 2,
                  animationDelay: fl.delay,
                  '--drop-x': fl.dropX,
                  '--drop-end-x': fl.dropEndX,
                  '--drop-y': fl.dropY,
                } as React.CSSProperties
              }
              className="lycoris-jar-drop absolute object-contain drop-shadow-[0_0_8px_rgba(244,63,94,0.85)]"
            />
          ))}
        </div>
      )}

      {/* Efeito de flash e estilhaços na quebra */}
      {animationPhase === 'breaking' && (
        <div key={`break-${animKey}`} className="pointer-events-none absolute inset-0 z-40 overflow-visible">
          <div className="lycoris-jar-flash absolute inset-4 rounded-full bg-radial from-amber-200/90 via-rose-500/60 to-transparent blur-md" />
          {BURST_ITEMS.map((item, i) =>
            item.kind === 'flower' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={iconSrc}
                alt=""
                style={
                  {
                    width: item.size,
                    height: item.size,
                    left: '50%',
                    top: '52%',
                    marginLeft: -item.size / 2,
                    marginTop: -item.size / 2,
                    animationDelay: item.delay,
                    '--burst-x': item.x,
                    '--burst-y': item.y,
                    '--burst-rot': item.rot,
                  } as React.CSSProperties
                }
                className="lycoris-jar-burst absolute object-contain drop-shadow-[0_0_10px_rgba(218,175,55,0.9)]"
              />
            ) : (
              <span
                key={i}
                style={
                  {
                    width: item.size,
                    height: item.size * 1.15,
                    left: '50%',
                    top: '52%',
                    marginLeft: -item.size / 2,
                    marginTop: -item.size / 2,
                    animationDelay: item.delay,
                    clipPath: 'polygon(50% 0%, 100% 38%, 68% 100%, 12% 72%)',
                    '--burst-x': item.x,
                    '--burst-y': item.y,
                    '--burst-rot': item.rot,
                  } as React.CSSProperties
                }
                className="lycoris-jar-burst absolute bg-gradient-to-br from-white/75 via-rose-200/45 to-sky-200/25 border border-white/60 backdrop-blur-sm"
              />
            )
          )}
        </div>
      )}

      {/* Tampa gótica dourada + Gargalo */}
      <div className="relative w-[78%] h-[92%] flex flex-col items-center">
        {/* Aro/tampa metálica */}
        <div className="relative z-20 w-[44%] h-[7%] rounded-t-md bg-gradient-to-r from-amber-900 via-gothic-gold to-amber-900 border border-amber-200/50 shadow-md" />
        {/* Gargalo de vidro */}
        <div className="relative z-10 w-[38%] h-[11%] -mt-0.5 border-x-2 border-white/35 bg-gradient-to-r from-white/15 via-transparent to-white/10 backdrop-blur-[2px]" />
        {/* Colarinho dourado */}
        <div className="relative z-20 w-[48%] h-[3.5%] -mt-0.5 rounded-full bg-gradient-to-r from-rose-950 via-gothic-gold/90 to-rose-950 border border-gothic-gold/60 shadow" />

        {/* Corpo transparente do jarro */}
        <div
          ref={jarBodyRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={handleJarClick}
          title={isInteractive ? 'Incline o celular ou clique para balançar o líquido' : undefined}
          className={`relative w-full flex-1 -mt-0.5 rounded-t-[40%] rounded-b-[28%] border-2 overflow-hidden bg-gradient-to-br from-white/10 via-zinc-950/35 to-rose-950/20 backdrop-blur-[2px] shadow-[inset_0_0_26px_rgba(255,255,255,0.12),0_12px_36px_-10px_rgba(225,29,72,0.55)] transition-all duration-500 ${
            isInteractive ? 'cursor-pointer' : ''
          } ${
            animationPhase === 'breaking'
              ? 'border-amber-300/90 opacity-80'
              : isNearFull
              ? 'border-rose-300/80'
              : 'border-white/35'
          }`}
        >
          {/* Líquido carmesim com 2 camadas de onda SVG (física giroscópio/acelerômetro) */}
          {liquidHeightPct > 0 && (
            <svg
              viewBox="0 0 160 200"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <defs>
                <linearGradient id={backGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FB7185" stopOpacity="0.38" />
                  <stop offset="55%" stopColor="#E11D48" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#4C0519" stopOpacity="0.82" />
                </linearGradient>
                <linearGradient id={frontGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FDA4AF" stopOpacity="0.52" />
                  <stop offset="28%" stopColor="#E11D48" stopOpacity="0.72" />
                  <stop offset="100%" stopColor="#881337" stopOpacity="0.95" />
                </linearGradient>
              </defs>
              <path ref={backWaveRef} d={initialBackPath} fill={`url(#${backGradId})`} />
              <path ref={frontWaveRef} d={initialFrontPath} fill={`url(#${frontGradId})`} />
              <path
                ref={crestRef}
                d={initialCrestPath}
                fill="none"
                stroke="rgba(255,228,230,0.68)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          )}

          {/* Flores Lycoris flutuando dentro do jarro (wrappers recebem física sem colidir com CSS float) */}
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {FLOAT_FLOWERS.slice(0, visibleFlowersCount).map((fl, idx) => (
              <div
                key={idx}
                ref={(el) => {
                  flowerWrapRefs.current[idx] = el;
                }}
                style={{
                  left: fl.left,
                  bottom: `${Math.max(4, Math.min(liquidHeightPct - 8, fl.bottomBase))}%`,
                  marginLeft: -(size === 'sm' ? Math.max(12, fl.size - 8) : fl.size) / 2,
                  willChange: isInteractive ? 'transform' : undefined,
                }}
                className="absolute"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={iconSrc}
                  alt=""
                  style={
                    {
                      width: size === 'sm' ? Math.max(12, fl.size - 8) : fl.size,
                      height: size === 'sm' ? Math.max(12, fl.size - 8) : fl.size,
                      animationDelay: fl.delay,
                      '--float-dur': fl.dur,
                    } as React.CSSProperties
                  }
                  className="lycoris-jar-float object-contain opacity-95 drop-shadow-[0_0_6px_rgba(244,63,94,0.8)]"
                />
              </div>
            ))}
          </div>

          {/* Reflexos verticais do vidro */}
          <div className="pointer-events-none absolute inset-y-3 left-[10%] w-[10%] rounded-full bg-gradient-to-b from-white/35 via-white/10 to-transparent blur-[1px]" />
          <div className="pointer-events-none absolute inset-y-6 right-[12%] w-[4%] rounded-full bg-gradient-to-b from-white/20 via-transparent to-white/10" />

          {/* Rachaduras luminosas perto de quebrar */}
          {showCracks && (
            <svg
              viewBox="0 0 120 150"
              className="pointer-events-none absolute inset-0 w-full h-full z-20"
              fill="none"
            >
              <path
                d="M62 18 L54 44 L66 64 L52 88 L64 114 L56 138"
                stroke={animationPhase === 'breaking' ? '#FDE68A' : 'rgba(255,228,230,0.85)'}
                strokeWidth={animationPhase === 'breaking' ? 2.6 : 1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M66 64 L88 74 L98 92"
                stroke={animationPhase === 'breaking' ? '#FDE68A' : 'rgba(254,205,211,0.75)'}
                strokeWidth={animationPhase === 'breaking' ? 2.2 : 1.2}
                strokeLinecap="round"
              />
              <path
                d="M54 44 L32 58 L24 76"
                stroke={animationPhase === 'breaking' ? '#FDE68A' : 'rgba(254,205,211,0.68)'}
                strokeWidth={animationPhase === 'breaking' ? 2 : 1.1}
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        {/* Base gótica */}
        <div className="relative z-10 w-[64%] h-[4.5%] -mt-0.5 rounded-b-xl bg-gradient-to-r from-amber-950 via-gothic-gold/80 to-amber-950 border border-gothic-gold/45 shadow-md" />
      </div>
    </div>
  );
}

export function LycorisJarMiniIcon({ fillPercent }: { fillPercent: number }) {
  const pct = Math.max(0, Math.min(100, fillPercent));
  const liquidY = 26 - (pct / 100) * 16;
  return (
    <svg viewBox="0 0 28 32" className="w-6 h-7 shrink-0" fill="none">
      <defs>
        <clipPath id="jar-mini-clip">
          <path d="M9 9h10c3 1.5 5 5.2 5 10.5 0 5.5-2.6 8.5-7 8.5h-6c-4.4 0-7-3-7-8.5C4 14.2 6 10.5 9 9Z" />
        </clipPath>
      </defs>
      <rect x="10" y="2" width="8" height="3" rx="1" fill="#DAAF37" />
      <rect x="11" y="5" width="6" height="4" stroke="rgba(255,255,255,0.6)" strokeWidth="1.2" />
      <g clipPath="url(#jar-mini-clip)">
        <rect x="3" y="9" width="22" height="20" fill="rgba(24,24,32,0.55)" />
        {pct > 0 && (
          <rect
            x="3"
            y={liquidY}
            width="22"
            height={30 - liquidY}
            fill={pct >= 85 ? '#F43F5E' : '#BE123C'}
          />
        )}
      </g>
      <path
        d="M9 9h10c3 1.5 5 5.2 5 10.5 0 5.5-2.6 8.5-7 8.5h-6c-4.4 0-7-3-7-8.5C4 14.2 6 10.5 9 9Z"
        stroke={pct >= 85 ? '#FDE68A' : 'rgba(255,255,255,0.7)'}
        strokeWidth="1.4"
      />
      <path d="M8.5 14c-.8 2-.9 4.5-.5 7" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function LycorisJarModal({
  open,
  jar,
  currencyName,
  currencyIconUrl,
  animationPhase,
  breakCelebration,
  onTriggerFillPreview,
  onClose,
}: {
  open: boolean;
  jar: PublicPointsJarSummary;
  currencyName: string;
  currencyIconUrl?: string | null;
  animationPhase: JarAnimationPhase;
  breakCelebration?: JarBreakCelebration | null;
  onTriggerFillPreview: () => void;
  onClose: () => void;
}) {
  const [animKey, setAnimKey] = useState(0);
  const iosMotionNeeded = useIosMotionPermissionNeeded();

  useEffect(() => {
    if (animationPhase !== 'idle') {
      setAnimKey((k) => k + 1);
    }
  }, [animationPhase]);

  if (!open || typeof document === 'undefined') return null;

  const pct = Math.max(0, Math.min(100, jar.fill_percent));
  const isReadyManual = !jar.auto_break_enabled && jar.current_points >= jar.break_target_points;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md overscroll-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-gradient-to-b from-[#170911] via-[#0c0a12] to-[#08070b] border border-lycoris-500/45 shadow-[0_0_65px_-12px_rgba(225,29,72,0.55)] overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-lycoris-950/90 border border-lycoris-500/50 flex items-center justify-center shrink-0 mt-0.5">
              <FlaskConical className="w-4 h-4 text-lycoris-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base sm:text-xl font-black text-white leading-snug break-words">
                {jar.jar_name}
              </h3>
              <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                Reciclagem de carteiras sem vínculo ({jar.inactivity_days}+ dias inativas)
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar Jarro"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-5">
          {breakCelebration && (
            <div className="rounded-2xl bg-gradient-to-r from-amber-950/80 via-rose-950/80 to-amber-950/80 border border-gothic-gold/65 p-4 text-center space-y-1">
              <p className="text-[11px] font-black uppercase tracking-widest text-gothic-gold inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                {breakCelebration.jar_name || jar.jar_name} quebrou!
              </p>
              <p className="text-sm font-bold text-white">
                {Number(breakCelebration.distributed_total || 0).toLocaleString('pt-BR')}{' '}
                {currencyName} distribuídos igualmente entre{' '}
                {Number(breakCelebration.recipients_count || 0)} carteiras vinculadas!
              </p>
              <p className="text-xs font-mono font-bold text-emerald-300">
                +{Number(breakCelebration.points_per_recipient || 0).toLocaleString('pt-BR')}{' '}
                {currencyName} para cada carteira vinculada
              </p>
            </div>
          )}

          {/* Destaque central: Jarro transparente animado + Barra de progresso */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            <div className="sm:col-span-5 flex flex-col items-center gap-2">
              <LycorisJarGraphic
                fillPercent={pct}
                animationPhase={animationPhase}
                currencyIconUrl={currencyIconUrl}
                size="lg"
                animKey={animKey}
              />
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={onTriggerFillPreview}
                  className="px-3 py-1.5 rounded-full bg-zinc-900/90 hover:bg-lycoris-950/80 border border-lycoris-500/40 text-[11px] font-bold text-lycoris-200 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Sparkles className="w-3 h-3 text-gothic-gold" />
                  <span>Ver flores entrando</span>
                </button>
                {iosMotionNeeded && (
                  <button
                    type="button"
                    onClick={() => {
                      void requestJarMotionPermission();
                    }}
                    className="px-2.5 py-1.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 transition-colors"
                  >
                    <Compass className="w-3 h-3 text-lycoris-300" />
                    <span>Ativar sensor</span>
                  </button>
                )}
              </div>
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div className="rounded-2xl bg-black/55 border border-zinc-800 p-4 space-y-2.5">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                      Acumulado no Jarro
                    </p>
                    <p className="text-2xl sm:text-3xl font-mono font-black text-white">
                      {jar.current_points.toLocaleString('pt-BR')}
                      <span className="text-xs font-sans font-semibold text-zinc-400 ml-1.5">
                        / {jar.break_target_points.toLocaleString('pt-BR')} {currencyName}
                      </span>
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-mono font-black border shrink-0 ${
                      pct >= 85
                        ? 'bg-rose-950/90 border-rose-400/70 text-rose-200 animate-pulse'
                        : 'bg-zinc-900 border-zinc-700 text-gothic-gold'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>

                <div className="h-3 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full transition-all duration-700 ${
                      pct >= 85
                        ? 'bg-gradient-to-r from-lycoris-600 via-rose-500 to-gothic-gold'
                        : 'bg-gradient-to-r from-rose-800 via-lycoris-500 to-rose-400'
                    }`}
                  />
                </div>

                <p className="text-[11px] text-zinc-400">
                  {isReadyManual
                    ? 'Meta atingida! Aguardando o streamer quebrar o jarro ao vivo.'
                    : jar.auto_break_enabled
                    ? 'Ao atingir 100%, o jarro quebra automaticamente e divide tudo igualmente.'
                    : 'Quando cheio, o streamer decide o momento exato de quebrar em live.'}
                </p>
              </div>

              {/* Estimativa por carteira vinculada */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/90 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Se quebrar agora
                  </p>
                  <p className="text-lg font-mono font-black text-emerald-200 mt-0.5">
                    ~{jar.estimated_per_user.toLocaleString('pt-BR')}
                  </p>
                  <p className="text-[10px] text-zinc-400">{currencyName} por pessoa</p>
                </div>
                <div className="rounded-xl bg-black/50 border border-zinc-800 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <Users className="w-3 h-3 text-gothic-gold" />
                    Elegíveis
                  </p>
                  <p className="text-lg font-mono font-black text-white mt-0.5">
                    {jar.linked_wallets_count}
                  </p>
                  <p className="text-[10px] text-zinc-400">carteiras vinculadas</p>
                </div>
              </div>

              <div className="rounded-xl bg-amber-950/25 border border-gothic-gold/35 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-amber-100/90">
                <Link2 className="w-3.5 h-3.5 text-gothic-gold shrink-0 mt-0.5" />
                <span>
                  Apenas <strong>carteiras vinculadas</strong> a uma conta participam da divisão.
                  Carteiras sem vínculo e sem movimentação por{' '}
                  <strong>{jar.inactivity_days} dias</strong> são recicladas aqui para fortalecer a
                  comunidade.
                </span>
              </div>
            </div>
          </div>

          {/* Entradas anônimas recentes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-2xl bg-black/45 border border-zinc-800/90 p-3.5 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                Últimas contribuições
              </p>
              {jar.recent_entries.length === 0 ? (
                <p className="text-[11px] text-zinc-500 py-3 text-center">
                  Nenhuma entrada registrada ainda neste ciclo.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {jar.recent_entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl bg-zinc-900/65 border border-zinc-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-zinc-300 truncate">
                        {entry.source === 'manual_deposit'
                          ? 'Bônus especial da live'
                          : entry.source === 'grimoire_encounter'
                          ? 'Oferenda perdida no Grimório'
                          : 'Carteira não resgatada reciclada'}
                      </span>
                      <span className="font-mono font-bold text-rose-300 shrink-0">
                        +{entry.points_added.toLocaleString('pt-BR')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-black/45 border border-zinc-800/90 p-3.5 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                Quebras anteriores ({jar.total_breaks})
              </p>
              {jar.recent_breaks.length === 0 ? (
                <p className="text-[11px] text-zinc-500 py-3 text-center">
                  O jarro ainda não quebrou nenhuma vez.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {jar.recent_breaks.map((br) => (
                    <div
                      key={br.id}
                      className="rounded-xl bg-zinc-900/65 border border-zinc-800/80 px-2.5 py-1.5 space-y-0.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-gothic-gold">
                          +{br.points_per_recipient.toLocaleString('pt-BR')} / pessoa
                        </span>
                        <span className="text-[10px] text-zinc-500 inline-flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {new Date(br.created_at).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-400">
                        {br.distributed_total.toLocaleString('pt-BR')} distribuídos para{' '}
                        {br.recipients_count} carteira(s)
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
