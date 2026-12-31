"use client";

import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Crown, History, Lock, Sparkles } from 'lucide-react';
import {
  TCG_ASSETS,
  TCG_RARITY_META,
  type TcgEventRecord,
  type TcgRarity,
  type TcgSharedCardInfo,
} from '@/lib/tcg';

interface TcgChroniclesTabProps {
  linked: boolean;
  events: TcgEventRecord[];
  sharedCardMedia: Record<string, TcgSharedCardInfo>;
}

type ScopeFilter = 'community' | 'mine';
type ChipFilter = 'all' | 'legendary' | 'epic' | 'trade';

const BRT_DATE_FMT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function formatEventTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return BRT_DATE_FMT.format(dt);
}

export default function TcgChroniclesTab({
  linked,
  events,
  sharedCardMedia,
}: TcgChroniclesTabProps) {
  const [scope, setScope] = useState<ScopeFilter>('community');
  const [chip, setChip] = useState<ChipFilter>('all');

  const counts = useMemo(() => {
    const mine = events.filter((e) => e.is_mine).length;
    return { community: events.length, mine };
  }, [events]);

  const filtered = useMemo(() => {
    return events.filter((ev) => {
      if (scope === 'mine' && !ev.is_mine) return false;
      if (chip === 'trade') return ev.event_type === 'trade';
      if (chip === 'legendary') {
        return ev.event_type === 'drop' && ev.card_rarity === 'legendary';
      }
      if (chip === 'epic') {
        return ev.event_type === 'drop' && ev.card_rarity === 'epic';
      }
      return true;
    });
  }, [events, scope, chip]);

  if (!linked) {
    return (
      <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-8 text-center space-y-2">
        <Lock className="w-7 h-7 text-gothic-gold/70 mx-auto" />
        <h3 className="font-serif text-base font-bold text-white">
          Crônicas do Lycoris TCG
        </h3>
        <p className="text-xs text-zinc-400 max-w-md mx-auto">
          Entre e vincule sua carteira para acompanhar os drops raros, cartas exclusivas e trocas concluídas da comunidade.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-gothic-gold" />
              Crônicas do Lycoris TCG
            </h3>
            <p className="text-[11px] text-zinc-400">
              Drops Épicos, Carmesim, cartas de tiragem limitada e trocas aceitas — separados das Crônicas do Grimório.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-black/70 border border-zinc-800 p-1 shrink-0">
            <button
              type="button"
              onClick={() => setScope('community')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                scope === 'community'
                  ? 'bg-lycoris-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Comunidade ({counts.community})
            </button>
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                scope === 'mine'
                  ? 'bg-lycoris-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Minhas ({counts.mine})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'legendary', label: 'Carmesim' },
              { key: 'epic', label: 'Épicas' },
              { key: 'trade', label: 'Trocas' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setChip(item.key)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                chip === item.key
                  ? item.key === 'legendary'
                    ? 'bg-rose-950/85 border-rose-400/70 text-rose-100'
                    : item.key === 'epic'
                    ? 'bg-purple-950/85 border-purple-400/70 text-purple-100'
                    : item.key === 'trade'
                    ? 'bg-sky-950/85 border-sky-400/70 text-sky-100'
                    : 'bg-amber-950/80 border-gothic-gold/70 text-gothic-gold'
                  : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-8 text-center space-y-1.5">
          <Sparkles className="w-6 h-6 text-zinc-600 mx-auto" />
          <p className="text-xs font-bold text-zinc-300">
            Nenhuma crônica encontrada neste filtro ainda.
          </p>
          <p className="text-[11px] text-zinc-500">
            Quando alguém tirar uma carta Épica, Carmesim, limitada ou concluir uma troca, o registro aparecerá aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((ev) => {
            const isTrade = ev.event_type === 'trade';
            const rarityKey: TcgRarity =
              ev.card_rarity && ev.card_rarity in TCG_RARITY_META
                ? (ev.card_rarity as TcgRarity)
                : 'common';
            const rarityMeta = TCG_RARITY_META[rarityKey];
            const cardMedia = ev.card_id ? sharedCardMedia[ev.card_id] : null;
            const secondMedia = ev.secondary_card_id
              ? sharedCardMedia[ev.secondary_card_id]
              : null;

            const cardBorderCls = isTrade
              ? 'border-sky-500/40 bg-gradient-to-r from-sky-950/30 via-zinc-950/90 to-zinc-950/90'
              : rarityKey === 'legendary'
              ? 'border-rose-400/55 bg-gradient-to-r from-rose-950/35 via-amber-950/15 to-zinc-950/95'
              : rarityKey === 'epic'
              ? 'border-purple-400/50 bg-gradient-to-r from-purple-950/35 via-zinc-950/90 to-zinc-950/90'
              : 'border-gothic-gold/45 bg-gradient-to-r from-amber-950/25 via-zinc-950/90 to-zinc-950/90';

            return (
              <div
                key={ev.id}
                className={`rounded-2xl border p-3.5 flex items-center gap-3 ${cardBorderCls}`}
              >
                {/* Miniatura(s) 5:7 */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <div
                    className={`w-10 sm:w-11 aspect-[5/7] rounded-lg overflow-hidden border bg-black ${
                      rarityMeta.isChameleon ? 'border-amber-200/80' : rarityMeta.borderCls
                    }`}
                  >
                    <img
                      src={cardMedia?.image_url || TCG_ASSETS.cardBack}
                      alt={ev.card_name || 'Carta TCG'}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {isTrade && (
                    <>
                      <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <div className="w-10 sm:w-11 aspect-[5/7] rounded-lg overflow-hidden border border-zinc-700 bg-black">
                        <img
                          src={secondMedia?.image_url || TCG_ASSETS.cardBack}
                          alt={ev.secondary_card_name || 'Carta trocada'}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Conteúdo */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isTrade ? (
                      <span className="px-2 py-0.5 rounded-full border bg-sky-950/85 border-sky-400/60 text-sky-100 text-[9px] font-black uppercase tracking-wider">
                        Troca Aceita
                      </span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider ${rarityMeta.badgeCls}`}
                      >
                        {rarityMeta.shortLabel}
                      </span>
                    )}
                    {ev.is_limited && (
                      <span className="px-2 py-0.5 rounded-full border bg-amber-950/90 border-gothic-gold/75 text-gothic-gold text-[9px] font-mono font-black inline-flex items-center gap-1">
                        <Crown className="w-2.5 h-2.5" />
                        {ev.supply_max
                          ? `${ev.supply_used ?? '?'}/${ev.supply_max}`
                          : 'EXCLUSIVA'}
                      </span>
                    )}
                    {ev.quantity > 1 && !isTrade && (
                      <span className="px-1.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200 text-[9px] font-mono font-black">
                        {ev.quantity}x
                      </span>
                    )}
                    {ev.is_mine && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/45 text-emerald-200 text-[9px] font-bold">
                        Você
                      </span>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                    {ev.headline}
                  </p>
                  {ev.detail && (
                    <p className="text-[11px] text-zinc-400 leading-snug truncate">
                      {ev.detail}
                    </p>
                  )}
                </div>

                <span className="text-[10px] font-mono text-zinc-500 shrink-0 self-start">
                  {formatEventTime(ev.created_at)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
