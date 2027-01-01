"use client";

import React, { useMemo, useState } from 'react';
import { TcgProgressiveImage, useProgressiveGrid } from './TcgProgressiveGrid';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Eye,
  EyeOff,
  Lock,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  TCG_ASSETS,
  TCG_RARITIES,
  TCG_RARITY_META,
  getTcgLimitedBadgeMeta,
  type TcgCard,
  type TcgCollectorProfile,
  type TcgRarity,
  type TcgSet,
  type TcgSharedCardInfo,
  type TcgUserCard,
} from '@/lib/tcg';
import TcgInteractiveCard3D from './TcgInteractiveCard3D';

type SortKey = 'progress' | 'duplicates' | 'missing_for_me' | 'name';
type CollectorCardFilter = 'discovered' | 'duplicates' | 'missing_for_me' | 'missing';

interface TcgCollectorsTabProps {
  linked: boolean;
  shopUrl: string;
  tradesEnabled: boolean;
  isMyAlbumPublic: boolean;
  togglingPrivacy: boolean;
  onTogglePrivacy: (nextPublic: boolean) => Promise<void> | void;
  collectors: TcgCollectorProfile[];
  cards: TcgCard[];
  sets: TcgSet[];
  sharedCardMedia: Record<string, TcgSharedCardInfo>;
  myOwnedMap: Map<string, TcgUserCard>;
  onStartTradeFromCard: (partnerId: string, cardId: string) => void;
}

