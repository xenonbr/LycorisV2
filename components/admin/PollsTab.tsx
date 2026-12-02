"use client";

import React, { useState } from 'react';
import {
  BarChart3,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Users,
  ChevronDown,
  Clock,
  Lock,
  CheckCircle2,
  X,
  Link2,
  Check,
  ExternalLink,
} from 'lucide-react';
import { api } from './adminApi';

export interface AdminPollOption {
  id: string;
  label: string;
  votes?: number;
  percentage?: number;
}

export interface AdminPollVote {
  id: string;
  poll_id: string;
  option_id: string;
  option_label: string;
  voter_name: string;
  ip_tag: string;
  created_at: string;
}

export interface AdminPollItem {
  id: string;
  title: string;
  description?: string;
  options: AdminPollOption[];
  active: boolean;
  effectivelyActive?: boolean;
  show_results_before_vote?: boolean;
  created_by_id?: string;
  created_by_label?: string;
  created_at: string;
  closes_at?: string | null;
  totalVotes?: number;
  votes?: AdminPollVote[];
}

interface PollsTabProps {
  polls: AdminPollItem[];
  setPolls: React.Dispatch<React.SetStateAction<AdminPollItem[]>>;
  currentAdmin: { id: string; label: string; isMaster: boolean };
  onReload: () => Promise<void> | void;
  showToast: (msg: string) => void;
}

