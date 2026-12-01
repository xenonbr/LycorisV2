"use client";

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Trophy,
  Sparkles,
  X,
  RotateCcw,
  Copy,
  Check,
  Crown,
  Medal,
  Users,
  Play,
} from 'lucide-react';
import { EventRegistration, VRChatEvent } from '@/lib/types';

interface RaffleModalProps {
  open: boolean;
  event: VRChatEvent | null;
  participants: EventRegistration[];
  onClose: () => void;
}

// Embaralhamento criptograficamente imparcial (Fisher-Yates com crypto.getRandomValues)
function secureShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  const randomBuffer = new Uint32Array(arr.length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(randomBuffer);
  } else {
    for (let i = 0; i < arr.length; i++) {
      randomBuffer[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomBuffer[i] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function RaffleModal({
  open,
  event,
  participants,
  onClose,
}: RaffleModalProps) {
  const [mounted, setMounted] = useState(false);
  const maxWinners = Math.min(3, participants.length);
  const [winnerCount, setWinnerCount] = useState<number>(Math.max(1, maxWinners));
  const [phase, setPhase] = useState<'ready' | 'spinning' | 'revealing' | 'done'>('ready');
  const [rouletteName, setRouletteName] = useState<string>('');
  const [rouletteUser, setRouletteUser] = useState<string>('');
  const [winners, setWinners] = useState<EventRegistration[]>([]);
  // Conjunto de posições reveladas (1 = 1º lugar, 2 = 2º lugar, 3 = 3º lugar)
  const [revealedRanks, setRevealedRanks] = useState<number[]>([]);
  const [copied, setCopied] = useState(false);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAllTimers = () => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  };

  useEffect(() => {
    setMounted(true);
    return () => clearAllTimers();
  }, []);

  // Reseta estado ao abrir modal para um evento
  useEffect(() => {
    if (!open) return;
    clearAllTimers();
    const initialCount = Math.max(1, Math.min(3, participants.length));
    setWinnerCount(initialCount);
    setPhase('ready');
    setWinners([]);
    setRevealedRanks([]);
    setCopied(false);
    setRouletteName(participants[0]?.name || '');
    setRouletteUser(participants[0]?.username || '');
  }, [open, event?.id, participants.length]);

  // Trava scroll do fundo e fecha com ESC
  useEffect(() => {
    if (!open) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearAllTimers();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || !mounted || !event) return null;

  const startRaffle = () => {
    if (participants.length === 0) return;
    clearAllTimers();

    const count = Math.max(1, Math.min(3, winnerCount, participants.length));
    const picked = secureShuffle(participants).slice(0, count);

    setWinners(picked);
    setRevealedRanks([]);
    setCopied(false);
    setPhase('spinning');

    // Fase 1: Roleta desacelerando suavemente (~2.3s)
    const steps = 26;
    let elapsed = 0;
    for (let i = 0; i < steps; i++) {
      const delay = 45 + Math.round(Math.pow(i / steps, 2.2) * 185);
      elapsed += delay;
      const t = setTimeout(() => {
        const sample = participants[Math.floor(Math.random() * participants.length)];
        if (sample) {
          setRouletteName(sample.name);
          setRouletteUser(sample.username);
        }
      }, elapsed);
      timersRef.current.push(t);
    }

    // Fase 2: Revelação dramática do Ranking (3º -> 2º -> 1º lugar)
    const revealStart = elapsed + 220;
    const tRevealPhase = setTimeout(() => {
      setPhase('revealing');
    }, revealStart);
    timersRef.current.push(tRevealPhase);

    const revealOrder: number[] = [];
    for (let r = count; r >= 1; r--) {
      revealOrder.push(r);
    }

    revealOrder.forEach((rank, idx) => {
      const rankDelay = revealStart + 250 + idx * 950;
      const tRank = setTimeout(() => {
        setRevealedRanks((prev) => (prev.includes(rank) ? prev : [...prev, rank]));
        if (idx === revealOrder.length - 1) {
          const tDone = setTimeout(() => setPhase('done'), 450);
          timersRef.current.push(tDone);
        }
      }, rankDelay);
      timersRef.current.push(tRank);
    });
  };

  const handleCopyResult = () => {
    if (winners.length === 0) return;
    const medals = ['🥇 1º Lugar', '🥈 2º Lugar', '🥉 3º Lugar'];
    const lines = [
      `🏆 Resultado do Sorteio — ${event.title}`,
      ...winners.map(
        (w, i) => `${medals[i] || `#${i + 1}`}: ${w.name} (${w.username})`
      ),
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // Ordem visual do pódio: [2º lugar (esq), 1º lugar (centro elevado), 3º lugar (dir)]
  const podiumSlots =
    winners.length === 1
      ? [{ rank: 1, item: winners[0] }]
      : winners.length === 2
      ? [
          { rank: 2, item: winners[1] },
          { rank: 1, item: winners[0] },
        ]
      : [
          { rank: 2, item: winners[1] },
          { rank: 1, item: winners[0] },
          { rank: 3, item: winners[2] },
        ];

  return createPortal(
    <div
      className="lycoris-modal-backdrop fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== 'spinning' && phase !== 'revealing') {
          clearAllTimers();
          onClose();
        }
      }}
    >
      <div className="lycoris-modal-panel relative w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-zinc-950/95 border border-gothic-gold/50 shadow-[0_0_65px_-12px_rgba(218,175,55,0.45)] overflow-hidden">
        {/* Linha dourada superior */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-gothic-gold to-transparent" />

        {/* Cabeçalho */}
        <div className="p-5 sm:px-6 bg-gradient-to-r from-amber-950/40 via-zinc-950 to-lycoris-950/40 border-b border-zinc-800/90 flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gothic-gold">
              <Trophy className="w-3.5 h-3.5" />
              <span>Sorteio Oficial • Lycoris Garden</span>
            </div>
            <h3 className="font-serif text-xl sm:text-2xl font-bold text-white truncate">
              {event.title}
            </h3>
            <p className="text-xs text-zinc-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-lycoris-400" />
              <span>
                {participants.length}{' '}
                {participants.length === 1 ? 'participante elegível' : 'participantes elegíveis'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              clearAllTimers();
              onClose();
            }}
            aria-label="Fechar sorteio"
            className="p-1.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-6">
          {/* FASE PRONTO */}
          {phase === 'ready' && (
            <div className="space-y-6 text-center py-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-950/80 to-lycoris-950/80 border border-gothic-gold/50 mx-auto flex items-center justify-center shadow-gold-glow">
                <Trophy className="w-8 h-8 text-gothic-gold" />
              </div>

              <div className="space-y-1.5">
                <h4 className="font-serif text-lg font-bold text-white">
                  Pronto para realizar o sorteio?
                </h4>
                <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
                  Os vencedores são selecionados de forma 100% aleatória entre os participantes inscritos, sem repetição, e revelados em pódio de ranking.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] uppercase tracking-wider font-bold text-zinc-400">
                  Quantidade de Ganhadores no Ranking (até 3)
                </label>
                <div className="inline-flex items-center gap-2 p-1.5 rounded-xl bg-zinc-900/90 border border-zinc-800">
                  {[1, 2, 3].map((n) => {
                    const disabled = n > participants.length;
                    const active = winnerCount === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={disabled}
                        onClick={() => setWinnerCount(n)}
                        className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                          active
                            ? 'bg-gothic-gold text-black shadow-gold-glow'
                            : disabled
                            ? 'text-zinc-600 cursor-not-allowed'
                            : 'text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        {n === 1 ? '1º Lugar' : n === 2 ? 'Top 2' : 'Top 3 (1º, 2º, 3º)'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={startRaffle}
                  disabled={participants.length === 0}
                  className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-amber-500 via-gothic-gold to-amber-400 hover:brightness-110 disabled:opacity-40 text-black font-bold text-sm shadow-gold-glow inline-flex items-center gap-2.5 transition-all"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Iniciar Sorteio Agora</span>
                </button>
              </div>
            </div>
          )}

          {/* FASE ROLETA GIRANDO */}
          {phase === 'spinning' && (
            <div className="py-10 text-center space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-950/70 border border-gothic-gold/50 text-gothic-gold text-xs font-bold uppercase tracking-widest animate-pulse">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Sorteando participantes...</span>
              </div>

              <div className="relative max-w-md mx-auto p-6 rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-950 to-amber-950/30 border border-gothic-gold/60 shadow-[0_0_40px_-8px_rgba(218,175,55,0.5)] overflow-hidden">
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-gothic-gold/10 to-transparent animate-pulse" />
                <div className="relative z-10 space-y-1">
                  <div className="font-serif text-2xl sm:text-3xl font-black text-white tracking-wide truncate">
                    {rouletteName || '...'}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-lycoris-400 truncate">
                    {rouletteUser || ''}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-zinc-500">
                Embaralhando lista de {participants.length} inscritos...
              </p>
            </div>
          )}

          {/* FASE REVELAÇÃO & PÓDIO DE RANKING */}
          {(phase === 'revealing' || phase === 'done') && (
            <div className="space-y-6">
              <div className="text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gothic-gold/15 border border-gothic-gold/50 text-gothic-gold text-[11px] font-bold uppercase tracking-widest">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {phase === 'done'
                      ? 'Ranking Oficial dos Vencedores!'
                      : 'Revelando o Ranking...'}
                  </span>
                </div>
              </div>

              {/* Pódio Animado */}
              <div
                className={`grid gap-4 items-end pt-4 ${
                  podiumSlots.length === 1
                    ? 'grid-cols-1 max-w-xs mx-auto'
                    : podiumSlots.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2 max-w-lg mx-auto'
                    : 'grid-cols-1 sm:grid-cols-3'
                }`}
              >
                {podiumSlots.map(({ rank, item }) => {
                  const isRevealed = revealedRanks.includes(rank);
                  const isFirst = rank === 1;
                  const isSecond = rank === 2;

                  const cardTheme = isFirst
                    ? 'bg-gradient-to-b from-amber-950/75 via-zinc-900/95 to-zinc-950 border-gothic-gold shadow-[0_0_45px_-8px_rgba(218,175,55,0.65)] sm:-translate-y-4 sm:min-h-[225px]'
                    : isSecond
                    ? 'bg-gradient-to-b from-slate-800/50 via-zinc-900/95 to-zinc-950 border-slate-400/60 shadow-[0_0_28px_-10px_rgba(203,213,225,0.4)] sm:min-h-[195px]'
                    : 'bg-gradient-to-b from-amber-950/45 via-zinc-900/95 to-zinc-950 border-amber-700/60 shadow-[0_0_24px_-10px_rgba(217,119,6,0.35)] sm:min-h-[175px]';

                  const badgeTheme = isFirst
                    ? 'bg-gothic-gold text-black'
                    : isSecond
                    ? 'bg-slate-300 text-zinc-950'
                    : 'bg-amber-600 text-white';

                  return (
                    <div
                      key={rank}
                      className={`relative rounded-2xl border p-5 flex flex-col items-center justify-between text-center transition-all duration-700 ${cardTheme} ${
                        isRevealed
                          ? 'opacity-100 scale-100 lycoris-podium-pop'
                          : 'opacity-15 scale-90 blur-[2px]'
                      }`}
                    >
                      <div className="space-y-2.5 w-full">
                        <div className="flex flex-col items-center gap-1.5">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center ${
                              isFirst
                                ? 'bg-gothic-gold/20 border border-gothic-gold text-gothic-gold shadow-gold-glow'
                                : isSecond
                                ? 'bg-slate-400/15 border border-slate-300/60 text-slate-200'
                                : 'bg-amber-700/20 border border-amber-600/60 text-amber-400'
                            }`}
                          >
                            {isFirst ? (
                              <Crown className="w-5 h-5" />
                            ) : (
                              <Medal className="w-5 h-5" />
                            )}
                          </div>
                          <span
                            className={`px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider ${badgeTheme}`}
                          >
                            {rank}º Lugar
                          </span>
                        </div>

                        {isRevealed ? (
                          <div className="space-y-1 pt-2">
                            <div
                              className={`font-serif font-bold break-words ${
                                isFirst
                                  ? 'text-xl text-white gold-glow'
                                  : 'text-lg text-white'
                              }`}
                            >
                              {item.name}
                            </div>
                            <div
                              className={`text-xs font-semibold break-words ${
                                isFirst ? 'text-gothic-gold' : 'text-lycoris-400'
                              }`}
                            >
                              {item.username}
                            </div>
                            {item.notes && (
                              <div className="text-[10px] text-zinc-400 line-clamp-2 pt-1">
                                {item.notes}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="py-4 text-xs text-zinc-500 font-semibold tracking-widest">
                            ???
                          </div>
                        )}
                      </div>

                      <div
                        className={`mt-4 w-full h-1.5 rounded-full ${
                          isFirst
                            ? 'bg-gradient-to-r from-amber-500 via-gothic-gold to-amber-400'
                            : isSecond
                            ? 'bg-gradient-to-r from-slate-500 via-slate-300 to-slate-500'
                            : 'bg-gradient-to-r from-amber-800 via-amber-600 to-amber-800'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Ações finais */}
              {phase === 'done' && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-4 border-t border-zinc-800/80">
                  <button
                    type="button"
                    onClick={handleCopyResult}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/50 text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-300">Resultado Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copiar Ranking</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={startRaffle}
                    className="px-4 py-2.5 rounded-xl bg-gothic-gold hover:bg-amber-400 text-black text-xs font-bold shadow-gold-glow inline-flex items-center gap-2 transition-all"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Sortear Novamente</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      clearAllTimers();
                      onClose();
                    }}
                    className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors"
                  >
                    Fechar
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
