"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, Volume2, Zap } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PixAlertEvent } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';

export default function AlertsOverlayClient({ ownerId }: { ownerId: string }) {
  const [currentAlert, setCurrentAlert] = useState<PixAlertEvent | null>(null);

  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<PixAlertEvent[]>([]);
  const isPlayingRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speakAlert = useCallback((ev: PixAlertEvent) => {
    if (!ev.enable_tts || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const amountStr = Number(ev.amount_brl || 0).toFixed(2).replace('.', ',');
      const spokenText = ev.message
        ? `${ev.sender_nick} enviou ${amountStr} reais: ${ev.message}`
        : `${ev.sender_nick} enviou ${amountStr} reais!`;

      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = 'pt-BR';
      utter.rate = Math.min(2, Math.max(0.5, Number(ev.tts_rate || 1)));

      const voices = window.speechSynthesis.getVoices();
      if (ev.tts_voice) {
        const chosen = voices.find((v) => v.name === ev.tts_voice);
        if (chosen) utter.voice = chosen;
      } else {
        const ptVoice = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
        if (ptVoice) utter.voice = ptVoice;
      }
      window.speechSynthesis.speak(utter);
    } catch {
      // ignora restrição de speechSynthesis
    }
  }, []);

  const playNext = useCallback(() => {
    if (isPlayingRef.current) return;
    const next = queueRef.current.shift();
    if (!next) {
      setCurrentAlert(null);
      return;
    }

    isPlayingRef.current = true;
    setCurrentAlert(next);

    // Reproduz som personalizado se configurado
    if (next.sound_url) {
      try {
        if (audioRef.current) {
          audioRef.current.pause();
        }
        const audio = new Audio(next.sound_url);
        audio.volume = 0.85;
        audioRef.current = audio;
        audio.play().catch(() => {});
      } catch {
        // ignora erro de áudio
      }
    }

    // Dispara TTS após 450ms para não sobrepor o início do efeito sonoro
    const ttsDelay = next.sound_url ? 650 : 200;
    const ttsTimer = window.setTimeout(() => speakAlert(next), ttsDelay);

    const holdMs = Math.min(20000, Math.max(3000, Number(next.duration_seconds || 6) * 1000));
    hideTimerRef.current = window.setTimeout(() => {
      window.clearTimeout(ttsTimer);
      setCurrentAlert(null);
      isPlayingRef.current = false;
      window.setTimeout(playNext, 350);
    }, holdMs);
  }, [speakAlert]);

  const enqueueEvents = useCallback(
    (incoming: PixAlertEvent[]) => {
      const ordered = [...incoming].sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      let added = false;
      for (const ev of ordered) {
        if (!seenIdsRef.current.has(ev.id)) {
          seenIdsRef.current.add(ev.id);
          queueRef.current.push(ev);
          added = true;
        }
      }
      if (added) playNext();
    },
    [playNext]
  );

  const fetchEvents = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/overlays/alerts?ownerId=${encodeURIComponent(ownerId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      const events: PixAlertEvent[] = Array.isArray(data?.events) ? data.events : [];

      if (!initializedRef.current) {
        const now = Date.now();
        const fresh: PixAlertEvent[] = [];
        for (const ev of events) {
          const age = now - Date.parse(ev.created_at);
          if (age >= 0 && age < 5000) fresh.push(ev);
          else seenIdsRef.current.add(ev.id);
        }
        initializedRef.current = true;
        if (fresh.length > 0) enqueueEvents(fresh);
      } else {
        enqueueEvents(events);
      }
    } catch {
      // ignora erro temporário
    }
  }, [ownerId, enqueueEvents]);

  useEffect(() => {
    // Pré-carrega vozes do navegador para o speechSynthesis
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }

    fetchEvents();
    const poll = window.setInterval(fetchEvents, 2000);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`alerts-overlay-${ownerId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'pix_alert_events',
            filter: `owner_id=eq.${ownerId}`,
          },
          (payload) => {
            const ev = payload.new as PixAlertEvent | undefined;
            if (ev?.id) enqueueEvents([ev]);
          }
        )
        .subscribe();
    }

    return () => {
      window.clearInterval(poll);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (audioRef.current) audioRef.current.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [ownerId, fetchEvents, enqueueEvents]);

  if (!currentAlert) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(currentAlert.theme_config);
  const primaryRgb = hexToRgbString(theme.primary_color);
  const secondaryRgb = hexToRgbString(theme.secondary_color);

  return (
    <div className="w-full h-full flex items-center justify-center p-6 bg-transparent">
      <div
        key={currentAlert.id}
        style={{
          backgroundColor: cardBgRgba(theme),
          borderColor: `rgba(${primaryRgb}, 0.8)`,
          boxShadow: `0 0 50px -8px rgba(${primaryRgb}, 0.65), 0 0 28px -8px rgba(${secondaryRgb}, 0.45)`,
        }}
        className="w-full max-w-[520px] rounded-3xl border-2 backdrop-blur-2xl p-6 text-center space-y-4 lycoris-podium-pop overflow-hidden"
      >
        {currentAlert.media_url && (
          <div className="flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentAlert.media_url}
              alt="Alerta"
              className="max-h-44 rounded-2xl object-contain shadow-xl border border-white/10"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black uppercase tracking-wider"
            style={{
              backgroundColor: `rgba(${primaryRgb}, 0.18)`,
              borderColor: `rgba(${primaryRgb}, 0.55)`,
              color: theme.secondary_color,
            }}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Novo Apoio PIX</span>
            {currentAlert.enable_tts && <Volume2 className="w-3.5 h-3.5 ml-1" />}
          </div>

          <h1
            style={{ color: theme.text_primary }}
            className="font-serif text-2xl sm:text-3xl font-black break-words"
          >
            {currentAlert.sender_nick}
          </h1>

          <div
            style={{
              color: theme.secondary_color,
              textShadow: `0 0 18px rgba(${secondaryRgb}, 0.6)`,
            }}
            className="font-mono text-3xl sm:text-4xl font-black"
          >
            R$ {Number(currentAlert.amount_brl || 0).toFixed(2).replace('.', ',')}
          </div>
        </div>

        {currentAlert.message && (
          <p
            style={{
              color: theme.text_primary,
              borderColor: `rgba(${secondaryRgb}, 0.35)`,
            }}
            className="text-sm sm:text-base leading-relaxed bg-black/45 border rounded-2xl px-4 py-3 break-words"
          >
            <Sparkles
              className="w-3.5 h-3.5 inline-block mr-1.5 -mt-0.5"
              style={{ color: theme.primary_color }}
            />
            {currentAlert.message}
          </p>
        )}
      </div>
    </div>
  );
}
