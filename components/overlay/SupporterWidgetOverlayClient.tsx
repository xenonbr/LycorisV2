"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Heart, Sparkles, Zap } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { SupporterWidget } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';
import { usePeriodicVisibility } from './usePeriodicVisibility';
import { LycorisCrownIcon } from '@/components/GrimoireIcons';

interface PixLite {
  id: string;
  sender_nick: string;
  message: string;
  amount_brl: number | null;
  created_at: string;
}

interface TopEntry {
  nick: string;
  total: number;
  count: number;
}

export default function SupporterWidgetOverlayClient({ widgetId }: { widgetId: string }) {
  const [widget, setWidget] = useState<SupporterWidget | null>(null);
  const [lastPix, setLastPix] = useState<PixLite | null>(null);
  const [topSupporters, setTopSupporters] = useState<TopEntry[]>([]);
  const [recentTicker, setRecentTicker] = useState<PixLite[]>([]);
  const [notFound, setNotFound] = useState(false);

  const fetchWidget = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/overlays/supporters?id=${encodeURIComponent(widgetId)}`,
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
        setLastPix(data.lastPix || null);
        setTopSupporters(Array.isArray(data.topSupporters) ? data.topSupporters : []);
        setRecentTicker(Array.isArray(data.recentTicker) ? data.recentTicker : []);
        setNotFound(false);
      }
    } catch {
      // mantém estado atual
    }
  }, [widgetId]);

  useEffect(() => {
    fetchWidget();
    const poll = window.setInterval(fetchWidget, 4000);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`supporter-widget-${widgetId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'supporter_widgets',
            filter: `id=eq.${widgetId}`,
          },
          () => fetchWidget()
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'pix_alert_events' },
          () => fetchWidget()
        )
        .subscribe();
    }

    return () => {
      window.clearInterval(poll);
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [widgetId, fetchWidget]);

  const isPeriodicVisible = usePeriodicVisibility(widget?.theme_config, false);

  if (notFound || !widget || widget.theme_config?.is_enabled === false) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(widget.theme_config);
  const primaryRgb = hexToRgbString(theme.primary_color);
  const secondaryRgb = hexToRgbString(theme.secondary_color);
  const periodicTransition = `transition-all duration-700 ease-out ${
    isPeriodicVisible
      ? 'opacity-100 translate-y-0 scale-100'
      : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
  }`;

  // Modo 1: Último Apoiador
  if (widget.mode === 'last_pix') {
    return (
      <div className={`w-full h-full flex items-center justify-center p-3 bg-transparent ${periodicTransition}`}>
        <div
          style={{
            backgroundColor: cardBgRgba(theme),
            borderColor: `rgba(${primaryRgb}, 0.65)`,
            boxShadow: `0 0 30px -6px rgba(${primaryRgb}, 0.5)`,
          }}
          className="w-full max-w-[460px] rounded-2xl border backdrop-blur-xl px-5 py-4 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              style={{ color: theme.primary_color }}
              className="text-[11px] font-bold uppercase tracking-widest inline-flex items-center gap-1.5"
            >
              <Heart className="w-3.5 h-3.5" />
              {widget.title}
            </span>
            {lastPix?.amount_brl != null && (
              <span
                style={{ color: theme.secondary_color }}
                className="font-mono text-sm font-black"
              >
                R$ {Number(lastPix.amount_brl).toFixed(2).replace('.', ',')}
              </span>
            )}
          </div>

          {lastPix ? (
            <>
              <p
                style={{ color: theme.text_primary }}
                className="font-serif text-xl font-bold truncate"
              >
                {lastPix.sender_nick}
              </p>
              {lastPix.message && (
                <p
                  style={{ color: theme.text_secondary }}
                  className="text-xs line-clamp-2 leading-relaxed"
                >
                  &ldquo;{lastPix.message}&rdquo;
                </p>
              )}
            </>
          ) : (
            <p style={{ color: theme.text_secondary }} className="text-xs">
              Aguardando primeiro apoio no período...
            </p>
          )}
        </div>
      </div>
    );
  }

  // Modo 2: Letreiro Horizontal (Ticker)
  if (widget.mode === 'ticker') {
    const items =
      recentTicker.length > 0
        ? recentTicker
        : [
            {
              id: 'empty',
              sender_nick: 'Aguardando apoios',
              message: '',
              amount_brl: null,
              created_at: '',
            },
          ];
    const durationSec = Math.max(8, Number(widget.ticker_speed || 30));

    return (
      <div className={`w-full h-full flex items-center p-2 bg-transparent ${periodicTransition}`}>
        <div
          style={{
            backgroundColor: cardBgRgba(theme),
            borderColor: `rgba(${primaryRgb}, 0.6)`,
            boxShadow: `0 0 26px -6px rgba(${primaryRgb}, 0.45)`,
          }}
          className="w-full rounded-2xl border backdrop-blur-xl overflow-hidden flex items-center h-14"
        >
          <div
            style={{
              backgroundColor: theme.primary_color,
              color: theme.text_primary,
            }}
            className="h-full px-4 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider shrink-0 z-10 shadow-lg"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{widget.title}</span>
          </div>

          <div className="flex-1 overflow-hidden">
            <div
              style={{ ['--marquee-duration' as string]: `${durationSec}s` }}
              className="supporters-marquee-track flex items-center gap-8 px-6"
            >
              {[...items, ...items].map((item, idx) => (
                <span
                  key={`${item.id}-${idx}`}
                  className="inline-flex items-center gap-2 text-sm whitespace-nowrap"
                >
                  <Sparkles
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: theme.secondary_color }}
                  />
                  <strong style={{ color: theme.text_primary }}>{item.sender_nick}</strong>
                  {item.amount_brl != null && (
                    <span
                      style={{ color: theme.secondary_color }}
                      className="font-mono font-bold"
                    >
                      R$ {Number(item.amount_brl).toFixed(2).replace('.', ',')}
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Modo 3: Top Apoiadores (Ranking / Pódio)
  return (
    <div className={`w-full h-full flex items-center justify-center p-3 bg-transparent ${periodicTransition}`}>
      <div
        style={{
          backgroundColor: cardBgRgba(theme),
          borderColor: `rgba(${primaryRgb}, 0.65)`,
          boxShadow: `0 0 34px -6px rgba(${primaryRgb}, 0.5)`,
        }}
        className="w-full max-w-[440px] rounded-2xl border backdrop-blur-xl p-5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <LycorisCrownIcon className="w-6 h-6 shrink-0" />
          <h1
            style={{ color: theme.text_primary }}
            className="font-serif text-base font-bold truncate"
          >
            {widget.title}
          </h1>
        </div>

        {topSupporters.length === 0 ? (
          <p style={{ color: theme.text_secondary }} className="text-xs py-2">
            Nenhum apoio registrado neste período ainda.
          </p>
        ) : (
          <div className="space-y-2">
            {topSupporters.map((s, idx) => {
              const isFirst = idx === 0;
              return (
                <div
                  key={`${s.nick}-${idx}`}
                  style={{
                    borderColor: isFirst
                      ? `rgba(${secondaryRgb}, 0.7)`
                      : `rgba(${primaryRgb}, 0.25)`,
                    backgroundColor: isFirst
                      ? `rgba(${secondaryRgb}, 0.14)`
                      : 'rgba(0, 0, 0, 0.35)',
                  }}
                  className="rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      style={{
                        color: isFirst ? theme.secondary_color : theme.primary_color,
                      }}
                      className="font-mono text-xs font-black w-5 shrink-0"
                    >
                      #{idx + 1}
                    </span>
                    <span
                      style={{ color: theme.text_primary }}
                      className="text-sm font-semibold truncate"
                    >
                      {s.nick}
                    </span>
                  </div>
                  <span
                    style={{ color: theme.secondary_color }}
                    className="font-mono text-xs font-black shrink-0"
                  >
                    R$ {s.total.toFixed(2).replace('.', ',')}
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
