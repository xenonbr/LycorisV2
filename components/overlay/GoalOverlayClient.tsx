"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Trophy, Target, CheckCircle2, Flame } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PixGoal } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';
import { usePeriodicVisibility } from './usePeriodicVisibility';

function playDefaultGoalFanfare() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    // Fanfarra triunfante leve (C5 -> E5 -> G5 -> C6)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.1;
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  } catch {
    // ignora restrição de autoplay
  }
}

interface LatestGoalPix {
  id: string;
  sender_nick: string;
  amount_brl: number;
  created_at: string;
}

function formatCompactBrl(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? `R$${rounded}`
    : `R$${rounded.toFixed(2).replace('.', ',')}`;
}

export default function GoalOverlayClient({ goalId }: { goalId: string }) {
  const [goal, setGoal] = useState<PixGoal | null>(null);
  const [latestPix, setLatestPix] = useState<LatestGoalPix | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [incomingPop, setIncomingPop] = useState<{
    key: number;
    amount: number;
    donor?: string;
  } | null>(null);

  const initializedRef = useRef(false);
  const wasCompletedRef = useRef(false);
  const prevTotalRef = useRef<number | null>(null);
  const seenPixIdRef = useRef<string | null>(null);
  const seenSimIdRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const celebTimerRef = useRef<number | null>(null);
  const popTimerRef = useRef<number | null>(null);

  const fetchGoal = useCallback(async () => {
    try {
      const res = await fetch(`/api/overlays/goals?id=${encodeURIComponent(goalId)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.latestPix) {
        setLatestPix(data.latestPix);
      }
      if (data?.goal) {
        setGoal(data.goal);
        setNotFound(false);
      }
    } catch {
      // mantém estado atual
    }
  }, [goalId]);

  useEffect(() => {
    fetchGoal();
    const interval = window.setInterval(fetchGoal, 3000);
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`goal-overlay-${goalId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pix_goals', filter: `id=eq.${goalId}` },
          (payload) => {
            if (payload.new && (payload.new as PixGoal).id) {
              setGoal(payload.new as PixGoal);
            } else {
              fetchGoal();
            }
          }
        )
        .subscribe();
    }
    return () => {
      window.clearInterval(interval);
      if (celebTimerRef.current) window.clearTimeout(celebTimerRef.current);
      if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
      if (audioRef.current) audioRef.current.pause();
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [goalId, fetchGoal]);

  // Detecta entrada de novo valor na meta (PIX real, simulado ou ajuste +R$) e dispara animação "+R$ X (Nick)" entrando na barra
  useEffect(() => {
    if (!goal) return;
    const totalCurrent = Math.max(
      0,
      Number(goal.current_amount || 0) + Number(goal.manual_offset || 0)
    );

    if (prevTotalRef.current === null) {
      prevTotalRef.current = totalCurrent;
      if (latestPix?.id) seenPixIdRef.current = latestPix.id;
      if (goal.theme_config?.last_sim_id) seenSimIdRef.current = goal.theme_config.last_sim_id;
      return;
    }

    const delta = Math.round((totalCurrent - prevTotalRef.current) * 100) / 100;
    const hasNewPix = Boolean(latestPix?.id && latestPix.id !== seenPixIdRef.current);
    const hasNewSim = Boolean(
      goal.theme_config?.last_sim_id && goal.theme_config.last_sim_id !== seenSimIdRef.current
    );

    if (delta > 0.009) {
      const showDonor = goal.theme_config?.show_donor_name !== false;
      let donorNick: string | undefined;
      if (showDonor) {
        if (hasNewSim && goal.theme_config?.last_sim_donor) {
          donorNick = goal.theme_config.last_sim_donor.trim();
        } else if (hasNewPix && latestPix?.sender_nick) {
          donorNick = latestPix.sender_nick.trim();
        }
      }

      setIncomingPop({
        key: Date.now(),
        amount: delta,
        donor: donorNick,
      });

      if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
      popTimerRef.current = window.setTimeout(() => setIncomingPop(null), 3400);
    }

    prevTotalRef.current = totalCurrent;
    if (latestPix?.id) seenPixIdRef.current = latestPix.id;
    if (goal.theme_config?.last_sim_id) seenSimIdRef.current = goal.theme_config.last_sim_id;
  }, [goal, latestPix]);

  // Detecta o momento exato em que a meta bate 100% para tocar áudio + disparar celebração
  useEffect(() => {
    if (!goal) return;
    const totalCurrent = Math.max(
      0,
      Number(goal.current_amount || 0) + Number(goal.manual_offset || 0)
    );
    const target = Math.max(1, Number(goal.target_amount || 100));
    const isNowCompleted = totalCurrent >= target;

    if (!initializedRef.current) {
      initializedRef.current = true;
      wasCompletedRef.current = isNowCompleted;
      return;
    }

    if (isNowCompleted && !wasCompletedRef.current) {
      wasCompletedRef.current = true;
      setCelebrating(true);

      const soundUrl = goal.theme_config?.completion_sound_url?.trim();
      if (soundUrl) {
        try {
          if (audioRef.current) audioRef.current.pause();
          const audio = new Audio(soundUrl);
          audio.volume = 0.85;
          audioRef.current = audio;
          audio.play().catch(() => playDefaultGoalFanfare());
        } catch {
          playDefaultGoalFanfare();
        }
      } else {
        playDefaultGoalFanfare();
      }

      if (celebTimerRef.current) window.clearTimeout(celebTimerRef.current);
      celebTimerRef.current = window.setTimeout(() => setCelebrating(false), 7000);
    } else if (!isNowCompleted && wasCompletedRef.current) {
      // Se o streamer zerou a meta, libera para celebrar novamente quando bater 100%
      wasCompletedRef.current = false;
      setCelebrating(false);
    }
  }, [goal]);

  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: `${4 + ((i * 53) % 92)}%`,
        delay: `${(i % 6) * 0.14}s`,
        duration: `${1.8 + (i % 4) * 0.35}s`,
        isSecondary: i % 2 === 0,
        size: 6 + (i % 3) * 3,
      })),
    []
  );

  // Bolhinhas efervescentes dentro da barra quando estiver quase batendo a meta (85%–99%)
  const fizzBubbles = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        id: i,
        left: `${3 + ((i * 37) % 94)}%`,
        size: 3 + (i % 4) * 2,
        delay: `${((i * 0.19) % 1.4).toFixed(2)}s`,
        duration: `${0.75 + (i % 5) * 0.18}s`,
        drift: i % 2 === 0 ? 4 : -4,
      })),
    []
  );

  const isPeriodicVisible = usePeriodicVisibility(
    goal?.theme_config,
    Boolean(incomingPop || celebrating)
  );

  if (notFound || !goal || goal.theme_config?.is_enabled === false) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(goal.theme_config);
  const primaryRgb = hexToRgbString(theme.primary_color);
  const secondaryRgb = hexToRgbString(theme.secondary_color);

  const totalCurrent = Math.max(
    0,
    Number(goal.current_amount || 0) + Number(goal.manual_offset || 0)
  );
  const target = Math.max(1, Number(goal.target_amount || 100));
  const rawPct = (totalCurrent / target) * 100;
  const barPct = Math.min(100, Math.max(0, rawPct));
  const isCompleted = rawPct >= 100;
  const isAlmostThere = !isCompleted && rawPct >= 85;

  return (
    <div className="w-full h-full flex items-center justify-center px-3 pb-3 pt-9 bg-transparent">
      <style>{`
        @keyframes lycoris-goal-shimmer {
          0% { transform: translateX(-120%) skewX(-18deg); }
          100% { transform: translateX(320%) skewX(-18deg); }
        }
        @keyframes lycoris-goal-burst {
          0% { transform: translateY(20px) scale(0.5) rotate(0deg); opacity: 0; }
          20% { opacity: 1; }
          100% { transform: translateY(-90px) scale(1.1) rotate(260deg); opacity: 0; }
        }
        @keyframes lycoris-goal-pop {
          0% { transform: scale(0.95); }
          45% { transform: scale(1.035); }
          100% { transform: scale(1); }
        }
        @keyframes lycoris-fizz-rise {
          0% { transform: translate3d(0, 10px, 0) scale(0.45); opacity: 0; }
          25% { opacity: 0.9; }
          80% { opacity: 0.85; }
          100% { transform: translate3d(var(--fizz-drift, 3px), -26px, 0) scale(1.25); opacity: 0; }
        }
        @keyframes lycoris-fizz-pulse {
          0%, 100% { filter: brightness(1); }
          50% { filter: brightness(1.22); }
        }
        @keyframes lycoris-goal-enter-bar {
          0% { transform: translate3d(-50%, 10px, 0) scale(0.75); opacity: 0; }
          14% { transform: translate3d(-50%, -4px, 0) scale(1.06); opacity: 1; }
          24% { transform: translate3d(-50%, 0px, 0) scale(1); opacity: 1; }
          80% { transform: translate3d(-50%, -2px, 0) scale(1); opacity: 1; }
          100% { transform: translate3d(-50%, -14px, 0) scale(0.88); opacity: 0; }
        }
        @keyframes lycoris-goal-bar-surge {
          0% { transform: translateX(-100%); opacity: 0.9; }
          100% { transform: translateX(220%); opacity: 0; }
        }
      `}</style>

      <div
        style={{
          backgroundColor: cardBgRgba(theme),
          borderColor: isCompleted
            ? `rgba(${secondaryRgb}, 0.9)`
            : `rgba(${primaryRgb}, 0.65)`,
          boxShadow: isCompleted
            ? `0 0 44px -4px rgba(${secondaryRgb}, 0.72), 0 0 24px -6px rgba(${primaryRgb}, 0.55), inset 0 1px 1px rgba(255,255,255,0.22)`
            : `0 0 30px -6px rgba(${primaryRgb}, 0.48), inset 0 1px 1px rgba(255,255,255,0.12)`,
          animation: celebrating ? 'lycoris-goal-pop 650ms cubic-bezier(0.16,1,0.3,1)' : undefined,
        }}
        className={`relative w-full max-w-[580px] overflow-visible rounded-2xl border backdrop-blur-xl px-5 py-4 space-y-3 transition-all duration-700 ease-out ${
          isPeriodicVisible
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
        }`}
      >
        {/* Balão flutuante "+R$ X (Nome)" posicionado bem no topo da borda do overlay para máxima visibilidade */}
        {incomingPop && (
          <div
            key={incomingPop.key}
            style={{
              left: `${Math.min(78, Math.max(22, barPct))}%`,
              backgroundColor: 'rgba(9, 9, 13, 0.94)',
              borderColor: theme.secondary_color,
              color: theme.secondary_color,
              boxShadow: `0 0 24px -2px rgba(${secondaryRgb}, 0.8), 0 6px 18px rgba(0,0,0,0.75)`,
              animation: 'lycoris-goal-enter-bar 3.3s cubic-bezier(0.22, 1, 0.36, 1) forwards',
            }}
            className="pointer-events-none absolute -top-6 z-40 whitespace-nowrap px-3.5 py-1.5 rounded-full border-2 backdrop-blur-xl text-xs font-black tracking-wide inline-flex items-center gap-1.5"
          >
            <span>+{formatCompactBrl(incomingPop.amount)}</span>
            {incomingPop.donor && (
              <span style={{ color: theme.text_primary }} className="font-bold">
                ({incomingPop.donor})
              </span>
            )}
          </div>
        )}

        {/* Partículas celebratórias quando a meta é batida */}
        {isCompleted && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
            {particles.map((p) => (
              <span
                key={p.id}
                style={{
                  left: p.left,
                  bottom: '-6px',
                  width: p.size,
                  height: p.size,
                  backgroundColor: p.isSecondary ? theme.secondary_color : theme.primary_color,
                  animation: `lycoris-goal-burst ${p.duration} ease-out ${p.delay} infinite`,
                }}
                className="absolute rounded-full opacity-90 shadow-sm"
              />
            ))}
          </div>
        )}

        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {isCompleted ? (
              <Trophy
                className="w-5 h-5 shrink-0 animate-bounce"
                style={{ color: theme.secondary_color }}
              />
            ) : isAlmostThere ? (
              <Flame
                className="w-5 h-5 shrink-0 animate-pulse"
                style={{ color: theme.secondary_color }}
              />
            ) : (
              <Target
                className="w-4 h-4 shrink-0"
                style={{ color: theme.primary_color }}
              />
            )}
            <h1
              style={{ color: theme.text_primary }}
              className="font-serif text-base font-bold truncate"
            >
              {goal.title}
            </h1>
            {isCompleted && (
              <span
                style={{
                  backgroundColor: `rgba(${secondaryRgb}, 0.22)`,
                  borderColor: `rgba(${secondaryRgb}, 0.7)`,
                  color: theme.secondary_color,
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider shrink-0"
              >
                <CheckCircle2 className="w-3 h-3" />
                Concluída
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-1.5 shrink-0 font-mono">
            <span
              style={{ color: theme.secondary_color }}
              className="text-sm font-black"
            >
              R$ {totalCurrent.toFixed(2).replace('.', ',')}
            </span>
            <span style={{ color: theme.text_secondary }} className="text-xs">
              / R$ {target.toFixed(2).replace('.', ',')}
            </span>
          </div>
        </div>

        {/* Barra de progresso horizontal fluida com animação de valor entrando + shimmer */}
        <div className="relative z-10">

          <div
            style={{
              borderColor: isCompleted
                ? `rgba(${secondaryRgb}, 0.7)`
                : incomingPop
                ? `rgba(${secondaryRgb}, 0.8)`
                : `rgba(${primaryRgb}, 0.35)`,
          }}
          className="relative z-10 h-7 rounded-full bg-black/55 border overflow-hidden"
        >
          <div
            style={{
              width: `${barPct}%`,
              background: isCompleted
                ? `linear-gradient(90deg, ${theme.primary_color}, ${theme.secondary_color})`
                : `linear-gradient(90deg, ${theme.primary_color}, rgba(${secondaryRgb}, 0.92))`,
              boxShadow: isAlmostThere
                ? `0 0 26px rgba(${secondaryRgb}, 0.78), 0 0 14px rgba(${primaryRgb}, 0.85)`
                : `0 0 20px rgba(${primaryRgb}, 0.65)`,
              animation: isAlmostThere ? 'lycoris-fizz-pulse 1.1s ease-in-out infinite' : undefined,
            }}
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out overflow-hidden"
          >
            {/* Efeito efervescente / borbulhante quando falta pouco (85%–99%) */}
            {isAlmostThere && (
              <>
                {fizzBubbles.map((b) => (
                  <span
                    key={b.id}
                    style={{
                      left: b.left,
                      bottom: '-2px',
                      width: b.size,
                      height: b.size,
                      background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.95), rgba(255,255,255,0.25))',
                      ['--fizz-drift' as string]: `${b.drift}px`,
                      animation: `lycoris-fizz-rise ${b.duration} ease-in ${b.delay} infinite`,
                    }}
                    className="pointer-events-none absolute rounded-full"
                  />
                ))}
                {/* Ponta luminosa pulsante na borda de avanço */}
                <span
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0) 70%)',
                  }}
                  className="pointer-events-none absolute right-0 inset-y-0 w-6 animate-pulse"
                />
              </>
            )}

            {/* Feixe de energia varrendo a barra quando um novo PIX entra */}
            {incomingPop && (
              <div
                key={`surge-${incomingPop.key}`}
                style={{
                  animation: 'lycoris-goal-bar-surge 950ms ease-out forwards',
                  background:
                    'linear-gradient(90deg, transparent, rgba(255,255,255,0.7), transparent)',
                }}
                className="pointer-events-none absolute inset-y-0 w-1/2"
              />
            )}

            {isCompleted && (
              <div
                style={{
                  animation: 'lycoris-goal-shimmer 2.1s ease-in-out infinite',
                  background:
                    'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)',
                }}
                className="absolute inset-y-0 w-1/3"
              />
            )}
          </div>

          <div className="relative z-10 h-full px-3 flex items-center justify-between text-xs font-bold">
            <span style={{ color: theme.text_primary }} className="drop-shadow">
              {isCompleted ? (
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '4s' }} />
                  META BATIDA!
                </span>
              ) : (
                `${Math.round(rawPct)}% concluído`
              )}
            </span>
            <span
              style={{ color: theme.text_primary }}
              className="font-mono drop-shadow"
            >
              {Math.min(999, Math.round(rawPct))}%
            </span>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
