"use client";

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Eye,
  Calendar,
  Clock,
  MapPin,
  Radio,
  BarChart3,
  Vote,
  ShoppingBag,
  ExternalLink,
} from 'lucide-react';
import { formatDurationLabel, getEventWindowStatus } from '@/lib/eventStatus';

export type PreviewModalPayload =
  | {
      kind: 'event';
      title: string;
      description: string;
      date: string;
      time: string;
      vrchat_world: string;
      category?: string;
      image_url?: string;
      is_external?: boolean;
      external_platform?: string;
      duration_minutes?: number;
      status?: 'draft' | 'published';
    }
  | {
      kind: 'poll';
      title: string;
      description?: string;
      options: string[];
      banner_url?: string;
      logo_url?: string;
      accent_color?: string;
      closes_at?: string | null;
      status?: 'draft' | 'published';
    }
  | {
      kind: 'store';
      name: string;
      badge: string;
      tagline: string;
      description: string;
      logo_url?: string;
      banner_url?: string;
      contact_label?: string;
      crystal_style?: string;
      status?: 'draft' | 'published';
    };

interface PreviewModalProps {
  payload: PreviewModalPayload | null;
  onClose: () => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#e11d48';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function PreviewModal({ payload, onClose }: PreviewModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!payload) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
      window.removeEventListener('keydown', onKey);
    };
  }, [payload, onClose]);

  if (!payload || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pré-visualização do conteúdo"
      style={{ backgroundColor: 'rgba(5, 5, 9, 0.86)' }}
      className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-lg flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{ backgroundColor: '#0d0d12' }}
        className="relative w-full max-w-3xl rounded-2xl bg-[#0d0d12] border border-zinc-800 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.95)] overflow-hidden my-auto"
      >
        <div className="px-5 py-4 bg-zinc-950 border-b border-zinc-800/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-lycoris-950/80 border border-lycoris-700/60 text-lycoris-300 text-[11px] font-bold uppercase tracking-wider">
              <Eye className="w-3.5 h-3.5" />
              Pré-visualização Pública
            </span>
            {payload.status === 'draft' && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
                Rascunho (oculto no site)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pré-visualização"
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {payload.kind === 'event' && (() => {
            const win = getEventWindowStatus({
              date: payload.date,
              time: payload.time,
              duration_minutes: payload.duration_minutes,
            });
            const hasBg = Boolean(payload.image_url && payload.image_url.trim());
            return (
              <div className="max-w-lg mx-auto">
                <article className="relative overflow-hidden rounded-2xl p-6 flex flex-col justify-between bg-gradient-to-b from-zinc-900/95 to-zinc-950/95 border border-lycoris-600/50 shadow-lycoris-glow space-y-5">
                  {hasBg && (
                    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={payload.image_url}
                        alt=""
                        className="w-full h-full object-cover scale-105 blur-[3px] opacity-55"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/55 via-zinc-950/65 to-zinc-950/90" />
                    </div>
                  )}

                  <div className="relative z-10 space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-950/75 border border-gothic-gold/50 text-gothic-gold">
                        <Clock className="w-3 h-3" />
                        Em breve
                      </span>
                      <span className="flex items-center gap-1.5 text-xs font-medium text-gothic-gold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{win.timeRangeLabel || payload.time || '--:--'}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-lycoris-950/90 border border-lycoris-800/60 text-lycoris-300">
                        {payload.category || 'Encontro Oficial'}
                      </span>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-900/85 border border-zinc-700/80 text-zinc-300">
                        Duração: {formatDurationLabel(payload.duration_minutes)}
                      </span>
                      {payload.is_external && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-950/85 border border-gothic-gold/50 text-gothic-gold">
                          <Radio className="w-3 h-3" />
                          {payload.external_platform || 'Evento Externo'}
                        </span>
                      )}
                    </div>

                    <h3 className="font-serif text-2xl font-bold text-white">
                      {payload.title || 'Título do Evento'}
                    </h3>

                    <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                      {payload.description || 'Descrição do evento aparecerá aqui.'}
                    </p>

                    <div className="space-y-2 pt-2 border-t border-zinc-800/80 text-xs text-zinc-300">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-lycoris-400" />
                        <span>{payload.date || 'Data a definir'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-lycoris-400" />
                        <span>{payload.vrchat_world || 'Mundo VRChat / Local'}</span>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            );
          })()}

          {payload.kind === 'poll' && (() => {
            const accent = /^#[0-9a-fA-F]{6}$/.test(payload.accent_color || '')
              ? (payload.accent_color as string)
              : '#e11d48';
            const cleanOpts = payload.options.filter((o) => o.trim().length > 0);
            return (
              <div
                style={{
                  borderColor: hexToRgba(accent, 0.55),
                  boxShadow: `0 0 40px -14px ${hexToRgba(accent, 0.4)}`,
                }}
                className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-zinc-900/90 to-zinc-950/95 border p-6 sm:p-8 space-y-5"
              >
                {payload.banner_url && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={payload.banner_url}
                      alt=""
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-30"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-950/75 via-zinc-950/80 to-zinc-950/95" />
                  </>
                )}

                <div className="relative z-10 flex items-start gap-4">
                  {payload.logo_url && (
                    <div
                      style={{ borderColor: hexToRgba(accent, 0.55) }}
                      className="w-14 h-14 rounded-2xl overflow-hidden border bg-zinc-950 shrink-0"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={payload.logo_url}
                        alt={payload.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="space-y-2 min-w-0">
                    <div
                      style={{
                        backgroundColor: hexToRgba(accent, 0.18),
                        borderColor: hexToRgba(accent, 0.45),
                      }}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-semibold uppercase tracking-wider text-zinc-100"
                    >
                      <BarChart3 className="w-3.5 h-3.5" style={{ color: accent }} />
                      Enquete da Comunidade
                    </div>
                    <h3 className="font-serif text-2xl font-bold text-white">
                      {payload.title || 'Título da Enquete'}
                    </h3>
                    {payload.description && (
                      <p className="text-xs sm:text-sm text-zinc-300">{payload.description}</p>
                    )}
                  </div>
                </div>

                <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(cleanOpts.length > 0 ? cleanOpts : ['Opção 1', 'Opção 2']).map((opt, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 flex items-center gap-3"
                    >
                      <span className="w-4 h-4 rounded-full border border-zinc-600 shrink-0" />
                      <span className="text-sm font-medium text-white truncate">{opt}</span>
                    </div>
                  ))}
                </div>

                <div className="relative z-10 pt-2 border-t border-zinc-800/70 flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 px-4 py-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-sm text-zinc-500">
                    Seu Nome ou Nick do VRChat...
                  </div>
                  <div
                    style={{ backgroundColor: accent }}
                    className="px-6 py-2.5 rounded-xl text-white font-semibold text-sm inline-flex items-center justify-center gap-2"
                  >
                    <Vote className="w-4 h-4" />
                    Confirmar Voto
                  </div>
                </div>
              </div>
            );
          })()}

          {payload.kind === 'store' && (
            <div className="relative overflow-hidden rounded-2xl border border-gothic-gold/45 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black p-6 sm:p-8 space-y-5">
              {payload.banner_url && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={payload.banner_url}
                    alt=""
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-30"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/75 to-zinc-950/90" />
                </>
              )}
              <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-5">
                {payload.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={payload.logo_url}
                    alt={payload.name}
                    className="w-16 h-16 rounded-2xl object-cover border border-gothic-gold/50 bg-zinc-900 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold shrink-0">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                )}
                <div className="space-y-1.5 min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-950/70 border border-gothic-gold/40 text-gothic-gold text-[11px] font-semibold">
                    {payload.badge || 'Parceiro Oficial • Loja Verificada'}
                  </span>
                  <h3 className="font-serif text-2xl font-bold text-white">
                    {payload.name || 'Nome da Loja'}
                  </h3>
                  {payload.tagline && (
                    <p className="text-xs text-gothic-gold/90 font-medium">{payload.tagline}</p>
                  )}
                </div>
              </div>
              {payload.description && (
                <p className="relative z-10 text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                  {payload.description}
                </p>
              )}
              <div className="relative z-10 pt-2 flex items-center gap-3">
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gothic-gold text-black text-xs font-bold">
                  <ExternalLink className="w-3.5 h-3.5" />
                  {payload.contact_label || `Falar com ${payload.name || 'Loja'}`}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