export default function TcgCollectorsTab({
  linked,
  shopUrl,
  tradesEnabled,
  isMyAlbumPublic,
  togglingPrivacy,
  onTogglePrivacy,
  collectors,
  cards,
  sets,
  sharedCardMedia,
  myOwnedMap,
  onStartTradeFromCard,
}: TcgCollectorsTabProps) {
  const [searchCollector, setSearchCollector] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('progress');
  const [selectedCollectorId, setSelectedCollectorId] = useState<string>('');

  const [cardFilter, setCardFilter] = useState<CollectorCardFilter>('discovered');
  const [cardSearch, setCardSearch] = useState('');
  const [filterSetId, setFilterSetId] = useState('all');
  const [filterRarity, setFilterRarity] = useState<'all' | TcgRarity>('all');
  const [previewCardId, setPreviewCardId] = useState<string | null>(null);

  const totalCards = cards.length;

  const setMap = useMemo(() => {
    const map = new Map<string, TcgSet>();
    for (const s of sets) map.set(s.id, s);
    return map;
  }, [sets]);

  const cardMap = useMemo(() => {
    const map = new Map<string, TcgCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const enrichedCollectors = useMemo(() => {
    return collectors.map((col) => {
      const missingForMeCount = col.is_me
        ? 0
        : col.cards.filter((entry) => (myOwnedMap.get(entry.card_id)?.quantity || 0) === 0).length;
      const missingForMeTradeable = col.is_me
        ? 0
        : col.cards.filter(
            (entry) =>
              entry.available > 0 && (myOwnedMap.get(entry.card_id)?.quantity || 0) === 0
          ).length;
      const pct = totalCards > 0 ? Math.round((col.unique_count / totalCards) * 100) : 0;
      return {
        ...col,
        pct,
        missingForMeCount,
        missingForMeTradeable,
      };
    });
  }, [collectors, myOwnedMap, totalCards]);

  const filteredCollectors = useMemo(() => {
    const q = searchCollector.trim().toLowerCase();
    const list = enrichedCollectors.filter((col) => {
      if (!q) return true;
      return col.display_nick.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'progress') {
        if (b.unique_count !== a.unique_count) return b.unique_count - a.unique_count;
      } else if (sortBy === 'duplicates') {
        if (b.duplicates_count !== a.duplicates_count) {
          return b.duplicates_count - a.duplicates_count;
        }
      } else if (sortBy === 'missing_for_me') {
        if (b.missingForMeTradeable !== a.missingForMeTradeable) {
          return b.missingForMeTradeable - a.missingForMeTradeable;
        }
        if (b.missingForMeCount !== a.missingForMeCount) {
          return b.missingForMeCount - a.missingForMeCount;
        }
      }
      return a.display_nick.localeCompare(b.display_nick, 'pt-BR');
    });
  }, [enrichedCollectors, searchCollector, sortBy]);

  const activeCollector = useMemo(() => {
    if (selectedCollectorId) {
      const found = enrichedCollectors.find((c) => c.id === selectedCollectorId);
      if (found) return found;
    }
    return filteredCollectors[0] || enrichedCollectors[0] || null;
  }, [selectedCollectorId, enrichedCollectors, filteredCollectors]);

  const activeEntryMap = useMemo(() => {
    const map = new Map<
      string,
      { card_id: string; quantity: number; locked_qty: number; available: number }
    >();
    if (!activeCollector) return map;
    for (const e of activeCollector.cards) map.set(e.card_id, e);
    return map;
  }, [activeCollector]);

  const rarityCounts = useMemo(() => {
    const counts: Record<TcgRarity, number> = {
      common: 0,
      uncommon: 0,
      rare: 0,
      epic: 0,
      legendary: 0,
    };
    if (!activeCollector) return counts;
    for (const entry of activeCollector.cards) {
      const c = cardMap.get(entry.card_id);
      if (c) counts[c.rarity] = (counts[c.rarity] || 0) + 1;
    }
    return counts;
  }, [activeCollector, cardMap]);

  const displayedCards = useMemo(() => {
    if (!activeCollector) return [];
    const q = cardSearch.trim().toLowerCase();
    return cards.filter((c) => {
      if (filterSetId !== 'all' && c.set_id !== filterSetId) return false;
      if (filterRarity !== 'all' && c.rarity !== filterRarity) return false;

      const entry = activeEntryMap.get(c.id);
      const qty = entry?.quantity || 0;
      const myQty = myOwnedMap.get(c.id)?.quantity || 0;

      if (cardFilter === 'discovered' && qty <= 0) return false;
      if (cardFilter === 'duplicates' && qty < 2) return false;
      if (cardFilter === 'missing_for_me' && (qty <= 0 || myQty > 0)) return false;
      if (cardFilter === 'missing' && qty > 0) return false;

      if (q) {
        const shared = qty > 0 ? sharedCardMedia[c.id] : undefined;
        const numStr = String(c.card_number).padStart(3, '0');
        const hitNum = numStr.includes(q.replace(/^#/, ''));
        const hitTag = (c.element_tag || '').toLowerCase().includes(q);
        const hitName = Boolean(shared?.name && shared.name.toLowerCase().includes(q));
        if (!hitNum && !hitTag && !hitName) return false;
      }
      return true;
    });
  }, [
    activeCollector,
    activeEntryMap,
    cards,
    cardFilter,
    cardSearch,
    filterRarity,
    filterSetId,
    myOwnedMap,
    sharedCardMedia,
  ]);

  const collectorGrid = useProgressiveGrid(
    displayedCards.length,
    `${activeCollector?.id ?? ''}|${displayedCards.length}|${displayedCards[0]?.id ?? ''}|${
      displayedCards[displayedCards.length - 1]?.id ?? ''
    }`,
    { base: 2, sm: 3, md: 4 }
  );

  const previewCard = previewCardId ? cardMap.get(previewCardId) || null : null;
  const previewEntry = previewCardId ? activeEntryMap.get(previewCardId) : undefined;
  const previewShared = previewCardId ? sharedCardMedia[previewCardId] : undefined;
  const previewMyQty = previewCardId ? myOwnedMap.get(previewCardId)?.quantity || 0 : 0;

  if (!linked) {
    return (
      <section className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-8 sm:p-10 text-center space-y-3">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-lycoris-950/80 border border-lycoris-500/40 flex items-center justify-center">
          <Lock className="w-5 h-5 text-gothic-gold" />
        </div>
        <h2 className="font-serif text-lg font-black text-white">
          Área Exclusiva de Colecionadores
        </h2>
        <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
          Para proteger as cartas ainda inéditas do cofre, entre e vincule sua carteira na loja principal para explorar os álbuns públicos da comunidade e propor trocas.
        </p>
        <div className="pt-1">
          <Link
            href={shopUrl}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-black uppercase tracking-wider"
          >
            Entrar na Loja
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {/* Banner de Privacidade do Meu Álbum */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`mt-0.5 w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
              isMyAlbumPublic
                ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-300'
                : 'bg-zinc-900 border-zinc-700 text-zinc-400'
            }`}
          >
            {isMyAlbumPublic ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-bold text-white">
              {isMyAlbumPublic
                ? 'Seu álbum está visível na comunidade'
                : 'Seu álbum está privado (oculto)'}
            </p>
            <p className="text-[11px] text-zinc-400 leading-snug">
              {isMyAlbumPublic
                ? 'Outros colecionadores vinculados podem ver suas cartas obtidas e enviar propostas de troca.'
                : 'Você não aparece em Colecionadores nem recebe novas propostas de troca. Trocas antigas continuam no histórico.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={togglingPrivacy}
          onClick={() => void onTogglePrivacy(!isMyAlbumPublic)}
          className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:opacity-50 ${
            isMyAlbumPublic
              ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
              : 'bg-emerald-700 hover:bg-emerald-600 border-emerald-400/50 text-white'
          }`}
        >
          {isMyAlbumPublic ? (
            <>
              <EyeOff className="w-3.5 h-3.5" />
              {togglingPrivacy ? 'Salvando...' : 'Ocultar meu álbum'}
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" />
              {togglingPrivacy ? 'Salvando...' : 'Tornar público'}
            </>
          )}
        </button>
      </div>

      {enrichedCollectors.length === 0 ? (
        <div className="rounded-2xl bg-zinc-950/70 border border-dashed border-zinc-800 p-10 text-center text-xs text-zinc-400 space-y-1">
          <Users className="w-6 h-6 text-zinc-600 mx-auto mb-1" />
          <p>Nenhum colecionador público com cartas ainda.</p>
          <p className="text-[11px] text-zinc-500">
            Abra pacotinhos e mantenha seu álbum público para aparecer aqui.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Coluna esquerda: lista de colecionadores */}
          <aside className="lg:col-span-4 rounded-2xl bg-zinc-950/85 border border-zinc-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-sm font-bold text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-gothic-gold" />
                Colecionadores ({filteredCollectors.length})
              </h2>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchCollector}
                  onChange={(e) => setSearchCollector(e.target.value)}
                  placeholder="Buscar por nick..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['progress', '% Progresso'],
                    ['missing_for_me', 'Que me faltam'],
                    ['duplicates', 'Repetidas'],
                    ['name', 'A–Z'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSortBy(id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                      sortBy === id
                        ? 'bg-gothic-gold text-zinc-950 border-gothic-gold'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[420px] lg:max-h-[560px] overflow-y-auto space-y-1.5 pr-1">
              {filteredCollectors.length === 0 ? (
                <p className="text-[11px] text-zinc-500 text-center py-6">
                  Nenhum jogador encontrado.
                </p>
              ) : (
                filteredCollectors.map((col) => {
                  const isActive = activeCollector?.id === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        setSelectedCollectorId(col.id);
                        setCardFilter('discovered');
                      }}
                      className={`w-full text-left rounded-xl border p-3 transition-all space-y-2 ${
                        isActive
                          ? 'bg-gradient-to-r from-lycoris-950/90 to-zinc-950 border-gothic-gold/60 shadow-lg'
                          : 'bg-black/55 border-zinc-800/80 hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-white truncate">
                            {col.display_nick}
                          </span>
                          {col.is_me && (
                            <span className="px-1.5 py-0.5 rounded bg-gothic-gold/20 border border-gothic-gold/50 text-[9px] font-black uppercase text-gothic-gold shrink-0">
                              Você
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] font-black text-gothic-gold shrink-0">
                          {col.pct}%
                        </span>
                      </div>

                      <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-lycoris-600 to-gothic-gold"
                          style={{ width: `${col.pct}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-zinc-400">
                        <span className="font-mono">
                          {col.unique_count}/{totalCards} cartas
                        </span>
                        {col.duplicates_count > 0 && (
                          <span className="text-amber-300/90">
                            {col.duplicates_count} rep.
                          </span>
                        )}
                        {!col.is_me && col.missingForMeCount > 0 && (
                          <span className="text-emerald-300 font-bold">
                            +{col.missingForMeCount} que te faltam
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Coluna direita: álbum visual do colecionador */}
          <div className="lg:col-span-8 rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-4">
            {!activeCollector ? (
              <p className="text-xs text-zinc-500 text-center py-12">
                Selecione um colecionador para visualizar o álbum.
              </p>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-xl font-black text-white">
                        {activeCollector.display_nick}
                      </h3>
                      {activeCollector.is_me && (
                        <span className="px-2 py-0.5 rounded-full bg-gothic-gold/20 border border-gothic-gold/50 text-[10px] font-black uppercase text-gothic-gold">
                          Você
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 font-mono">
                      {activeCollector.unique_count}/{totalCards} descobertas ({activeCollector.pct}%)
                      {' · '}
                      {activeCollector.duplicates_count} repetida(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {TCG_RARITIES.map((r) => (
                      <span
                        key={r}
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${TCG_RARITY_META[r].badgeCls}`}
                      >
                        {TCG_RARITY_META[r].shortLabel}: {rarityCounts[r]}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Filtros do álbum do colecionador */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['discovered', `Descobertas (${activeCollector.unique_count})`],
                        [
                          'duplicates',
                          `Repetidas (${activeCollector.cards.filter((e) => e.quantity >= 2).length})`,
                        ],
                        ...(activeCollector.is_me
                          ? []
                          : ([
                              [
                                'missing_for_me',
                                `Que me faltam (${activeCollector.missingForMeCount})`,
                              ],
                            ] as const)),
                        [
                          'missing',
                          `Faltantes (${Math.max(0, totalCards - activeCollector.unique_count)})`,
                        ],
                      ] as Array<[CollectorCardFilter, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCardFilter(id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                          cardFilter === id
                            ? 'bg-gothic-gold text-zinc-950 border-gothic-gold'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={cardSearch}
                        onChange={(e) => setCardSearch(e.target.value)}
                        placeholder="Buscar nome, # ou tema..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                      />
                    </div>
                    <select
                      value={filterSetId}
                      onChange={(e) => setFilterSetId(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                    >
                      <option value="all">Todas as coleções</option>
                      {sets.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filterRarity}
                      onChange={(e) => setFilterRarity(e.target.value as 'all' | TcgRarity)}
                      className="px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                    >
                      <option value="all">Todas as raridades</option>
                      {TCG_RARITIES.map((r) => (
                        <option key={r} value={r}>
                          {TCG_RARITY_META[r].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Grid 5:7 */}
                {displayedCards.length === 0 ? (
                  <div className="rounded-xl bg-black/50 border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
                    Nenhuma carta nesta categoria com os filtros atuais.
                  </div>
                ) : (
                  <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {displayedCards.slice(0, collectorGrid.visibleCount).map((card, cardIndex) => {
                      const gridItem = collectorGrid.itemProps(cardIndex);
                      const entry = activeEntryMap.get(card.id);
                      const qty = entry?.quantity || 0;
                      const avail = entry?.available || 0;
                      const hasCard = qty > 0;
                      const shared = hasCard ? sharedCardMedia[card.id] : undefined;
                      const myQty = myOwnedMap.get(card.id)?.quantity || 0;
                      const meta = TCG_RARITY_META[card.rarity];
                      const imgUrl =
                        hasCard && shared?.image_url ? shared.image_url : TCG_ASSETS.cardBack;
                      const canTradeThis =
                        !activeCollector.is_me && tradesEnabled && hasCard && avail > 0;

                      return (
                        <div
                          key={card.id}
                          style={gridItem.style}
                          className={`${gridItem.className} flex flex-col rounded-2xl bg-black/60 border border-zinc-800/90 overflow-hidden`}
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewCardId(card.id)}
                            className={`group relative aspect-[5/7] w-full overflow-hidden border-b-2 text-left transition-transform hover:brightness-110 ${
                              hasCard
                                ? meta.isChameleon
                                  ? 'lycoris-legendary-card'
                                  : meta.borderCls
                                : 'border-zinc-800'
                            }`}
                          >
                            <TcgProgressiveImage
                              src={imgUrl}
                              alt={
                                hasCard && shared?.name
                                  ? shared.name
                                  : `Carta #${String(card.card_number).padStart(3, '0')}`
                              }
                              priority={gridItem.priority}
                              onSettled={gridItem.onImageSettled}
                              className={`w-full h-full object-cover ${
                                hasCard ? '' : 'brightness-[0.35] grayscale'
                              }`}
                            />
                            <div className="absolute top-1.5 left-1.5 right-1.5 flex items-start justify-between gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded-full border text-[9px] font-black uppercase ${meta.badgeCls}`}
                              >
                                {meta.shortLabel}
                              </span>
                              {qty > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-black/85 border border-gothic-gold/60 text-gothic-gold text-[9px] font-mono font-black">
                                  x{qty}
                                </span>
                              )}
                            </div>

                            {hasCard && !activeCollector.is_me && myQty === 0 && (
                              <span className="absolute top-8 left-1.5 px-1.5 py-0.5 rounded bg-emerald-500 text-zinc-950 text-[8px] font-black uppercase tracking-wider shadow">
                                Falta p/ você
                              </span>
                            )}

                            {(() => {
                              const lim = getTcgLimitedBadgeMeta(card);
                              if (!lim) return null;
                              return (
                                <span
                                  className={`absolute bottom-12 left-1.5 px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black ${lim.badgeCls}`}
                                >
                                  {lim.label}
                                </span>
                              );
                            })()}

                            <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/95 via-black/75 to-transparent">
                              <p className="text-[11px] font-bold text-white truncate">
                                {hasCard && shared?.name ? shared.name : 'Carta Desconhecida'}
                              </p>
                              <p className="text-[9px] font-mono text-zinc-400">
                                #{String(card.card_number).padStart(3, '0')}
                                {hasCard && avail > 0 && !activeCollector.is_me
                                  ? ` · ${avail} disp.`
                                  : ''}
                              </p>
                            </div>
                          </button>

                          {canTradeThis && (
                            <button
                              type="button"
                              onClick={() => onStartTradeFromCard(activeCollector.id, card.id)}
                              className="w-full py-1.5 px-2 bg-lycoris-900/75 hover:bg-lycoris-700 text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 transition-colors"
                            >
                              <ArrowLeftRight className="w-3 h-3 shrink-0" />
                              Propor Troca
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div ref={collectorGrid.sentinelRef} aria-hidden className="h-px w-full" />
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal de visualização rápida da carta do colecionador */}
      {previewCard && activeCollector && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md lycoris-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewCardId(null);
          }}
        >
          <div className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#160b14] to-[#08080c] border border-zinc-700 p-4 space-y-3.5 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setPreviewCardId(null)}
              aria-label="Fechar"
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>

            {(() => {
              const qty = previewEntry?.quantity || 0;
              const avail = previewEntry?.available || 0;
              const hasCard = qty > 0;
              const meta = TCG_RARITY_META[previewCard.rarity];
              const setName = setMap.get(previewCard.set_id)?.name || 'Coleção';

              return (
                <>
                  <div className="flex justify-center pt-1">
                    <TcgInteractiveCard3D
                      imageUrl={hasCard ? previewShared?.image_url || null : null}
                      alt={
                        hasCard && previewShared?.name
                          ? previewShared.name
                          : 'Carta Desconhecida'
                      }
                      rarity={previewCard.rarity}
                      locked={!hasCard || !previewShared?.image_url}
                      lockedLabel="Não obtida"
                      sizeClassName="w-[215px] sm:w-[235px]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase ${meta.badgeCls}`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400">
                        #{String(previewCard.card_number).padStart(3, '0')}
                      </span>
                      {hasCard && !activeCollector.is_me && previewMyQty === 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-zinc-950 text-[9px] font-black uppercase">
                          Falta no seu álbum
                        </span>
                      )}
                    </div>
                    <h4 className="font-serif text-lg font-black text-white">
                      {hasCard && previewShared?.name ? previewShared.name : 'Carta Desconhecida'}
                    </h4>
                    <p className="text-[11px] text-zinc-400">
                      {setName}
                      {previewCard.element_tag ? ` · ${previewCard.element_tag}` : ''}
                    </p>
                  </div>

                  {hasCard && (
                    <div className="rounded-xl bg-black/60 border border-zinc-800 p-3 flex items-center justify-between text-xs">
                      <span className="text-zinc-400">
                        {activeCollector.is_me
                          ? 'Suas cópias'
                          : `Cópias de ${activeCollector.display_nick}`}
                      </span>
                      <span className="font-mono font-bold text-white">
                        {qty} ({avail} disp.)
                      </span>
                    </div>
                  )}

                  {!activeCollector.is_me && tradesEnabled && hasCard && avail > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewCardId(null);
                        onStartTradeFromCard(activeCollector.id, previewCard.id);
                      }}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-amber-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Propor Troca com {activeCollector.display_nick}
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </section>
  );
}
