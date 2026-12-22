"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Gift,
  Plus,
  Pencil,
  Trash2,
  Link2,
  Radio,
  Check,
  Lock,
  Unlock,
  Play,
  RotateCcw,
  RefreshCw,
  Download,
  Search,
  Users,
  Crown,
  Ban,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Palette,
  Volume2,
} from 'lucide-react';
import { Giveaway, GiveawayEntry, GiveawayStatus } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { api, escapeCsvCell } from './adminApi';

export interface AdminGiveawayItem extends Giveaway {
  entries?: GiveawayEntry[];
}

interface GiveawaysTabProps {
  giveaways: AdminGiveawayItem[];
  setGiveaways: React.Dispatch<React.SetStateAction<AdminGiveawayItem[]>>;
  onReload: () => Promise<void> | void;
  showToast: (msg: string) => void;
}

const COLOR_PRESETS = [
  { name: 'Carmesim', hex: '#E11D48' },
  { name: 'Dourado', hex: '#DAAF37' },
  { name: 'Roxo', hex: '#9333EA' },
  { name: 'Esmeralda', hex: '#10B981' },
  { name: 'Azul', hex: '#3B82F6' },
  { name: 'Rosa', hex: '#EC4899' },
];

const STATUS_META: Record<
  GiveawayStatus,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: 'Rascunho',
    badgeClass: 'bg-amber-950/80 border-amber-500/60 text-amber-300',
  },
  open: {
    label: 'Aberto',
    badgeClass: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
  },
  closed: {
    label: 'Fechado',
    badgeClass: 'bg-zinc-900 border-zinc-700 text-zinc-300',
  },
  finished: {
    label: 'Finalizado',
    badgeClass: 'bg-amber-950/60 border-gothic-gold/60 text-gothic-gold',
  },
};