export default function PollsTab({
  polls,
  setPolls,
  currentAdmin,
  onReload,
  showToast,
}: PollsTabProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [activeOnCreate, setActiveOnCreate] = useState(true);
  const [showResultsBeforeVote, setShowResultsBeforeVote] = useState(true);
  const [closesAt, setClosesAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedVotesPollId, setExpandedVotesPollId] = useState<string | null>(null);
  const [copiedPollId, setCopiedPollId] = useState<string | null>(null);

  const handleCopyPollLink = async (pollId: string) => {
    if (typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/enquete/${pollId}`;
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
    setCopiedPollId(pollId);
    showToast('Link direto da enquete copiado!');
    setTimeout(() => setCopiedPollId((curr) => (curr === pollId ? null : curr)), 2500);
  };

  const canManagePoll = (poll: AdminPollItem) =>
    currentAdmin.isMaster || !poll.created_by_id || poll.created_by_id === currentAdmin.id;

  const handleAddOption = () => {
    if (options.length >= 8) {
      showToast('Máximo de 8 opções por enquete.');
      return;
    }
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleOptionChange = (idx: number, value: string) => {
    setOptions((prev) => prev.map((opt, i) => (i === idx ? value : opt)));
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
    if (title.trim().length < 3) {
      showToast('Digite um título com pelo menos 3 caracteres.');
      return;
    }
    if (cleanOptions.length < 2) {
      showToast('Adicione pelo menos 2 opções preenchidas.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api('/api/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          options: cleanOptions,
          active: activeOnCreate,
          show_results_before_vote: showResultsBeforeVote,
          closes_at: closesAt || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setTitle('');
        setDescription('');
        setOptions(['', '']);
        setClosesAt('');
        setActiveOnCreate(true);
        setShowResultsBeforeVote(true);
        showToast('Enquete criada com sucesso!');
        await onReload();
      } else {
        showToast(data.error || 'Erro ao criar enquete.');
      }
    } catch {
      showToast('Erro de conexão ao criar enquete.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (poll: AdminPollItem) => {
    try {
      const res = await api('/api/polls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: poll.id, active: !poll.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPolls((prev) =>
          prev.map((p) =>
            p.id === poll.id
              ? { ...p, active: !poll.active, effectivelyActive: !poll.active }
              : p
          )
        );
        showToast(!poll.active ? 'Enquete ativada na página inicial!' : 'Enquete ocultada!');
        await onReload();
      } else {
        showToast(data.error || 'Não foi possível alterar o status.');
      }
    } catch {
      showToast('Erro de conexão.');
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    if (!confirm('Tem certeza que deseja excluir esta enquete e todos os seus votos?')) return;
    try {
      const res = await api(`/api/polls?id=${encodeURIComponent(pollId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setPolls((prev) => prev.filter((p) => p.id !== pollId));
        showToast('Enquete removida.');
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Erro ao excluir enquete.');
      }
    } catch {
      showToast('Erro de conexão.');
    }
  };

  const handleDeleteVote = async (pollId: string, voteId: string) => {
    try {
      const res = await api(
        `/api/polls?pollId=${encodeURIComponent(pollId)}&voteId=${encodeURIComponent(voteId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        showToast('Voto removido.');
        await onReload();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Erro ao remover voto.');
      }
    } catch {
      showToast('Erro de conexão.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Formulário de Nova Enquete */}
      <form
        onSubmit={handleCreatePoll}
        className="lg:col-span-5 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-6 space-y-4 h-fit"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
            <Plus className="w-5 h-5 text-lycoris-500" /> Nova Enquete / Votação
          </h2>
        </div>

        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Quando houver pelo menos uma enquete ativa, ela aparecerá automaticamente na página inicial entre o Manifesto e os Próximos Eventos. Se não houver nenhuma ativa, a seção fica oculta.
        </p>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">Pergunta / Título da Enquete *</label>
          <input
            required
            placeholder="Ex: Qual tema vocês preferem para o próximo baile?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
          />
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">Descrição (opcional)</label>
          <textarea
            rows={2}
            placeholder="Contexto ou regras da votação..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={400}
            className="w-full px-3.5 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs text-zinc-400">Opções de Voto * (2 a 8)</label>
            {options.length < 8 && (
              <button
                type="button"
                onClick={handleAddOption}
                className="text-[11px] font-semibold text-lycoris-400 hover:text-lycoris-300 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar opção
              </button>
            )}
          </div>
          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  required
                  placeholder={`Opção ${idx + 1}`}
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  maxLength={90}
                  className="flex-1 px-3 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    title="Remover opção"
                    className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400 hover:border-red-900/60"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Encerrar automaticamente em (BRT, opcional)
          </label>
          <input
            type="datetime-local"
            value={closesAt}
            onChange={(e) => setClosesAt(e.target.value)}
            className="w-full px-3.5 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white focus:outline-none focus:border-lycoris-500"
          />
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={activeOnCreate}
              onChange={(e) => setActiveOnCreate(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-lycoris-500 focus:ring-lycoris-500"
            />
            <span>Ativar imediatamente na página inicial</span>
          </label>

          <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showResultsBeforeVote}
              onChange={(e) => setShowResultsBeforeVote(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-lycoris-500 focus:ring-lycoris-500"
            />
            <span>Mostrar porcentagens parciais antes de votar</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lycoris-glow transition-all"
        >
          {submitting ? 'Publicando...' : 'Publicar Enquete'}
        </button>
      </form>

      {/* Lista de Enquetes */}
      <div className="lg:col-span-7 space-y-4">
        <h3 className="font-serif text-lg font-bold text-white flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-gothic-gold" /> Enquetes Criadas ({polls.length})
        </h3>

        {polls.length === 0 ? (
          <div className="rounded-2xl bg-zinc-950/70 border border-zinc-800/80 p-8 text-center text-sm text-zinc-500">
            Nenhuma enquete criada ainda. Crie a primeira ao lado!
          </div>
        ) : (
          polls.map((poll) => {
            const isEffectivelyActive = poll.effectivelyActive ?? poll.active;
            const totalVotes = poll.totalVotes ?? 0;
            const votesList = poll.votes || [];
            const isVotesOpen = expandedVotesPollId === poll.id;
            const owned = canManagePoll(poll);

            return (
              <div
                key={poll.id}
                className={`rounded-2xl bg-zinc-950/90 border p-5 space-y-4 transition-all ${
                  isEffectivelyActive
                    ? 'border-emerald-500/40 shadow-[0_0_24px_-8px_rgba(16,185,129,0.3)]'
                    : 'border-zinc-800/90'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isEffectivelyActive ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Ativa na Home
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px] font-bold uppercase tracking-wider">
                          Oculta / Encerrada
                        </span>
                      )}
                      {poll.created_by_label && (
                        <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-400">
                          Criado por: <strong className="text-gothic-gold">{poll.created_by_label}</strong>
                        </span>
                      )}
                    </div>
                    <h4 className="font-serif text-base font-bold text-white">{poll.title}</h4>
                    {poll.description && (
                      <p className="text-xs text-zinc-400">{poll.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyPollLink(poll.id)}
                      title="Copiar link direto para compartilhar fora do site"
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                        copiedPollId === poll.id
                          ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                          : 'bg-lycoris-950/60 border-lycoris-700/60 text-lycoris-200 hover:bg-lycoris-900/60 hover:text-white'
                      }`}
                    >
                      {copiedPollId === poll.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Copiado!
                        </>
                      ) : (
                        <>
                          <Link2 className="w-3.5 h-3.5" /> Copiar Link
                        </>
                      )}
                    </button>

                    <a
                      href={`/enquete/${poll.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir página da enquete"
                      className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    {owned ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(poll)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            poll.active
                              ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300'
                              : 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/60'
                          }`}
                        >
                          {poll.active ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" /> Ocultar
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" /> Ativar
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePoll(poll.id)}
                          title="Excluir Enquete"
                          className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400 hover:border-red-900/60 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-500">
                        <Lock className="w-3 h-3" /> Somente criador
                      </span>
                    )}
                  </div>
                </div>

                {/* Opções e Barras de Resultado */}
                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const pct = opt.percentage ?? 0;
                    const count = opt.votes ?? 0;
                    return (
                      <div
                        key={opt.id}
                        className="relative overflow-hidden rounded-xl bg-zinc-900/80 border border-zinc-800/90 px-3.5 py-2.5"
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-gradient-to-r from-lycoris-900/50 to-lycoris-600/20 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-zinc-200">{opt.label}</span>
                          <span className="font-mono text-zinc-300 shrink-0">
                            {count} {count === 1 ? 'voto' : 'votos'} ({pct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Rodapé: Total de votos + Lista de votantes por IP */}
                <div className="pt-2 border-t border-zinc-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 text-zinc-300 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 text-lycoris-400" />
                      {totalVotes} {totalVotes === 1 ? 'voto registrado' : 'votos registrados'}
                    </span>
                    {poll.closes_at && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                        <Clock className="w-3 h-3" />
                        Fecha: {new Date(poll.closes_at).toLocaleString('pt-BR')}
                      </span>
                    )}
                  </div>

                  {votesList.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedVotesPollId(isVotesOpen ? null : poll.id)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 text-[11px] font-medium transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-gothic-gold" />
                      <span>Ver votantes ({votesList.length})</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          isVotesOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>

                {isVotesOpen && votesList.length > 0 && (
                  <div className="rounded-xl bg-black/50 border border-zinc-800/80 divide-y divide-zinc-800/60 max-h-60 overflow-y-auto">
                    {votesList.map((v) => (
                      <div
                        key={v.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-white">{v.voter_name}</span>
                          <span className="ml-2 text-[10px] font-mono text-zinc-500">
                            {v.ip_tag}
                          </span>
                          <p className="text-[11px] text-lycoris-300 truncate">
                            Votou em: {v.option_label}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-zinc-500">
                            {new Date(v.created_at).toLocaleString('pt-BR')}
                          </span>
                          {owned && (
                            <button
                              type="button"
                              onClick={() => handleDeleteVote(poll.id, v.id)}
                              title="Remover voto"
                              className="p-1 rounded text-zinc-500 hover:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
