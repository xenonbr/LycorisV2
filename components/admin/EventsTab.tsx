"use client";

import React, { useState } from 'react';
import {
  Plus,
  Radio,
  Upload,
  CheckCircle2,
  Trash2,
  Lock,
  PauseCircle,
  PlayCircle,
  Clock,
  Eye,
  FileEdit,
  Globe,
} from 'lucide-react';
import { PublishStatus, VRChatEvent } from '@/lib/types';
import { api, compressImageFile, formatBytes } from './adminApi';
import PreviewModal, { PreviewModalPayload } from './PreviewModal';
import {
  DEFAULT_EVENT_DURATION_MINUTES,
  EVENT_DURATION_OPTIONS,
  formatDurationLabel,
  getEventRegistrationState,
  getEventWindowStatus,
  sanitizeDurationMinutes,
} from '@/lib/eventStatus';

const EMPTY_EVENT = {
  title: '',
  description: '',
  date: '',
  time: '21:30',
  duration_minutes: DEFAULT_EVENT_DURATION_MINUTES,
  registrations_paused: false,
  registration_closes_date: '',
  registration_closes_time: '',
  vrchat_world: '',
  world_url: '',
  image_url: '',
  category: 'Encontro Oficial',
  is_external: false,
  external_platform: 'TikTok Live',
  status: 'published' as PublishStatus,
};

function extractHHMM(rawTime?: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(String(rawTime || '').trim());
  return match ? `${match[1]}:${match[2]}` : '21:30';
}

