"use client";

import React, { useEffect, useMemo, useState } from 'react';
import {
  Gift,
  Layers,
  Link2,
  Lock,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { SupporterPointsRecord } from '@/lib/types';
import {
  TCG_ASSETS,
  TCG_RARITIES,
  TCG_RARITY_META,
  getTcgLimitedBadgeMeta,
  resolveTcgPackImages,
  type TcgCard,
  type TcgConfig,
  type TcgRarity,
  type TcgSet,
} from '@/lib/tcg';
import { api } from './adminApi';

export interface AdminTcgCollectorCard {
  card_id: string;
  quantity: number;
  locked_qty: number;
}

export interface AdminTcgSealedPack {
  id: string;
  set_id: string | null;
  cards_count: number;
  guaranteed_min_rarity: string | null;
  source: string;
  created_at: string;
}

export interface AdminTcgCollectorRecord {
  supporter_id: string;
  cards: AdminTcgCollectorCard[];
  sealed_packs: AdminTcgSealedPack[];
}

interface GrimoireTcgCollectionsTabProps {
  currencyName: string;
  supporters: SupporterPointsRecord[];
  sets: TcgSet[];
  cards: TcgCard[];
  config?: TcgConfig;
  collections: AdminTcgCollectorRecord[];
  onNotify: (type: 'success' | 'error', text: string) => void;
  onRefresh: () => Promise<void>;
  onJumpToGift: (supporterId: string, isLinked: boolean) => void;
}

type SortMode = 'progress' | 'duplicates' | 'legendary' | 'packs' | 'alpha';
type StatusFilter = 'owned' | 'duplicates' | 'missing' | 'all';

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatPackSourceLabel(source: string): string {
  if (source === 'checkin') return 'Check-in';
  if (source === 'shop_buy') return 'Loja';
  if (source === 'admin_gift') return 'Presente';
  return source || 'Origem';
}

function formatShortBrt(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

interface EnrichedCollector {
  supporter_id: string;
  display_nick: string;
  wallet_link_username?: string | null;
  isLinked: boolean;
  balance: number;
  cards: AdminTcgCollectorCard[];
  cardQtyMap: Map<string, AdminTcgCollectorCard>;
  sealed_packs: AdminTcgSealedPack[];
  uniqueCount: number;
  totalCopies: number;
  duplicateCopies: number;
  lockedCopies: number;
  legendaryUnique: number;
  progressPct: number;
  rarityCounts: Record<TcgRarity, number>;
}

function GrimoireTcgCollectionsTab({
  currencyName,
  supporters,
  sets,
  cards,
  config,
  collections,
  onNotify,
  onRefresh,
  onJumpToGift,
}: GrimoireTcgCollectionsTabProps) {
  const [playerSearch, setPlayerSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('progress');
  const [includeAllLinked, setIncludeAllLinked] = useState(false);
  const [selectedId, setSelectedId] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('owned');
  const [albumSearch, setAlbumSearch] = useState('');
  const [albumSetId, setAlbumSetId] = useState('all');
  const [albumRarity, setAlbumRarity] = useState<'all' | TcgRarity>('all');

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const cardById = useMemo(() => {
    const map = new Map<string, TcgCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const setById = useMemo(() => {
    const map = new Map<string, TcgSet>();
    for (const s of sets) map.set(s.id, s);
    return map;
  }, [sets]);

  const activeCatalogCards = useMemo(
    () => cards.filter((c) => c.is_active),
    [cards]
  );

  const totalCatalogCount = activeCatalogCards.length || cards.length;

  const collectorRows = useMemo<EnrichedCollector[]>(() => {
    const supById = new Map<string, SupporterPointsRecord>();
    for (const s of supporters) supById.set(s.id, s);

    const colById = new Map<string, AdminTcgCollectorRecord>();
    for (const col of collections) colById.set(col.supporter_id, col);

    const ids = new Set<string>();
    for (const col of collections) ids.add(col.supporter_id);
    if (includeAllLinked) {
      for (const s of supporters) {
        if (s.wallet_link_status === 'linked') ids.add(s.id);
      }
    }

    const rows: EnrichedCollector[] = [];
    for (const sid of ids) {
      const sup = supById.get(sid);
      const col = colById.get(sid);
      const colCards = col?.cards || [];
      const sealedPacks = col?.sealed_packs || [];

      const cardQtyMap = new Map<string, AdminTcgCollectorCard>();
      const rarityCounts: Record<TcgRarity, number> = {
        common: 0,
        uncommon: 0,
        rare: 0,
        epic: 0,
        legendary: 0,
      };
      let uniqueCount = 0;
      let totalCopies = 0;
      let duplicateCopies = 0;
      let lockedCopies = 0;

      for (const entry of colCards) {
        const qty = Math.max(0, Number(entry.quantity || 0));
        if (qty <= 0) continue;
        const locked = Math.max(0, Number(entry.locked_qty || 0));
        cardQtyMap.set(entry.card_id, {
          card_id: entry.card_id,
          quantity: qty,
          locked_qty: locked,
        });
        uniqueCount += 1;
        totalCopies += qty;
        if (qty > 1) duplicateCopies += qty - 1;
        lockedCopies += locked;
        const cardMeta = cardById.get(entry.card_id);
        if (cardMeta) {
          rarityCounts[cardMeta.rarity] += 1;
        }
      }

      const progressPct =
        totalCatalogCount > 0 ? Math.min(100, Math.round((uniqueCount / totalCatalogCount) * 100)) : 0;

      rows.push({
        supporter_id: sid,
        display_nick: sup?.display_nick || 'Participante',
        wallet_link_username: sup?.wallet_link_username || null,
        isLinked: sup?.wallet_link_status === 'linked',
        balance: Number(sup?.balance || 0),
        cards: colCards,
        cardQtyMap,
        sealed_packs: sealedPacks,
        uniqueCount,
        totalCopies,
        duplicateCopies,
        lockedCopies,
        legendaryUnique: rarityCounts.legendary,
        progressPct,
        rarityCounts,
      });
    }

    return rows;
  }, [supporters, collections, includeAllLinked, cardById, totalCatalogCount]);

  const filteredCollectors = useMemo(() => {
    const q = normalizeSearchText(playerSearch).replace(/^@/, '');
    const list = q
      ? collectorRows.filter((r) => {
          const nickHit = normalizeSearchText(r.display_nick).includes(q);
          const userHit = normalizeSearchText(r.wallet_link_username || '')
            .replace(/^@/, '')
            .includes(q);
          return nickHit || userHit;
        })
      : [...collectorRows];

    list.sort((a, b) => {
      if (sortMode === 'duplicates') {
        return (
          b.duplicateCopies - a.duplicateCopies ||
          b.uniqueCount - a.uniqueCount ||
          a.display_nick.localeCompare(b.display_nick, 'pt-BR')
        );
      }
      if (sortMode === 'legendary') {
        return (
          b.legendaryUnique - a.legendaryUnique ||
          b.uniqueCount - a.uniqueCount ||
          a.display_nick.localeCompare(b.display_nick, 'pt-BR')
        );
      }
      if (sortMode === 'packs') {
        return (
          b.sealed_packs.length - a.sealed_packs.length ||
          b.uniqueCount - a.uniqueCount ||
          a.display_nick.localeCompare(b.display_nick, 'pt-BR')
        );
      }
      if (sortMode === 'alpha') {
        return a.display_nick.localeCompare(b.display_nick, 'pt-BR');
      }
      // progress (default)
      return (
        b.uniqueCount - a.uniqueCount ||
        b.duplicateCopies - a.duplicateCopies ||
        b.sealed_packs.length - a.sealed_packs.length ||
        a.display_nick.localeCompare(b.display_nick, 'pt-BR')
      );
    });

    return list;
  }, [collectorRows, playerSearch, sortMode]);

  useEffect(() => {
    if (filteredCollectors.length === 0) {
      if (selectedId) setSelectedId('');
      return;
    }
    if (!selectedId || !filteredCollectors.some((c) => c.supporter_id === selectedId)) {
      setSelectedId(filteredCollectors[0].supporter_id);
    }
  }, [filteredCollectors, selectedId]);

  const selectedCollector = useMemo(
    () => filteredCollectors.find((c) => c.supporter_id === selectedId) || null,
    [filteredCollectors, selectedId]
  );

  const albumStatusCounts = useMemo(() => {
    if (!selectedCollector) {
      return { owned: 0, duplicates: 0, missing: 0, all: 0 };
    }
    let owned = 0;
    let duplicates = 0;
    let missing = 0;
    const pool = activeCatalogCards.length > 0 ? activeCatalogCards : cards;
    for (const c of pool) {
      const qty = selectedCollector.cardQtyMap.get(c.id)?.quantity || 0;
      if (qty > 0) {
        owned += 1;
        if (qty >= 2) duplicates += 1;
      } else {
        missing += 1;
      }
    }
    return { owned, duplicates, missing, all: pool.length };
  }, [selectedCollector, activeCatalogCards, cards]);

  const filteredAlbumCards = useMemo(() => {
    if (!selectedCollector) return [];
    const pool = activeCatalogCards.length > 0 ? activeCatalogCards : cards;
    const q = normalizeSearchText(albumSearch);
    return pool.filter((c) => {
      if (albumSetId !== 'all' && c.set_id !== albumSetId) return false;
      if (albumRarity !== 'all' && c.rarity !== albumRarity) return false;
      const qty = selectedCollector.cardQtyMap.get(c.id)?.quantity || 0;
      if (statusFilter === 'owned' && qty <= 0) return false;
      if (statusFilter === 'duplicates' && qty < 2) return false;
      if (statusFilter === 'missing' && qty > 0) return false;
      if (q) {
        const hitName = normalizeSearchText(c.name).includes(q);
        const hitTag = normalizeSearchText(c.element_tag || '').includes(q);
        const hitNum = String(c.card_number).padStart(3, '0').includes(q.replace(/^#/, ''));
        if (!hitName && !hitTag && !hitNum) return false;
      }
      return true;
    });
  }, [selectedCollector, activeCatalogCards, cards, albumSetId, albumRarity, statusFilter, albumSearch]);

  const handleSetCardQty = async (
    supporterId: string,
    card: TcgCard,
    nextQty: number,
    lockedQty: number
  ) => {
    if (nextQty < lockedQty) {
      onNotify(
        'error',
        `Há ${lockedQty} cópia(s) travada(s) em troca pendente. Cancele a troca antes de reduzir.`
      );
      return;
    }
    const key = `card:${supporterId}:${card.id}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_user_card_qty',
          supporter_id: supporterId,
          card_id: card.id,
          quantity: Math.max(0, nextQty),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        onNotify('error', json?.error || 'Erro ao ajustar carta na coleção.');
        return;
      }
      onNotify(
        'success',
        nextQty <= 0
          ? `${card.name} removida da coleção de ${json.nick}.`
          : `${card.name} ajustada para ${nextQty}x na coleção de ${json.nick}.`
      );
      await onRefresh();
    } catch {
      onNotify('error', 'Erro de conexão ao atualizar coleção.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddSealedPack = async (supporterId: string) => {
    const key = `pack:add:${supporterId}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'gift_pack',
          supporter_id: supporterId,
          qty: 1,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        onNotify('error', json?.error || 'Erro ao adicionar pacotinho.');
        return;
      }
      onNotify('success', `1 pacotinho lacrado adicionado para ${json.nick}.`);
      await onRefresh();
    } catch {
      onNotify('error', 'Erro de conexão ao adicionar pacotinho.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveSealedPack = async (supporterId: string, packId?: string) => {
    const key = packId ? `pack:rm:${packId}` : `pack:rm-latest:${supporterId}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'remove_sealed_pack',
          supporter_id: supporterId,
          ...(packId ? { pack_id: packId } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        onNotify('error', json?.error || 'Erro ao remover pacotinho.');
        return;
      }
      onNotify('success', 'Pacotinho lacrado removido.');
      await onRefresh();
    } catch {
      onNotify('error', 'Erro de conexão ao remover pacotinho.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Coluna Esquerda: Lista de Participantes */}
      <div className="lg:col-span-4 rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h5 className="font-serif text-sm font-bold text-gothic-gold flex items-center gap-2">
            <Users className="w-4 h-4" />
            Participantes ({filteredCollectors.length})
          </h5>
        </div>

        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={playerSearch}
            onChange={(e) => setPlayerSearch(e.target.value)}
            placeholder="Buscar nick ou @usuario..."
            aria-label="Buscar participante por nick ou @usuario"
            className="w-full pl-8 pr-8 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
          />
          {playerSearch && (
            <button
              type="button"
              onClick={() => setPlayerSearch('')}
              aria-label="Limpar busca de participante"
              className="absolute right-2 p-0.5 rounded text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Ordenar participantes"
            className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
          >
            <option value="progress">Ordenar: % do álbum (únicas)</option>
            <option value="duplicates">Ordenar: Mais repetidas</option>
            <option value="legendary">Ordenar: Mais Carmesins</option>
            <option value="packs">Ordenar: Pacotes lacrados</option>
            <option value="alpha">Ordenar: Ordem A–Z</option>
          </select>

          <label className="inline-flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={includeAllLinked}
              onChange={(e) => setIncludeAllLinked(e.target.checked)}
              className="w-3.5 h-3.5 accent-amber-500"
            />
            Incluir todos vinculados (mesmo com 0 cartas)
          </label>
        </div>

        <div className="max-h-[540px] overflow-y-auto rounded-xl border border-zinc-800/90 bg-black/50 divide-y divide-zinc-800/70">
          {filteredCollectors.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-zinc-500 space-y-2">
              <p>
                {playerSearch
                  ? `Nenhum participante encontrado para "${playerSearch}".`
                  : 'Nenhum participante possui cartas ou pacotes lacrados ainda.'}
              </p>
              {!includeAllLinked && !playerSearch && (
                <button
                  type="button"
                  onClick={() => setIncludeAllLinked(true)}
                  className="text-[11px] font-bold text-gothic-gold hover:underline"
                >
                  Mostrar todos os vinculados
                </button>
              )}
            </div>
          ) : (
            filteredCollectors.map((c) => {
              const isSelected = c.supporter_id === selectedId;
              return (
                <button
                  key={c.supporter_id}
                  type="button"
                  onClick={() => setSelectedId(c.supporter_id)}
                  className={`w-full px-3 py-2.5 text-left space-y-1.5 transition-colors ${
                    isSelected
                      ? 'bg-amber-950/55 border-l-2 border-l-gothic-gold'
                      : 'hover:bg-zinc-900/75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-xs font-bold truncate ${
                          isSelected ? 'text-gothic-gold' : 'text-white'
                        }`}
                      >
                        {c.display_nick}
                      </span>
                      {c.isLinked && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold shrink-0">
                          <Link2 className="w-2.5 h-2.5 shrink-0" />
                          {c.wallet_link_username
                            ? `@${c.wallet_link_username.replace(/^@/, '')}`
                            : 'Vinculada'}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono font-bold text-zinc-300 shrink-0">
                      {c.progressPct}%
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-lycoris-500 to-gothic-gold transition-all"
                      style={{ width: `${c.progressPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono text-zinc-400">
                    <span>
                      {c.uniqueCount}/{totalCatalogCount} únicas
                    </span>
                    {c.duplicateCopies > 0 && (
                      <span className="text-amber-300">+{c.duplicateCopies} rep.</span>
                    )}
                    {c.legendaryUnique > 0 && (
                      <span className="text-lycoris-400">{c.legendaryUnique} Carmesim</span>
                    )}
                    {c.sealed_packs.length > 0 && (
                      <span className="text-sky-300 inline-flex items-center gap-0.5">
                        <Package className="w-2.5 h-2.5" />
                        {c.sealed_packs.length}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Coluna Direita: Álbum Detalhado */}
      <div className="lg:col-span-8 space-y-4">
        {!selectedCollector ? (
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-10 text-center space-y-2">
            <Layers className="w-8 h-8 text-zinc-600 mx-auto" />
            <p className="text-xs text-zinc-400">
              Selecione um participante à esquerda para inspecionar coleção, repetidas e pacotes lacrados.
            </p>
          </div>
        ) : (
          <>
            {/* Resumo do Participante */}
            <div className="rounded-2xl bg-zinc-950/85 border border-gothic-gold/30 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h5 className="font-serif text-base font-bold text-white truncate">
                      {selectedCollector.display_nick}
                    </h5>
                    {selectedCollector.isLinked ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                        <Link2 className="w-2.5 h-2.5" />
                        {selectedCollector.wallet_link_username
                          ? `@${selectedCollector.wallet_link_username.replace(/^@/, '')}`
                          : 'Vinculada'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px] font-semibold">
                        Sem vínculo
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-zinc-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span>
                      Saldo: {selectedCollector.balance.toLocaleString('pt-BR')} {currencyName}
                    </span>
                    <span>•</span>
                    <span>
                      <strong className="text-white">{selectedCollector.totalCopies}</strong> cópias totais
                    </span>
                    <span>•</span>
                    <span>
                      <strong className="text-amber-300">{selectedCollector.duplicateCopies}</strong> repetidas
                    </span>
                    {selectedCollector.lockedCopies > 0 && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 text-sky-300 font-bold">
                          <Lock className="w-3 h-3" />
                          {selectedCollector.lockedCopies} em troca
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onJumpToGift(selectedCollector.supporter_id, selectedCollector.isLinked)
                  }
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 text-white text-xs font-black inline-flex items-center gap-1.5 shrink-0"
                >
                  <Gift className="w-3.5 h-3.5" />
                  Presentear
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300 font-semibold">
                    Progresso do Álbum
                  </span>
                  <span className="font-mono font-bold text-gothic-gold">
                    {selectedCollector.uniqueCount}/{totalCatalogCount} únicas ({selectedCollector.progressPct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-lycoris-600 via-lycoris-400 to-gothic-gold transition-all"
                    style={{ width: `${selectedCollector.progressPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {TCG_RARITIES.map((r) => {
                  const meta = TCG_RARITY_META[r];
                  return (
                    <div
                      key={r}
                      className={`rounded-xl bg-black/70 border px-2.5 py-1.5 flex items-center justify-between gap-1 ${meta.borderCls}`}
                    >
                      <span className="text-[10px] font-bold truncate" style={{ color: meta.colorHex }}>
                        {meta.shortLabel}
                      </span>
                      <span className="font-mono text-xs font-black text-white">
                        {selectedCollector.rarityCounts[r]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bloco Compacto: Pacotinhos Lacrados */}
            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <img
                    src={resolveTcgPackImages(null, config).closedUrl}
                    alt="Pacotinho fechado"
                    className="w-6 h-8 object-contain shrink-0"
                  />
                  <div>
                    <h6 className="text-xs font-bold text-white">
                      Pacotinhos Lacrados ({selectedCollector.sealed_packs.length})
                    </h6>
                    <p className="text-[10px] text-zinc-400">
                      Conteúdo ainda não sorteado (zero spoiler).
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={
                      selectedCollector.sealed_packs.length === 0 ||
                      busyKey !== null
                    }
                    onClick={() => void handleRemoveSealedPack(selectedCollector.supporter_id)}
                    title="Remover pacotinho lacrado mais recente"
                    className="w-8 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-200 inline-flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="min-w-[28px] text-center font-mono text-sm font-black text-gothic-gold">
                    {selectedCollector.sealed_packs.length}
                  </span>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleAddSealedPack(selectedCollector.supporter_id)}
                    title="Adicionar 1 pacotinho lacrado padrão"
                    className="w-8 h-8 rounded-xl bg-emerald-950/80 hover:bg-emerald-900 disabled:opacity-40 border border-emerald-500/45 text-emerald-200 inline-flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {selectedCollector.sealed_packs.length > 0 && (
                <div className="max-h-36 overflow-y-auto divide-y divide-zinc-800/70 rounded-xl border border-zinc-800 bg-black/50">
                  {selectedCollector.sealed_packs.map((p) => {
                    const setLabel = p.set_id ? setById.get(p.set_id)?.name : null;
                    const minRarityMeta =
                      p.guaranteed_min_rarity && p.guaranteed_min_rarity in TCG_RARITY_META
                        ? TCG_RARITY_META[p.guaranteed_min_rarity as TcgRarity]
                        : null;
                    return (
                      <div
                        key={p.id}
                        className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0 flex items-center gap-2 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200 text-[9px] font-bold uppercase">
                            {formatPackSourceLabel(p.source)}
                          </span>
                          <span className="text-zinc-300 font-mono text-[10px]">
                            {p.cards_count} cartas
                          </span>
                          {setLabel && (
                            <span className="text-zinc-400 truncate max-w-[160px]">
                              {setLabel}
                            </span>
                          )}
                          {minRarityMeta && (
                            <span
                              className="text-[10px] font-bold"
                              style={{ color: minRarityMeta.colorHex }}
                            >
                              mín. {minRarityMeta.shortLabel}
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-500 font-mono">
                            {formatShortBrt(p.created_at)}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleRemoveSealedPack(selectedCollector.supporter_id, p.id)
                          }
                          title="Remover este pacotinho"
                          aria-label="Remover este pacotinho"
                          className="p-1 rounded-lg hover:bg-rose-950/80 text-zinc-400 hover:text-rose-300 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Álbum Visual 5:7 */}
            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
              {/* Abas de Status */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['owned', `Obtidas (${albumStatusCounts.owned})`],
                    ['duplicates', `Repetidas (${albumStatusCounts.duplicates})`],
                    ['missing', `Faltantes (${albumStatusCounts.missing})`],
                    ['all', `Todas (${albumStatusCounts.all})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStatusFilter(id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                      statusFilter === id
                        ? id === 'duplicates'
                          ? 'bg-amber-950/80 border-gothic-gold text-gothic-gold'
                          : 'bg-lycoris-700 border-lycoris-400 text-white'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Filtros Secundários */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={albumSearch}
                    onChange={(e) => setAlbumSearch(e.target.value)}
                    placeholder="Buscar nome, # ou tema..."
                    aria-label="Filtrar cartas do participante"
                    className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                  />
                  {albumSearch && (
                    <button
                      type="button"
                      onClick={() => setAlbumSearch('')}
                      aria-label="Limpar busca de cartas"
                      className="absolute right-2 p-0.5 text-zinc-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <select
                  value={albumSetId}
                  onChange={(e) => setAlbumSetId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                >
                  <option value="all">Todas as coleções</option>
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={albumRarity}
                  onChange={(e) => setAlbumRarity(e.target.value as 'all' | TcgRarity)}
                  className="px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                >
                  <option value="all">Todas as raridades</option>
                  {TCG_RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {TCG_RARITY_META[r].label}
                    </option>
                  ))}
                </select>
              </div>

              {filteredAlbumCards.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Nenhuma carta encontrada neste filtro.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
                  {filteredAlbumCards.map((c) => {
                    const meta = TCG_RARITY_META[c.rarity];
                    const owned = selectedCollector.cardQtyMap.get(c.id);
                    const qty = owned?.quantity || 0;
                    const locked = owned?.locked_qty || 0;
                    const isOwned = qty > 0;
                    const isCardBusy = busyKey === `card:${selectedCollector.supporter_id}:${c.id}`;
                    const cannotDecrement = qty <= locked;
                    const limited = getTcgLimitedBadgeMeta(c);
                    const cannotIncrement = Boolean(limited?.soldOut);

                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl bg-black/75 border p-1.5 flex flex-col gap-1.5 ${
                          isOwned ? 'border-zinc-700/90' : 'border-zinc-800/70'
                        }`}
                      >
                        <div
                          className={`relative aspect-[5/7] rounded-lg overflow-hidden border ${
                            isOwned ? meta.borderCls : 'border-zinc-800'
                          }`}
                        >
                          <img
                            src={c.image_url || TCG_ASSETS.cardBack}
                            alt={c.name}
                            loading="lazy"
                            className={`w-full h-full object-cover ${
                              isOwned ? '' : 'grayscale opacity-35'
                            }`}
                          />
                          <span
                            className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-full border text-[8px] font-black uppercase ${meta.badgeCls}`}
                          >
                            {meta.shortLabel}
                          </span>
                          {limited && (
                            <span
                              className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black ${limited.badgeCls}`}
                              title={`Tiragem limitada: ${limited.used}/${limited.max}`}
                            >
                              {limited.shortLabel}
                            </span>
                          )}
                          {isOwned && (
                            <span
                              className={`absolute top-1 right-1 px-1.5 py-0.5 rounded-full border text-[10px] font-mono font-black ${
                                qty >= 2
                                  ? 'bg-amber-950/90 border-gothic-gold text-gothic-gold'
                                  : 'bg-zinc-950/90 border-zinc-600 text-white'
                              }`}
                            >
                              x{qty}
                            </span>
                          )}
                          {locked > 0 && (
                            <span
                              title="Cópia travada em proposta de troca pendente"
                              className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-sky-950/90 border border-sky-400/60 text-sky-200 text-[9px] font-bold inline-flex items-center justify-center gap-1"
                            >
                              <Lock className="w-2.5 h-2.5 shrink-0" />
                              Em troca ({locked})
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 px-0.5">
                          <p
                            className={`text-[10px] font-bold truncate ${
                              isOwned ? 'text-white' : 'text-zinc-400'
                            }`}
                          >
                            {c.name}
                          </p>
                          <p className="text-[9px] font-mono text-zinc-500 truncate">
                            #{String(c.card_number).padStart(3, '0')}
                            {c.element_tag ? ` · ${c.element_tag}` : ''}
                          </p>
                        </div>

                        {isOwned ? (
                          <div className="flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              disabled={busyKey !== null || cannotDecrement}
                              onClick={() =>
                                void handleSetCardQty(
                                  selectedCollector.supporter_id,
                                  c,
                                  qty - 1,
                                  locked
                                )
                              }
                              title={
                                cannotDecrement
                                  ? `Bloqueado: ${locked} cópia(s) em troca pendente`
                                  : 'Remover 1 cópia'
                              }
                              className="flex-1 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-700 text-zinc-200 inline-flex items-center justify-center"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null || cannotIncrement}
                              onClick={() =>
                                void handleSetCardQty(
                                  selectedCollector.supporter_id,
                                  c,
                                  qty + 1,
                                  locked
                                )
                              }
                              title={
                                cannotIncrement
                                  ? `Tiragem esgotada (${limited?.label})`
                                  : 'Adicionar 1 cópia'
                              }
                              className="flex-1 h-7 rounded-lg bg-emerald-950/75 hover:bg-emerald-900 disabled:opacity-35 border border-emerald-500/40 text-emerald-200 inline-flex items-center justify-center"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null || locked > 0}
                              onClick={() => {
                                if (
                                  !window.confirm(
                                    `Remover todas as ${qty} cópia(s) de "${c.name}" da coleção de ${selectedCollector.display_nick}?`
                                  )
                                ) {
                                  return;
                                }
                                void handleSetCardQty(
                                  selectedCollector.supporter_id,
                                  c,
                                  0,
                                  locked
                                );
                              }}
                              title={
                                locked > 0
                                  ? `Bloqueado: cancele a troca pendente (${locked} travada(s)) antes de remover tudo`
                                  : 'Remover todas as cópias'
                              }
                              className="w-7 h-7 rounded-lg bg-rose-950/70 hover:bg-rose-900 disabled:opacity-35 border border-rose-500/40 text-rose-300 inline-flex items-center justify-center shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyKey !== null || isCardBusy}
                            onClick={() =>
                              void handleSetCardQty(
                                selectedCollector.supporter_id,
                                c,
                                1,
                                0
                              )
                            }
                            className="w-full h-7 rounded-lg bg-zinc-900 hover:bg-emerald-950/80 border border-zinc-700 hover:border-emerald-500/45 text-zinc-200 hover:text-emerald-200 text-[10px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-40"
                          >
                            <Plus className="w-3 h-3" />
                            Conceder
                          </button>
                        )}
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

export default React.memo(GrimoireTcgCollectionsTab);
