"use client";

import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Lock, Vote, AlertCircle } from 'lucide-react';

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
  closes_at?: string | null;
  show_results_before_vote?: boolean;
  totalVotes: number;
  myVote: {
    option_id: string;
    voter_name: string;
    created_at: string;
  } | null;
  options: PublicPollOption[];
}

export default function PollSection() {
  const [polls, setPolls] = useState<PublicPoll[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [knownVoterName, setKnownVoterName] = useState<string | null>(null);
  const [voterNames, setVoterNames] = useState<Record<string, string>>({});
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const fetchPolls = async () => {
    try {
      const res = await fetch('/api/polls', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.polls)) {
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
  }, []);

  // Oculta completamente quando não houver nenhuma enquete ativa
  if (!loaded || polls.length === 0) {
    return null;
  }

  const handleVote = async (pollId: string) => {
    const optionId = selectedOptions[pollId];
    const nameValue = (knownVoterName || voterNames[pollId] || '').trim();

    if (!nameValue || nameValue.length < 2) {
      setErrors((prev) => ({
        ...prev,
        [pollId]: 'Informe seu nome ou nick (mínimo 2 caracteres) para votar.',
      }));
      return;
    }

    if (!optionId) {
      setErrors((prev) => ({
        ...prev,
        [pollId]: 'Selecione uma opção antes de confirmar seu voto.',
      }));
      return;
    }

    setErrors((prev) => ({ ...prev, [pollId]: '' }));
    setSubmittingId(pollId);

    try {
      const res = await fetch('/api/polls/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poll_id: pollId,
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
          [pollId]: data?.error || 'Não foi possível registrar seu voto.',
        }));
        if (data?.alreadyVoted) {
          await fetchPolls();
        }
      }
    } catch {
      setErrors((prev) => ({
        ...prev,
        [pollId]: 'Erro de conexão ao enviar seu voto.',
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
          const hasVoted = Boolean(poll.myVote);
          const selectedOptionId = selectedOptions[poll.id] || '';
          const currentName = knownVoterName ?? (voterNames[poll.id] || '');
          const errorMsg = errors[poll.id];

          return (
            <div
              key={poll.id}
              className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-b from-zinc-900/85 to-zinc-950/95 border border-lycoris-800/50 p-6 sm:p-10 shadow-[0_0_40px_-14px_rgba(225,29,72,0.35)] backdrop-blur-md space-y-6"
            >
              <div className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-lycoris-600/10 blur-3xl" />

              {/* Cabeçalho da Enquete */}
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-lycoris-950/90 border border-lycoris-800/70 text-lycoris-300 text-[11px] font-semibold uppercase tracking-wider">
                    <BarChart3 className="w-3.5 h-3.5 text-lycoris-400" />
                    Enquete da Comunidade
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
                </div>
              </div>

              {/* Opções de Voto */}
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {poll.options.map((opt) => {
                  const isMyChoice = poll.myVote?.option_id === opt.id;
                  const isSelected = selectedOptionId === opt.id;
                  const showBar =
                    hasVoted ||
                    (poll.show_results_before_vote !== false && typeof opt.percentage === 'number');
                  const pct = opt.percentage ?? 0;

                  if (hasVoted) {
                    return (
                      <div
                        key={opt.id}
                        className={`relative overflow-hidden rounded-xl border p-4 transition-all ${
                          isMyChoice
                            ? 'bg-lycoris-950/40 border-lycoris-500/70 shadow-[0_0_20px_-6px_rgba(225,29,72,0.5)]'
                            : 'bg-zinc-900/70 border-zinc-800/90'
                        }`}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 transition-all duration-700 ${
                            isMyChoice
                              ? 'bg-gradient-to-r from-lycoris-600/35 to-lycoris-500/15'
                              : 'bg-zinc-800/45'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {isMyChoice && (
                              <CheckCircle2 className="w-4 h-4 text-lycoris-400 shrink-0" />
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
                      className={`group relative overflow-hidden rounded-xl border p-4 text-left transition-all ${
                        isSelected
                          ? 'bg-lycoris-950/45 border-lycoris-500 shadow-[0_0_22px_-6px_rgba(225,29,72,0.65)]'
                          : 'bg-zinc-900/70 border-zinc-800 hover:border-lycoris-700/60 hover:bg-zinc-900'
                      }`}
                    >
                      {showBar && (
                        <div
                          className="absolute inset-y-0 left-0 bg-lycoris-900/20 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-lycoris-400 bg-lycoris-500'
                                : 'border-zinc-600 group-hover:border-lycoris-400'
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
                {hasVoted ? (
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
                            : 'bg-zinc-900/90 border-zinc-800 focus:border-lycoris-500'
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
                      className="px-6 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lycoris-glow transition-all inline-flex items-center justify-center gap-2 shrink-0"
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