function isValidCalendarDate(dateStr?: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 2024 || y > 2035 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

interface EventsTabProps {
  events: VRChatEvent[];
  setEvents: React.Dispatch<React.SetStateAction<VRChatEvent[]>>;
  currentAdmin: { id: string; label: string; isMaster: boolean };
  showToast: (msg: string) => void;
}

export default function EventsTab({
  events,
  setEvents,
  currentAdmin,
  showToast,
}: EventsTabProps) {
  const canManageEvent = (ev: VRChatEvent) =>
    currentAdmin.isMaster ||
    (Boolean(ev.created_by_id) && Boolean(currentAdmin.id) && ev.created_by_id === currentAdmin.id);
  const [eventForm, setEventForm] = useState(EMPTY_EVENT);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [previewPayload, setPreviewPayload] = useState<PreviewModalPayload | null>(null);
  const [uploadingEventImage, setUploadingEventImage] = useState(false);
  const [eventCompressionStats, setEventCompressionStats] = useState<string | null>(null);

  const handleEventImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEventImage(true);
    setEventCompressionStats('Comprimindo imagem do mapa...');
    try {
      const originalSize = file.size;
      const compressed = await compressImageFile(file, 1280, 0.8);
      const savedPct = Math.max(0, Math.round((1 - compressed.size / originalSize) * 100));

      const formData = new FormData();
      formData.append('file', compressed);
      formData.append('folder', 'events');

      const res = await api('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no upload');

      setEventForm((prev) => ({ ...prev, image_url: data.url }));
      setEventCompressionStats(
        `Comprimido: ${formatBytes(originalSize)} → ${formatBytes(compressed.size)} (WebP, -${savedPct}%)`
      );
      showToast('Fundo do evento comprimido e enviado!');
    } catch (err: any) {
      setEventCompressionStats(null);
      showToast(err.message || 'Erro ao enviar imagem do mapa');
    } finally {
      setUploadingEventImage(false);
      e.target.value = '';
    }
  };

  const submitEventWithStatus = async (targetStatus: PublishStatus) => {
    if (!isValidCalendarDate(eventForm.date)) {
      showToast('Data inválida! Escolha uma data válida entre 2024 e 2035.');
      return;
    }

    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(eventForm.time.trim())) {
      showToast('Horário inválido! Informe um horário válido entre 00:00 e 23:59.');
      return;
    }

    const editing = editingEventId;
    const hasCloseDate = Boolean(eventForm.registration_closes_date.trim());
    const hasCloseTime = Boolean(eventForm.registration_closes_time.trim());
    if (hasCloseDate !== hasCloseTime) {
      showToast('Para fechar inscrições automaticamente, preencha a data e o horário limite (ou deixe ambos vazios).');
      return;
    }
    if (hasCloseDate && !isValidCalendarDate(eventForm.registration_closes_date)) {
      showToast('Data limite de inscrição inválida.');
      return;
    }
    const registration_closes_at =
      hasCloseDate && hasCloseTime
        ? `${eventForm.registration_closes_date.trim()}T${eventForm.registration_closes_time.trim()}`
        : null;

    const payload = {
      ...eventForm,
      status: targetStatus,
      registration_closes_at,
      time: `${eventForm.time.trim()} BRT`,
      vrchat_world: eventForm.is_external
        ? `${eventForm.external_platform}: ${eventForm.vrchat_world.trim()}`.replace(
            new RegExp(`^${eventForm.external_platform}:\\s*${eventForm.external_platform}:\\s*`, 'i'),
            `${eventForm.external_platform}: `
          )
        : eventForm.vrchat_world.trim(),
    };

    try {
      const res = await api('/api/events', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { ...payload, id: editing } : payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Erro ao salvar evento');
        return;
      }

      if (editing) {
        setEvents((prev) => prev.map((ev) => (ev.id === editing ? data : ev)));
        showToast(
          targetStatus === 'draft'
            ? 'Evento salvo como rascunho!'
            : 'Evento atualizado e publicado!'
        );
      } else {
        setEvents((prev) => [data, ...prev]);
        showToast(
          targetStatus === 'draft'
            ? 'Evento salvo como rascunho (oculto no site)!'
            : 'Evento criado e publicado!'
        );
      }
      setEventForm(EMPTY_EVENT);
      setEditingEventId(null);
      setEventCompressionStats(null);
    } catch {
      showToast('Erro ao salvar evento');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitEventWithStatus('published');
  };

  const handleToggleEventStatus = async (ev: VRChatEvent) => {
    const nextStatus: PublishStatus = ev.status === 'draft' ? 'published' : 'draft';
    try {
      const res = await api('/api/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ev.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Erro ao alterar status do evento');
        return;
      }
      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, status: nextStatus } : item))
      );
      showToast(
        nextStatus === 'published'
          ? `"${ev.title}" publicado no site!`
          : `"${ev.title}" movido para Rascunho (oculto no site).`
      );
    } catch {
      showToast('Erro de conexão ao alterar status do evento');
    }
  };

  const handleEditEvent = (ev: VRChatEvent) => {
    setEditingEventId(ev.id);
    setEventCompressionStats(null);
    const isExt = Boolean(ev.is_external);
    const platform = ev.external_platform || 'TikTok Live';
    const rawWorld = ev.vrchat_world || '';
    const cleanedWorld =
      isExt && rawWorld.toLowerCase().startsWith(`${platform.toLowerCase()}:`)
        ? rawWorld.slice(platform.length + 1).trim()
        : rawWorld;

    const closesMatch = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(
      String(ev.registration_closes_at || '').trim()
    );

    setEventForm({
      title: ev.title || '',
      description: ev.description || '',
      date: isValidCalendarDate(ev.date) ? ev.date : '',
      time: extractHHMM(ev.time),
      duration_minutes: sanitizeDurationMinutes(ev.duration_minutes),
      registrations_paused: Boolean(ev.registrations_paused),
      registration_closes_date: closesMatch ? closesMatch[1] : '',
      registration_closes_time: closesMatch ? closesMatch[2] : '',
      vrchat_world: cleanedWorld,
      world_url: ev.world_url || '',
      image_url:
        ev.image_url && ev.image_url !== '/images/banner.jpg' ? ev.image_url : '',
      category: ev.category || (isExt ? 'Live / Sorteio' : 'Encontro Oficial'),
      is_external: isExt,
      external_platform: platform,
      status: ev.status === 'draft' ? 'draft' : 'published',
    });
  };

  const handleTogglePauseRegistrations = async (ev: VRChatEvent) => {
    const nextPaused = !Boolean(ev.registrations_paused);
    try {
      const res = await api('/api/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ev.id, registrations_paused: nextPaused }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Erro ao alterar status das inscrições');
        return;
      }
      setEvents((prev) =>
        prev.map((item) =>
          item.id === ev.id ? { ...item, registrations_paused: nextPaused } : item
        )
      );
      showToast(
        nextPaused
          ? `Inscrições pausadas para "${ev.title}"`
          : `Inscrições retomadas para "${ev.title}"`
      );
    } catch {
      showToast('Erro de conexão ao alterar status das inscrições');
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!confirm('Deseja realmente excluir este evento?')) return;
    try {
      const res = await api('/api/events?id=' + id, { method: 'DELETE' });
      if (res.ok) {
        setEvents((prev) => prev.filter((e) => e.id !== id));
        showToast('Evento excluído');
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Erro ao excluir evento');
      }
    } catch {
      showToast('Erro ao excluir');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-5 p-6 rounded-2xl bg-zinc-950/85 border border-zinc-800/90 backdrop-blur-md space-y-4 h-fit">
        <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-lycoris-500" />
          {editingEventId ? 'Editar Evento' : 'Novo Evento'}
        </h2>

        <form onSubmit={handleCreateEvent} className="space-y-3">
          {/* Seletor de Modalidade: No VRChat vs Fora do VRChat */}
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Onde acontecerá o evento?
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  setEventForm((prev) => ({
                    ...prev,
                    is_external: false,
                    category:
                      prev.category === 'Live / Sorteio'
                        ? 'Encontro Oficial'
                        : prev.category,
                  }))
                }
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                  !eventForm.is_external
                    ? 'bg-lycoris-600/20 border-lycoris-500 text-lycoris-200 shadow-lycoris-glow'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>No VRChat (Instância)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setEventForm((prev) => ({
                    ...prev,
                    is_external: true,
                    category:
                      prev.category === 'Encontro Oficial'
                        ? 'Live / Sorteio'
                        : prev.category,
                  }))
                }
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                  eventForm.is_external
                    ? 'bg-gothic-gold/15 border-gothic-gold text-gothic-gold shadow-gold-glow'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Fora do VRChat (Live/Sorteio)</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Título do Evento</label>
            <input
              type="text"
              required
              maxLength={100}
              placeholder={
                eventForm.is_external
                  ? 'Ex: Sorteio de Full Body Tracking ao Vivo'
                  : 'Ex: Noite de Chá Sob as Pétalas'
              }
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Data (2024 – 2035)
              </label>
              <input
                type="date"
                required
                min="2024-01-01"
                max="2035-12-31"
                value={eventForm.date}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && val.split('-')[0]?.length > 4) return;
                  setEventForm({ ...eventForm, date: val });
                }}
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Horário (BRT)
              </label>
              <input
                type="time"
                required
                value={eventForm.time}
                onChange={(e) => setEventForm({ ...eventForm, time: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs text-zinc-400">
                Janela de Duração do Evento
              </label>
              <span className="text-[10px] text-zinc-500">
                Define o tempo exibido como &ldquo;Em andamento&rdquo;
              </span>
            </div>
            <select
              value={eventForm.duration_minutes}
              onChange={(e) =>
                setEventForm({
                  ...eventForm,
                  duration_minutes: sanitizeDurationMinutes(e.target.value),
                })
              }
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            >
              {EVENT_DURATION_OPTIONS.map((opt) => (
                <option key={opt.minutes} value={opt.minutes}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Controle de Inscrições: Encerramento Automático + Pausa Manual */}
          <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-gothic-gold" />
                <span>Encerrar Inscrições Automaticamente (Opcional)</span>
              </label>
              <div className="flex items-center gap-1.5">
                {eventForm.date && eventForm.time && (
                  <button
                    type="button"
                    onClick={() =>
                      setEventForm((prev) => ({
                        ...prev,
                        registration_closes_date: prev.date,
                        registration_closes_time: prev.time,
                      }))
                    }
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-semibold text-gothic-gold transition-colors"
                  >
                    No início do evento
                  </button>
                )}
                {(eventForm.registration_closes_date || eventForm.registration_closes_time) && (
                  <button
                    type="button"
                    onClick={() =>
                      setEventForm((prev) => ({
                        ...prev,
                        registration_closes_date: '',
                        registration_closes_time: '',
                      }))
                    }
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] text-red-400 transition-colors"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Data limite</label>
                <input
                  type="date"
                  min="2024-01-01"
                  max="2035-12-31"
                  value={eventForm.registration_closes_date}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && val.split('-')[0]?.length > 4) return;
                    setEventForm({ ...eventForm, registration_closes_date: val });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Horário limite (BRT)</label>
                <input
                  type="time"
                  value={eventForm.registration_closes_time}
                  onChange={(e) =>
                    setEventForm({ ...eventForm, registration_closes_time: e.target.value })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:outline-none focus:border-gothic-gold"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={eventForm.registrations_paused}
                onChange={(e) =>
                  setEventForm({ ...eventForm, registrations_paused: e.target.checked })
                }
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <span>Pausar inscrições manualmente (bloqueia novas entradas até retomar)</span>
            </label>
          </div>

          {eventForm.is_external ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Plataforma / Canal
                  </label>
                  <select
                    value={eventForm.external_platform}
                    onChange={(e) =>
                      setEventForm({ ...eventForm, external_platform: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                  >
                    <option value="TikTok Live">TikTok Live</option>
                    <option value="Twitch Live">Twitch Live</option>
                    <option value="YouTube Live">YouTube Live</option>
                    <option value="Discord">Discord da Comunidade</option>
                    <option value="Instagram Live">Instagram Live</option>
                    <option value="Evento Externo">Outra Plataforma</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Perfil / Local da Transmissão
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Ex: @lupratuvr no TikTok"
                    value={eventForm.vrchat_world}
                    onChange={(e) =>
                      setEventForm({ ...eventForm, vrchat_world: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Link da Live / Transmissão (URL)
                </label>
                <input
                  type="url"
                  placeholder="https://www.tiktok.com/@..."
                  value={eventForm.world_url}
                  onChange={(e) =>
                    setEventForm({ ...eventForm, world_url: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Mundo no VRChat
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="Ex: Crimson Moon Shrine"
                  value={eventForm.vrchat_world}
                  onChange={(e) =>
                    setEventForm({ ...eventForm, vrchat_world: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Link do Mundo (URL)
                </label>
                <input
                  type="url"
                  placeholder="https://vrchat.com/home/world/wrld_..."
                  value={eventForm.world_url}
                  onChange={(e) =>
                    setEventForm({ ...eventForm, world_url: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Categoria / Tag</label>
            <select
              value={eventForm.category}
              onChange={(e) => setEventForm({ ...eventForm, category: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
            >
              <option value="Encontro Oficial">Encontro Oficial</option>
              <option value="Live / Sorteio">Live / Sorteio</option>
              <option value="Sorteio Especial">Sorteio Especial</option>
              <option value="Sorteio">Sorteio</option>
              <option value="Fotografia">Fotografia</option>
              <option value="Música Noturna">Música Noturna</option>
              <option value="Roleplay / Imersão">Roleplay / Imersão</option>
            </select>
          </div>

          {/* Upload opcional de imagem do mapa como fundo desfocado */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs text-zinc-400">
                Imagem do Mapa / Fundo Desfocado (Opcional)
              </label>
              {eventForm.image_url && (
                <button
                  type="button"
                  onClick={() => {
                    setEventForm({ ...eventForm, image_url: '' });
                    setEventCompressionStats(null);
                  }}
                  className="text-[11px] text-red-400 hover:underline"
                >
                  Remover fundo
                </button>
              )}
            </div>

            <label className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border border-dashed border-lycoris-700/60 hover:border-lycoris-500 bg-zinc-900/60 hover:bg-zinc-900 cursor-pointer transition-colors text-center">
              <Upload className="w-4 h-4 text-lycoris-400" />
              <span className="text-xs font-semibold text-zinc-200">
                {uploadingEventImage
                  ? 'Comprimindo e enviando...'
                  : 'Enviar foto do mapa do computador (WebP automático)'}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingEventImage}
                onChange={handleEventImageFileChange}
                className="hidden"
              />
            </label>

            {eventCompressionStats && (
              <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{eventCompressionStats}</span>
              </p>
            )}

            {eventForm.image_url && (
              <div className="relative h-20 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={eventForm.image_url}
                  alt="Prévia do fundo"
                  className="absolute inset-0 w-full h-full object-cover scale-105 blur-[2.5px] opacity-60"
                />
                <span className="relative z-10 text-[11px] font-semibold text-zinc-200 bg-black/60 px-2.5 py-1 rounded-full border border-zinc-700">
                  Prévia do Fundo Desfocado
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1">Descrição</label>
            <textarea
              required
              rows={3}
              placeholder="Descreva a dinâmica do encontro, dress code de avatar etc..."
              value={eventForm.description}
              onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500 resize-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-semibold shadow-lycoris-glow transition-all inline-flex items-center justify-center gap-1.5"
              >
                <Globe className="w-3.5 h-3.5" />
                {editingEventId ? 'Salvar e Publicar' : 'Publicar Evento'}
              </button>
              <button
                type="button"
                onClick={() => submitEventWithStatus('draft')}
                className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5"
              >
                <FileEdit className="w-3.5 h-3.5" />
                Salvar como Rascunho
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setPreviewPayload({
                    kind: 'event',
                    title: eventForm.title,
                    description: eventForm.description,
                    date: eventForm.date,
                    time: eventForm.time ? `${eventForm.time} BRT` : '',
                    vrchat_world: eventForm.vrchat_world,
                    category: eventForm.category,
                    image_url: eventForm.image_url,
                    is_external: eventForm.is_external,
                    external_platform: eventForm.external_platform,
                    duration_minutes: eventForm.duration_minutes,
                    status: eventForm.status,
                  })
                }
                className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5 text-lycoris-400" />
                Pré-visualizar Card
              </button>
              {editingEventId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEventId(null);
                    setEventForm(EMPTY_EVENT);
                    setEventCompressionStats(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold"
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <h2 className="font-serif text-lg font-bold text-white">Eventos Ativos ({events.length})</h2>

        <div className="space-y-3">
          {events.map((ev) => {
            const hasBg = Boolean(ev.image_url && ev.image_url !== '/images/banner.jpg');
            const win = getEventWindowStatus(ev);
            const regState = getEventRegistrationState(ev);
            return (
              <div
                key={ev.id}
                className={`relative overflow-hidden p-4 rounded-xl bg-zinc-950/85 border backdrop-blur-md flex items-start justify-between gap-4 ${
                  win.status === 'live'
                    ? 'border-emerald-500/70 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]'
                    : 'border-zinc-800/80'
                }`}
              >
                {hasBg && (
                  <div className="pointer-events-none absolute inset-0 z-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ev.image_url}
                      alt=""
                      className="w-full h-full object-cover scale-105 blur-[3px] opacity-45"
                    />
                    <div className="absolute inset-0 bg-zinc-950/60" />
                  </div>
                )}
                <div className="relative z-10 space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-white text-sm">{ev.title}</span>
                    {ev.status === 'draft' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-950/90 border border-amber-500/60 text-amber-300 font-bold uppercase tracking-wider">
                        <FileEdit className="w-3 h-3" />
                        Rascunho
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold uppercase tracking-wider">
                        <Globe className="w-3 h-3" />
                        Publicado
                      </span>
                    )}
                    {win.status === 'live' ? (
                      <span className="inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-400/70 text-emerald-300 font-bold uppercase tracking-wider">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Em andamento
                      </span>
                    ) : win.status === 'upcoming' ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950/75 border border-gothic-gold/45 text-gothic-gold font-semibold">
                        Em breve
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 font-semibold">
                        Encerrado
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded bg-lycoris-950 border border-lycoris-800 text-lycoris-300">
                      {ev.category}
                    </span>
                    {ev.is_external && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold font-semibold">
                        {ev.external_platform || 'Fora do VRChat'}
                      </span>
                    )}
                    {hasBg && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                        Com fundo
                      </span>
                    )}
                    {ev.registrations_paused && win.status !== 'ended' && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-950/90 border border-amber-500/60 text-amber-300 font-semibold">
                        <PauseCircle className="w-3 h-3" />
                        Inscrições Pausadas
                      </span>
                    )}
                    {!ev.registrations_paused &&
                      regState.reason === 'deadline_passed' &&
                      win.status !== 'ended' && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-red-950/85 border border-red-700/70 text-red-300 font-semibold">
                          <Lock className="w-3 h-3" />
                          Prazo de Inscrição Encerrado
                        </span>
                      )}
                    {regState.closesAtFormatted && regState.open && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                        <Clock className="w-3 h-3 text-gothic-gold" />
                        Fecha inscrições: {regState.closesAtFormatted}
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-900/90 border border-gothic-gold/30 text-zinc-300">
                      Criado por:{' '}
                      <strong className="text-gothic-gold font-semibold">
                        {ev.created_by_label || 'Administrador Principal'}
                      </strong>
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400 flex items-center gap-3 flex-wrap">
                    <span>
                      {ev.date} • {win.timeRangeLabel || ev.time} ({formatDurationLabel(ev.duration_minutes)})
                    </span>
                    <span>•</span>
                    <span className="text-zinc-300">{ev.vrchat_world}</span>
                  </div>
                  <p className="text-xs text-zinc-400 line-clamp-2">{ev.description}</p>
                </div>

                <div className="relative z-10 flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPayload({
                        kind: 'event',
                        title: ev.title,
                        description: ev.description,
                        date: ev.date,
                        time: ev.time,
                        vrchat_world: ev.vrchat_world,
                        category: ev.category,
                        image_url: ev.image_url,
                        is_external: ev.is_external,
                        external_platform: ev.external_platform,
                        duration_minutes: ev.duration_minutes,
                        status: ev.status,
                      })
                    }
                    title="Pré-visualizar como aparecerá no site"
                    className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {canManageEvent(ev) ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleEventStatus(ev)}
                        title={
                          ev.status === 'draft'
                            ? 'Publicar evento no site'
                            : 'Mover evento para rascunho (ocultar)'
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          ev.status === 'draft'
                            ? 'bg-emerald-950/75 hover:bg-emerald-900 border-emerald-500/60 text-emerald-200'
                            : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-amber-200'
                        }`}
                      >
                        {ev.status === 'draft' ? (
                          <>
                            <Globe className="w-3.5 h-3.5" />
                            <span>Publicar</span>
                          </>
                        ) : (
                          <>
                            <FileEdit className="w-3.5 h-3.5" />
                            <span>Rascunho</span>
                          </>
                        )}
                      </button>
                      {win.status !== 'ended' && (
                        <button
                          type="button"
                          onClick={() => handleTogglePauseRegistrations(ev)}
                          title={
                            ev.registrations_paused
                              ? 'Retomar inscrições neste evento'
                              : 'Pausar inscrições neste evento'
                          }
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            ev.registrations_paused
                              ? 'bg-emerald-950/75 hover:bg-emerald-900 border-emerald-600/70 text-emerald-200'
                              : 'bg-amber-950/70 hover:bg-amber-900/80 border-amber-600/60 text-amber-200'
                          }`}
                        >
                          {ev.registrations_paused ? (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>Retomar</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>Pausar</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => handleEditEvent(ev)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-medium transition-colors"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleDeleteEvent(ev.id)}
                        title="Excluir evento"
                        className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/40 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <span
                      title="Apenas o criador deste evento ou o Administrador Mestre pode editar ou excluir"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800 text-[11px] text-zinc-500 select-none"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Somente criador</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <PreviewModal payload={previewPayload} onClose={() => setPreviewPayload(null)} />
    </div>
  );
}
