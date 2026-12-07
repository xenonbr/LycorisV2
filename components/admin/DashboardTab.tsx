"use client";

import React from 'react';
import Link from 'next/link';
import {
  Clock,
  MessageSquare,
  Calendar,
  BarChart3,
  Plus,
  Image as ImageIcon,
  ExternalLink,
  ArrowRight,
  FileEdit,
  Globe,
  Sparkles,
  Gift,
  Disc3,
  Zap,
  Layers,
  Coins,
  Terminal,
} from 'lucide-react';
import {
  AdminModuleKey,
  CommentItem,
  PendingGalleryPost,
  PixMessageRecord,
  PointsConfig,
  SupporterPointsRecord,
  VRChatEvent,
} from '@/lib/types';
import { getEventWindowStatus } from '@/lib/eventStatus';
import { AdminPollItem } from './PollsTab';
import { AdminGiveawayItem } from './GiveawaysTab';
import { AdminWheelItem } from './WheelTab';
import { AdminTabKey } from './adminApi';

interface DashboardTabProps {
  events: VRChatEvent[];
  pendingPosts: PendingGalleryPost[];
  allComments: CommentItem[];
  polls: AdminPollItem[];
  giveaways?: AdminGiveawayItem[];
  wheels?: AdminWheelItem[];
  pixMessages?: PixMessageRecord[];
  supporterPoints?: SupporterPointsRecord[];
  pointsConfig?: PointsConfig | null;
  canAccess: (mod: AdminModuleKey) => boolean;
  onNavigateTab: (tab: AdminTabKey) => void;
}

