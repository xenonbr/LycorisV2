"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Flame, Trophy } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { StreakRankEntry, StreakRankWidget } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';
import { usePeriodicVisibility } from './usePeriodicVisibility';
import { LycorisFlameIcon, LycorisMedalIcon, LycorisTrophyIcon } from '@/components/GrimoireIcons';

export default function StreakRankOverlayClient({ widgetId }: { widgetId: string }) {
  const [widget, setWidget] = useState<StreakRankWidget | null>(null);
  const [ranking, setRanking] = useState<StreakRankEntry[]>([]);
  const [totalActiveCount, setTotalActiveCount] = useState(0);
  const [notFound, setNotFound] = useState(false);

  const fetchWidget = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/overlays/streak-rank?id=${encodeURIComponent(widgetId)}`,
        { cache: 'no-store' }
      );
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.widget) {
        setWidget(data.widget);
        setNotFound(false);
      }
      if (Array.isArray(data?.ranking)) {
        setRanking(data.ranking);
      }
      if (typeof data?.totalActiveCount === 'number') {
        setTotalActiveCount(data.totalActiveCount);
      }
    } catch {
      // mantém estado atual
    }
  }, [widgetId]);

  useEffect(() => {
    fetchWidget();
    const interval = window.setInterval(fetchWidget, 5000);
    return () => window.clearInterval(interval);
  }, [fetchWidget]);

  // Supabase Realtime: atualiza ao vivo quando o tema muda ou alguém faz check-in (atualiza supporter_points)
  const ownerId = widget?.owner_id || '';
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`streak-rank-overlay-${widgetId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'streak_rank_widgets',
          filter: `id=eq.${widgetId}`,
        },
        (payload) => {
          const updated = payload.new as StreakRankWidget | undefined;
          if (updated) setWidget(updated);
          fetchWidget();
        }
      );

    if (ownerId) {
      channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'supporter_points',
            filter: `owner_id=eq.${ownerId}`,
          },
          () => fetchWidget()
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'points_config',
            filter: `owner_id=eq.${ownerId}`,
          },
          () => fetchWidget()
        );
    }

    channel.subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [widgetId, ownerId, fetchWidget]);

  const isPeriodicVisible = usePeriodicVisibility(widget?.theme_config, false);

  if (notFound || !widget) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const isEnabled = widget.is_enabled !== false && widget.theme_config?.is_enabled !== false;
  if (!isEnabled) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(widget.theme_config);
  const primaryRgb = hexToRgbString(theme.primary_color);
  const secondaryRgb = hexToRgbString(theme.secondary_color);

  return (
    <div
      className={`w-full h-full flex items-center justify-center p-4 bg-transparent overflow-hidden transition-all duration-700 ease-out ${
        isPeriodicVisible
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
      }`}
    >
      <div
        style={{
          backgroundColor: cardBgRgba(theme),
          borderColor: `rgba(${primaryRgb}, 0.65)`,
          boxShadow: `0 0 38px -10px rgba(${primaryRgb}, 0.65)`,
        }}
        className="w-full max-w-[460px] rounded-2xl border-2 backdrop-blur-xl px-5 py-4 space-y-3 transition-all duration-300"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <LycorisFlameIcon className="w-6 h-6 shrink-0" />
            <h1
              className="font-serif text-base font-black tracking-wide truncate"
              style={{ color: theme.text_primary }}
            >
              {widget.title}
            </h1>
          </div>
          <span
            style={{
              backgroundColor: `rgba(${secondaryRgb}, 0.14)`,
              borderColor: `rgba(${secondaryRgb}, 0.4)`,
              color: theme.secondary_color,
            }}
            className="px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shrink-0"
          >
            <LycorisFlameIcon className="w-3.5 h-3.5" />
            <span>
              {totalActiveCount} {totalActiveCount === 1 ? 'ativa' : 'ativas'}
            </span>
          </span>
        </div>

        {ranking.length === 0 ? (
          <div
            className="rounded-xl border border-dashed px-4 py-6 text-center space-y-1"
            style={{ borderColor: `rgba(${primaryRgb}, 0.3)` }}
          >
            <LycorisFlameIcon className="w-8 h-8 mx-auto opacity-80" />
            <p className="text-xs font-semibold" style={{ color: theme.text_secondary }}>
              Nenhuma ofensiva ativa ainda...
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {ranking.map((item, idx) => {
              const pos = idx + 1;
              const isTop1 = pos === 1;
              const isTop2 = pos === 2;
              const isTop3 = pos === 3;

              return (
                <div
                  key={item.supporter_id}
                  style={{
                    backgroundColor: isTop1
                      ? `rgba(${secondaryRgb}, 0.14)`
                      : 'rgba(255, 255, 255, 0.035)',
                    borderColor: isTop1
                      ? `rgba(${secondaryRgb}, 0.5)`
                      : `rgba(${primaryRgb}, 0.22)`,
                  }}
                  className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 transition-all"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-7 flex items-center justify-center font-mono text-xs font-black shrink-0"
                      style={{
                        color: isTop1 ? theme.secondary_color : theme.text_secondary,
                      }}
                    >
                      {isTop1 || isTop2 || isTop3 ? (
                        <LycorisMedalIcon rank={pos as 1 | 2 | 3} className="w-6 h-6" />
                      ) : (
                        `#${pos}`
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-sm font-extrabold truncate"
                          style={{ color: theme.text_primary }}
                        >
                          {item.display_nick}
                        </span>
                        {item.claimed_today && (
                          <CheckCircle2
                            className="w-3.5 h-3.5 shrink-0 text-emerald-400"
                            aria-label="Check-in feito hoje"
                          />
                        )}
                      </div>
                      {item.best_streak > item.current_streak && (
                        <p
                          className="text-[10px] inline-flex items-center gap-1 opacity-80"
                          style={{ color: theme.text_secondary }}
                        >
                          <LycorisTrophyIcon className="w-3.5 h-3.5" />
                          Recorde: {item.best_streak}d
                        </p>
                      )}
                    </div>
                  </div>

                  <span
                    style={{
                      backgroundColor: `rgba(${primaryRgb}, 0.2)`,
                      borderColor: `rgba(${primaryRgb}, 0.55)`,
                      color: isTop1 ? theme.secondary_color : theme.text_primary,
                    }}
                    className="px-2.5 py-1 rounded-lg border font-mono text-xs font-black inline-flex items-center gap-1 shrink-0"
                  >
                    <LycorisFlameIcon className="w-4 h-4 shrink-0" />
                    <span>
                      {item.current_streak} {item.current_streak === 1 ? 'dia' : 'dias'}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
