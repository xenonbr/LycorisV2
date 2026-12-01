"use client";

import React, { useEffect, useState } from 'react';
import { Calendar, Download, Trash2, Trophy, Clock } from 'lucide-react';
import { EventRegistration, VRChatEvent } from '@/lib/types';
import { getEventWindowStatus } from '@/lib/eventStatus';
import { api } from './adminApi';
import RaffleModal from './RaffleModal';

interface RegistrationsTabProps {
  registrations: EventRegistration[];
  setRegistrations: React.Dispatch<React.SetStateAction<EventRegistration[]>>;
  events: VRChatEvent[];
  currentAdmin: { id: string; label: string; isMaster: boolean };
  showToast: (msg: string) => void;
}

export default function RegistrationsTab({
  registrations,
  setRegistrations,
  events,
  currentAdmin,
  showToast,
}: RegistrationsTabProps) {
  const [regFilter, setRegFilter] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [raffleTarget, setRaffleTarget] = useState<{
    event: VRChatEvent;
    participants: EventRegistration[];
  } | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const isRaffleCategory = (category?: string) =>
    /sorteio/i.test(String(category || ''));

  const visibleEvents = currentAdmin.isMaster
    ? events
    : events.filter((ev) => Boolean(ev.created_by_id) && ev.created_by_id === currentAdmin.id);

  const visibleEventIds = new Set(visibleEvents.map((e) => e.id));
  const visibleRegistrations = currentAdmin.isMaster
    ? registrations
    : registrations.filter((r) => visibleEventIds.has(r.event_id));

  const handleDeleteRegistration = async (id: string) => {
    if (!confirm('Remover esta inscrição?')) return;
    const res = await api('/api/registrations?id=' + id, { method: 'DELETE' });
    if (res.ok) {
      setRegistrations((prev) => prev.filter((r) => r.id !== id));
      showToast('Inscrição removida');
    } else {
      showToast('Erro ao remover inscrição');
    }
  };

  const filteredRegistrations = regFilter
    ? visibleRegistrations.filter((r) => r.event_id === regFilter)
    : visibleRegistrations;

  const eventTitle = (id: string) =>
    visibleEvents.find((e) => e.id === id)?.title || 'Evento encerrado / removido';

  const exportRegistrationsCsv = (targetEventId?: string) => {
    const list = targetEventId
      ? visibleRegistrations.filter((r) => r.event_id === targetEventId)
      : filteredRegistrations;
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Evento', 'Nome', 'Usuario', 'Observacoes', 'Inscrito em'],
      ...list.map((r) => [
        eventTitle(r.event_id),
        r.name,
        r.username,
        r.notes || '',
        new Date(r.created_at).toLocaleString('pt-BR'),
      ]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    const evObj = targetEventId ? events.find((e) => e.id === targetEventId) : null;
    const slug = evObj
      ? evObj.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/gi, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 35)
      : 'todos';
    a.download = `inscricoes-${slug || 'evento'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-bold text-white">
            Inscritos por Evento ({filteredRegistrations.length})
          </h2>
          <p className="text-xs text-zinc-400">
            {currentAdmin.isMaster
              ? 'Inscrições separadas em blocos para cada evento ativo ou encerrado, evitando misturar participantes de eventos simultâneos.'
              : 'Você tem acesso somente às listas de inscritos dos eventos criados pela sua conta.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={regFilter}
            onChange={(e) => setRegFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:border-lycoris-500"
          >
            <option value="">Todos os seus eventos ({visibleRegistrations.length})</option>
            {visibleEvents.map((ev) => {
              const count = visibleRegistrations.filter((r) => r.event_id === ev.id).length;
              return (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({count})
                </option>
              );
            })}
          </select>
          <button
            onClick={() => exportRegistrationsCsv(regFilter || undefined)}
            disabled={filteredRegistrations.length === 0}
            className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {filteredRegistrations.length === 0 && visibleEvents.length === 0 ? (
        <div className="p-10 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 text-center text-zinc-500 text-xs">
          {currentAdmin.isMaster
            ? 'Nenhuma inscrição ou evento ativo até o momento.'
            : 'Você ainda não criou nenhum evento com inscrições.'}
        </div>
      ) : (
        <div className="space-y-5">
          {(() => {
            const groupedMap = new Map<string, EventRegistration[]>();

            visibleEvents.forEach((ev) => {
              if (!regFilter || regFilter === ev.id) {
                groupedMap.set(ev.id, []);
              }
            });

            filteredRegistrations.forEach((reg) => {
              const key = reg.event_id || 'sem-evento';
              if (!groupedMap.has(key)) {
                groupedMap.set(key, []);
              }
              groupedMap.get(key)!.push(reg);
            });

            const groups = Array.from(groupedMap.entries()).filter(
              ([evId, list]) => list.length > 0 || visibleEvents.some((e) => e.id === evId)
            );

            if (groups.length === 0) {
              return (
                <div className="p-10 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 text-center text-zinc-500 text-xs">
                  Nenhuma inscrição encontrada para o filtro selecionado.
                </div>
              );
            }

            return groups.map(([evId, evRegs]) => {
              const evObj = events.find((e) => e.id === evId);
              const hasBg = Boolean(
                evObj?.image_url && evObj.image_url !== '/images/banner.jpg'
              );

              return (
                <div
                  key={evId}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 overflow-hidden backdrop-blur-md shadow-xl"
                >
                  <div className="relative overflow-hidden p-4 sm:px-5 bg-zinc-900/75 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {hasBg && (
                      <div className="pointer-events-none absolute inset-0 z-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={evObj!.image_url}
                          alt=""
                          className="w-full h-full object-cover scale-105 blur-[3px] opacity-30"
                        />
                        <div className="absolute inset-0 bg-zinc-950/70" />
                      </div>
                    )}

                    <div className="relative z-10 space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Calendar className="w-4 h-4 text-lycoris-400 shrink-0" />
                        <h3 className="font-serif font-bold text-sm sm:text-base text-white truncate">
                          {evObj ? evObj.title : 'Evento Encerrado / Removido'}
                        </h3>
                        {evObj?.category && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-lycoris-950 border border-lycoris-800 text-lycoris-300 font-semibold">
                            {evObj.category}
                          </span>
                        )}
                        {evObj?.is_external && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold font-semibold">
                            {evObj.external_platform || 'Fora do VRChat'}
                          </span>
                        )}
                        <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold">
                          {evRegs.length} {evRegs.length === 1 ? 'inscrito' : 'inscritos'}
                        </span>
                      </div>

                      {evObj ? (
                        <p className="text-[11px] text-zinc-400">
                          {evObj.date} às {evObj.time} •{' '}
                          <span className="text-zinc-300">{evObj.vrchat_world}</span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-zinc-500">ID do evento: {evId}</p>
                      )}
                    </div>

                    {(() => {
                      const isRaffle = evObj ? isRaffleCategory(evObj.category) : false;
                      const win = evObj ? getEventWindowStatus(evObj, nowMs) : null;
                      const canRunRaffle =
                        Boolean(evObj) &&
                        isRaffle &&
                        evRegs.length > 0 &&
                        (win?.status === 'live' || win?.status === 'ended');

                      if (!isRaffle && evRegs.length === 0) return null;

                      return (
                        <div className="relative z-10 flex items-center gap-2 flex-wrap self-start sm:self-center shrink-0">
                          {isRaffle && evObj && (
                            <button
                              type="button"
                              disabled={!canRunRaffle}
                              onClick={() =>
                                setRaffleTarget({ event: evObj, participants: evRegs })
                              }
                              title={
                                evRegs.length === 0
                                  ? 'É necessário ter ao menos 1 inscrito para sortear'
                                  : win?.status === 'upcoming'
                                  ? `O sorteio será liberado automaticamente quando o evento iniciar (${evObj.date} às ${evObj.time})`
                                  : 'Realizar sorteio entre os inscritos (1º, 2º e 3º lugar)'
                              }
                              className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                                canRunRaffle
                                  ? 'bg-gradient-to-r from-amber-500 via-gothic-gold to-amber-400 hover:brightness-110 border-gothic-gold text-black shadow-gold-glow'
                                  : 'bg-zinc-900/90 border-zinc-700 text-zinc-400 cursor-not-allowed opacity-75'
                              }`}
                            >
                              {win?.status === 'upcoming' ? (
                                <>
                                  <Clock className="w-3.5 h-3.5 text-gothic-gold" />
                                  <span>Sorteio (aguardando início)</span>
                                </>
                              ) : (
                                <>
                                  <Trophy className="w-3.5 h-3.5" />
                                  <span>Realizar Sorteio</span>
                                </>
                              )}
                            </button>
                          )}

                          {evRegs.length > 0 && (
                            <button
                              type="button"
                              onClick={() => exportRegistrationsCsv(evId)}
                              className="px-3 py-1.5 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5 text-lycoris-400" />
                              <span>CSV deste Evento</span>
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {evRegs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-500 italic">
                      Nenhum participante inscrito neste evento ainda.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-zinc-400 bg-zinc-950/50 border-b border-zinc-800/80">
                          <tr>
                            <th className="p-3 sm:px-5 font-semibold w-10">#</th>
                            <th className="p-3 font-semibold">Nome</th>
                            <th className="p-3 font-semibold">
                              {evObj?.is_external
                                ? 'Usuário (Rede / VRChat)'
                                : 'Usuário VRChat'}
                            </th>
                            <th className="p-3 font-semibold">Observações</th>
                            <th className="p-3 font-semibold">Inscrito em</th>
                            <th className="p-3 sm:px-5 text-right font-semibold">Ação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-900">
                          {evRegs.map((r, idx) => (
                            <tr key={r.id} className="hover:bg-zinc-900/40 transition-colors">
                              <td className="p-3 sm:px-5 text-zinc-500 font-mono">{idx + 1}</td>
                              <td className="p-3 text-white font-medium">{r.name}</td>
                              <td className="p-3 text-lycoris-400 font-semibold">{r.username}</td>
                              <td
                                className="p-3 text-zinc-400 max-w-[260px] truncate"
                                title={r.notes || ''}
                              >
                                {r.notes || '—'}
                              </td>
                              <td className="p-3 text-zinc-500 whitespace-nowrap">
                                {new Date(r.created_at).toLocaleString('pt-BR')}
                              </td>
                              <td className="p-3 sm:px-5 text-right">
                                <button
                                  onClick={() => handleDeleteRegistration(r.id)}
                                  title="Remover inscrição"
                                  className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/40 transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      )}

      <RaffleModal
        open={Boolean(raffleTarget)}
        event={raffleTarget?.event || null}
        participants={raffleTarget?.participants || []}
        onClose={() => setRaffleTarget(null)}
      />
    </div>
  );
}
