"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Crown, Users, Radio, Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { generateQrMatrix } from '@/lib/qrcode';

interface OverlayPollOption {
  id: string;
  label: string;
  votes?: number;
  percentage?: number;
}

interface OverlayPollData {
  id: string;
  title: string;
  description?: string;
  active: boolean;
  closes_at?: string | null;
  banner_url?: string;
  logo_url?: string;
  accent_color?: string;
  totalVotes: number;
  options: OverlayPollOption[];
}

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '225, 29, 72';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '225, 29, 72';
  return `${r}, ${g}, ${b}`;
}

function LocalQrCodeSvg({ value, size = 84 }: { value: string; size?: number }) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const count = matrix.length;
  const quiet = 2;
  const total = count + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      className="rounded-lg bg-white p-1 shrink-0 shadow-md"
      aria-label="QR Code para votar na enquete"
    >
      <rect width={total} height={total} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#09090b"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export default function PollOverlayClient({ pollId }: { pollId: string }) {
  const searchParams = useSearchParams();
  const showQr = searchParams.get('qr') === '1';
  const compact = searchParams.get('compact') === '1';

  const [poll, setPoll] = useState<OverlayPollData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const fetchPoll = useCallback(async () => {
    try {
      const res = await fetch(`/api/polls?id=${encodeURIComponent(pollId)}&overlay=1`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.poll) {
        setPoll(data.poll);
        setNotFound(false);
      }
    } catch {
      // mantém o último estado válido durante oscilações de rede
    }
  }, [pollId]);

  useEffect(() => {
    fetchPoll();

    // Fallback de polling a cada 5 segundos
    const interval = window.setInterval(fetchPoll, 5000);

    // Assinatura Supabase Realtime (Broadcast + Postgres Changes caso tabela exista)
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`poll-overlay-${pollId}`)
        .on('broadcast', { event: 'poll-updated' }, () => {
          fetchPoll();
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'poll_votes' },
          () => {
            fetchPoll();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'polls' },
          () => {
            fetchPoll();
          }
        )
        .subscribe();
    }

    return () => {
      window.clearInterval(interval);
      if (supabase && channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [pollId, fetchPoll]);

  if (notFound) {
    return (
      <div className="w-full h-full flex items-center justify-center p-4 bg-transparent">
        <div className="rounded-2xl bg-zinc-950/85 backdrop-blur-xl border border-lycoris-500/40 px-5 py-4 text-center max-w-xs">
          <p className="font-serif text-sm font-bold text-white">Enquete indisponível</p>
          <p className="text-[11px] text-zinc-400 mt-1">
            Verifique se a enquete está publicada no painel administrativo.
          </p>
        </div>
      </div>
    );
  }

  if (!poll) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const accent = poll.accent_color || '#E11D48';
  const accentRgb = hexToRgb(accent);
  const isClosed = !poll.active;
  const maxVotes = Math.max(0, ...poll.options.map((o) => o.votes ?? 0));
  const voteUrl = origin ? `${origin}/enquete/${poll.id}` : `/enquete/${poll.id}`;
  const shortHost = origin ? origin.replace(/^https?:\/\//i, '') : 'lycoris-garden';
  const shortPath = `${shortHost}/enquete/${poll.id.slice(0, 8)}…`;

  return (
    <div className="w-full h-full flex items-start justify-start p-3 bg-transparent">
      <div
        style={{
          borderColor: isClosed
            ? 'rgba(218, 175, 55, 0.72)'
            : `rgba(${accentRgb}, 0.62)`,
          boxShadow: isClosed
            ? '0 0 36px -6px rgba(218, 175, 55, 0.45), inset 0 1px 1px rgba(255,255,255,0.14)'
            : `0 0 34px -6px rgba(${accentRgb}, 0.42), inset 0 1px 1px rgba(255,255,255,0.12)`,
        }}
        className={`relative w-full overflow-hidden rounded-2xl border bg-[#09090d]/88 backdrop-blur-2xl text-zinc-100 ${
          compact ? 'max-w-[360px] p-3.5 space-y-2.5' : 'max-w-[460px] p-5 space-y-4'
        }`}
      >
        {/* Brilho ambiente superior */}
        <div
          aria-hidden="true"
          style={{
            background: isClosed
              ? 'radial-gradient(ellipse at top, rgba(218,175,55,0.22), transparent 68%)'
              : `radial-gradient(ellipse at top, rgba(${accentRgb}, 0.22), transparent 68%)`,
          }}
          className="pointer-events-none absolute inset-x-0 top-0 h-28"
        />

        {/* Cabeçalho */}
        <div className="relative z-10 flex items-start gap-3">
          {poll.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={poll.logo_url}
              alt="Logo"
              style={{ borderColor: `rgba(${accentRgb}, 0.55)` }}
              className={`${
                compact ? 'w-9 h-9 rounded-lg' : 'w-12 h-12 rounded-xl'
              } object-cover border bg-zinc-900 shrink-0 shadow-md`}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/images/lycoris-flower.png"
              alt="Lycoris"
              className={`${
                compact ? 'w-8 h-8' : 'w-10 h-10'
              } object-contain shrink-0 drop-shadow-[0_0_12px_rgba(225,29,72,0.75)]`}
            />
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {isClosed ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/90 border border-gothic-gold/70 text-gothic-gold text-[10px] font-bold uppercase tracking-wider shadow-gold-glow">
                  <Lock className="w-2.5 h-2.5" />
                  Encerrada
                </span>
              ) : (
                <span
                  style={{
                    borderColor: `rgba(${accentRgb}, 0.55)`,
                    backgroundColor: `rgba(${accentRgb}, 0.16)`,
                    color: '#fff',
                  }}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider"
                >
                  <Radio className="w-2.5 h-2.5 animate-pulse" style={{ color: accent }} />
                  Enquete ao Vivo
                </span>
              )}

              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 ml-auto">
                <Users className="w-3 h-3 text-gothic-gold" />
                {poll.totalVotes} {poll.totalVotes === 1 ? 'voto' : 'votos'}
              </span>
            </div>

            <h1
              className={`font-serif font-bold text-white leading-snug ${
                compact ? 'text-sm' : 'text-lg'
              }`}
            >
              {poll.title}
            </h1>
          </div>
        </div>

        {/* Opções com barras de progresso animadas */}
        <div className={`relative z-10 ${compact ? 'space-y-1.5' : 'space-y-2.5'}`}>
          {poll.options.map((opt, idx) => {
            const votes = opt.votes ?? 0;
            const pct = opt.percentage ?? 0;
            const isWinner = isClosed && maxVotes > 0 && votes === maxVotes;

            return (
              <div
                key={opt.id}
                style={{
                  borderColor: isWinner
                    ? 'rgba(218, 175, 55, 0.85)'
                    : `rgba(${accentRgb}, 0.25)`,
                  boxShadow: isWinner
                    ? '0 0 22px -4px rgba(218, 175, 55, 0.55)'
                    : undefined,
                }}
                className={`relative overflow-hidden rounded-xl border bg-zinc-950/85 ${
                  compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
                }`}
              >
                {/* Barra de progresso suave */}
                <div
                  style={{
                    width: `${pct}%`,
                    background: isWinner
                      ? 'linear-gradient(90deg, rgba(218,175,55,0.42) 0%, rgba(218,175,55,0.18) 100%)'
                      : `linear-gradient(90deg, rgba(${accentRgb}, 0.45) 0%, rgba(${accentRgb}, 0.14) 100%)`,
                  }}
                  className="absolute inset-y-0 left-0 transition-[width] duration-700 ease-out"
                />

                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isWinner ? (
                      <Crown className="w-4 h-4 text-gothic-gold shrink-0 drop-shadow-[0_0_8px_rgba(218,175,55,0.85)]" />
                    ) : (
                      <span
                        style={{ color: accent }}
                        className="text-[11px] font-mono font-bold shrink-0 opacity-85"
                      >
                        #{idx + 1}
                      </span>
                    )}
                    <span
                      className={`font-semibold truncate ${
                        isWinner ? 'text-gothic-gold gold-glow' : 'text-zinc-100'
                      } ${compact ? 'text-xs' : 'text-sm'}`}
                    >
                      {opt.label}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2 shrink-0 font-mono">
                    <span className="text-[11px] text-zinc-400">
                      {votes} {votes === 1 ? 'voto' : 'votos'}
                    </span>
                    <span
                      className={`font-bold ${
                        isWinner ? 'text-gothic-gold' : 'text-white'
                      } ${compact ? 'text-xs' : 'text-sm'}`}
                    >
                      {pct}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Rodapé opcional com QR Code local */}
        {showQr && !isClosed && (
          <div
            style={{ borderColor: `rgba(${accentRgb}, 0.28)` }}
            className="relative z-10 pt-3 border-t flex items-center gap-3"
          >
            <LocalQrCodeSvg value={voteUrl} size={compact ? 68 : 82} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gothic-gold">
                Escaneie para votar agora
              </p>
              <p className="text-[11px] text-zinc-400 leading-snug">
                Aponte a câmera do celular ou acesse pelo chat:
              </p>
              <p className="text-[11px] font-mono text-zinc-200 truncate bg-black/50 px-2 py-1 rounded-md border border-zinc-800/90">
                {shortPath}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