export default function DashboardTab({
  events,
  pendingPosts,
  allComments,
  polls,
  giveaways = [],
  wheels = [],
  pixMessages = [],
  supporterPoints = [],
  pointsConfig = null,
  canAccess,
  onNavigateTab,
}: DashboardTabProps) {
  const nowMs = Date.now();

  const canSubmissions = canAccess('submissions');
  const canComments = canAccess('comments');
  const canEvents = canAccess('events');
  const canPolls = canAccess('polls');
  const canGiveaways = canAccess('giveaways');
  const canWheels = canAccess('wheels');
  const canPixMessages = canAccess('pix_messages');
  const canPoints = canAccess('points');
  const canOverlays = canAccess('overlays');
  const canChatCommands = canAccess('chat_commands');
  const canGallery = canAccess('gallery');

  // Próximo evento (prioriza ao vivo, depois próximo futuro; fallback para o mais recente)
  const nextEvent = (() => {
    if (!canEvents || events.length === 0) return null;
    const ranked = [...events].sort((a, b) => {
      const rank = { live: 0, upcoming: 1, ended: 2 } as const;
      const sa = getEventWindowStatus(a, nowMs);
      const sb = getEventWindowStatus(b, nowMs);
      if (rank[sa.status] !== rank[sb.status]) return rank[sa.status] - rank[sb.status];
      return (sa.startMs ?? 0) - (sb.startMs ?? 0);
    });
    return ranked[0] || null;
  })();

  const nextEventWin = nextEvent ? getEventWindowStatus(nextEvent, nowMs) : null;

  // Enquete ativa na Home
  const activePoll = canPolls
    ? polls.find(
        (p) =>
          p.status !== 'draft' &&
          (p.effectivelyActive ?? p.active) &&
          p.show_on_home !== false
      ) || null
    : null;

  const leadingOption = (() => {
    if (!activePoll || !activePoll.options || activePoll.options.length === 0) return null;
    return [...activePoll.options].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))[0] || null;
  })();

  // Sorteio aberto mais recente
  const openGiveaways = canGiveaways
    ? giveaways.filter((g) => g.status === 'open')
    : [];
  const latestGiveaway = openGiveaways[0] || giveaways[0] || null;
  const latestWheel = canWheels ? wheels[0] || null : null;
  const latestPix = canPixMessages ? pixMessages[0] || null : null;

  const hasAnyCard =
    canSubmissions ||
    canComments ||
    canEvents ||
    canPolls ||
    canGiveaways ||
    canWheels ||
    canPixMessages ||
    canPoints ||
    canOverlays ||
    canChatCommands;

  const totalPointsInCirculation = supporterPoints.reduce(
    (acc, s) => acc + (Number(s.balance) || 0),
    0
  );
  const topPointHolder = canPoints ? supporterPoints[0] || null : null;

  return (
    <div className="space-y-6">
      {/* Grade de Cards de Resumo (exibe somente módulos ativos para o usuário) */}
      {hasAnyCard && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. Fotos aguardando aprovação */}
          {canSubmissions && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-lycoris-600/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-lycoris-600/10 blur-2xl" />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Fotos aguardando aprovação
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-serif text-3xl sm:text-4xl font-bold text-white">
                      {pendingPosts.length}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        pendingPosts.length > 0 ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {pendingPosts.length > 0 ? 'pendentes de revisão' : 'tudo em dia'}
                    </span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-lycoris-950/80 border border-lycoris-700/50 flex items-center justify-center text-lycoris-400 shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">Galeria &rsaquo; Aprovar Fotos</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('submissions')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-lycoris-400 hover:text-lycoris-300 transition-colors"
                >
                  <span>Revisar fila</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 2. Comentários na moderação */}
          {canComments && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/45 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-gothic-gold/10 blur-2xl" />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Comentários na moderação
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-serif text-3xl sm:text-4xl font-bold text-white">
                      {allComments.length}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {allComments.length === 1
                        ? 'comentário registrado'
                        : 'comentários registrados'}
                    </span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold shrink-0">
                  <MessageSquare className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">Galeria &rsaquo; Moderação</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('comments')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Abrir moderação</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 3. Próximo evento */}
          {canEvents && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-lycoris-600/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Próximo Evento
                    </span>
                    {nextEvent &&
                      (nextEvent.status === 'draft' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-300 text-[10px] font-bold uppercase">
                          <FileEdit className="w-2.5 h-2.5" /> Rascunho
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                          <Globe className="w-2.5 h-2.5" /> Publicado
                        </span>
                      ))}
                  </div>

                  {nextEvent ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {nextEvent.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {nextEvent.date} • {nextEventWin?.timeRangeLabel || nextEvent.time}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">Nenhum evento cadastrado ainda.</p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-lycoris-950/80 border border-lycoris-700/50 flex items-center justify-center text-lycoris-400 shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  {events.length} {events.length === 1 ? 'evento no total' : 'eventos no total'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('events')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-lycoris-400 hover:text-lycoris-300 transition-colors"
                >
                  <span>Gerenciar eventos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 4. Enquete ativa na Home */}
          {canPolls && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-emerald-500/45 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Enquete ativa na Home
                      </span>
                      {activePoll && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Ativa
                        </span>
                      )}
                    </div>
                    {activePoll ? (
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {activePoll.title}
                      </h3>
                    ) : (
                      <p className="text-sm text-zinc-500 pt-1">
                        Nenhuma enquete ativa na página inicial.
                      </p>
                    )}
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                </div>

                {activePoll && leadingOption && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300 truncate">
                        Líder: <strong className="text-white">{leadingOption.label}</strong>
                      </span>
                      <span className="font-mono text-zinc-400 shrink-0">
                        {leadingOption.percentage ?? 0}% • {activePoll.totalVotes ?? 0}{' '}
                        {(activePoll.totalVotes ?? 0) === 1 ? 'voto' : 'votos'}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-lycoris-600 to-lycoris-400 transition-all duration-500"
                        style={{ width: `${leadingOption.percentage ?? 0}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">Funcionalidades &rsaquo; Enquete / Votação</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('polls')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors"
                >
                  <span>Gerenciar enquetes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 5. Sorteios & Giveaways */}
          {canGiveaways && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Sorteios &amp; Roleta OBS
                    </span>
                    {openGiveaways.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {openGiveaways.length} aberto{openGiveaways.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  {latestGiveaway ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {latestGiveaway.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {latestGiveaway.eligible_count ?? 0}{' '}
                        {(latestGiveaway.eligible_count ?? 0) === 1
                          ? 'participante elegível'
                          : 'participantes elegíveis'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">Nenhum sorteio criado ainda.</p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/45 flex items-center justify-center text-gothic-gold shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">Funcionalidades &rsaquo; Sorteios</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('giveaways')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Gerenciar sorteios</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 6. Wheel of Fortune */}
          {canWheels && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Wheel of Fortune
                    </span>
                    {latestWheel?.livepix_enabled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                        LivePix ON
                      </span>
                    )}
                  </div>
                  {latestWheel ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {latestWheel.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {latestWheel.slices.length} campos configurados • {wheels.length}{' '}
                        {wheels.length === 1 ? 'roleta criada' : 'roletas criadas'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">
                      Nenhuma Wheel of Fortune criada ainda.
                    </p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/45 flex items-center justify-center text-gothic-gold shrink-0">
                  <Disc3 className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Wheel of Fortune
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('wheels')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Gerenciar roletas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 7. Mensagens PIX */}
          {canPixMessages && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-emerald-500/45 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Mensagens PIX
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                      {pixMessages.length} {pixMessages.length === 1 ? 'registro' : 'registros'}
                    </span>
                  </div>
                  {latestPix ? (
                    <>
                      <h3 className="font-serif text-lg font-bold text-white truncate">
                        {latestPix.sender_nick}
                        {latestPix.amount_brl != null
                          ? ` • R$ ${Number(latestPix.amount_brl).toFixed(2).replace('.', ',')}`
                          : ''}
                      </h3>
                      <p className="text-xs text-zinc-400 truncate">
                        {latestPix.message || '(Apoio sem mensagem de texto)'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500 pt-1">
                      Nenhuma mensagem PIX registrada ainda.
                    </p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Zap className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Mensagens PIX
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('pix_messages')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors"
                >
                  <span>Ver mensagens</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 8. Sistema de Pontos */}
          {canPoints && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-gothic-gold/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Sistema de Pontos
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/40 text-gothic-gold text-[10px] font-bold uppercase">
                      {supporterPoints.length}{' '}
                      {supporterPoints.length === 1 ? 'carteira' : 'carteiras'}
                    </span>
                  </div>
                  <h3 className="font-serif text-lg font-bold text-gothic-gold truncate flex items-center gap-1.5">
                    {pointsConfig?.currency_icon_url ? (
                      <img
                        src={pointsConfig.currency_icon_url}
                        alt={pointsConfig.currency_name || 'Pontos'}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                    ) : (
                      <span>{pointsConfig?.currency_symbol || '🌸'}</span>
                    )}
                    <span className="truncate">
                      {totalPointsInCirculation.toLocaleString('pt-BR')}{' '}
                      {pointsConfig?.currency_name || 'Pétalas'}
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-400 truncate">
                    {topPointHolder
                      ? `Líder: ${topPointHolder.display_nick} (${Number(
                          topPointHolder.balance
                        ).toLocaleString('pt-BR')})`
                      : 'Converta PIX em pontos para sua futura Loja de Pontos.'}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold shrink-0">
                  <Coins className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Sistema de Pontos
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('points')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Gerenciar pontos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 9. Galeria de Overlays OBS */}
          {canOverlays && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-lycoris-500/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Galeria de Overlays OBS
                  </span>
                  <h3 className="font-serif text-lg font-bold text-white truncate">
                    Metas, Timer, Alertas &amp; Widgets
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Personalize cores ao vivo, simule PIX e copie links para o OBS Studio.
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-lycoris-950/70 border border-lycoris-600/50 flex items-center justify-center text-gothic-gold shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Galeria de Overlays
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('overlays')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Abrir galeria</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 10. Comandos de Chat (TikTok Live) */}
          {canChatCommands && (
            <div className="relative overflow-hidden rounded-2xl bg-zinc-950/85 border border-zinc-800/90 hover:border-pink-500/50 p-5 backdrop-blur-md flex flex-col justify-between gap-4 transition-all">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Comandos de Chat
                  </span>
                  <h3 className="font-serif text-lg font-bold text-white truncate">
                    !pontos &amp; !rank no Chat da Live
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Configure gatilhos do chat, cooldown anti-spam, tempo na tela e teste no OBS.
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-pink-950/70 border border-pink-600/50 flex items-center justify-center text-pink-300 shrink-0">
                  <Terminal className="w-5 h-5" />
                </div>
              </div>

              <div className="relative z-10 pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">
                  Funcionalidades &rsaquo; Comandos de Chat
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('chat_commands')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gothic-gold hover:text-amber-300 transition-colors"
                >
                  <span>Configurar comandos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bloco Compacto de Ações Rápidas (somente módulos liberados para a conta) */}
      <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-5 backdrop-blur-md space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-300">
          <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
          <span>Ações Rápidas</span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {canEvents && (
            <button
              type="button"
              onClick={() => onNavigateTab('events')}
              className="px-4 py-2.5 rounded-xl bg-lycoris-600/20 hover:bg-lycoris-600/35 border border-lycoris-500/50 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Plus className="w-3.5 h-3.5 text-lycoris-400" />
              Novo Evento
            </button>
          )}
          {canPolls && (
            <button
              type="button"
              onClick={() => onNavigateTab('polls')}
              className="px-4 py-2.5 rounded-xl bg-amber-950/50 hover:bg-amber-900/60 border border-gothic-gold/45 text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Nova Enquete
            </button>
          )}
          {canGiveaways && (
            <button
              type="button"
              onClick={() => onNavigateTab('giveaways')}
              className="px-4 py-2.5 rounded-xl bg-amber-950/40 hover:bg-amber-900/55 border border-gothic-gold/45 text-gothic-gold text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Gift className="w-3.5 h-3.5" />
              Novo Sorteio
            </button>
          )}
          {canWheels && (
            <button
              type="button"
              onClick={() => onNavigateTab('wheels')}
              className="px-4 py-2.5 rounded-xl bg-lycoris-950/50 hover:bg-lycoris-900/60 border border-lycoris-500/50 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Disc3 className="w-3.5 h-3.5 text-gothic-gold" />
              Nova Wheel of Fortune
            </button>
          )}
          {canPixMessages && (
            <button
              type="button"
              onClick={() => onNavigateTab('pix_messages')}
              className="px-4 py-2.5 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-500/45 text-emerald-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Zap className="w-3.5 h-3.5 text-emerald-400" />
              Mensagens PIX
            </button>
          )}
          {canOverlays && (
            <button
              type="button"
              onClick={() => onNavigateTab('overlays')}
              className="px-4 py-2.5 rounded-xl bg-lycoris-950/50 hover:bg-lycoris-900/60 border border-lycoris-500/50 text-lycoris-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Layers className="w-3.5 h-3.5 text-gothic-gold" />
              Galeria de Overlays
            </button>
          )}
          {canGallery && (
            <button
              type="button"
              onClick={() => onNavigateTab('gallery')}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <ImageIcon className="w-3.5 h-3.5 text-rose-300" />
              Adicionar Foto
            </button>
          )}
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white text-xs font-semibold inline-flex items-center gap-2 transition-all"
          >
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
            Ver Site Público
          </Link>
        </div>
      </div>
    </div>
  );
}
