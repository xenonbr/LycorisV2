"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, Trophy, Target } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PixGoal } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';

export default function GoalOverlayClient({ goalId }: { goalId: string }) {
  const [goal, setGoal] = useState<PixGoal | null>(null);
  const [notFound, setNotFound] = useState(false);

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
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [goalId, fetchGoal]);

  if (notFound || !goal) {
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

  return (
    <div className="w-full h-full flex items-center justify-center p-3 bg-transparent">
      <div
        style={{
          backgroundColor: cardBgRgba(theme),
          borderColor: isCompleted
            ? `rgba(${secondaryRgb}, 0.85)`
            : `rgba(${primaryRgb}, 0.65)`,
          boxShadow: isCompleted
            ? `0 0 38px -4px rgba(${secondaryRgb}, 0.65), inset 0 1px 1px rgba(255,255,255,0.16)`
            : `0 0 30px -6px rgba(${primaryRgb}, 0.48), inset 0 1px 1px rgba(255,255,255,0.12)`,
        }}
        className="relative w-full max-w-[580px] overflow-hidden rounded-2xl border backdrop-blur-xl px-5 py-4 space-y-3 transition-all duration-500"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {isCompleted ? (
              <Trophy
                className="w-5 h-5 shrink-0 animate-bounce"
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

        {/* Barra de progresso horizontal fluida */}
        <div
          style={{
            borderColor: `rgba(${primaryRgb}, 0.35)`,
          }}
          className="relative h-7 rounded-full bg-black/55 border overflow-hidden"
        >
          <div
            style={{
              width: `${barPct}%`,
              background: isCompleted
                ? `linear-gradient(90deg, ${theme.primary_color}, ${theme.secondary_color})`
                : `linear-gradient(90deg, ${theme.primary_color}, rgba(${secondaryRgb}, 0.9))`,
              boxShadow: `0 0 20px rgba(${primaryRgb}, 0.65)`,
            }}
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out"
          />

          <div className="relative z-10 h-full px-3 flex items-center justify-between text-xs font-bold">
            <span style={{ color: theme.text_primary }} className="drop-shadow">
              {isCompleted ? (
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" /> META BATIDA!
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
  );
}
