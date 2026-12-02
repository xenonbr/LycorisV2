"use client";

import React, { useRef, useState } from 'react';
import {
  Plus,
  Upload,
  CheckCircle2,
  Sparkles,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Trash2,
  HeartHandshake,
  ExternalLink,
  Check,
  X,
} from 'lucide-react';
import {
  Supporter,
  SupporterApplication,
  SupporterBadgeIcon,
  SupporterCrystalStyle,
} from '@/lib/types';
import {
  SUPPORTER_BADGE_ICONS,
  resolveSupporterBadgeIcon,
  renderSupporterBadgeIcon,
} from '@/lib/supporterUI';
import {
  SUPPORTER_COLOR_OPTIONS,
  api,
  compressImageFile,
  formatBytes,
  getSupporterCrystalStyle,
} from './adminApi';

const EMPTY_SUPPORTER = {
  name: '',
  url: '',
  tagline: '',
  role: 'Apoiador',
  avatar: '',
  banner_url: '',
  is_owner: false,
  is_gold_crystal: false,
  crystal_style: 'none' as SupporterCrystalStyle,
  crystal_color: '#e11d48',
  badge_icon: 'none' as SupporterBadgeIcon,
};

interface SupportersTabProps {
  supporters: Supporter[];
  setSupporters: React.Dispatch<React.SetStateAction<Supporter[]>>;
  isMasterUnlocked: boolean;
  applications: SupporterApplication[];
  setApplications: React.Dispatch<React.SetStateAction<SupporterApplication[]>>;
  onReload: () => Promise<void> | void;
  showToast: (msg: string) => void;
}