export default function GiveawaysTab({
  giveaways,
  setGiveaways,
  onReload,
  showToast,
}: GiveawaysTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [prizeDescription, setPrizeDescription] = useState('');
  const [accentColor, setAccentColor] = useState('#E11D48');
  const [secretKeyword, setSecretKeyword] = useState('');
  const [status, setStatus] = useState<GiveawayStatus>('open');
  const [submitting, setSubmitting] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(
    giveaways[0]?.id || null
  );
  const [searchNick, setSearchNick] = useState('');
  const [spinningAction, setSpinningAction] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [obsSound, setObsSound] = useState(false);

  useEffect(() => {
    if (!selectedId && giveaways.length > 0) {
      setSelectedId(giveaways[0].id);
    } else if (selectedId && !giveaways.some((g) => g.id === selectedId)) {
      setSelectedId(giveaways[0]?.id || null);
    }
  }, [giveaways, selectedId]);

  const selectedGiveaway = useMemo(
    () => giveaways.find((g) => g.id === selectedId) || null,
    [giveaways, selectedId]
  );

  // Atualização em tempo real dos inscritos no painel admin
  const refreshGiveaways = useCallback(async () => {
    try {
      const res = await api('/api/giveaways?admin=1');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.giveaways)) {
          setGiveaways(data.giveaways);
        }
      }
    } catch {
      // ignora falha momentânea
    }
  }, [setGiveaways]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden) refreshGiveaways();
    }, 12000);
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase && selectedId) {
      try {
        channel = supabase
          .channel(`giveaway-events-${selectedId}`)
          .on('broadcast', { event: 'giveaway-updated' }, () => refreshGiveaways())
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'giveaway_entries',
              filter: `giveaway_id=eq.${selectedId}`,
            },
            () => refreshGiveaways()
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'giveaways',
              filter: `id=eq.${selectedId}`,
            },
            () => refreshGiveaways()
          )
          .subscribe();
      } catch {
        channel = null;
      }
    }
    return () => {
      window.clearInterval(interval);
      if (supabase && channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao encerrar canal
        }
      }
    };
  }, [selectedId, refreshGiveaways]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setPrizeDescription('');
    setAccentColor('#E11D48');
    setSecretKeyword('');
    setStatus('open');
  };

  const handleStartEdit = (g: AdminGiveawayItem) => {
    setEditingId(g.id);
    setTitle(g.title);
    setPrizeDescription(g.prize_description || '');
    setAccentColor(g.accent_color || '#E11D48');
    setSecretKeyword(g.secret_keyword || '');
    setStatus(g.status);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      showToast('Digite um título com pelo menos 3 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const isEdit = Boolean(editingId);
      const res = await api('/api/giveaways', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingId } : {}),
          title: title.trim(),
          prize_description: prizeDescription.trim(),
          accent_color: accentColor,
          secret_keyword: secretKeyword.trim() || null,
          status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        resetForm();
        if (data?.giveaway?.id) setSelectedId(data.giveaway.id);
        showToast(isEdit ? 'Sorteio atualizado!' : 'Sorteio criado!');
        await refreshGiveaways();
        await onReload();
      } else {
        showToast(data?.error || 'Erro ao salvar sorteio.');
      }
    } catch {
      showToast('Erro de conexão ao salvar sorteio.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteGiveaway = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir este sorteio e todos os seus inscritos?')) {
      return;
    }
    try {
      const res = await api(`/api/giveaways?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (editingId === id) resetForm();
        showToast('Sorteio removido.');
        await refreshGiveaways();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data?.error || 'Erro ao excluir sorteio.');
      }
    } catch {
      showToast('Erro de conexão.');
    }
  };

  const handleCopyUrl = async (key: string, url: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    showToast(toastMsg);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2400);
  };

  const handleToggleRegistrations = async (g: AdminGiveawayItem) => {
    const nextStatus: GiveawayStatus = g.status === 'open' ? 'closed' : 'open';
    try {
      const res = await api('/api/giveaways', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: g.id, status: nextStatus }),
      });
      if (res.ok) {
        showToast(
          nextStatus === 'closed'
            ? 'Inscrições travadas! Pronto para girar a roleta.'
            : 'Inscrições reabertas!'
        );
        await refreshGiveaways();
      }
    } catch {
      showToast('Erro ao alterar status do sorteio.');
    }
  };

  const handleSpinAction = async (
    giveawayId: string,
    action: 'spin' | 'reroll' | 'reset'
  ) => {
    if (
      action === 'reroll' &&
      !confirm('Desclassificar o vencedor anterior e sortear um novo vencedor?')
    ) {
      return;
    }

    setSpinningAction(true);
    try {
      const res = await api('/api/giveaways/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ giveaway_id: giveawayId, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (action === 'spin') {
          showToast(
            `Roleta girando ao vivo! (${data?.eligibleCount ?? ''} elegíveis)`
          );
        } else if (action === 'reroll') {
          showToast('Reroll disparado! Novo giro em andamento na roleta OBS.');
        } else {
          showToast('Overlay resetado para o estado inicial.');
        }
        await refreshGiveaways();
      } else {
        showToast(data?.error || 'Não foi possível executar a ação.');
      }
    } catch {
      showToast('Erro de conexão ao acionar a roleta.');
    } finally {
      setSpinningAction(false);
    }
  };

  const handleEntryStatus = async (entryId: string, nextStatus: 'eligible' | 'disqualified') => {
    try {
      const res = await api('/api/giveaways/entries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: entryId, status: nextStatus }),
      });
      if (res.ok) {
        showToast(
          nextStatus === 'disqualified'
            ? 'Participante desclassificado.'
            : 'Participante reabilitado na roleta.'
        );
        await refreshGiveaways();
      }
    } catch {
      showToast('Erro ao atualizar participante.');
    }
  };

  const handleRemoveEntry = async (entryId: string) => {
    try {
      const res = await api(`/api/giveaways/entries?id=${encodeURIComponent(entryId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast('Participante removido.');
        await refreshGiveaways();
      }
    } catch {
      showToast('Erro ao remover participante.');
    }
  };

  const handleExportCsv = (g: AdminGiveawayItem) => {
    const entries = g.entries || [];
    const header = 'Nick,Status,InscritoEm\n';
    const rows = entries
      .map((e) => {
        const nick = escapeCsvCell(e.participant_nick || '');
        const st = escapeCsvCell(e.status);
        const dt = escapeCsvCell(new Date(e.created_at).toLocaleString('pt-BR'));
        return `${nick},${st},${dt}`;
      })
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sorteio-${g.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exportado!');
  };

  const filteredEntries = useMemo(() => {
    const list = selectedGiveaway?.entries || [];
    const q = searchNick.trim().toLowerCase();
    if (!q) return list;
    return list.filter((e) => e.participant_nick.toLowerCase().includes(q));
  }, [selectedGiveaway, searchNick]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Formulário: Criar / Editar Sorteio */}
      <form
        onSubmit={handleSave}
        className={`lg:col-span-5 rounded-2xl bg-zinc-950/90 border p-6 space-y-4 h-fit transition-colors ${
          editingId
            ? 'border-gothic-gold/60 shadow-[0_0_24px_-8px_rgba(218,175,55,0.35)]'
            : 'border-zinc-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
            {editingId ? (
              <>
                <Pencil className="w-4 h-4 text-gothic-gold" /> Editando Sorteio
              </>
            ) : (
              <>
                <Plus className="w-5 h-5 text-lycoris-500" /> Novo Sorteio / Giveaway
              </>
            )}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-[11px] font-semibold text-zinc-300"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">Título do Sorteio *</label>
          <input
            required
            maxLength={140}
            placeholder="Ex: Sorteio VIP — Avatar Exclusivo Lycoris"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
          />
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">Descrição do Prêmio</label>
          <textarea
            rows={2}
            maxLength={500}
            placeholder="Ex: 1 mês de Nitro + Avatar customizado no VRChat"
            value={prizeDescription}
            onChange={(e) => setPrizeDescription(e.target.value)}
            className="w-full px-3.5 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
          />
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-gothic-gold" />
            Palavra-chave da Live (opcional)
          </label>
          <input
            maxLength={80}
            placeholder="Ex: LYCORIS2026 (deixe vazio para inscrição livre)"
            value={secretKeyword}
            onChange={(e) => setSecretKeyword(e.target.value)}
            className="w-full px-3.5 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as GiveawayStatus)}
              className="w-full px-3 py-2 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white focus:outline-none focus:border-lycoris-500"
            >
              <option value="draft">Rascunho (oculto)</option>
              <option value="open">Aberto (aceitando inscritos)</option>
              <option value="closed">Fechado (pronto p/ roleta)</option>
              <option value="finished">Finalizado</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1 flex items-center gap-1">
              <Palette className="w-3.5 h-3.5 text-gothic-gold" /> Cor da Roleta
            </label>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {COLOR_PRESETS.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => setAccentColor(p.hex)}
                  title={p.name}
                  style={{ backgroundColor: p.hex }}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    accentColor.toUpperCase() === p.hex
                      ? 'border-white scale-110'
                      : 'border-zinc-950 opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer p-0"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all disabled:opacity-50 ${
            editingId
              ? 'bg-gothic-gold text-zinc-950 hover:brightness-110'
              : 'bg-lycoris-600 hover:bg-lycoris-500 text-white shadow-lycoris-glow'
          }`}
        >
          {submitting
            ? 'Salvando...'
            : editingId
            ? 'Salvar Alterações'
            : 'Criar Sorteio'}
        </button>

        {/* Seletor rápido de sorteios criados */}
        <div className="pt-3 border-t border-zinc-800/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Sorteios Criados ({giveaways.length})
            </span>
          </div>

          {giveaways.length === 0 ? (
            <p className="text-xs text-zinc-500 py-3 text-center">
              Nenhum sorteio criado ainda.
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {giveaways.map((g) => {
                const isSelected = g.id === selectedId;
                const meta = STATUS_META[g.status] || STATUS_META.draft;
                return (
                  <div
                    key={g.id}
                    onClick={() => setSelectedId(g.id)}
                    className={`cursor-pointer rounded-xl p-3 border transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-lycoris-950/35 border-lycoris-500/70'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          {g.eligible_count ?? 0} elegíveis
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-white truncate">{g.title}</p>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleStartEdit(g)}
                        title="Editar"
                        className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGiveaway(g.id)}
                        title="Excluir"
                        className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </form>

      {/* Painel de Controle de Live + Lista de Participantes */}
      <div className="lg:col-span-7 space-y-5">
        {!selectedGiveaway ? (
          <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-10 text-center space-y-2">
            <Gift className="w-10 h-10 text-zinc-600 mx-auto" />
            <p className="font-serif text-base font-bold text-zinc-300">
              Selecione ou crie um sorteio ao lado
            </p>
            <p className="text-xs text-zinc-500">
              Os controles da roleta ao vivo e a lista de participantes aparecerão aqui.
            </p>
          </div>
        ) : (
          <>
            {/* Controles de Live */}
            <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase ${
                        (STATUS_META[selectedGiveaway.status] || STATUS_META.draft).badgeClass
                      }`}
                    >
                      {(STATUS_META[selectedGiveaway.status] || STATUS_META.draft).label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-300 font-semibold">
                      Overlay: <strong className="text-gothic-gold uppercase">{selectedGiveaway.spin_state}</strong>
                    </span>
                    {selectedGiveaway.requires_keyword && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/60 border border-gothic-gold/40 text-[10px] text-gothic-gold">
                        <KeyRound className="w-3 h-3" />
                        Palavra-chave ativa
                      </span>
                    )}
                  </div>
                  <h3 className="font-serif text-xl font-bold text-white">
                    {selectedGiveaway.title}
                  </h3>
                  {selectedGiveaway.prize_description && (
                    <p className="text-xs text-zinc-400">{selectedGiveaway.prize_description}</p>
                  )}
                </div>

                {selectedGiveaway.winner_nick && (
                  <div className="px-3.5 py-2 rounded-xl bg-amber-950/45 border border-gothic-gold/60 text-right">
                    <span className="block text-[10px] uppercase tracking-wider text-gothic-gold font-bold">
                      Último Sorteado
                    </span>
                    <span className="font-serif text-sm font-bold text-white flex items-center gap-1.5">
                      <Crown className="w-4 h-4 text-gothic-gold" />
                      {selectedGiveaway.winner_nick}
                    </span>
                  </div>
                )}
              </div>

              {/* Links de Compartilhamento & OBS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyUrl(
                        `signup-${selectedGiveaway.id}`,
                        `${origin}/sorteio/${selectedGiveaway.id}`,
                        'Link de inscrição copiado!'
                      )
                    }
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                      copiedKey === `signup-${selectedGiveaway.id}`
                        ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                        : 'bg-lycoris-950/60 border-lycoris-700/60 text-lycoris-200 hover:bg-lycoris-900/70 hover:text-white'
                    }`}
                  >
                    {copiedKey === `signup-${selectedGiveaway.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Link Copiado!
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" /> Copiar Link de Inscrição
                      </>
                    )}
                  </button>
                  <a
                    href={`/sorteio/${selectedGiveaway.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Abrir página de inscrição"
                    className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyUrl(
                        `obs-${selectedGiveaway.id}`,
                        `${origin}/overlay/sorteio/${selectedGiveaway.id}${obsSound ? '?sound=1' : ''}`,
                        'Link da Roleta OBS copiado! Recomendado: 700×700 no Browser Source.'
                      )
                    }
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                      copiedKey === `obs-${selectedGiveaway.id}`
                        ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                        : 'bg-amber-950/50 border-gothic-gold/50 text-gothic-gold hover:bg-amber-900/60'
                    }`}
                  >
                    {copiedKey === `obs-${selectedGiveaway.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Link OBS Copiado!
                      </>
                    ) : (
                      <>
                        <Radio className="w-3.5 h-3.5" /> Copiar Link da Roleta OBS
                      </>
                    )}
                  </button>
                  <a
                    href={`/overlay/sorteio/${selectedGiveaway.id}${obsSound ? '?sound=1' : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Abrir prévia da roleta OBS"
                    className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 bg-zinc-900/60 border border-zinc-800/80 rounded-xl px-3 py-2">
                <span>
                  Resolução recomendada no OBS:{' '}
                  <strong className="text-zinc-200 font-mono">700×700</strong> (Browser Source)
                </span>
                <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={obsSound}
                    onChange={(e) => setObsSound(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-900 text-gothic-gold"
                  />
                  <Volume2 className="w-3.5 h-3.5 text-gothic-gold" />
                  Incluir som leve (?sound=1)
                </label>
              </div>

              {/* Botões de Ação ao Vivo */}
              <div className="pt-2 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={spinningAction || (selectedGiveaway.eligible_count ?? 0) === 0}
                  onClick={() => handleSpinAction(selectedGiveaway.id, 'spin')}
                  className="sm:col-span-2 py-3 px-4 rounded-xl bg-gradient-to-r from-lycoris-600 via-lycoris-500 to-amber-500 hover:brightness-110 disabled:opacity-45 text-white font-bold text-sm shadow-lycoris-glow flex items-center justify-center gap-2 transition-all"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {spinningAction
                    ? 'Acionando Roleta...'
                    : `Girar Roleta (${selectedGiveaway.eligible_count ?? 0} elegíveis)`}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleRegistrations(selectedGiveaway)}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all ${
                    selectedGiveaway.status === 'open'
                      ? 'bg-zinc-900 border-amber-500/50 text-amber-200 hover:bg-amber-950/60'
                      : 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/60'
                  }`}
                >
                  {selectedGiveaway.status === 'open' ? (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Fechar Inscrições
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5" /> Reabrir Inscrições
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={spinningAction || !selectedGiveaway.winner_entry_id}
                  onClick={() => handleSpinAction(selectedGiveaway.id, 'reroll')}
                  className="py-2.5 px-3 rounded-xl bg-amber-950/50 hover:bg-amber-900/70 disabled:opacity-40 border border-gothic-gold/55 text-gothic-gold text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sortear Novo Vencedor (Reroll)
                </button>

                <button
                  type="button"
                  disabled={spinningAction}
                  onClick={() => handleSpinAction(selectedGiveaway.id, 'reset')}
                  className="sm:col-span-2 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Resetar Overlay (Limpar Vencedor da Tela)
                </button>
              </div>
            </div>

            {/* Lista de Participantes em Tempo Real */}
            <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-serif text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-gothic-gold" />
                  Participantes ({selectedGiveaway.entries?.length ?? 0})
                </h4>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const count = selectedGiveaway.entries?.length ?? 0;
                      if (count === 0) return;
                      if (
                        !confirm(
                          `Tem certeza que deseja apagar TODOS os ${count} participantes de "${selectedGiveaway.title}"?`
                        )
                      ) {
                        return;
                      }
                      try {
                        const res = await api(
                          `/api/giveaways/entries?giveaway_id=${encodeURIComponent(
                            selectedGiveaway.id
                          )}&all=1`,
                          { method: 'DELETE' }
                        );
                        if (res.ok) {
                          showToast('Todos os participantes foram apagados!');
                          await refreshGiveaways();
                        } else {
                          const d = await res.json().catch(() => ({}));
                          showToast(d?.error || 'Erro ao apagar participantes.');
                        }
                      } catch {
                        showToast('Erro de conexão ao apagar participantes.');
                      }
                    }}
                    disabled={(selectedGiveaway.entries?.length ?? 0) === 0}
                    className="px-3 py-1.5 rounded-lg bg-rose-950/75 hover:bg-rose-900/80 disabled:opacity-40 border border-rose-500/50 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Apagar todos
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCsv(selectedGiveaway)}
                    disabled={(selectedGiveaway.entries?.length ?? 0) === 0}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-gothic-gold" />
                    Exportar CSV
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar participante por nick..."
                  value={searchNick}
                  onChange={(e) => setSearchNick(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
              </div>

              {filteredEntries.length === 0 ? (
                <div className="rounded-xl bg-black/40 border border-zinc-800/70 p-6 text-center text-xs text-zinc-500">
                  {searchNick
                    ? 'Nenhum participante encontrado para esta busca.'
                    : 'Nenhum participante inscrito ainda. Compartilhe o link de inscrição na live!'}
                </div>
              ) : (
                <div className="rounded-xl bg-black/40 border border-zinc-800/80 divide-y divide-zinc-800/60 max-h-80 overflow-y-auto">
                  {filteredEntries.map((entry, idx) => {
                    const isWinner = selectedGiveaway.winner_entry_id === entry.id;
                    const isDisqualified = entry.status === 'disqualified';
                    return (
                      <div
                        key={entry.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[10px] font-mono text-zinc-500 w-6 shrink-0">
                            #{idx + 1}
                          </span>
                          <span
                            className={`font-semibold truncate ${
                              isDisqualified
                                ? 'line-through text-zinc-500'
                                : isWinner
                                ? 'text-gothic-gold'
                                : 'text-zinc-100'
                            }`}
                          >
                            {entry.participant_nick}
                          </span>
                          {isWinner && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/60 text-[10px] font-bold text-gothic-gold shrink-0">
                              Sorteado
                            </span>
                          )}
                          {isDisqualified && (
                            <span className="px-2 py-0.5 rounded-full bg-red-950/70 border border-red-700/60 text-[10px] font-bold text-red-300 shrink-0">
                              Desclassificado
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="hidden sm:inline text-[10px] text-zinc-500 mr-1">
                            {new Date(entry.created_at).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleEntryStatus(
                                entry.id,
                                isDisqualified ? 'eligible' : 'disqualified'
                              )
                            }
                            title={
                              isDisqualified
                                ? 'Reabilitar participante'
                                : 'Desclassificar participante'
                            }
                            className={`p-1.5 rounded-lg border transition-colors ${
                              isDisqualified
                                ? 'bg-emerald-950/40 border-emerald-800 text-emerald-400 hover:bg-emerald-900/60'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-amber-300 hover:border-amber-700'
                            }`}
                          >
                            {isDisqualified ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <Ban className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveEntry(entry.id)}
                            title="Remover inscrição"
                            className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400 hover:border-red-900"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
