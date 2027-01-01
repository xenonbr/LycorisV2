"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { TcgProgressiveImage, useProgressiveGrid } from './TcgProgressiveGrid';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  History,
  Minus,
  Plus,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import {
  TCG_ASSETS,
  TCG_RARITIES,
  TCG_RARITY_META,
  getTcgLimitedBadgeMeta,
  type TcgCard,
  type TcgConfig,
  type TcgRarity,
  type TcgSet,
  type TcgSharedCardInfo,
  type TcgTradeRecord,
  type TcgUserCard,
} from '@/lib/tcg';

export interface TradePartnerEntry {
  id: string;
  display_nick: string;
  cards: Array<{ card_id: string; available: number }>;
}

type TradeSubTab = 'incoming' | 'sent' | 'finished' | 'new';
type FinishedFilter = 'all' | 'accepted' | 'rejected' | 'other';

function formatTradeTimestamp(iso?: string | null): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return '';
  }
}

interface TcgTradesTabProps {
  linked: boolean;
  config: TcgConfig;
  cards: TcgCard[];
  sets: TcgSet[];
  sharedCardMedia: Record<string, TcgSharedCardInfo>;
  ownedMap: Map<string, TcgUserCard>;
  cardMap: Map<string, TcgCard>;
  setMap: Map<string, TcgSet>;
  tradePartners: TradePartnerEntry[];
  myWalletId: string;
  incomingTrades: TcgTradeRecord[];
  sentTrades: TcgTradeRecord[];
  finishedTrades: TcgTradeRecord[];
  tradeSubTab: TradeSubTab;
  setTradeSubTab: (tab: TradeSubTab) => void;
  offerCardId: string;
  setOfferCardId: (id: string) => void;
  offerQty: number;
  setOfferQty: (qty: number) => void;
  targetPartnerId: string;
  setTargetPartnerId: (id: string) => void;
  requestCardId: string;
  setRequestCardId: (id: string) => void;
  requestQty: number;
  setRequestQty: (qty: number) => void;
  tradeNote: string;
  setTradeNote: (note: string) => void;
  confirmLastCopy: boolean;
  setConfirmLastCopy: (val: boolean) => void;
  submittingTrade: boolean;
  busyTradeId: string | null;
  onCreateTrade: () => Promise<void> | void;
  onRespondTrade: (tradeId: string, action: 'accept' | 'reject' | 'cancel') => Promise<void> | void;
}

