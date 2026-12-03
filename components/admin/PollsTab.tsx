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
  Palette,
  Image as ImageIcon,
  Upload,
  Pencil,
  AlertCircle,
  FileEdit,
  Globe,
  Radio,
  QrCode,
  PauseCircle,
  PlayCircle,
} from 'lucide-react';
import { PublishStatus } from '@/lib/types';
import { api, compressImageFile } from './adminApi';
import PreviewModal, { PreviewModalPayload } from './PreviewModal';

const POLL_COLOR_PRESETS = [
  { name: 'Carmesim', hex: '#e11d48' },
  { name: 'Dourado', hex: '#d4af37' },
  { name: 'Roxo', hex: '#9333ea' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Rosa', hex: '#ec4899' },
];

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
  show_on_home?: boolean;
  status?: PublishStatus;
  effectivelyActive?: boolean;
  show_results_before_vote?: boolean;
  banner_url?: string;
  logo_url?: string;
  accent_color?: string;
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
  const [editingPollId, setEditingPollId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [options, setOptions] = useState<{ id?: string; label: string }[]>([
    { label: '' },
    { label: '' },
  ]);
  const [activeOnCreate, setActiveOnCreate] = useState(true);
  const [showOnHome, setShowOnHome] = useState(true);
  const [showResultsBeforeVote, setShowResultsBeforeVote] = useState(true);
  const [closesAt, setClosesAt] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [accentColor, setAccentColor] = useState('#e11d48');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expandedVotesPollId, setExpandedVotesPollId] = useState<string | null>(null);
  const [copiedPollId, setCopiedPollId] = useState<string | null>(null);
  const [copiedObsPollId, setCopiedObsPollId] = useState<string | null>(null);
  const [obsIncludeQrMap, setObsIncludeQrMap] = useState<Record<string, boolean>>({});
  const [previewPayload, setPreviewPayload] = useState<PreviewModalPayload | null>(null);

  // Detecta opções duplicadas em tempo real (normalizadas com trim + lowercase)
  const duplicateIndices = (() => {
    const seen = new Map<string, number[]>();
    options.forEach((o, i) => {
      const norm = o.label.trim().toLowerCase();
      if (!norm) return;
      const arr = seen.get(norm) || [];
      arr.push(i);
      seen.set(norm, arr);
    });
    const dupes = new Set<number>();
    seen.forEach((idxs) => {
      if (idxs.length > 1) idxs.forEach((idx) => dupes.add(idx));
    });
    return dupes;
  })();
  const hasDuplicateOptions = duplicateIndices.size > 0;

  const isoToBrtInputValue = (iso?: string | null): string => {
    if (!iso) return '';
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return '';
    // Converte para horário de Brasília (UTC-03:00) no formato YYYY-MM-DDTHH:mm
    const brt = new Date(ms - 3 * 60 * 60 * 1000);
    return brt.toISOString().slice(0, 16);
  };

  const resetForm = () => {
    setEditingPollId(null);
    setTitle('');
    setDescription('');
    setOptions([{ label: '' }, { label: '' }]);
    setClosesAt('');
    setBannerUrl('');
    setLogoUrl('');
    setAccentColor('#e11d48');
    setActiveOnCreate(true);
    setShowOnHome(true);
    setShowResultsBeforeVote(true);
  };

  const handleStartEditPoll = (poll: AdminPollItem) => {
    setEditingPollId(poll.id);
    setTitle(poll.title || '');
    setDescription(poll.description || '');
    setOptions(
      poll.options.length >= 2
        ? poll.options.map((o) => ({ id: o.id, label: o.label }))
        : [{ label: '' }, { label: '' }]
    );
    setClosesAt(isoToBrtInputValue(poll.closes_at));
    setBannerUrl(poll.banner_url || '');
    setLogoUrl(poll.logo_url || '');
    setAccentColor(poll.accent_color || '#e11d48');
    setActiveOnCreate(Boolean(poll.active));
    setShowOnHome(poll.show_on_home !== false);
    setShowResultsBeforeVote(poll.show_results_before_vote !== false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleUploadPollImage = async (
    file: File,
    target: 'banner' | 'logo'
  ) => {
    const setBusy = target === 'banner' ? setUploadingBanner : setUploadingLogo;
    setBusy(true);
    try {
      const compressed = await compressImageFile(
        file,
        target === 'logo' ? 512 : 1600,
        target === 'logo' ? 0.85 : 0.82
      );
      const fd = new FormData();
      fd.append('file', compressed);
      fd.append('folder', 'polls');
      const res = await api('/api/upload', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.url) {
        if (target === 'banner') setBannerUrl(data.url);
        else setLogoUrl(data.url);
        showToast(target === 'banner' ? 'Banner enviado!' : 'Logo enviada!');
      } else {
        showToast(data?.error || 'Falha ao enviar imagem.');
      }
    } catch {
      showToast('Erro ao processar ou enviar imagem.');
    } finally {
      setBusy(false);
    }
  };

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

  const handleCopyObsLink = async (pollId: string) => {
    if (typeof window === 'undefined') return;
    const includeQr = Boolean(obsIncludeQrMap[pollId]);
    const obsUrl = `${window.location.origin}/overlay/enquete/${pollId}${includeQr ? '?qr=1' : ''}`;
    try {
      await navigator.clipboard.writeText(obsUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = obsUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedObsPollId(pollId);
    showToast(
      includeQr
        ? 'Link OBS (com QR Code) copiado! Use 480×600 no Browser Source.'
        : 'Link OBS copiado! Use 500×450 no Browser Source.'
    );
    setTimeout(() => setCopiedObsPollId((curr) => (curr === pollId ? null : curr)), 2500);
  };

  const canManagePoll = (poll: AdminPollItem) =>
    currentAdmin.isMaster || !poll.created_by_id || poll.created_by_id === currentAdmin.id;

  const handleAddOption = () => {
    if (options.length >= 8) {
      showToast('Máximo de 8 opções por enquete.');
      return;
    }
    setOptions((prev) => [...prev, { label: '' }]);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleOptionChange = (idx: number, value: string) => {
    setOptions((prev) =>
      prev.map((opt, i) => (i === idx ? { ...opt, label: value } : opt))
    );
  };

  const submitPollWithStatus = async (targetStatus: PublishStatus) => {
    const cleanOptions = options
      .map((o) => ({ id: o.id, label: o.label.trim() }))
      .filter((o) => o.label.length > 0);
    if (title.trim().length < 3) {
      showToast('Digite um título com pelo menos 3 caracteres.');
      return;
    }
    if (cleanOptions.length < 2) {
      showToast('Adicione pelo menos 2 opções preenchidas.');
      return;
    }
    if (hasDuplicateOptions) {
      showToast('Remova ou renomeie as opções duplicadas antes de salvar.');
      return;
    }

    setSubmitting(true);
    try {
      const isEditing = Boolean(editingPollId);
      const res = await api('/api/polls', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEditing ? { id: editingPollId } : {}),
          title: title.trim(),
          description: description.trim(),
          options: cleanOptions,
          status: targetStatus,
          active: targetStatus === 'draft' ? false : activeOnCreate,
          show_on_home: showOnHome,
          show_results_before_vote: showResultsBeforeVote,
          closes_at: closesAt || null,
          banner_url: bannerUrl.trim(),
          logo_url: logoUrl.trim(),
          accent_color: accentColor || '#e11d48',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        resetForm();
        showToast(
          targetStatus === 'draft'
            ? 'Enquete salva como rascunho (oculta no site)!'
            : isEditing
            ? 'Enquete atualizada e publicada!'
            : 'Enquete criada e publicada!'
        );
        await onReload();
      } else {
        showToast(data.error || (isEditing ? 'Erro ao atualizar enquete.' : 'Erro ao criar enquete.'));
      }
    } catch {
      showToast('Erro de conexão ao salvar enquete.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitPollWithStatus('published');
  };

  const handleTogglePollStatus = async (poll: AdminPollItem) => {
    const nextStatus: PublishStatus = poll.status === 'draft' ? 'published' : 'draft';
    try {
      const res = await api('/api/polls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: poll.id,
          status: nextStatus,
          active: nextStatus === 'published' ? true : false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          nextStatus === 'published'
            ? 'Enquete publicada e ativada na Home!'
            : 'Enquete movida para Rascunho (oculta no site).'
        );
        await onReload();
      } else {
        showToast(data.error || 'Não foi possível alterar o status.');
      }
    } catch {
      showToast('Erro de conexão.');
    }
  };

  const handleToggleActive = async (poll: AdminPollItem) => {
    try {
      const nextActive = !poll.active;
      const res = await api('/api/polls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: poll.id, active: nextActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPolls((prev) =>
          prev.map((p) =>
            p.id === poll.id
              ? { ...p, active: nextActive, effectivelyActive: nextActive }
              : p
          )
        );
        showToast(nextActive ? 'Votação retomada!' : 'Votação pausada!');
        await onReload();
      } else {
        showToast(data.error || 'Não foi possível alterar o status da votação.');
      }
    } catch {
      showToast('Erro de conexão.');
    }
  };

  const handleToggleShowOnHome = async (poll: AdminPollItem) => {
    try {
      const currentlyShown = poll.show_on_home !== false;
      const nextShowOnHome = !currentlyShown;
      const res = await api('/api/polls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: poll.id, show_on_home: nextShowOnHome }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPolls((prev) =>
          prev.map((p) =>
            p.id === poll.id ? { ...p, show_on_home: nextShowOnHome } : p
          )
        );
        showToast(
          nextShowOnHome
            ? 'Enquete visível na página inicial!'
            : 'Enquete ocultada da página inicial (continua aberta via link e OBS).'
        );
        await onReload();
      } else {
        showToast(data.error || 'Não foi possível alterar a visibilidade na Home.');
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
        if (editingPollId === pollId) resetForm();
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
      {/* Formulário de Nova Enquete / Edição */}
      <form
        onSubmit={handleCreatePoll}
        className={`lg:col-span-5 rounded-2xl bg-zinc-950/90 border p-6 space-y-4 h-fit transition-colors ${
          editingPollId ? 'border-gothic-gold/60 shadow-[0_0_24px_-8px_rgba(212,175,55,0.35)]' : 'border-zinc-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
            {editingPollId ? (
              <>
                <Pencil className="w-4 h-4 text-gothic-gold" /> Editando Enquete
              </>
            ) : (
              <>
                <Plus className="w-5 h-5 text-lycoris-500" /> Nova Enquete / Votação
              </>
            )}
          </h2>
          {editingPollId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-[11px] font-semibold text-zinc-300 transition-colors"
            >
              Cancelar edição
            </button>
          )}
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
            {options.map((opt, idx) => {
              const isDupe = duplicateIndices.has(idx);
              return (
                <div key={opt.id || idx} className="flex items-center gap-2">
                  <input
                    required
                    placeholder={`Opção ${idx + 1}`}
                    value={opt.label}
                    onChange={(e) => handleOptionChange(idx, e.target.value)}
                    maxLength={90}
                    className={`flex-1 px-3 py-2 text-sm rounded-xl border text-white placeholder-zinc-500 focus:outline-none transition-colors ${
                      isDupe
                        ? 'bg-red-950/30 border-red-500/80 focus:border-red-400'
                        : 'bg-zinc-900 border-zinc-800 focus:border-lycoris-500'
                    }`}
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
              );
            })}
            {hasDuplicateOptions && (
              <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-500/60 text-xs text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>Existem opções duplicadas destacadas em vermelho. Cada opção precisa ser única.</span>
              </div>
            )}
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

        {/* Estilização da Enquete (Opcional) */}
        <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/90 p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-gothic-gold" />
              Estilização da Enquete (opcional)
            </span>
            <span className="text-[10px] text-zinc-500">Banner • Cor • Logo</span>
          </div>

          {/* Cor do Bloco */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-zinc-400">Cor do Bloco / Destaque</label>
            <div className="flex flex-wrap items-center gap-2">
              {POLL_COLOR_PRESETS.map((preset) => {
                const selected = accentColor.toLowerCase() === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setAccentColor(preset.hex)}
                    title={preset.name}
                    style={{ backgroundColor: preset.hex }}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      selected
                        ? 'border-white scale-110 shadow-md'
                        : 'border-zinc-950 opacity-80 hover:opacity-100'
                    }`}
                  />
                );
              })}
              <label
                title="Escolher cor personalizada"
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer hover:border-zinc-600"
              >
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-4 h-4 rounded bg-transparent border-0 cursor-pointer p-0"
                />
                <span className="font-mono text-[10px] uppercase">{accentColor}</span>
              </label>
            </div>
          </div>

          {/* Banner de Fundo */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-zinc-400">Banner de Fundo</label>
            <div className="flex items-center gap-2">
              <input
                type="url"
                placeholder="URL da imagem ou envie um arquivo..."
                value={bannerUrl}
                onChange={(e) => setBannerUrl(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
              />
              <label className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-lycoris-500 text-[11px] font-semibold text-zinc-200 cursor-pointer inline-flex items-center gap-1 shrink-0 transition-colors">
                <Upload className="w-3 h-3 text-lycoris-400" />
                {uploadingBanner ? '...' : 'Enviar'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingBanner}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadPollImage(f, 'banner');
                    e.target.value = '';
                  }}
                />
              </label>
              {bannerUrl && (
                <button
                  type="button"
                  onClick={() => setBannerUrl('')}
                  title="Remover banner"
                  className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-red-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Logo da Enquete */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-zinc-400">Logo da Enquete</label>
            <div className="flex items-center gap-2">
              <input
                type="url"
                placeholder="URL da logo ou envie um arquivo..."
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
              />
              <label className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-lycoris-500 text-[11px] font-semibold text-zinc-200 cursor-pointer inline-flex items-center gap-1 shrink-0 transition-colors">
                <ImageIcon className="w-3 h-3 text-gothic-gold" />
                {uploadingLogo ? '...' : 'Enviar'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingLogo}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadPollImage(f, 'logo');
                    e.target.value = '';
                  }}
                />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl('')}
                  title="Remover logo"
                  className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-red-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Mini Pré-visualização ao vivo */}
          {(bannerUrl || logoUrl || accentColor !== '#e11d48') && (
            <div
              style={{ borderColor: `${accentColor}88` }}
              className="relative overflow-hidden rounded-xl border bg-zinc-950 p-3"
            >
              {bannerUrl && (
                <>
                  <img
                    src={bannerUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/75 to-zinc-950/85" />
                </>
              )}
              <div className="relative z-10 flex items-center gap-3">
                {logoUrl && (
                  <img
                    src={logoUrl}
                    alt="Logo"
                    style={{ borderColor: `${accentColor}99` }}
                    className="w-10 h-10 rounded-lg object-cover border shrink-0 bg-zinc-900"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <span
                    style={{ color: accentColor }}
                    className="block text-[9px] font-bold uppercase tracking-wider"
                  >
                    Prévia do Bloco
                  </span>
                  <p className="font-serif text-xs font-bold text-white truncate">
                    {title.trim() || 'Título da sua enquete'}
                  </p>
                </div>
                <span
                  style={{ backgroundColor: accentColor }}
                  className="px-2.5 py-1 rounded-md text-[10px] font-semibold text-white shrink-0"
                >
                  Votar
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showOnHome}
              onChange={(e) => setShowOnHome(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-lycoris-500 focus:ring-lycoris-500"
            />
            <span>Exibir na página inicial (Home)</span>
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

        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={submitting || hasDuplicateOptions}
              className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl disabled:opacity-50 font-semibold text-xs transition-all inline-flex items-center justify-center gap-1.5 ${
                editingPollId
                  ? 'bg-gothic-gold hover:brightness-110 text-zinc-950 shadow-[0_0_20px_-4px_rgba(212,175,55,0.55)]'
                  : 'bg-lycoris-600 hover:bg-lycoris-500 text-white shadow-lycoris-glow'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              {submitting
                ? 'Salvando...'
                : editingPollId
                ? 'Salvar e Publicar'
                : 'Publicar Enquete'}
            </button>
            <button
              type="button"
              disabled={submitting || hasDuplicateOptions}
              onClick={() => submitPollWithStatus('draft')}
              className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-amber-950/70 hover:bg-amber-900/80 disabled:opacity-50 border border-amber-500/50 text-amber-200 text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5"
            >
              <FileEdit className="w-3.5 h-3.5" />
              Salvar como Rascunho
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              setPreviewPayload({
                kind: 'poll',
                title,
                description,
                options: options.map((o) => o.label),
                banner_url: bannerUrl,
                logo_url: logoUrl,
                accent_color: accentColor,
                closes_at: closesAt || null,
              })
            }
            className="w-full py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5 text-lycoris-400" />
            Pré-visualizar Enquete
          </button>
        </div>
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
                      {poll.status === 'draft' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/90 border border-amber-500/60 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
                          <FileEdit className="w-3 h-3" />
                          Rascunho
                        </span>
                      ) : !isEffectivelyActive ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px] font-bold uppercase tracking-wider">
                          <PauseCircle className="w-3 h-3 text-amber-400" />
                          Pausada / Encerrada
                        </span>
                      ) : poll.show_on_home === false ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-950/80 border border-indigo-500/50 text-indigo-200 text-[10px] font-bold uppercase tracking-wider">
                          <EyeOff className="w-3 h-3" />
                          Ativa (Oculta da Home)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Ativa na Home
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
                      onClick={() =>
                        setPreviewPayload({
                          kind: 'poll',
                          title: poll.title,
                          description: poll.description,
                          options: poll.options.map((o) => o.label),
                          banner_url: poll.banner_url,
                          logo_url: poll.logo_url,
                          accent_color: poll.accent_color,
                          closes_at: poll.closes_at,
                          status: poll.status,
                        })
                      }
                      title="Pré-visualizar enquete"
                      className="p-2 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {poll.status !== 'draft' && (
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
                    )}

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
                          onClick={() => handleStartEditPoll(poll)}
                          title="Editar enquete"
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            editingPollId === poll.id
                              ? 'bg-amber-950/70 border-gothic-gold/70 text-gothic-gold'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-gothic-gold/60 hover:text-gothic-gold'
                          }`}
                        >
                          <Pencil className="w-3.5 h-3.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePollStatus(poll)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            poll.status === 'draft'
                              ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200 hover:bg-emerald-900/80'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-amber-500/50 hover:text-amber-200'
                          }`}
                        >
                          {poll.status === 'draft' ? (
                            <>
                              <Globe className="w-3.5 h-3.5" /> Publicar
                            </>
                          ) : (
                            <>
                              <FileEdit className="w-3.5 h-3.5" /> Rascunho
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleShowOnHome(poll)}
                          title={
                            poll.show_on_home !== false
                              ? 'Ocultar apenas da página inicial (mantém link direto e OBS ativos)'
                              : 'Mostrar novamente na página inicial'
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            poll.show_on_home !== false
                              ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-indigo-400/60 hover:text-indigo-200'
                              : 'bg-indigo-950/60 border-indigo-500/60 text-indigo-200 hover:bg-indigo-900/60'
                          }`}
                        >
                          {poll.show_on_home !== false ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" /> Ocultar
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" /> Mostrar na Home
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(poll)}
                          title={
                            poll.active
                              ? 'Pausar votação (encerra novos votos no site e no overlay)'
                              : 'Retomar votação'
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            poll.active
                              ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-amber-500/60 hover:text-amber-300'
                              : 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/60'
                          }`}
                        >
                          {poll.active ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" /> Pausar
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" /> Retomar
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

                {/* Barra OBS Studio (Browser Source) */}
                {poll.status !== 'draft' && (
                  <div className="rounded-xl bg-zinc-900/70 border border-zinc-800/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-semibold text-gothic-gold">
                        <Radio className="w-3.5 h-3.5" />
                        OBS Overlay
                      </span>
                      <span className="text-zinc-600">•</span>
                      <span>
                        Resolução recomendada:{' '}
                        <strong className="text-zinc-200 font-mono">
                          {obsIncludeQrMap[poll.id] ? '480×600' : '500×450'}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer hover:border-zinc-700 select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(obsIncludeQrMap[poll.id])}
                          onChange={(e) =>
                            setObsIncludeQrMap((prev) => ({
                              ...prev,
                              [poll.id]: e.target.checked,
                            }))
                          }
                          className="rounded border-zinc-700 bg-zinc-900 text-gothic-gold focus:ring-gothic-gold"
                        />
                        <QrCode className="w-3 h-3 text-gothic-gold" />
                        <span>Incluir QR Code</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleCopyObsLink(poll.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                          copiedObsPollId === poll.id
                            ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                            : 'bg-amber-950/50 border-gothic-gold/50 text-gothic-gold hover:bg-amber-900/50 hover:text-amber-200'
                        }`}
                      >
                        {copiedObsPollId === poll.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Link OBS Copiado!
                          </>
                        ) : (
                          <>
                            <Radio className="w-3.5 h-3.5" /> Copiar Link OBS
                          </>
                        )}
                      </button>

                      <a
                        href={`/overlay/enquete/${poll.id}${obsIncludeQrMap[poll.id] ? '?qr=1' : ''}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir prévia do overlay OBS"
                        className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}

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
      <PreviewModal payload={previewPayload} onClose={() => setPreviewPayload(null)} />
    </div>
  );
}
