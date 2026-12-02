"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Lock,
  Vote,
  AlertCircle,
  Share2,
  Check,
  Calendar,
} from 'lucide-react';

interface PublicPollOption {
  id: string;
  label: string;
  votes?: number;
  percentage?: number;
}

interface PublicPoll {
  id: string;
  title: string;
  description?: string;
  active?: boolean;
  closes_at?: string | null;
  show_results_before_vote?: boolean;
  banner_url?: string;
  logo_url?: string;
  accent_color?: string;
  totalVotes: number;
  myVote: {
    option_id: string;
    voter_name: string;
    created_at: string;
  } | null;
  options: PublicPollOption[];
}

interface PollSectionProps {
  pollId?: string;
}

const DEFAULT_ACCENT = '#e11d48';

function hexToRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : DEFAULT_ACCENT;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function PollSection({ pollId }: PollSectionProps) {
  const [polls, setPolls] = useState<PublicPoll[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [knownVoterName, setKnownVoterName] = useState<string | null>(null);
  const [voterNames, setVoterNames] = useState<Record<string, string>>({});
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copiedPollId, setCopiedPollId] = useState<string | null>(null);
  const [highlightedPollId, setHighlightedPollId] = useState<string | null>(null);

  const fetchPolls = async () => {
    try {
      const endpoint = pollId
        ? `/api/polls?id=${encodeURIComponent(pollId)}`
        : '/api/polls';
      const res = await fetch(endpoint, { cache: 'no-store' });
      if (res.status === 404 && pollId) {
        setNotFound(true);
        setPolls([]);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (pollId) {
          if (data?.poll) {
            setPolls([data.poll]);
            setNotFound(false);
          } else {
            setPolls([]);
            setNotFound(true);
          }
        } else if (Array.isArray(data?.polls)) {
          setPolls(data.polls);
        }
        if (typeof data?.knownVoterName === 'string' && data.knownVoterName.trim()) {
          setKnownVoterName(data.knownVoterName.trim());
        }
      }
    } catch {
      // ignora erro de rede
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    fetchPolls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollId]);

  // Na página inicial, rola suavemente até a enquete quando o link vier com ?enquete=<id> ou #enquete-<id>
  useEffect(() => {
    if (pollId || !loaded || polls.length === 0) return;
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const paramId = params.get('enquete');
    const hash = window.location.hash || '';
    const hashId = hash.startsWith('#enquete-') ? hash.replace('#enquete-', '') : '';
    const targetId = paramId || hashId;

    if (targetId && polls.some((p) => p.id === targetId)) {
      setHighlightedPollId(targetId);
      setTimeout(() => {
        const el = document.getElementById(`enquete-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 150);
    }
  }, [pollId, loaded, polls]);

  const handleCopyShareLink = async (id: string) => {
    if (typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/enquete/${id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedPollId(id);
    setTimeout(() => setCopiedPollId((curr) => (curr === id ? null : curr)), 2500);
  };

  // Modo Página Dedicada (/enquete/[id]) — carregamento ou não encontrada
  if (pollId) {
    if (!loaded) {
      return (
        <section className="relative py-12 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto z-10 w-full">
          <div className="rounded-3xl bg-zinc-950/80 border border-zinc-800/80 p-10 text-center text-sm text-zinc-400">
            Carregando enquete...
          </div>
        </section>
      );
    }
    if (notFound || polls.length === 0) {
      return (
        <section className="relative py-12 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto z-10 w-full">
          <div className="rounded-3xl bg-zinc-950/90 border border-lycoris-900/50 p-10 text-center space-y-4 backdrop-blur-md">
            <div className="w-12 h-12 rounded-full bg-lycoris-950/80 border border-lycoris-800/60 mx-auto flex items-center justify-center text-lycoris-400">
              <BarChart3 className="w-6 h-6" />
            </div>
            <h1 className="font-serif text-2xl font-bold text-white">Enquete não encontrada</h1>
            <p className="text-sm text-zinc-400">
              Esta enquete pode ter sido removida ou o link está incorreto.
            </p>
            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-sm font-semibold shadow-lycoris-glow transition-all"
              >
                <Calendar className="w-4 h-4" />
                Ir para a Página Inicial
              </Link>
            </div>
          </div>
        </section>
      );
    }
  }

  // Modo Página Inicial: oculta completamente quando não houver nenhuma enquete ativa
  if (!loaded || polls.length === 0) {
    return null;
  }

  const handleVote = async (targetPollId: string) => {
    const optionId = selectedOptions[targetPollId];
    const nameValue = (knownVoterName || voterNames[targetPollId] || '').trim();

    if (!nameValue || nameValue.length < 2) {
      setErrors((prev) => ({
        ...prev,
        [targetPollId]: 'Informe seu nome ou nick (mínimo 2 caracteres) para votar.',
      }));
      return;
    }

    if (!optionId) {
      setErrors((prev) => ({
        ...prev,
        [targetPollId]: 'Selecione uma opção antes de confirmar seu voto.',
      }));
      return;
    }

    setErrors((prev) => ({ ...prev, [targetPollId]: '' }));
    setSubmittingId(targetPollId);

    try {
      const res = await fetch('/api/polls/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poll_id: targetPollId,
          option_id: optionId,
          voter_name: nameValue,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setKnownVoterName(data?.myVote?.voter_name || nameValue);
        await fetchPolls();
      } else {
        if (typeof data?.boundName === 'string' && data.boundName) {
          setKnownVoterName(data.boundName);
        }
        setErrors((prev) => ({
          ...prev,
          [targetPollId]: data?.error || 'Não foi possível registrar seu voto.',
        }));
        if (data?.alreadyVoted) {
          await fetchPolls();
        }
      }
    } catch {
      setErrors((prev) => ({
        ...prev,
        [targetPollId]: 'Erro de conexão ao enviar seu voto.',
      }));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <section
      id="enquete"
      className="relative py-6 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto z-10 w-full"
    >
      <div className="space-y-6">
        {polls.map((poll) => {
          const isClosed = poll.active === false;
          const hasVoted = Boolean(poll.myVote);
          const showFinalResults = hasVoted || isClosed;
          const selectedOptionId = selectedOptions[poll.id] || '';
          const currentName = knownVoterName ?? (voterNames[poll.id] || '');
          const errorMsg = errors[poll.id];
          const isHighlighted = highlightedPollId === poll.id;
          const isCopied = copiedPollId === poll.id;
          const accent = /^#[0-9a-fA-F]{6}$/.test(poll.accent_color || '')
            ? (poll.accent_color as string)
            : DEFAULT_ACCENT;

          return (
            <div
              key={poll.id}
              id={`enquete-${poll.id}`}
              style={{
                borderColor: hexToRgba(accent, isHighlighted ? 0.85 : 0.45),
                boxShadow: `0 0 ${isHighlighted ? '52px -8px' : '40px -14px'} ${hexToRgba(
                  accent,
                  isHighlighted ? 0.65 : 0.35
                )}`,
              }}
              className="scroll-mt-28 relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-b from-zinc-900/90 to-zinc-950/95 border p-6 sm:p-10 backdrop-blur-md space-y-6 transition-all duration-500"
            >
              {/* Banner de Fundo Personalizado */}
              {poll.banner_url && (
                <>
                  <img
                    src={poll.banner_url}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-30"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-950/75 via-zinc-950/80 to-zinc-950/95" />
                </>
              )}

              {/* Brilho suave na cor do bloco */}
              <div
                style={{ backgroundColor: hexToRgba(accent, 0.14) }}
                className="pointer-events-none absolute -top-20 -right-20 w-60 h-60 rounded-full blur-3xl"
              />
              <div
                style={{
                  background: `linear-gradient(90deg, transparent, ${hexToRgba(accent, 0.65)}, transparent)`,
                }}
                className="pointer-events-none absolute inset-x-0 top-0 h-[1px]"
              />

              {/* Cabeçalho da Enquete */}
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  {poll.logo_url && (
                    <div
                      style={{
                        borderColor: hexToRgba(accent, 0.55),
                        boxShadow: `0 0 18px -4px ${hexToRgba(accent, 0.5)}`,
                      }}
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border bg-zinc-950/80 shrink-0"
                    >
                      <img
                        src={poll.logo_url}
                        alt={poll.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        style={{
                          backgroundColor: hexToRgba(accent, 0.18),
                          borderColor: hexToRgba(accent, 0.45),
                          color: '#f4f4f5',
                        }}
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-semibold uppercase tracking-wider"
                      >
                        <BarChart3 className="w-3.5 h-3.5" style={{ color: accent }} />
                        Enquete da Comunidade
                      </div>
                      {isClosed && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px] font-bold uppercase tracking-wider">
                          Encerrada
                        </span>
                      )}
                    </div>
                    <h2 className="font-serif text-xl sm:text-3xl font-bold text-white tracking-tight">
                      {poll.title}
                    </h2>
                    {poll.description && (
                      <p className="text-xs sm:text-sm text-zinc-300/90 max-w-2xl leading-relaxed">
                        {poll.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-xs text-zinc-300 font-medium">
                    {poll.totalVotes} {poll.totalVotes === 1 ? 'voto' : 'votos'}
                  </span>
                  {poll.closes_at && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/50 border border-gothic-gold/30 text-[11px] text-gothic-gold">
                      <Clock className="w-3 h-3" />
                      Até {new Date(poll.closes_at).toLocaleString('pt-BR')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(poll.id)}
                    title="Copiar link direto desta enquete"
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold transition-all ${
                      isCopied
                        ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                        : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white'
                    }`}
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Link copiado!
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" style={{ color: accent }} />
                        Compartilhar
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Opções de Voto */}
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {poll.options.map((opt) => {
                  const isMyChoice = poll.myVote?.option_id === opt.id;
                  const isSelected = selectedOptionId === opt.id;
                  const showBar =
                    showFinalResults ||
                    (poll.show_results_before_vote !== false && typeof opt.percentage === 'number');
                  const pct = opt.percentage ?? 0;

                  if (showFinalResults) {
                    return (
                      <div
                        key={opt.id}
                        style={
                          isMyChoice
                            ? {
                                backgroundColor: hexToRgba(accent, 0.16),
                                borderColor: hexToRgba(accent, 0.7),
                                boxShadow: `0 0 20px -6px ${hexToRgba(accent, 0.5)}`,
                              }
                            : undefined
                        }
                        className={`relative overflow-hidden rounded-xl border p-4 transition-all ${
                          isMyChoice ? '' : 'bg-zinc-900/75 border-zinc-800/90'
                        }`}
                      >
                        <div
                          className="absolute inset-y-0 left-0 transition-all duration-700"
                          style={{
                            width: `${pct}%`,
                            background: isMyChoice
                              ? `linear-gradient(90deg, ${hexToRgba(accent, 0.38)}, ${hexToRgba(
                                  accent,
                                  0.14
                                )})`
                              : 'rgba(63, 63, 70, 0.45)',
                          }}
                        />
                        <div className="relative z-10 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {isMyChoice && (
                              <CheckCircle2
                                className="w-4 h-4 shrink-0"
                                style={{ color: accent }}
                              />
                            )}
                            <span
                              className={`text-sm font-semibold truncate ${
                                isMyChoice ? 'text-white' : 'text-zinc-200'
                              }`}
                            >
                              {opt.label}
                            </span>
                          </div>
                          <span className="text-xs font-mono text-zinc-300 shrink-0">
                            {opt.votes ?? 0} ({pct}%)
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setSelectedOptions((prev) => ({ ...prev, [poll.id]: opt.id }))
                      }
                      style={
                        isSelected
                          ? {
                              backgroundColor: hexToRgba(accent, 0.18),
                              borderColor: accent,
                              boxShadow: `0 0 22px -6px ${hexToRgba(accent, 0.65)}`,
                            }
                          : undefined
                      }
                      className={`group relative overflow-hidden rounded-xl border p-4 text-left transition-all ${
                        isSelected
                          ? ''
                          : 'bg-zinc-900/75 border-zinc-800 hover:border-zinc-600 hover:bg-zinc-900/90'
                      }`}
                    >
                      {showBar && (
                        <div
                          className="absolute inset-y-0 left-0 transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: hexToRgba(accent, 0.14),
                          }}
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            style={
                              isSelected
                                ? { borderColor: accent, backgroundColor: accent }
                                : undefined
                            }
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected ? '' : 'border-zinc-600'
                            }`}
                          >
                            {isSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            )}
                          </span>
                          <span className="text-sm font-medium text-white truncate">
                            {opt.label}
                          </span>
                        </div>
                        {showBar && (
                          <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                            {pct}%
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Rodapé: Identificação por Nome + IP ou Confirmação */}
              <div className="relative z-10 pt-2 border-t border-zinc-800/70">
                {isClosed ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>Esta votação já foi encerrada. Exibindo o resultado final.</span>
                    {hasVoted && (
                      <span className="text-emerald-300 font-medium">
                        Seu voto foi registrado como{' '}
                        <strong className="text-gothic-gold">{poll.myVote?.voter_name}</strong>
                      </span>
                    )}
                  </div>
                ) : hasVoted ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 text-emerald-300 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      Voto registrado como{' '}
                      <strong className="text-gothic-gold">{poll.myVote?.voter_name}</strong>
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      Limite de 1 voto por IP vinculado ao seu nome.
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        placeholder="Seu Nome ou Nick do VRChat..."
                        value={currentName}
                        readOnly={Boolean(knownVoterName)}
                        onChange={(e) =>
                          setVoterNames((prev) => ({
                            ...prev,
                            [poll.id]: e.target.value,
                          }))
                        }
                        maxLength={60}
                        className={`w-full px-4 py-2.5 text-sm rounded-xl border text-white placeholder-zinc-500 focus:outline-none ${
                          knownVoterName
                            ? 'bg-zinc-900/60 border-gothic-gold/40 text-gothic-gold pr-36 cursor-not-allowed'
                            : 'bg-zinc-900/90 border-zinc-800 focus:border-zinc-500'
                        }`}
                      />
                      {knownVoterName && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[10px] text-gothic-gold/90 font-semibold">
                          <Lock className="w-3 h-3" /> Vinculado ao IP
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={submittingId === poll.id}
                      onClick={() => handleVote(poll.id)}
                      style={{
                        backgroundColor: accent,
                        boxShadow: `0 0 24px -4px ${hexToRgba(accent, 0.7)}`,
                      }}
                      className="px-6 py-2.5 rounded-xl hover:brightness-110 disabled:opacity-50 text-white font-semibold text-sm transition-all inline-flex items-center justify-center gap-2 shrink-0"
                    >
                      <Vote className="w-4 h-4" />
                      {submittingId === poll.id ? 'Registrando...' : 'Confirmar Voto'}
                    </button>
                  </div>
                )}

                {errorMsg && (
                  <div className="mt-3 p-3 rounded-xl bg-red-950/60 border border-red-800/70 text-xs text-red-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