export default function TcgTradesTab({
  linked,
  config,
  cards,
  sets,
  sharedCardMedia,
  ownedMap,
  cardMap,
  setMap,
  tradePartners,
  myWalletId,
  incomingTrades,
  sentTrades,
  finishedTrades,
  tradeSubTab,
  setTradeSubTab,
  offerCardId,
  setOfferCardId,
  offerQty,
  setOfferQty,
  targetPartnerId,
  setTargetPartnerId,
  requestCardId,
  setRequestCardId,
  requestQty,
  setRequestQty,
  tradeNote,
  setTradeNote,
  confirmLastCopy,
  setConfirmLastCopy,
  submittingTrade,
  busyTradeId,
  onCreateTrade,
  onRespondTrade,
}: TcgTradesTabProps) {
  // Filtro rápido da aba Finalizadas
  const [finishedFilter, setFinishedFilter] = useState<FinishedFilter>('all');

  const finishedCounts = useMemo(() => {
    let accepted = 0;
    let rejected = 0;
    let other = 0;
    for (const t of finishedTrades) {
      if (t.status === 'accepted') accepted += 1;
      else if (t.status === 'rejected') rejected += 1;
      else other += 1;
    }
    return { all: finishedTrades.length, accepted, rejected, other };
  }, [finishedTrades]);

  const filteredFinishedTrades = useMemo(() => {
    if (finishedFilter === 'all') return finishedTrades;
    if (finishedFilter === 'accepted') {
      return finishedTrades.filter((t) => t.status === 'accepted');
    }
    if (finishedFilter === 'rejected') {
      return finishedTrades.filter((t) => t.status === 'rejected');
    }
    return finishedTrades.filter((t) => t.status !== 'accepted' && t.status !== 'rejected');
  }, [finishedTrades, finishedFilter]);

  // Filtros do seletor visual de MINHA oferta
  const [offerSearch, setOfferSearch] = useState('');
  const [offerSetId, setOfferSetId] = useState('all');
  const [offerRarity, setOfferRarity] = useState<'all' | TcgRarity>('all');
  const [offerOnlyDup, setOfferOnlyDup] = useState(false);

  // Busca de parceiro
  const [partnerSearch, setPartnerSearch] = useState('');

  // Filtros do seletor visual de CARTA DESEJADA
  const [reqSearch, setReqSearch] = useState('');
  const [reqSetId, setReqSetId] = useState('all');
  const [reqRarity, setReqRarity] = useState<'all' | TcgRarity>('all');
  const [reqOnlyMissing, setReqOnlyMissing] = useState(true);

  const myTradeableEntries = useMemo(() => {
    return cards
      .map((card) => {
        const uc = ownedMap.get(card.id);
        if (!uc) return null;
        const free = Math.max(0, uc.quantity - uc.locked_qty);
        const avail = config.only_duplicates_tradeable
          ? Math.max(0, free - 1)
          : free;
        if (avail < 1) return null;
        return { card, quantity: uc.quantity, free, avail };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cards, ownedMap, config.only_duplicates_tradeable]);

  const filteredOfferEntries = useMemo(() => {
    const q = offerSearch.trim().toLowerCase();
    return myTradeableEntries.filter(({ card, quantity }) => {
      if (offerSetId !== 'all' && card.set_id !== offerSetId) return false;
      if (offerRarity !== 'all' && card.rarity !== offerRarity) return false;
      if (offerOnlyDup && quantity < 2) return false;
      if (q) {
        const hitName = card.name.toLowerCase().includes(q);
        const hitNum = String(card.card_number).padStart(3, '0').includes(q.replace(/^#/, ''));
        const hitTag = (card.element_tag || '').toLowerCase().includes(q);
        if (!hitName && !hitNum && !hitTag) return false;
      }
      return true;
    });
  }, [myTradeableEntries, offerSearch, offerSetId, offerRarity, offerOnlyDup]);

  const enrichedPartners = useMemo(() => {
    return tradePartners.map((p) => {
      const missingCount = p.cards.filter(
        (entry) => (ownedMap.get(entry.card_id)?.quantity || 0) === 0
      ).length;
      return { ...p, missingCount };
    });
  }, [tradePartners, ownedMap]);

  const filteredPartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    return enrichedPartners
      .filter((p) => !q || p.display_nick.toLowerCase().includes(q))
      .sort((a, b) => {
        if (b.missingCount !== a.missingCount) return b.missingCount - a.missingCount;
        return a.display_nick.localeCompare(b.display_nick, 'pt-BR');
      });
  }, [enrichedPartners, partnerSearch]);

  const selectedPartner = useMemo(
    () => enrichedPartners.find((p) => p.id === targetPartnerId) || null,
    [enrichedPartners, targetPartnerId]
  );

  // Se parceiro selecionado não tem nenhuma carta que falta ao usuário, desativa filtro automático "Só que me faltam"
  useEffect(() => {
    if (selectedPartner && selectedPartner.missingCount === 0 && reqOnlyMissing) {
      setReqOnlyMissing(false);
    }
  }, [selectedPartner, reqOnlyMissing]);

  const filteredRequestEntries = useMemo(() => {
    if (!selectedPartner) return [];
    const q = reqSearch.trim().toLowerCase();
    return selectedPartner.cards
      .map((entry) => {
        const card = cardMap.get(entry.card_id);
        if (!card) return null;
        const shared = sharedCardMedia[entry.card_id];
        const myQty = ownedMap.get(entry.card_id)?.quantity || 0;
        return { entry, card, shared, myQty };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .filter(({ card, shared, myQty }) => {
        if (reqSetId !== 'all' && card.set_id !== reqSetId) return false;
        if (reqRarity !== 'all' && card.rarity !== reqRarity) return false;
        if (reqOnlyMissing && myQty > 0) return false;
        if (q) {
          const hitNum = String(card.card_number).padStart(3, '0').includes(q.replace(/^#/, ''));
          const hitTag = (card.element_tag || '').toLowerCase().includes(q);
          const name = shared?.name || (myQty > 0 ? card.name : '');
          const hitName = Boolean(name && name.toLowerCase().includes(q));
          if (!hitNum && !hitTag && !hitName) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if ((a.myQty === 0) !== (b.myQty === 0)) return a.myQty === 0 ? -1 : 1;
        return a.card.card_number - b.card.card_number;
      });
  }, [selectedPartner, cardMap, sharedCardMedia, ownedMap, reqSetId, reqRarity, reqOnlyMissing, reqSearch]);

  const offerGrid = useProgressiveGrid(
    filteredOfferEntries.length,
    `${offerSetId}|${offerRarity}|${filteredOfferEntries.length}|${filteredOfferEntries[0]?.card.id ?? ''}`,
    { base: 3, sm: 4 }
  );
  const requestGrid = useProgressiveGrid(
    filteredRequestEntries.length,
    `${selectedPartner?.id ?? ''}|${reqSetId}|${reqRarity}|${filteredRequestEntries.length}|${
      filteredRequestEntries[0]?.card.id ?? ''
    }`,
    { base: 3, sm: 4 }
  );

  const selectedOfferEntry = useMemo(
    () => myTradeableEntries.find((e) => e.card.id === offerCardId) || null,
    [myTradeableEntries, offerCardId]
  );

  const selectedRequestEntry = useMemo(
    () => selectedPartner?.cards.find((e) => e.card_id === requestCardId) || null,
    [selectedPartner, requestCardId]
  );

  const maxOfferQty = selectedOfferEntry ? Math.min(20, selectedOfferEntry.avail) : 1;
  const maxReqQty = selectedRequestEntry ? Math.min(20, selectedRequestEntry.available) : 1;

  useEffect(() => {
    if (offerQty > maxOfferQty) setOfferQty(Math.max(1, maxOfferQty));
  }, [maxOfferQty, offerQty, setOfferQty]);

  useEffect(() => {
    if (requestQty > maxReqQty) setRequestQty(Math.max(1, maxReqQty));
  }, [maxReqQty, requestQty, setRequestQty]);

  const offerRemovesLastCopy = Boolean(
    selectedOfferEntry && selectedOfferEntry.free - offerQty <= 0
  );

  const resolveCardVisual = (cardId: string) => {
    const base = cardMap.get(cardId);
    const shared = sharedCardMedia[cardId];
    const myQty = ownedMap.get(cardId)?.quantity || 0;
    const rarity: TcgRarity = shared?.rarity || base?.rarity || 'common';
    const cardNumber = shared?.card_number ?? base?.card_number ?? 0;
    const name =
      shared?.name ||
      (myQty > 0 && base?.name ? base.name : null) ||
      `Carta #${String(cardNumber).padStart(3, '0')}`;
    const imageUrl =
      shared?.image_url ||
      (myQty > 0 && base?.image_url ? base.image_url : null) ||
      TCG_ASSETS.cardBack;
    const setName = setMap.get(shared?.set_id || base?.set_id || '')?.name || 'Coleção';
    return {
      id: cardId,
      name,
      rarity,
      cardNumber,
      imageUrl,
      setName,
      isOwnedByMe: myQty > 0,
      hasRealImage: imageUrl !== TCG_ASSETS.cardBack,
    };
  };

  if (!config.trades_enabled) {
    return (
      <section className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-6 text-center">
        <p className="text-xs text-zinc-400">
          As trocas entre jogadores estão desativadas no momento.
        </p>
      </section>
    );
  }

  if (!linked) {
    return (
      <section className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-6 text-center">
        <p className="text-xs text-zinc-400">
          Entre com sua carteira vinculada na loja principal para enviar ou receber propostas de troca.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setTradeSubTab('incoming')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            tradeSubTab === 'incoming'
              ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
          }`}
        >
          Recebidas ({incomingTrades.length})
        </button>
        <button
          type="button"
          onClick={() => setTradeSubTab('sent')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
            tradeSubTab === 'sent'
              ? 'bg-amber-950/80 border-gothic-gold/60 text-gothic-gold'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
          }`}
        >
          Enviadas ({sentTrades.length})
        </button>
        <button
          type="button"
          onClick={() => setTradeSubTab('finished')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
            tradeSubTab === 'finished'
              ? 'bg-zinc-800 border-zinc-500 text-white'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
          }`}
        >
          <History className="w-3 h-3" />
          Finalizadas ({finishedTrades.length})
        </button>
        <button
          type="button"
          onClick={() => setTradeSubTab('new')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
            tradeSubTab === 'new'
              ? 'bg-lycoris-700 border-lycoris-400 text-white'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
          }`}
        >
          <Send className="w-3 h-3" />
          Nova Troca
        </button>
      </div>

      {/* ===================== SUB-ABA: NOVA TROCA (VISUAL) ===================== */}
      {tradeSubTab === 'new' && (
        <div className="space-y-4">
          {/* Resumo visual lado a lado + envio */}
          <div className="rounded-2xl bg-gradient-to-r from-[#140b15] via-black/90 to-[#141008] border border-gothic-gold/40 p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-center">
              {/* Lado esquerdo: minha oferta */}
              <div className="flex items-center gap-3 rounded-xl bg-black/60 border border-zinc-800 p-2.5">
                {offerCardId ? (
                  (() => {
                    const v = resolveCardVisual(offerCardId);
                    const meta = TCG_RARITY_META[v.rarity];
                    return (
                      <>
                        <div
                          className={`w-14 aspect-[5/7] rounded-lg overflow-hidden border shrink-0 ${
                            meta.isChameleon ? 'lycoris-legendary-card' : meta.borderCls
                          }`}
                        >
                          <img src={v.imageUrl} alt={v.name} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[9px] font-black uppercase tracking-wider text-rose-300">
                              Você oferece
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setOfferCardId('');
                                setOfferQty(1);
                                setConfirmLastCopy(false);
                              }}
                              aria-label="Limpar carta oferecida"
                              className="text-zinc-500 hover:text-white"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-xs font-bold text-white truncate">{v.name}</p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={offerQty <= 1}
                              onClick={() => {
                                setOfferQty(Math.max(1, offerQty - 1));
                                setConfirmLastCopy(false);
                              }}
                              className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white flex items-center justify-center disabled:opacity-40"
                              aria-label="Diminuir quantidade oferecida"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono text-xs font-black text-gothic-gold min-w-[2.2rem] text-center">
                              {offerQty}x
                            </span>
                            <button
                              type="button"
                              disabled={offerQty >= maxOfferQty}
                              onClick={() => {
                                setOfferQty(Math.min(maxOfferQty, offerQty + 1));
                                setConfirmLastCopy(false);
                              }}
                              className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white flex items-center justify-center disabled:opacity-40"
                              aria-label="Aumentar quantidade oferecida"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <span className="text-[10px] text-zinc-500 font-mono">
                              / {maxOfferQty}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <div className="flex items-center gap-3 w-full py-2 px-1 text-zinc-500">
                    <div className="w-12 aspect-[5/7] rounded-lg border border-dashed border-zinc-700 bg-zinc-950/70 shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold text-zinc-300">1. Escolha sua carta</p>
                      <p className="text-[11px] text-zinc-500">Toque em uma carta abaixo.</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-center">
                <div className="w-9 h-9 rounded-full bg-lycoris-950 border border-gothic-gold/50 flex items-center justify-center text-gothic-gold">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>
              </div>

              {/* Lado direito: carta desejada */}
              <div className="flex items-center gap-3 rounded-xl bg-black/60 border border-zinc-800 p-2.5">
                {requestCardId && selectedPartner ? (
                  (() => {
                    const v = resolveCardVisual(requestCardId);
                    const meta = TCG_RARITY_META[v.rarity];
                    return (
                      <>
                        <div
                          className={`w-14 aspect-[5/7] rounded-lg overflow-hidden border shrink-0 ${
                            meta.isChameleon ? 'lycoris-legendary-card' : meta.borderCls
                          }`}
                        >
                          <img src={v.imageUrl} alt={v.name} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 truncate">
                              De {selectedPartner.display_nick}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setRequestCardId('');
                                setRequestQty(1);
                              }}
                              aria-label="Limpar carta desejada"
                              className="text-zinc-500 hover:text-white shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-xs font-bold text-white truncate">{v.name}</p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={requestQty <= 1}
                              onClick={() => setRequestQty(Math.max(1, requestQty - 1))}
                              className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white flex items-center justify-center disabled:opacity-40"
                              aria-label="Diminuir quantidade desejada"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono text-xs font-black text-emerald-300 min-w-[2.2rem] text-center">
                              {requestQty}x
                            </span>
                            <button
                              type="button"
                              disabled={requestQty >= maxReqQty}
                              onClick={() => setRequestQty(Math.min(maxReqQty, requestQty + 1))}
                              className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white flex items-center justify-center disabled:opacity-40"
                              aria-label="Aumentar quantidade desejada"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <span className="text-[10px] text-zinc-500 font-mono">
                              / {maxReqQty}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <div className="flex items-center gap-3 w-full py-2 px-1 text-zinc-500">
                    <div className="w-12 aspect-[5/7] rounded-lg border border-dashed border-zinc-700 bg-zinc-950/70 shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold text-zinc-300">2. Escolha o que quer receber</p>
                      <p className="text-[11px] text-zinc-500">
                        Selecione um parceiro e uma carta.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {offerRemovesLastCopy && (
              <div className="rounded-xl bg-amber-950/65 border border-amber-400/60 px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  Atenção: esta troca usa sua <strong>última cópia livre</strong> desta carta. Se aceita, ela sairá do seu álbum até você consegui-la novamente.
                </span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={160}
                value={tradeNote}
                onChange={(e) => setTradeNote(e.target.value)}
                placeholder="Recado opcional para o parceiro..."
                className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
              />
              <button
                type="button"
                disabled={!offerCardId || !targetPartnerId || !requestCardId || submittingTrade}
                onClick={() => void onCreateTrade()}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-amber-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingTrade
                  ? 'Enviando...'
                  : offerRemovesLastCopy && !confirmLastCopy
                  ? 'Confirmar Última Cópia'
                  : 'Enviar Proposta'}
              </button>
            </div>
          </div>

          {/* Dois seletores visuais */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* PAINEL 1: SUA OFERTA */}
            <div className="rounded-2xl bg-black/60 border border-zinc-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-sm font-bold text-white">
                  1. Sua Carta para Oferecer ({filteredOfferEntries.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setOfferOnlyDup((v) => !v)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                    offerOnlyDup
                      ? 'bg-gothic-gold text-zinc-950 border-gothic-gold'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >
                  Só repetidas
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={offerSearch}
                    onChange={(e) => setOfferSearch(e.target.value)}
                    placeholder="Nome, # ou tema..."
                    className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                  />
                </div>
                <select
                  value={offerSetId}
                  onChange={(e) => setOfferSetId(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                >
                  <option value="all">Todas coleções</option>
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={offerRarity}
                  onChange={(e) => setOfferRarity(e.target.value as 'all' | TcgRarity)}
                  className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                >
                  <option value="all">Raridade...</option>
                  {TCG_RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {TCG_RARITY_META[r].label}
                    </option>
                  ))}
                </select>
              </div>

              {filteredOfferEntries.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-8">
                  Nenhuma carta disponível com esses filtros.
                </p>
              ) : (
                <div className="max-h-[380px] overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-2 pr-1">
                  {filteredOfferEntries.slice(0, offerGrid.visibleCount).map(({ card, avail, quantity }, gIdx) => {
                    const gridItem = offerGrid.itemProps(gIdx);
                    const selected = offerCardId === card.id;
                    const meta = TCG_RARITY_META[card.rarity];
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setOfferCardId(card.id);
                          setOfferQty(1);
                          setConfirmLastCopy(false);
                        }}
                        style={gridItem.style}
                        className={`${gridItem.className} relative aspect-[5/7] rounded-xl overflow-hidden border-2 text-left transition-all ${
                          selected
                            ? 'ring-2 ring-gothic-gold border-gothic-gold scale-[0.98]'
                            : meta.isChameleon
                            ? 'lycoris-legendary-card'
                            : meta.borderCls
                        }`}
                      >
                        <TcgProgressiveImage
                          src={card.image_url || TCG_ASSETS.cardBack}
                          alt={card.name}
                          priority={gridItem.priority}
                          onSettled={gridItem.onImageSettled}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/85 border border-zinc-600 text-[9px] font-mono font-black text-white">
                          {avail} livre
                        </span>
                        {quantity === 1 && (
                          <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-amber-950/90 border border-amber-400/50 text-[8px] font-bold text-amber-200">
                            Única
                          </span>
                        )}
                        {(() => {
                          const lim = getTcgLimitedBadgeMeta(card);
                          if (!lim) return null;
                          return (
                            <span
                              className={`absolute bottom-10 left-1 px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black ${lim.badgeCls}`}
                            >
                              {lim.shortLabel}
                            </span>
                          );
                        })()}
                        <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent">
                          <p className="text-[10px] font-bold text-white truncate">{card.name}</p>
                          <p className="text-[8px] font-mono text-zinc-400">
                            #{String(card.card_number).padStart(3, '0')} · {meta.shortLabel}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                  <div ref={offerGrid.sentinelRef} aria-hidden className="col-span-full h-px" />
                </div>
              )}
            </div>

            {/* PAINEL 2: PARCEIRO E CARTA DESEJADA */}
            <div className="rounded-2xl bg-black/60 border border-zinc-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-sm font-bold text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-400" />
                  2. Parceiro & Carta Desejada
                </h3>
                {selectedPartner && (
                  <button
                    type="button"
                    onClick={() => setReqOnlyMissing((v) => !v)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                      reqOnlyMissing
                        ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                    }`}
                  >
                    Só que me faltam
                  </button>
                )}
              </div>

              {/* Busca e chips de parceiro */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={partnerSearch}
                    onChange={(e) => setPartnerSearch(e.target.value)}
                    placeholder="Buscar jogador parceiro..."
                    className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                  />
                </div>

                {filteredPartners.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 py-2">
                    Nenhum parceiro público com cartas disponíveis.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {filteredPartners.map((p) => {
                      const active = targetPartnerId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setTargetPartnerId(p.id);
                            setRequestCardId('');
                            setRequestQty(1);
                          }}
                          className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors ${
                            active
                              ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <span className="truncate max-w-[140px]">{p.display_nick}</span>
                          {p.missingCount > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-mono">
                              +{p.missingCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedPartner && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={reqSearch}
                        onChange={(e) => setReqSearch(e.target.value)}
                        placeholder="Nome, # ou tema..."
                        className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                      />
                    </div>
                    <select
                      value={reqSetId}
                      onChange={(e) => setReqSetId(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                    >
                      <option value="all">Todas coleções</option>
                      {sets.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={reqRarity}
                      onChange={(e) => setReqRarity(e.target.value as 'all' | TcgRarity)}
                      className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white focus:border-gothic-gold focus:outline-none"
                    >
                      <option value="all">Raridade...</option>
                      {TCG_RARITIES.map((r) => (
                        <option key={r} value={r}>
                          {TCG_RARITY_META[r].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredRequestEntries.length === 0 ? (
                    <p className="text-xs text-zinc-500 text-center py-8">
                      Nenhuma carta encontrada para {selectedPartner.display_nick} com esses filtros.
                    </p>
                  ) : (
                    <div className="max-h-[300px] overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-2 pr-1">
                      {filteredRequestEntries.slice(0, requestGrid.visibleCount).map(({ entry, card, shared, myQty }, gIdx) => {
                        const gridItem = requestGrid.itemProps(gIdx);
                        const selected = requestCardId === card.id;
                        const meta = TCG_RARITY_META[card.rarity];
                        const displayName =
                          shared?.name || (myQty > 0 ? card.name : 'Carta Desconhecida');
                        const imgUrl =
                          shared?.image_url ||
                          (myQty > 0 ? card.image_url : null) ||
                          TCG_ASSETS.cardBack;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => {
                              setRequestCardId(card.id);
                              setRequestQty(1);
                            }}
                            style={gridItem.style}
                            className={`${gridItem.className} relative aspect-[5/7] rounded-xl overflow-hidden border-2 text-left transition-all ${
                              selected
                                ? 'ring-2 ring-emerald-400 border-emerald-400 scale-[0.98]'
                                : meta.isChameleon
                                ? 'lycoris-legendary-card'
                                : meta.borderCls
                            }`}
                          >
                            <TcgProgressiveImage
                              src={imgUrl}
                              alt={displayName}
                              priority={gridItem.priority}
                              onSettled={gridItem.onImageSettled}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/85 border border-zinc-600 text-[9px] font-mono font-black text-white">
                              {entry.available} disp.
                            </span>
                            {myQty === 0 && (
                              <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-emerald-500 text-zinc-950 text-[8px] font-black uppercase">
                                Nova
                              </span>
                            )}
                            {(() => {
                              const lim = getTcgLimitedBadgeMeta(card);
                              if (!lim) return null;
                              return (
                                <span
                                  className={`absolute bottom-10 left-1 px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black ${lim.badgeCls}`}
                                >
                                  {lim.shortLabel}
                                </span>
                              );
                            })()}
                            <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent">
                              <p className="text-[10px] font-bold text-white truncate">
                                {displayName}
                              </p>
                              <p className="text-[8px] font-mono text-zinc-400">
                                #{String(card.card_number).padStart(3, '0')} · {meta.shortLabel}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                      <div ref={requestGrid.sentinelRef} aria-hidden className="col-span-full h-px" />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== SUB-ABAS: RECEBIDAS, ENVIADAS & FINALIZADAS ===================== */}
      {(tradeSubTab === 'incoming' || tradeSubTab === 'sent' || tradeSubTab === 'finished') && (() => {
        const list =
          tradeSubTab === 'incoming'
            ? incomingTrades
            : tradeSubTab === 'sent'
            ? sentTrades
            : filteredFinishedTrades;

        return (
          <div className="space-y-3">
            {tradeSubTab === 'finished' && (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', `Todas (${finishedCounts.all})`, 'bg-gothic-gold text-zinc-950 border-gothic-gold'],
                    ['accepted', `Aceitas (${finishedCounts.accepted})`, 'bg-emerald-950/90 text-emerald-200 border-emerald-400/60'],
                    ['rejected', `Recusadas (${finishedCounts.rejected})`, 'bg-rose-950/90 text-rose-200 border-rose-400/60'],
                    ['other', `Outras (${finishedCounts.other})`, 'bg-zinc-800 text-zinc-100 border-zinc-500'],
                  ] as const
                ).map(([id, label, activeCls]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFinishedFilter(id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                      finishedFilter === id
                        ? activeCls
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {list.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">
                {tradeSubTab === 'incoming'
                  ? 'Nenhuma proposta recebida pendente.'
                  : tradeSubTab === 'sent'
                  ? 'Nenhuma proposta enviada pendente.'
                  : finishedTrades.length === 0
                  ? 'Nenhuma troca finalizada ainda.'
                  : 'Nenhuma troca com esse filtro.'}
              </p>
            ) : (
              list.map((t) => {
                const offerV = resolveCardVisual(t.offer_card_id);
                const reqV = resolveCardVisual(t.request_card_id);
                const offerMeta = TCG_RARITY_META[offerV.rarity];
                const reqMeta = TCG_RARITY_META[reqV.rarity];
                const isPending = t.status === 'pending';
                const isIncoming = t.target_id === myWalletId;
                const isAccepted = t.status === 'accepted';
                const dateLabel =
                  tradeSubTab === 'finished'
                    ? formatTradeTimestamp(t.resolved_at || t.created_at)
                    : '';

                const statusMap: Record<string, { label: string; cls: string }> = {
                  pending: {
                    label: 'Pendente',
                    cls: 'bg-amber-950 border-amber-400/50 text-amber-200',
                  },
                  accepted: {
                    label: 'Aceita',
                    cls: 'bg-emerald-950 border-emerald-400/50 text-emerald-200',
                  },
                  rejected: {
                    label: 'Recusada',
                    cls: 'bg-rose-950 border-rose-400/50 text-rose-200',
                  },
                  cancelled: {
                    label: 'Cancelada',
                    cls: 'bg-zinc-900 border-zinc-700 text-zinc-400',
                  },
                  expired: {
                    label: 'Expirada',
                    cls: 'bg-zinc-900 border-zinc-700 text-zinc-500',
                  },
                };
                const st = statusMap[t.status] || statusMap.pending;

                const headerText =
                  tradeSubTab === 'finished'
                    ? isIncoming
                      ? `Recebida de ${t.proposer_nick}`
                      : `Enviada para ${t.target_nick}`
                    : isIncoming
                    ? `${t.proposer_nick} propôs:`
                    : `Para ${t.target_nick}:`;

                const leftLabel = isIncoming
                  ? tradeSubTab === 'finished'
                    ? isAccepted
                      ? 'Você recebeu'
                      : 'Ofereceu'
                    : 'Você recebe'
                  : tradeSubTab === 'finished'
                  ? isAccepted
                    ? 'Você entregou'
                    : 'Você ofereceu'
                  : 'Você oferece';

                const rightLabel = isIncoming
                  ? tradeSubTab === 'finished'
                    ? isAccepted
                      ? 'Você entregou'
                      : 'Pediu'
                    : 'Você entrega'
                  : tradeSubTab === 'finished'
                  ? isAccepted
                    ? 'Você recebeu'
                    : 'Você pediu'
                  : 'Você recebe';

                return (
                  <div
                    key={t.id}
                    className="rounded-2xl bg-black/65 border border-zinc-800 p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        <span className="font-bold text-white">{headerText}</span>
                      </div>

                      {isPending ? (
                        <div className="flex items-center gap-2 shrink-0">
                          {isIncoming ? (
                            <>
                              <button
                                type="button"
                                disabled={busyTradeId === t.id}
                                onClick={() => void onRespondTrade(t.id, 'accept')}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Aceitar
                              </button>
                              <button
                                type="button"
                                disabled={busyTradeId === t.id}
                                onClick={() => void onRespondTrade(t.id, 'reject')}
                                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-rose-900 text-zinc-200 text-xs font-bold disabled:opacity-50"
                              >
                                Recusar
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busyTradeId === t.id}
                              onClick={() => void onRespondTrade(t.id, 'cancel')}
                              className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-rose-900 text-zinc-200 text-xs font-bold disabled:opacity-50"
                            >
                              Cancelar
                            </button>
                          )}
                        </div>
                      ) : (
                        dateLabel && (
                          <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                            {dateLabel}
                          </span>
                        )
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2.5 items-center">
                      <div className="flex items-center gap-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80 p-2">
                        <div
                          className={`w-12 aspect-[5/7] rounded-lg overflow-hidden border shrink-0 ${
                            offerMeta.isChameleon ? 'lycoris-legendary-card' : offerMeta.borderCls
                          }`}
                        >
                          <img
                            src={offerV.imageUrl}
                            alt={offerV.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300">
                            {leftLabel}
                          </span>
                          <p className="text-xs font-bold text-white truncate">
                            <span className="font-mono text-gothic-gold mr-1">{t.offer_qty}x</span>
                            {offerV.name}
                          </p>
                          <p className="text-[10px] font-mono text-zinc-400">
                            #{String(offerV.cardNumber).padStart(3, '0')} · {offerMeta.shortLabel}
                          </p>
                        </div>
                      </div>

                      <ArrowLeftRight className="w-4 h-4 text-zinc-500 mx-auto" />

                      <div className="flex items-center gap-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80 p-2">
                        <div
                          className={`w-12 aspect-[5/7] rounded-lg overflow-hidden border shrink-0 ${
                            reqMeta.isChameleon ? 'lycoris-legendary-card' : reqMeta.borderCls
                          }`}
                        >
                          <img
                            src={reqV.imageUrl}
                            alt={reqV.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-[9px] font-black uppercase tracking-wider text-amber-300">
                            {rightLabel}
                          </span>
                          <p className="text-xs font-bold text-white truncate">
                            <span className="font-mono text-gothic-gold mr-1">{t.request_qty}x</span>
                            {reqV.name}
                          </p>
                          <p className="text-[10px] font-mono text-zinc-400">
                            #{String(reqV.cardNumber).padStart(3, '0')} · {reqMeta.shortLabel}
                          </p>
                        </div>
                      </div>
                    </div>

                    {t.note && (
                      <p className="text-[11px] text-zinc-400 italic border-l-2 border-zinc-700 pl-2.5">
                        {t.note}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        );
      })()}
    </section>
  );
}
