"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Pause, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PixathonTimer } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';
import { usePeriodicVisibility } from './usePeriodicVisibility';

function formatHms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatAdded(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `+${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function TimerOverlayClient({ timerId }: { timerId: string }) {
  const [timer, setTimer] = useState<PixathonTimer | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [displaySeconds, setDisplaySeconds] = useState(0);
  const [toastInfo, setToastInfo] = useState<{ label: string; key: string } | null>(null);
  const [notFound, setNotFound] = useState(false);

  const lastEventIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const applyTimerPayload = useCallback((t: PixathonTimer, serverNowIso?: string) => {
    setTimer(t);
    setNotFound(false);
    if (serverNowIso) {
      const serverMs = Date.parse(serverNowIso);
      if (!Number.isNaN(serverMs)) {
        setServerOffsetMs(serverMs - Date.now());
      }
    }

    if (t.last_event_id && t.last_event_id !== lastEventIdRef.current && t.last_added_seconds) {
      const isInitial = lastEventIdRef.current === null;
      lastEventIdRef.current = t.last_event_id;
      const ageMs = Date.now() - Date.parse(t.last_updated_at);
      if (!isInitial || (ageMs >= 0 && ageMs < 6000)) {
        setToastInfo({
          key: t.last_event_id,
          label: `${formatAdded(t.last_added_seconds)}${t.last_donor_name ? ` • ${t.last_donor_name}` : ''}`,
        });
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setToastInfo(null), 4500);
      }
    } else if (lastEventIdRef.current === null && t.last_event_id) {
      lastEventIdRef.current = t.last_event_id;
    }
  }, []);

  const fetchTimer = useCallback(async () => {
    try {
      const res = await fetch(`/api/overlays/timers?id=${encodeURIComponent(timerId)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.timer) applyTimerPayload(data.timer, data.server_now);
    } catch {
      // mantém estado atual
    }
  }, [timerId, applyTimerPayload]);

  useEffect(() => {
    fetchTimer();
    const poll = window.setInterval(fetchTimer, 3000);
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`timer-overlay-${timerId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'pixathon_timers',
            filter: `id=eq.${timerId}`,
          },
          (payload) => {
            if (payload.new && (payload.new as PixathonTimer).id) {
              applyTimerPayload(payload.new as PixathonTimer);
            } else {
              fetchTimer();
            }
          }
        )
        .subscribe();
    }
    return () => {
      window.clearInterval(poll);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [timerId, fetchTimer, applyTimerPayload]);

  // Ticker local sincronizado com o relógio do servidor (250ms de precisão)
  useEffect(() => {
    if (!timer) return;
    const recalc = () => {
      const base = Math.max(0, Math.floor(Number(timer.remaining_seconds || 0)));
      if (timer.status !== 'running') {
        setDisplaySeconds(base);
        return;
      }
      const updatedMs = Date.parse(timer.last_updated_at);
      if (Number.isNaN(updatedMs)) {
        setDisplaySeconds(base);
        return;
      }
      const syncedNow = Date.now() + serverOffsetMs;
      const elapsed = Math.max(0, Math.floor((syncedNow - updatedMs) / 1000));
      setDisplaySeconds(Math.max(0, base - elapsed));
    };
    recalc();
    const id = window.setInterval(recalc, 250);
    return () => window.clearInterval(id);
  }, [timer, serverOffsetMs]);

  const isPeriodicVisible = usePeriodicVisibility(
    timer?.theme_config,
    Boolean(toastInfo)
  );

  if (notFound || !timer || timer.theme_config?.is_enabled === false) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(timer.theme_config);
  const primaryRgb = hexToRgbString(theme.primary_color);
  const secondaryRgb = hexToRgbString(theme.secondary_color);

  return (
    <div
      className={`relative w-full h-full flex flex-col items-center justify-center p-4 bg-transparent transition-all duration-700 ease-out ${
        isPeriodicVisible
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
      }`}
    >
      {/* Notificação flutuante +00:30 • Fulano */}
      {toastInfo && (
        <div
          key={toastInfo.key}
          style={{
            backgroundColor: `rgba(${secondaryRgb}, 0.2)`,
            borderColor: theme.secondary_color,
            color: theme.secondary_color,
            boxShadow: `0 0 24px -4px rgba(${secondaryRgb}, 0.65)`,
          }}
          className="mb-2.5 px-4 py-1.5 rounded-full border backdrop-blur-xl text-xs font-black tracking-wide inline-flex items-center gap-1.5 lycoris-podium-pop"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{toastInfo.label.replace(/^\+/, '')}</span>
        </div>
      )}

      <div
        style={{
          backgroundColor: cardBgRgba(theme),
          borderColor: `rgba(${primaryRgb}, 0.65)`,
          boxShadow: `0 0 34px -6px rgba(${primaryRgb}, 0.5), inset 0 1px 1px rgba(255,255,255,0.12)`,
        }}
        className="w-full max-w-[440px] rounded-2xl border backdrop-blur-xl px-6 py-4 text-center space-y-1.5"
      >
        <div className="flex items-center justify-center gap-2">
          {timer.status === 'paused' ? (
            <Pause className="w-4 h-4" style={{ color: theme.secondary_color }} />
          ) : (
            <Clock
              className={`w-4 h-4 ${timer.status === 'running' ? 'animate-pulse' : ''}`}
              style={{ color: theme.primary_color }}
            />
          )}
          <span
            style={{ color: theme.text_secondary }}
            className="text-xs font-bold uppercase tracking-widest truncate"
          >
            {timer.title}
          </span>
        </div>

        <div
          style={{
            color: theme.text_primary,
            textShadow: `0 0 22px rgba(${primaryRgb}, 0.55)`,
          }}
          className="font-mono text-5xl sm:text-6xl font-black tracking-wider tabular-nums"
        >
          {formatHms(displaySeconds)}
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] font-semibold">
          <span style={{ color: theme.secondary_color }}>
            R$ 1 = +{timer.seconds_per_brl}s
          </span>
          {timer.status === 'paused' && (
            <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-300 text-[10px] uppercase">
              Pausado
            </span>
          )}
          {displaySeconds === 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-950/80 border border-red-500/50 text-red-300 text-[10px] uppercase">
              Encerrado
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
