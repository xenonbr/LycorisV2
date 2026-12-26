"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Shield, Sparkles, Swords } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { GrimoireOverlayWidget } from '@/lib/types';
import { GRIMOIRE_RELIC_MAP, GrimoireEventRecord, isValidRelicKey } from '@/lib/grimoire';
import { GrimoireEntityPortrait, GrimoireRelicIcon } from '@/components/GrimoireIcons';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';

function playGothicChime(eventType: string) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const freqs =
      eventType === 'reflected'
        ? [523.25, 659.25, 783.99, 1046.5]
        : eventType === 'purified' || eventType === 'blocked' || eventType === 'freeze_saved'
        ? [392.0, 493.88, 587.33]
        : eventType === 'cast' || eventType === 'applied'
        ? [220.0, 261.63, 196.0]
        : [440.0, 554.37, 659.25];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = eventType === 'cast' || eventType === 'applied' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.09 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.6);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // OBS autoplay ou contexto indisponível
  }
}

export default function GrimoireOverlayClient({ widgetId }: { widgetId: string }) {
  const [widget, setWidget] = useState<GrimoireOverlayWidget | null>(null);
  const [currentEvent, setCurrentEvent] = useState<GrimoireEventRecord | null>(null);

  const widgetRef = useRef<GrimoireOverlayWidget | null>(null);
  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<GrimoireEventRecord[]>([]);
  const isPlayingRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const shouldDisplayEvent = useCallback(
    (ev: GrimoireEventRecord, w: GrimoireOverlayWidget | null): boolean => {
      if (!w || w.is_enabled === false) return false;
      if (ev.event_type === 'lens_recon') return false;
      if (ev.event_type === 'test') return true;
      if (['cast', 'applied', 'seal_broken'].includes(ev.event_type)) {
        return w.show_curses !== false;
      }
      if (['reflected', 'purified', 'blocked', 'freeze_saved'].includes(ev.event_type)) {
        return w.show_defenses !== false;
      }
      if (['buff', 'drop'].includes(ev.event_type)) {
        return w.show_buffs !== false;
      }
      return true;
    },
    []
  );

  const playNext = useCallback(() => {
    if (isPlayingRef.current) return;
    const next = queueRef.current.shift();
    if (!next) {
      setCurrentEvent(null);
      return;
    }

    const w = widgetRef.current;
    isPlayingRef.current = true;
    setCurrentEvent(next);

    if (w?.enable_sound !== false) {
      if (w?.sound_url) {
        try {
          if (audioRef.current) audioRef.current.pause();
          const audio = new Audio(w.sound_url);
          audio.volume = 0.85;
          audioRef.current = audio;
          audio.play().catch(() => playGothicChime(next.event_type));
        } catch {
          playGothicChime(next.event_type);
        }
      } else {
        playGothicChime(next.event_type);
      }
    }

    const holdMs = Math.min(20000, Math.max(3000, Number(w?.duration_seconds || 7) * 1000));
    hideTimerRef.current = window.setTimeout(() => {
      setCurrentEvent(null);
      isPlayingRef.current = false;
      window.setTimeout(playNext, 350);
    }, holdMs);
  }, []);

  const enqueueEvents = useCallback(
    (incoming: GrimoireEventRecord[], w: GrimoireOverlayWidget | null) => {
      const ordered = [...incoming].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      let added = false;
      for (const ev of ordered) {
        if (!seenIdsRef.current.has(ev.id)) {
          seenIdsRef.current.add(ev.id);
          if (shouldDisplayEvent(ev, w)) {
            queueRef.current.push(ev);
            added = true;
          }
        }
      }
      if (added) playNext();
    },
    [playNext, shouldDisplayEvent]
  );

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/overlays/grimoire?id=${encodeURIComponent(widgetId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const loadedWidget: GrimoireOverlayWidget | null = data?.widget || null;
      widgetRef.current = loadedWidget;
      setWidget(loadedWidget);

      const events: GrimoireEventRecord[] = Array.isArray(data?.events) ? data.events : [];

      if (!initializedRef.current) {
        const now = Date.now();
        const recent: GrimoireEventRecord[] = [];
        for (const ev of events) {
          const age = now - Date.parse(ev.created_at);
          if (age < 15000) {
            recent.push(ev);
          } else {
            seenIdsRef.current.add(ev.id);
          }
        }
        initializedRef.current = true;
        if (recent.length > 0) {
          enqueueEvents(recent, loadedWidget);
        }
      } else {
        enqueueEvents(events, loadedWidget);
      }
    } catch {
      // ignora falha transitória de rede no OBS
    }
  }, [widgetId, enqueueEvents]);

  useEffect(() => {
    fetchData();
    const poll = window.setInterval(fetchData, 4000);
    return () => {
      window.clearInterval(poll);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [fetchData]);

  // Realtime imediato para eventos do Grimório
  useEffect(() => {
    const ownerId = widget?.owner_id;
    if (!ownerId || !supabase) return;

    const channel = supabase
      .channel(`grimoire-overlay-${widgetId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'grimoire_events',
          filter: `owner_id=eq.${ownerId}`,
        },
        (payload) => {
          const ev = payload.new as GrimoireEventRecord | undefined;
          if (ev?.id) {
            enqueueEvents([ev], widgetRef.current);
          }
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [widget?.owner_id, widgetId, enqueueEvents]);

  if (!currentEvent || !widget || widget.is_enabled === false) {
    return <div className="min-h-screen w-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(widget.theme_config);
  const accent = currentEvent.accent_color || theme.primary_color;
  const accentRgb = hexToRgbString(accent);
  const bgRgba = cardBgRgba(theme);

  const relicMeta = isValidRelicKey(currentEvent.relic_key)
    ? GRIMOIRE_RELIC_MAP[currentEvent.relic_key]
    : null;

  const isShadowCast =
    currentEvent.actor_nick === 'Sombra Anônima' &&
    ['cast', 'applied'].includes(currentEvent.event_type);
  const isVeilShatter =
    currentEvent.event_type === 'reflected' &&
    /rasgou o v[eé]u/i.test(`${currentEvent.headline} ${currentEvent.detail || ''}`);
  const isAllySave =
    currentEvent.event_type === 'purified' &&
    /salvou/i.test(`${currentEvent.headline} ${currentEvent.detail || ''}`);

  const badgeLabel =
    isVeilShatter
      ? 'VÉU RASGADO & REVIDE!'
      : currentEvent.event_type === 'reflected'
      ? 'REVIDE COM ESPELHO'
      : currentEvent.relic_key === 'sleight_of_hand' && currentEvent.event_type === 'applied'
      ? 'MÃOS LEVES!'
      : isShadowCast
      ? 'ATAQUE DAS SOMBRAS'
      : currentEvent.event_type === 'cast'
      ? 'MALDIÇÃO PAIRANDO'
      : currentEvent.event_type === 'applied'
      ? 'MALDIÇÃO EXECUTADA'
      : isAllySave
      ? 'ALIADO SALVO!'
      : currentEvent.event_type === 'purified'
      ? 'PURIFICAÇÃO & BARREIRA'
      : currentEvent.event_type === 'blocked'
      ? 'ATAQUE BLOQUEADO'
      : currentEvent.event_type === 'freeze_saved'
      ? 'OFENSIVA SALVA'
      : currentEvent.relic_key === 'merchant_seal'
      ? 'SELO DO MERCADOR'
      : currentEvent.relic_key === 'pix_blessing'
      ? 'BÊNÇÃO CARMESIM ATIVA'
      : currentEvent.event_type === 'drop'
      ? 'RELÍQUIA CONQUISTADA'
      : currentEvent.event_type === 'seal_broken'
      ? 'SELO QUEBRADO'
      : currentEvent.event_type === 'encounter'
      ? 'CHAMADO DO JARDIM'
      : 'GRIMÓRIO DA LYCORIS';

  const BadgeIcon =
    currentEvent.event_type === 'cast' || currentEvent.event_type === 'applied'
      ? Swords
      : currentEvent.event_type === 'reflected' ||
        currentEvent.event_type === 'purified' ||
        currentEvent.event_type === 'blocked'
      ? Shield
      : currentEvent.event_type === 'freeze_saved'
      ? Flame
      : Sparkles;

  return (
    <div className="min-h-screen w-full bg-transparent flex items-center justify-center p-6 overflow-hidden">
      <div
        key={currentEvent.id}
        style={{
          backgroundColor: bgRgba,
          borderColor: `rgba(${accentRgb}, 0.72)`,
          boxShadow: `0 25px 70px -15px rgba(0,0,0,0.92), 0 0 55px -10px rgba(${accentRgb}, 0.75)`,
        }}
        className="w-full max-w-[680px] rounded-3xl border-2 backdrop-blur-xl p-6 relative overflow-hidden animate-in fade-in zoom-in-95 duration-300"
      >
        {/* Aura carmesim/temática */}
        <div
          style={{
            background: `radial-gradient(circle at top right, rgba(${accentRgb}, 0.36), transparent 62%)`,
          }}
          className="absolute inset-0 pointer-events-none"
        />

        <div className="relative z-10 flex items-center gap-5">
          <div
            style={{
              backgroundColor: `rgba(${accentRgb}, 0.22)`,
              borderColor: `rgba(${accentRgb}, 0.65)`,
              boxShadow: `0 0 30px -6px rgba(${accentRgb}, 0.8)`,
            }}
            className="w-20 h-20 rounded-2xl border-2 flex items-center justify-center overflow-hidden shrink-0"
          >
            {currentEvent.event_type === 'encounter' ? (
              <GrimoireEntityPortrait
                entityKey={currentEvent.relic_key}
                className="w-full h-full object-cover"
              />
            ) : (
              <GrimoireRelicIcon
                relicKey={isShadowCast ? 'shadow_veil' : currentEvent.relic_key}
                className="w-full h-full object-cover"
              />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                style={{
                  backgroundColor: `rgba(${accentRgb}, 0.25)`,
                  borderColor: `rgba(${accentRgb}, 0.65)`,
                  color: '#FFFFFF',
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-widest"
              >
                <BadgeIcon className="w-3.5 h-3.5" />
                {badgeLabel}
              </span>
              {widget.title && (
                <span
                  style={{ color: theme.secondary_color }}
                  className="text-[11px] font-serif font-bold uppercase tracking-wider opacity-90"
                >
                  {widget.title}
                </span>
              )}
            </div>

            <h2
              style={{ color: theme.text_primary }}
              className="font-serif text-2xl sm:text-3xl font-black leading-tight drop-shadow"
            >
              {currentEvent.headline}
            </h2>

            {currentEvent.detail && (
              <p
                style={{ color: theme.text_secondary }}
                className="text-sm sm:text-base font-medium leading-snug"
              >
                {currentEvent.detail}
              </p>
            )}
          </div>
        </div>

        {/* Barra inferior decorativa */}
        <div
          style={{
            background: `linear-gradient(90deg, transparent, ${accent}, ${theme.secondary_color}, transparent)`,
          }}
          className="absolute bottom-0 inset-x-0 h-1"
        />
      </div>
    </div>
  );
}
