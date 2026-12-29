"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crown, Coins, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PointsRankWidget, TikTokOverlayEvent } from '@/lib/types';
import {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from '@/components/admin/OverlayThemeEditor';
import { usePeriodicVisibility } from './usePeriodicVisibility';
import { GrimoireRelicIcon, LycorisCrownIcon, LycorisPetalIcon } from '@/components/GrimoireIcons';
import CloakedGlitchText from '@/components/CloakedGlitchText';

interface RankItem {
  id: string;
  display_nick: string;
  balance: number;
  balance_hidden?: boolean;
  total_earned: number;
  pix_count: number;
  cloak_slot?: number;
}

interface PointsCurrencyInfo {
  currency_name: string;
  currency_symbol: string;
  currency_icon_url?: string | null;
}

export default function PointsRankOverlayClient({ widgetId }: { widgetId: string }) {
  const [widget, setWidget] = useState<PointsRankWidget | null>(null);
  const [currency, setCurrency] = useState<PointsCurrencyInfo>({
    currency_name: 'Pétalas',
    currency_symbol: '',
    currency_icon_url: null,
  });
  const [ranking, setRanking] = useState<RankItem[]>([]);
  const [cloakedRanking, setCloakedRanking] = useState<RankItem[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [tiktokEvent, setTiktokEvent] = useState<TikTokOverlayEvent | null>(null);
  const tiktokTimerRef = useRef<number | null>(null);
  const tiktokQueueRef = useRef<TikTokOverlayEvent[]>([]);
  const tiktokPlayingRef = useRef<boolean>(false);

  const playNextTikTokEvent = useCallback(() => {
    const next = tiktokQueueRef.current.shift() || null;
    if (!next) {
      tiktokPlayingRef.current = false;
      setTiktokEvent(null);
      return;
    }
    tiktokPlayingRef.current = true;
    setTiktokEvent(next);
    const durationMs = Math.max(3, Math.min(120, Number(next.display_sec) || 10)) * 1000;
    if (tiktokTimerRef.current) {
      window.clearTimeout(tiktokTimerRef.current);
    }
    tiktokTimerRef.current = window.setTimeout(() => {
      playNextTikTokEvent();
    }, durationMs);
  }, []);

  const fetchWidget = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/overlays/points-rank?id=${encodeURIComponent(widgetId)}`,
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
      if (data?.pointsConfig) {
        setCurrency(data.pointsConfig);
      }
      if (Array.isArray(data?.ranking)) {
        setRanking(data.ranking);
      }
      if (Array.isArray(data?.cloakedRanking)) {
        setCloakedRanking(data.cloakedRanking);
      }
    } catch {
      // mantém estado atual
    }
  }, [widgetId]);

  useEffect(() => {
    fetchWidget();
    // Polling a cada 5s garante sincronização contínua com LivePix sem precisar recarregar no OBS
    const interval = window.setInterval(fetchWidget, 5000);
    return () => window.clearInterval(interval);
  }, [fetchWidget]);

  // Supabase Realtime Broadcast: atualiza instantaneamente pontos, tema e comandos TikTok sem gerar erros de filtro
  const ownerId = widget?.owner_id || '';
  useEffect(() => {
    if (!supabase || !ownerId) return;
    const channel = supabase
      .channel(`points-events-${ownerId}`)
      .on('broadcast', { event: 'points-updated' }, () => fetchWidget())
      .on('broadcast', { event: 'tiktok-command' }, (msg) => {
        const ev = (msg?.payload || null) as TikTokOverlayEvent | null;
        if (!ev) return;
        fetchWidget();
        // Evita acumular fila gigante durante rajadas no chat
        if (tiktokQueueRef.current.length < 15) {
          tiktokQueueRef.current.push(ev);
        }
        if (!tiktokPlayingRef.current) {
          playNextTikTokEvent();
        }
      })
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
      if (tiktokTimerRef.current) {
        window.clearTimeout(tiktokTimerRef.current);
      }
      tiktokQueueRef.current = [];
      tiktokPlayingRef.current = false;
    };
  }, [ownerId, fetchWidget, playNextTikTokEvent]);

  const isPeriodicVisible = usePeriodicVisibility(widget?.theme_config, Boolean(tiktokEvent));

  if (notFound || !widget) {
    return <div className="w-full h-full bg-transparent" />;
  }

  // Respeita o botão rápido Ativar / Desativar sem precisar remover a fonte no OBS
  const isEnabled = widget.is_enabled !== false && widget.theme_config?.is_enabled !== false;
  if (!isEnabled) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const theme = mergeOverlayTheme(widget.theme_config);
  const primaryRgb = hexToRgbString(theme.primary_color);
  const secondaryRgb = hexToRgbString(theme.secondary_color);
  const sortField = widget.sort_by === 'total_earned' ? 'total_earned' : 'balance';

  const renderCurrencyIcon = (sizeClass = 'w-4 h-4') =>
    currency.currency_icon_url ? (
      <img
        src={currency.currency_icon_url}
        alt={currency.currency_name}
        className={`${sizeClass} object-contain shrink-0`}
      />
    ) : (
      <LycorisPetalIcon className={sizeClass} />
    );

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
            <LycorisCrownIcon className="w-6 h-6 shrink-0" />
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
            {renderCurrencyIcon('w-3.5 h-3.5')}
            <span>{currency.currency_name}</span>
          </span>
        </div>

        {/* Banner de consulta instantânea via chat do TikTok (!pontos) */}
        {tiktokEvent && tiktokEvent.event_type === 'points_lookup' && (
          <div
            style={{
              backgroundColor: `rgba(${primaryRgb}, 0.16)`,
              borderColor: `rgba(${secondaryRgb}, 0.55)`,
            }}
            className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 animate-pulse"
          >
            <div className="flex items-center gap-2 min-w-0">
              {tiktokEvent.tiktok_avatar ? (
                <img
                  src={tiktokEvent.tiktok_avatar}
                  alt={tiktokEvent.tiktok_nickname || tiktokEvent.tiktok_user}
                  className="w-7 h-7 rounded-full object-cover border border-white/25 shrink-0"
                />
              ) : (
                <div
                  style={{
                    backgroundColor: `rgba(${secondaryRgb}, 0.2)`,
                    color: theme.secondary_color,
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              )}
              <div className="min-w-0">
                <p
                  className="text-xs font-extrabold truncate"
                  style={{ color: theme.text_primary }}
                >
                  {tiktokEvent.matched_nick || tiktokEvent.tiktok_nickname || tiktokEvent.tiktok_user}
                </p>
                <p className="text-[10px] truncate" style={{ color: theme.text_secondary }}>
                  {tiktokEvent.points_rank
                    ? `Posição #${tiktokEvent.points_rank} no Rank • ${tiktokEvent.command}`
                    : `Ainda sem ${currency.currency_name} registrados • ${tiktokEvent.command}`}
                </p>
              </div>
            </div>
            <div
              style={{ color: theme.secondary_color }}
              className="flex items-center gap-1 text-sm font-black font-mono shrink-0"
            >
              {renderCurrencyIcon('w-4 h-4')}
              <span>{Number(tiktokEvent.points_balance || 0).toLocaleString('pt-BR')}</span>
            </div>
          </div>
        )}

        {ranking.length === 0 && cloakedRanking.length === 0 ? (
          <div className="py-4 text-center space-y-1">
            <Coins
              className="w-6 h-6 mx-auto opacity-60"
              style={{ color: theme.secondary_color }}
            />
            <p className="text-xs" style={{ color: theme.text_secondary }}>
              Aguardando apoiadores com {currency.currency_name}...
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {cloakedRanking.length > 0 && (
              <div className="space-y-1.5 pb-1.5 mb-1.5 border-b border-purple-500/35">
                <p className="text-[9px] font-black uppercase tracking-widest text-purple-300/90 px-1 flex items-center gap-1">
                  <GrimoireRelicIcon
                    relicKey="crimson_cloak"
                    className="w-3.5 h-3.5 rounded object-cover shrink-0"
                  />
                  <span>Sob o Manto · Fora do Ranking</span>
                </p>
                {cloakedRanking.map((item, cIdx) => (
                  <div
                    key={item.id || `cloaked-${cIdx + 1}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border lycoris-glitch-row"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                      <span className="w-6 h-6 rounded-full overflow-hidden border border-rose-500/60 bg-purple-950/60 flex items-center justify-center shrink-0">
                        <GrimoireRelicIcon
                          relicKey="crimson_cloak"
                          className="w-full h-full object-cover"
                        />
                      </span>
                      <CloakedGlitchText kind="name" seed={cIdx + 1} />
                    </div>
                    <span
                      className="font-mono text-xs font-extrabold shrink-0 inline-flex items-center gap-1.5 relative z-10"
                      style={{ color: '#f5f3ff' }}
                    >
                      <CloakedGlitchText kind="balance" seed={cIdx + 1} />
                    </span>
                  </div>
                ))}
              </div>
            )}
            {ranking.map((item, idx) => {
              const pts = Number(item[sortField] || 0);
              const isFirst = idx === 0;
              const isCloaked = Boolean(item.balance_hidden);
              return (
                <div
                  key={isCloaked ? `cloaked-${idx + 1}` : item.id}
                  style={
                    isCloaked
                      ? undefined
                      : {
                          backgroundColor: isFirst
                            ? `rgba(${secondaryRgb}, 0.18)`
                            : 'rgba(0,0,0,0.28)',
                          borderColor: isFirst
                            ? `rgba(${secondaryRgb}, 0.6)`
                            : 'rgba(255,255,255,0.08)',
                        }
                  }
                  className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-all duration-300 ${
                    isCloaked ? 'lycoris-glitch-row' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                    <span
                      style={{
                        backgroundColor: isCloaked
                          ? 'rgba(168, 85, 247, 0.35)'
                          : isFirst
                          ? theme.secondary_color
                          : `rgba(${primaryRgb}, 0.35)`,
                        color: isCloaked
                          ? '#f5f3ff'
                          : isFirst
                          ? '#09090d'
                          : theme.text_primary,
                        borderColor: isCloaked ? 'rgba(244, 63, 94, 0.6)' : undefined,
                      }}
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                        isCloaked ? 'border' : ''
                      }`}
                    >
                      {idx + 1}
                    </span>
                    {isCloaked ? (
                      <CloakedGlitchText kind="name" seed={idx + 1} />
                    ) : (
                      <span
                        className="font-bold text-sm truncate"
                        style={{ color: theme.text_primary }}
                      >
                        {item.display_nick}
                      </span>
                    )}
                  </div>
                  <span
                    className="font-mono text-xs font-extrabold shrink-0 inline-flex items-center gap-1.5 relative z-10"
                    style={{ color: isCloaked ? '#f5f3ff' : theme.secondary_color }}
                  >
                    {isCloaked ? (
                      <CloakedGlitchText kind="balance" seed={idx + 1} />
                    ) : (
                      <>
                        {renderCurrencyIcon('w-4 h-4')}
                        <span>{pts.toLocaleString('pt-BR')}</span>
                      </>
                    )}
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