export default function SupportersTab({
  supporters,
  setSupporters,
  isMasterUnlocked,
  applications,
  setApplications,
  onReload,
  showToast,
}: SupportersTabProps) {
  const [supporterForm, setSupporterForm] = useState(EMPTY_SUPPORTER);
  const [editingSupporterId, setEditingSupporterId] = useState<string | null>(null);
  const [approvingApp, setApprovingApp] = useState<SupporterApplication | null>(null);
  const [processingAppId, setProcessingAppId] = useState<string | null>(null);
  const [draggedSupporterId, setDraggedSupporterId] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingSupporterBanner, setUploadingSupporterBanner] = useState(false);
  const [supporterBannerStats, setSupporterBannerStats] = useState<string | null>(null);
  const formCardRef = useRef<HTMLDivElement | null>(null);

  const handleStartApproveApplication = (app: SupporterApplication) => {
    setApprovingApp(app);
    setEditingSupporterId(null);
    setSupporterBannerStats(null);
    setSupporterForm({
      name: app.name,
      url: app.url,
      tagline: app.tagline || '',
      role: app.role || 'Criador Parceiro',
      avatar: app.avatar || '',
      banner_url: app.banner_url || '',
      is_owner: false,
      is_gold_crystal: false,
      crystal_style: 'none',
      crystal_color: '#e11d48',
      badge_icon: 'none',
    });
    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleRejectApplication = async (app: SupporterApplication) => {
    if (!confirm(`Recusar e remover a solicitação de filiação de "${app.name}"?`)) return;
    setProcessingAppId(app.id);
    try {
      const res = await api('/api/supporters/applications?id=' + encodeURIComponent(app.id), {
        method: 'DELETE',
      });
      if (res.ok) {
        setApplications((prev) => prev.filter((a) => a.id !== app.id));
        if (approvingApp?.id === app.id) {
          setApprovingApp(null);
          setSupporterForm(EMPTY_SUPPORTER);
        }
        showToast(`Solicitação de "${app.name}" recusada.`);
      } else {
        showToast('Erro ao recusar solicitação');
      }
    } catch {
      showToast('Erro de conexão ao recusar solicitação');
    } finally {
      setProcessingAppId(null);
    }
  };

  const handleSupporterAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const compressed = await compressImageFile(file, 512, 0.85);
      const formData = new FormData();
      formData.append('file', compressed);
      formData.append('folder', 'supporters');
      const res = await api('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no upload');
      setSupporterForm((prev) => ({ ...prev, avatar: data.url }));
      showToast('Logo comprimida e enviada!');
    } catch (err: any) {
      showToast(err.message || 'Erro ao enviar logo');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSupporterBannerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSupporterBanner(true);
    setSupporterBannerStats('Comprimindo imagem de fundo...');
    try {
      const originalSize = file.size;
      const compressed = await compressImageFile(file, 1280, 0.8);
      const savedPct = Math.max(0, Math.round((1 - compressed.size / originalSize) * 100));

      const formData = new FormData();
      formData.append('file', compressed);
      formData.append('folder', 'supporters');
      const res = await api('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no upload');

      setSupporterForm((prev) => ({ ...prev, banner_url: data.url }));
      setSupporterBannerStats(
        `Comprimido: ${formatBytes(originalSize)} → ${formatBytes(compressed.size)} (WebP, -${savedPct}%)`
      );
      showToast('Plano de fundo do apoiador comprimido e enviado!');
    } catch (err: any) {
      setSupporterBannerStats(null);
      showToast(err.message || 'Erro ao enviar plano de fundo');
    } finally {
      setUploadingSupporterBanner(false);
      e.target.value = '';
    }
  };

  const handleSaveSupporter = async (e: React.FormEvent) => {
    e.preventDefault();
    const editing = editingSupporterId;
    try {
      const res = await api('/api/supporters', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { ...supporterForm, id: editing } : supporterForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Erro ao salvar apoiador');
        return;
      }
      if (approvingApp) {
        await api('/api/supporters/applications?id=' + encodeURIComponent(approvingApp.id), {
          method: 'DELETE',
        });
        setApplications((prev) => prev.filter((a) => a.id !== approvingApp.id));
      }
      const approvedName = approvingApp?.name;
      setSupporterForm(EMPTY_SUPPORTER);
      setEditingSupporterId(null);
      setApprovingApp(null);
      setSupporterBannerStats(null);
      await onReload();
      showToast(
        approvedName
          ? `Filiação de "${approvedName}" aprovada e ativada no site!`
          : editing
          ? 'Apoiador atualizado!'
          : 'Apoiador cadastrado!'
      );
    } catch {
      showToast('Erro ao salvar apoiador');
    }
  };

  const handleEditSupporter = (s: Supporter) => {
    setEditingSupporterId(s.id || null);
    setSupporterBannerStats(null);
    const style = getSupporterCrystalStyle(s);
    const icon = resolveSupporterBadgeIcon(s);
    setSupporterForm({
      name: s.name,
      url: s.url,
      tagline: s.tagline || '',
      role: s.role || 'Apoiador',
      avatar: s.avatar || '',
      banner_url: s.banner_url || '',
      is_owner: style === 'crimson',
      is_gold_crystal: style === 'gold',
      crystal_style: style,
      crystal_color: s.crystal_color || '#e11d48',
      badge_icon: icon,
    });
  };

  const persistSupportersOrder = async (nextList: Supporter[], toastMsg?: string) => {
    setSupporters(nextList);
    try {
      const res = await api('/api/supporters', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order: nextList.map((s) => s.id).filter(Boolean),
        }),
      });
      if (res.ok && toastMsg) showToast(toastMsg);
    } catch {
      showToast('Erro ao salvar ordem dos apoiadores');
    }
  };

  const handleMoveSupporter = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= supporters.length) return;
    const next = [...supporters];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    await persistSupportersOrder(next, 'Ordem de exibição dos parceiros atualizada!');
  };

  const handleDropSupporter = async (targetId?: string) => {
    if (!targetId || !draggedSupporterId || draggedSupporterId === targetId) {
      setDraggedSupporterId(null);
      return;
    }
    const fromIdx = supporters.findIndex((s) => s.id === draggedSupporterId);
    const toIdx = supporters.findIndex((s) => s.id === targetId);
    setDraggedSupporterId(null);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...supporters];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await persistSupportersOrder(next, 'Ordem de exibição dos parceiros atualizada!');
  };

  const handleDeleteSupporter = async (id?: string) => {
    if (!id || !confirm('Remover este apoiador do site?')) return;
    const res = await api('/api/supporters?id=' + id, { method: 'DELETE' });
    if (res.ok) {
      setSupporters((prev) => prev.filter((s) => s.id !== id));
      showToast('Apoiador removido');
    } else {
      showToast('Erro ao remover apoiador');
    }
  };

  return (
    <div className="space-y-8">
      {/* Solicitações de Filiação de Criadores (Exclusivo Admin Mestre) */}
      {isMasterUnlocked && (
        <div className="rounded-2xl bg-zinc-950/90 border border-gothic-gold/40 backdrop-blur-md overflow-hidden">
          <div className="p-5 bg-gradient-to-r from-amber-950/35 via-zinc-950 to-lycoris-950/30 border-b border-zinc-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-gothic-gold" />
                <span>Solicitações de Filiação de Criadores ({applications.length})</span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Pedidos enviados pelo botão público &ldquo;Solicitar Filiação de Criador&rdquo;. Analise as respostas e clique em <strong>Aceitar e Completar Cadastro</strong> para escolher cor, ícone e ativar no site.
              </p>
            </div>
          </div>

          {applications.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Nenhuma solicitação de filiação pendente no momento.
            </div>
          ) : (
            <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
              {applications.map((app) => {
                const isSelectedForApproval = approvingApp?.id === app.id;
                return (
                  <div
                    key={app.id}
                    className={`rounded-2xl border p-4 space-y-3.5 transition-all ${
                      isSelectedForApproval
                        ? 'bg-amber-950/20 border-gothic-gold shadow-gold-glow'
                        : 'bg-zinc-900/65 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {app.avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={app.avatar}
                            alt={app.name}
                            className="w-11 h-11 rounded-full object-cover border border-gothic-gold/60 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-zinc-950 border border-zinc-700 flex items-center justify-center text-gothic-gold shrink-0">
                            <Sparkles className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-serif font-bold text-base text-white truncate">
                              {app.name}
                            </span>
                            {app.role && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-950 border border-gothic-gold/40 text-gothic-gold font-semibold">
                                {app.role}
                              </span>
                            )}
                          </div>
                          <a
                            href={app.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-lycoris-400 hover:underline inline-flex items-center gap-1 truncate max-w-full"
                          >
                            <span className="truncate">{app.url}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <div className="text-[10px] text-zinc-500">
                            Enviado em {new Date(app.created_at).toLocaleString('pt-BR')}
                          </div>
                        </div>
                      </div>
                    </div>

                    {app.banner_url && (
                      <div className="relative h-16 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={app.banner_url}
                          alt="Banner enviado"
                          className="absolute inset-0 w-full h-full object-cover scale-105 blur-[2px] opacity-65"
                        />
                        <span className="relative z-10 text-[10px] font-semibold text-zinc-200 bg-black/70 px-2 py-0.5 rounded-full border border-zinc-700">
                          Banner enviado pelo criador
                        </span>
                      </div>
                    )}

                    <div className="space-y-2 text-xs bg-zinc-950/75 border border-zinc-800/80 rounded-xl p-3">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                          1. Como nos conheceu?
                        </span>
                        <p className="text-zinc-200 mt-0.5">{app.how_found}</p>
                      </div>
                      <div className="pt-1.5 border-t border-zinc-800/70">
                        <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                          2. Por que quer participar como filiado?
                        </span>
                        <p className="text-zinc-200 mt-0.5">{app.why_join}</p>
                      </div>
                      <div className="pt-1.5 border-t border-zinc-800/70">
                        <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                          3. Ajudará nossa comunidade a crescer?
                        </span>
                        <p className="text-zinc-200 mt-0.5">{app.will_help_grow}</p>
                      </div>
                      {app.tagline && (
                        <div className="pt-1.5 border-t border-zinc-800/70">
                          <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                            Descrição sugerida
                          </span>
                          <p className="text-zinc-300 mt-0.5">{app.tagline}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={processingAppId === app.id}
                        onClick={() => handleStartApproveApplication(app)}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        <span>Aceitar e Completar Cadastro</span>
                      </button>
                      <button
                        type="button"
                        disabled={processingAppId === app.id}
                        onClick={() => handleRejectApplication(app)}
                        className="py-2 px-3 rounded-xl bg-red-950/70 hover:bg-red-900 disabled:opacity-40 border border-red-800 text-red-200 text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Recusar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div
        ref={formCardRef}
        className="lg:col-span-5 p-6 rounded-2xl bg-zinc-950/85 border border-zinc-800/90 backdrop-blur-md space-y-4 h-fit"
      >
        <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-gothic-gold" />
          {approvingApp
            ? `Completar Filiação: ${approvingApp.name}`
            : editingSupporterId
            ? 'Editar Apoiador'
            : 'Novo Apoiador'}
        </h2>
        {approvingApp && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-gothic-gold/50 text-xs text-amber-200 space-y-1">
            <p className="font-semibold text-gothic-gold">
              Aprovando solicitação de {approvingApp.name}
            </p>
            <p className="text-[11px] text-zinc-300">
              Os dados enviados já foram carregados abaixo. Complete o cargo, descrição, cor Cristal Glass e ícone, e clique em <strong>Aprovar e Ativar Apoiador</strong>.
            </p>
          </div>
        )}
        <form onSubmit={handleSaveSupporter} className="space-y-3">
          {([
            ['name', 'Nome', 'Ex: LupratuVR', 'text', true],
            ['url', 'Link do projeto (URL)', 'https://...', 'url', true],
            ['role', 'Título / Papel', 'Ex: Parceira Criativa', 'text', true],
            ['tagline', 'Descrição curta', 'Ex: Vtuber & Streamer.', 'text', false],
            ['avatar', 'Imagem / Logo (URL, opcional)', 'https://...', 'url', false],
          ] as const).map(([key, label, ph, type, req]) => (
            <div key={key}>
              <label className="block text-xs text-zinc-400 mb-1">{label}</label>
              <input
                type={type}
                required={req}
                placeholder={ph}
                value={supporterForm[key]}
                onChange={(e) => setSupporterForm({ ...supporterForm, [key]: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
              {key === 'avatar' && (
                <label className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-lycoris-300 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAvatar ? 'Comprimindo...' : 'Ou enviar logo do PC'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingAvatar}
                    onChange={handleSupporterAvatarFile}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          ))}

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs text-zinc-400">
                Plano de Fundo do Card na Página de Apoiadores (Desfocado, opcional)
              </label>
              {supporterForm.banner_url && (
                <button
                  type="button"
                  onClick={() => {
                    setSupporterForm({ ...supporterForm, banner_url: '' });
                    setSupporterBannerStats(null);
                  }}
                  className="text-[11px] text-red-400 hover:underline"
                >
                  Remover fundo
                </button>
              )}
            </div>

            <label className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border border-dashed border-gothic-gold/50 hover:border-gothic-gold bg-zinc-900/60 hover:bg-zinc-900 cursor-pointer transition-colors text-center">
              <Upload className="w-4 h-4 text-gothic-gold" />
              <span className="text-xs font-semibold text-zinc-200">
                {uploadingSupporterBanner
                  ? 'Comprimindo e enviando...'
                  : 'Enviar plano de fundo do PC (WebP automático)'}
              </span>
              <span className="text-[10px] text-zinc-500">
                Exibido apenas na página /apoiadores (o carrossel mantém o padrão)
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingSupporterBanner}
                onChange={handleSupporterBannerFile}
                className="hidden"
              />
            </label>

            {supporterBannerStats && (
              <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{supporterBannerStats}</span>
              </p>
            )}

            <input
              type="url"
              placeholder="Ou cole a URL da imagem de fundo..."
              value={supporterForm.banner_url}
              onChange={(e) => setSupporterForm({ ...supporterForm, banner_url: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />

            {supporterForm.banner_url && (
              <div className="relative h-20 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={supporterForm.banner_url}
                  alt="Prévia do fundo do apoiador"
                  className="absolute inset-0 w-full h-full object-cover scale-105 blur-[2.4px] opacity-60"
                />
                <span className="relative z-10 text-[11px] font-semibold text-zinc-200 bg-black/65 px-2.5 py-1 rounded-full border border-zinc-700">
                  Prévia do Fundo Desfocado (/apoiadores)
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
                <span>Cor de Destaque Cristal Glass</span>
              </label>
              <span className="text-[10px] text-zinc-500">Independente da ordem e do ícone</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {SUPPORTER_COLOR_OPTIONS.filter((o) => o.key !== 'custom').map((opt) => {
                const isSelected = supporterForm.crystal_style === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setSupporterForm({
                        ...supporterForm,
                        crystal_style: opt.key,
                        is_owner: opt.key === 'crimson',
                        is_gold_crystal: opt.key === 'gold',
                      })
                    }
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                      isSelected
                        ? opt.activeClass
                        : 'bg-zinc-900/70 hover:bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dotClass}`} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Opção Cristal Personalizado (qualquer cor RGB/Hex) */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  setSupporterForm({
                    ...supporterForm,
                    crystal_style: 'custom',
                    is_owner: false,
                    is_gold_crystal: false,
                  })
                }
                style={
                  supporterForm.crystal_style === 'custom'
                    ? {
                        borderColor: supporterForm.crystal_color,
                        backgroundColor: `${supporterForm.crystal_color}22`,
                        boxShadow: `0 0 18px -4px ${supporterForm.crystal_color}88`,
                      }
                    : undefined
                }
                className={`w-full py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                  supporterForm.crystal_style === 'custom'
                    ? 'text-white'
                    : 'bg-zinc-900/70 hover:bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white'
                }`}
              >
                <span
                  style={
                    supporterForm.crystal_style === 'custom'
                      ? {
                          backgroundColor: supporterForm.crystal_color,
                          boxShadow: `0 0 10px ${supporterForm.crystal_color}`,
                        }
                      : undefined
                  }
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    supporterForm.crystal_style === 'custom'
                      ? ''
                      : 'bg-gradient-to-tr from-rose-500 via-amber-400 to-cyan-400'
                  }`}
                />
                <span>Cristal Personalizado (Escolher qualquer cor)</span>
              </button>

              {supporterForm.crystal_style === 'custom' && (
                <div
                  style={{ borderColor: `${supporterForm.crystal_color}55` }}
                  className="rounded-xl bg-zinc-950/90 border p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <label className="inline-flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="color"
                      value={supporterForm.crystal_color}
                      onChange={(e) =>
                        setSupporterForm({
                          ...supporterForm,
                          crystal_color: e.target.value.toLowerCase(),
                        })
                      }
                      className="w-8 h-8 rounded-lg bg-transparent border border-zinc-700 cursor-pointer p-0.5"
                    />
                    <div className="leading-tight">
                      <span className="block text-[11px] font-semibold text-white">
                        Cor do Cristal
                      </span>
                      <span className="block text-[10px] font-mono text-zinc-400 uppercase">
                        {supporterForm.crystal_color}
                      </span>
                    </div>
                  </label>

                  <span
                    style={{
                      borderColor: `${supporterForm.crystal_color}88`,
                      backgroundColor: `${supporterForm.crystal_color}22`,
                      color: '#fff',
                      boxShadow: `0 0 16px -4px ${supporterForm.crystal_color}88`,
                    }}
                    className="px-3 py-1 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Sparkles
                      className="w-3 h-3"
                      style={{ color: supporterForm.crystal_color }}
                    />
                    Prévia Cristal
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-zinc-200">
                Ícone / Emblema ao lado do Cargo
              </label>
              <span className="text-[10px] text-zinc-500">Opcional para qualquer cor</span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {SUPPORTER_BADGE_ICONS.map((iconOpt) => {
                const IconComp = iconOpt.Icon;
                const isSelected = supporterForm.badge_icon === iconOpt.key;
                return (
                  <button
                    key={iconOpt.key}
                    type="button"
                    onClick={() =>
                      setSupporterForm({
                        ...supporterForm,
                        badge_icon: iconOpt.key,
                      })
                    }
                    className={`py-1.5 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      isSelected
                        ? 'bg-lycoris-950/90 border-lycoris-500 text-white shadow-lycoris-glow'
                        : 'bg-zinc-900/70 hover:bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <IconComp
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-lycoris-400' : 'text-zinc-400'
                      }`}
                    />
                    <span className="truncate">{iconOpt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-semibold shadow-lycoris-glow transition-all"
            >
              {approvingApp
                ? 'Aprovar e Ativar Apoiador'
                : editingSupporterId
                ? 'Salvar Alterações'
                : 'Cadastrar Apoiador'}
            </button>
            {(editingSupporterId || approvingApp) && (
              <button
                type="button"
                onClick={() => {
                  setEditingSupporterId(null);
                  setApprovingApp(null);
                  setSupporterForm(EMPTY_SUPPORTER);
                }}
                className="px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-serif text-lg font-bold text-white">
            Apoiadores no Site ({supporters.length})
          </h2>
          <span className="text-[11px] text-zinc-400">
            Use as setas ↑↓ ou arraste o card para mudar a ordem de exibição
          </span>
        </div>
        {supporters.length === 0 && (
          <div className="p-8 text-center text-zinc-500 text-xs">Nenhum apoiador cadastrado.</div>
        )}
        {supporters.map((s, idx) => (
          <div
            key={s.id || s.name}
            draggable={Boolean(s.id)}
            onDragStart={() => s.id && setDraggedSupporterId(s.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDropSupporter(s.id)}
            className={`p-4 rounded-xl bg-zinc-950/85 border backdrop-blur-md flex items-center justify-between gap-3 transition-all ${
              draggedSupporterId === s.id
                ? 'border-lycoris-500 opacity-60'
                : 'border-zinc-800/80 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1 shrink-0">
                <span title="Arraste para reordenar" className="hidden sm:block">
                  <GripVertical className="w-4 h-4 text-zinc-600 cursor-grab active:cursor-grabbing" />
                </span>
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveSupporter(idx, -1)}
                    title="Mover para cima"
                    className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-800 text-zinc-300 transition-colors"
                  >
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === supporters.length - 1}
                    onClick={() => handleMoveSupporter(idx, 1)}
                    title="Mover para baixo"
                    className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-800 text-zinc-300 transition-colors"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                    #{idx + 1}
                  </span>
                  <span className="font-semibold text-white text-sm">{s.name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded border border-gothic-gold/30 text-gothic-gold inline-flex items-center gap-1">
                    {renderSupporterBadgeIcon(
                      resolveSupporterBadgeIcon(s),
                      'w-3 h-3 text-gothic-gold shrink-0'
                    )}
                    <span>{s.role}</span>
                  </span>
                  {(() => {
                    const style = getSupporterCrystalStyle(s);
                    const opt = SUPPORTER_COLOR_OPTIONS.find((o) => o.key === style);
                    if (!opt || opt.key === 'none') return null;
                    if (style === 'custom') {
                      const hex = s.crystal_color || '#e11d48';
                      return (
                        <span
                          style={{
                            borderColor: `${hex}80`,
                            backgroundColor: `${hex}22`,
                            color: '#f4f4f5',
                          }}
                          className="text-[10px] px-2 py-0.5 rounded-full border font-semibold inline-flex items-center gap-1.5"
                        >
                          <span
                            style={{ backgroundColor: hex, boxShadow: `0 0 6px ${hex}` }}
                            className="w-1.5 h-1.5 rounded-full"
                          />
                          <span>Cristal ({hex.toUpperCase()})</span>
                        </span>
                      );
                    }
                    return (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold inline-flex items-center gap-1.5 ${opt.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                        <span>{opt.badgeLabel}</span>
                      </span>
                    );
                  })()}
                  {s.banner_url && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                      Com fundo em /apoiadores
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 truncate">{s.tagline}</p>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-lycoris-400 hover:underline truncate block"
                >
                  {s.url}
                </a>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => handleEditSupporter(s)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs"
              >
                Editar
              </button>
              <button
                onClick={() => handleDeleteSupporter(s.id)}
                title="Remover"
                className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/40 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
