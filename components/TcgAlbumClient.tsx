"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Coins,
  Layers,
  Lock,
  Package,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  TCG_ASSETS,
  TCG_RARITIES,
  TCG_RARITY_META,
  getEffectiveDisenchantValue,
  getNextTcgDropSummary,
  getTcgSetOriginMeta,
  type TcgCard,
  type TcgConfig,
  type TcgOpenedCard,
  type TcgRarity,
  type TcgSet,
  type TcgTradeRecord,
  type TcgUserCard,
  type TcgUserPack,
} from '@/lib/tcg';
import {
  isTcgAudioMuted,
  playDisenchantSfx,
  playPackBuySfx,
  playTradeAcceptSfx,
  playTradeSendSfx,
  setTcgAudioMuted,
  subscribeTcgAudioMuted,
} from '@/lib/tcgAudio';
import TcgPackOpenOverlay from './TcgPackOpenOverlay';

interface TradePartner {
  id: string;
  display_nick: string;
  cards: Array<{ card_id: string; available: number }>;
}

interface TcgApiResponse {
  enabled: boolean;
  tableReady: boolean;
  shop: {
    shop_key: string;
    shop_title: string;
    accent_color: string;
  };
  currency: {
    currency_name: string;
    currency_symbol: string;
    currency_icon_url?: string | null;
  };
  config: TcgConfig;
  sets: TcgSet[];
  cards: TcgCard[];
  authenticated: boolean;
  linked: boolean;
  wallet: {
    id: string;
    display_nick: string;
    balance: number;
  } | null;
  sealedPacks: TcgUserPack[];
  userCards: TcgUserCard[];
  trades: TcgTradeRecord[];
  tradePartners: TradePartner[];
  boughtToday: number;
}

type AlbumTab = 'album' | 'packs' | 'trades';
type OwnershipFilter = 'all' | 'owned' | 'missing' | 'duplicates';

export default function TcgAlbumClient({ shopKey }: { shopKey: string }) {
  const [data, setData] = useState<TcgApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const [tab, setTab] = useState<AlbumTab>('album');
  const [selectedSetId, setSelectedSetId] = useState<string>('all');
  const [selectedRarity, setSelectedRarity] = useState<'all' | TcgRarity>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [inspectCard, setInspectCard] = useState<TcgCard | null>(null);
  const [activePackId, setActivePackId] = useState<string | null>(null);
  const [buyingPack, setBuyingPack] = useState(false);
  const [buySetId, setBuySetId] = useState<string>('');
  const [disenchantingCardId, setDisenchantingCardId] = useState<string | null>(null);

  // Estado de trocas
  const [tradeSubTab, setTradeSubTab] = useState<'incoming' | 'sent' | 'new'>('incoming');
  const [offerCardId, setOfferCardId] = useState('');
  const [targetPartnerId, setTargetPartnerId] = useState('');
  const [requestCardId, setRequestCardId] = useState('');
  const [tradeNote, setTradeNote] = useState('');
  const [confirmLastCopy, setConfirmLastCopy] = useState(false);
  const [submittingTrade, setSubmittingTrade] = useState(false);
  const [busyTradeId, setBusyTradeId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(isTcgAudioMuted());
    return subscribeTcgAudioMuted(setMuted);
  }, []);

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(
          `/api/points/wallet/tcg?shop_key=${encodeURIComponent(shopKey)}`,
          { cache: 'no-store' }
        );
        const json = await res.json();
        if (!res.ok) {
          showToast('error', json?.error || 'Erro ao carregar o álbum.');
          return;
        }
        setData(json as TcgApiResponse);
      } catch {
        showToast('error', 'Erro de conexão ao carregar o Lycoris TCG.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [shopKey, showToast]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const ownedMap = useMemo(() => {
    const map = new Map<string, TcgUserCard>();
    for (const uc of data?.userCards || []) {
      map.set(uc.card_id, uc);
    }
    return map;
  }, [data?.userCards]);

  const cardMap = useMemo(() => {
    const map = new Map<string, TcgCard>();
    for (const c of data?.cards || []) {
      map.set(c.id, c);
    }
    return map;
  }, [data?.cards]);

  const setMap = useMemo(() => {
    const map = new Map<string, TcgSet>();
    for (const s of data?.sets || []) {
      map.set(s.id, s);
    }
    return map;
  }, [data?.sets]);

  const buyableSets = useMemo(() => {
    if (!data) return [];
    return data.sets.filter(
      (s) =>
        s.allow_shop_buy !== false &&
        data.cards.some((c) => c.set_id === s.id && c.droppable)
    );
  }, [data]);

  const effectiveBuySetId = useMemo(() => {
    if (buyableSets.length === 1) return buyableSets[0].id;
    if (buyableSets.length > 1) {
      return buyableSets.some((s) => s.id === buySetId) ? buySetId : '';
    }
    return '';
  }, [buyableSets, buySetId]);

  const selectedAlbumSet = useMemo(
    () => (selectedSetId !== 'all' ? setMap.get(selectedSetId) || null : null),
    [selectedSetId, setMap]
  );

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const c of data?.cards || []) {
      if (c.element_tag?.trim()) s.add(c.element_tag.trim());
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [data?.cards]);

  const discoveredCount = useMemo(() => {
    if (!data) return 0;
    return data.cards.filter((c) => (ownedMap.get(c.id)?.quantity || 0) > 0).length;
  }, [data, ownedMap]);

  const totalCards = data?.cards.length || 0;
  const progressPct = totalCards > 0 ? Math.round((discoveredCount / totalCards) * 100) : 0;

  const filteredCards = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.cards.filter((c) => {
      if (selectedSetId !== 'all' && c.set_id !== selectedSetId) return false;
      if (selectedRarity !== 'all' && c.rarity !== selectedRarity) return false;
      if (selectedTag !== 'all' && c.element_tag !== selectedTag) return false;
      const qty = ownedMap.get(c.id)?.quantity || 0;
      if (ownershipFilter === 'owned' && qty <= 0) return false;
      if (ownershipFilter === 'missing' && qty > 0) return false;
      if (ownershipFilter === 'duplicates' && qty < 2) return false;
      if (q) {
        const hitName = qty > 0 && c.name.toLowerCase().includes(q);
        const hitNum = String(c.card_number).padStart(3, '0').includes(q.replace(/^#/, ''));
        const hitTag = c.element_tag.toLowerCase().includes(q);
        if (!hitName && !hitNum && !hitTag) return false;
      }
      return true;
    });
  }, [data, selectedSetId, selectedRarity, selectedTag, ownershipFilter, searchQuery, ownedMap]);

  const incomingTrades = useMemo(() => {
    if (!data?.wallet) return [];
    return data.trades.filter((t) => t.target_id === data.wallet?.id);
  }, [data]);

  const sentTrades = useMemo(() => {
    if (!data?.wallet) return [];
    return data.trades.filter((t) => t.proposer_id === data.wallet?.id);
  }, [data]);

  const pendingIncomingCount = incomingTrades.filter((t) => t.status === 'pending').length;

  const myTradeableCards = useMemo(() => {
    if (!data?.config) return [];
    return data.cards.filter((c) => {
      const uc = ownedMap.get(c.id);
      if (!uc) return false;
      const avail = data.config.only_duplicates_tradeable
        ? uc.quantity - uc.locked_qty - 1
        : uc.quantity - uc.locked_qty;
      return avail >= 1;
    });
  }, [data, ownedMap]);

  const selectedPartner = useMemo(
    () => (data?.tradePartners || []).find((p) => p.id === targetPartnerId) || null,
    [data?.tradePartners, targetPartnerId]
  );

  const offerCardUc = offerCardId ? ownedMap.get(offerCardId) : undefined;
  const offerIsLastCopy = Boolean(
    offerCardUc && offerCardUc.quantity - offerCardUc.locked_qty === 1
  );

  const handleBuyPack = async () => {
    if (buyingPack || !data?.wallet || buyableSets.length === 0) return;
    setBuyingPack(true);
    try {
      const res = await fetch('/api/points/wallet/tcg/buy-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          set_id: effectiveBuySetId || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        showToast('error', json?.error || 'Não foi possível comprar o pacotinho.');
        return;
      }
      playPackBuySfx();
      showToast('success', 'Pacotinho adicionado ao seu estoque!');
      await loadData(true);
      if (json.pack_id) {
        setActivePackId(String(json.pack_id));
      }
    } catch {
      showToast('error', 'Erro de conexão ao comprar pacotinho.');
    } finally {
      setBuyingPack(false);
    }
  };

  const handleDisenchant = async (cardId: string, qty = 1) => {
    if (disenchantingCardId) return;
    setDisenchantingCardId(cardId);
    try {
      const res = await fetch('/api/points/wallet/tcg/disenchant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_key: shopKey, card_id: cardId, qty }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        showToast('error', json?.error || 'Não foi possível desencantar a carta.');
        return;
      }
      playDisenchantSfx();
      showToast(
        'success',
        `+${Number(json.points_gained || 0).toLocaleString('pt-BR')} ${data?.currency.currency_name || 'pontos'} adicionados à carteira!`
      );
      await loadData(true);
    } catch {
      showToast('error', 'Erro de conexão ao desencantar.');
    } finally {
      setDisenchantingCardId(null);
    }
  };

  const handleQuickDisenchantFromPack = async (card: TcgOpenedCard) => {
    await handleDisenchant(card.id, 1);
  };

  const handleCreateTrade = async () => {
    if (!offerCardId || !targetPartnerId || !requestCardId || submittingTrade) return;
    if (offerIsLastCopy && !confirmLastCopy) {
      setConfirmLastCopy(true);
      return;
    }
    setSubmittingTrade(true);
    try {
      const res = await fetch('/api/points/wallet/tcg/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          action: 'create',
          target_id: targetPartnerId,
          offer_card_id: offerCardId,
          offer_qty: 1,
          request_card_id: requestCardId,
          request_qty: 1,
          note: tradeNote,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        showToast('error', json?.error || 'Não foi possível enviar a proposta.');
        return;
      }
      playTradeSendSfx();
      showToast('success', 'Proposta de troca enviada!');
      setOfferCardId('');
      setRequestCardId('');
      setTradeNote('');
      setConfirmLastCopy(false);
      setTradeSubTab('sent');
      await loadData(true);
    } catch {
      showToast('error', 'Erro de conexão ao criar troca.');
    } finally {
      setSubmittingTrade(false);
    }
  };

  const handleRespondTrade = async (tradeId: string, action: 'accept' | 'reject' | 'cancel') => {
    if (busyTradeId) return;
    setBusyTradeId(tradeId);
    try {
      const res = await fetch('/api/points/wallet/tcg/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_key: shopKey, action, trade_id: tradeId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        showToast('error', json?.error || 'Não foi possível processar a troca.');
        return;
      }
      if (action === 'accept') {
        playTradeAcceptSfx();
      }
      showToast(
        'success',
        action === 'accept'
          ? 'Troca concluída com sucesso!'
          : action === 'reject'
          ? 'Troca recusada.'
          : 'Troca cancelada e carta liberada.'
      );
      await loadData(true);
    } catch {
      showToast('error', 'Erro de conexão ao responder troca.');
    } finally {
      setBusyTradeId(null);
    }
  };

  const openFirstPack = () => {
    const first = data?.sealedPacks?.[0];
    if (first) setActivePackId(first.id);
    else setTab('packs');
  };

  const shopUrl = `/loja-pontos/${encodeURIComponent(shopKey)}`;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#08080c] text-white flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-zinc-400">
          <RefreshCw className="w-6 h-6 animate-spin text-lycoris-400" />
          <p className="text-xs font-semibold">Carregando álbum Lycoris TCG...</p>
        </div>
      </div>
    );
  }

  if (!data || !data.enabled) {
    return (
      <div className="min-h-screen bg-[#08080c] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-zinc-950/90 border border-zinc-800 p-6 text-center space-y-4">
          <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
          <div className="space-y-1">
            <h1 className="font-serif text-xl font-black text-white">Lycoris TCG indisponível</h1>
            <p className="text-xs text-zinc-400">
              Esta loja ainda não ativou o álbum de cartas colecionáveis.
            </p>
          </div>
          <Link
            href={shopUrl}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar à Loja
          </Link>
        </div>
      </div>
    );
  }

  const currencyName = data.currency.currency_name || 'Lycoris';
  const sealedCount = data.sealedPacks.length;
  const activePack = data.sealedPacks.find((p) => p.id === activePackId) || null;
  const nextPackId = data.sealedPacks.find((p) => p.id !== activePackId)?.id || null;
  const remainingBuys =
    data.config.pack_daily_buy_limit > 0
      ? Math.max(0, data.config.pack_daily_buy_limit - data.boughtToday)
      : null;

  const inspectUc = inspectCard ? ownedMap.get(inspectCard.id) : undefined;
  const inspectOwnedQty = inspectUc?.quantity || 0;
  const inspectLockedQty = inspectUc?.locked_qty || 0;
  const inspectDisenchantUnit = inspectCard
    ? getEffectiveDisenchantValue(inspectCard, data.config)
    : 0;
  const inspectDisenchantAvail = inspectCard
    ? data.config.allow_disenchant_last_copy
      ? Math.max(0, inspectOwnedQty - inspectLockedQty)
      : Math.max(0, inspectOwnedQty - inspectLockedQty - 1)
    : 0;

  return (
    <div className="min-h-screen bg-[#08080c] text-zinc-100 pb-16">
      {/* Glow de topo */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(225,29,72,0.16),transparent_68%)]" />

      <div className="relative z-10 max-w-6xl mx-auto px-3.5 sm:px-6 pt-5 sm:pt-7 space-y-5">
        {/* Toast */}
        {toast && (
          <div
            className={`fixed bottom-5 right-4 z-[150] max-w-sm rounded-2xl border px-4 py-3 text-xs font-bold shadow-2xl flex items-center gap-2 ${
              toast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-400/70 text-emerald-100'
                : toast.type === 'error'
                ? 'bg-rose-950/95 border-rose-400/70 text-rose-100'
                : 'bg-zinc-900/95 border-zinc-600 text-zinc-100'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0 text-gothic-gold" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {/* Cabeçalho */}
        <header className="rounded-3xl bg-gradient-to-br from-[#190a14]/95 via-[#0e0a12]/95 to-[#09090d]/95 border border-lycoris-500/35 p-4 sm:p-6 space-y-4 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href={shopUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar à Loja
            </Link>

            <div className="flex items-center gap-2">
              {data.wallet && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/70 border border-gothic-gold/50 text-xs font-mono font-black text-gothic-gold">
                  <Coins className="w-3.5 h-3.5 shrink-0" />
                  <span>{data.wallet.balance.toLocaleString('pt-BR')}</span>
                  <span className="text-[10px] font-bold text-amber-200/80">{currencyName}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setTcgAudioMuted(!muted)}
                aria-label={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
                title={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
                className={`p-2 rounded-xl border transition-colors ${
                  muted
                    ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-500'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-gothic-gold/45 text-gothic-gold'
                }`}
              >
                {muted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void loadData(true)}
                disabled={refreshing}
                aria-label="Atualizar álbum"
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/50 text-[10px] font-black uppercase tracking-widest text-lycoris-200">
                <Layers className="w-3 h-3 text-gothic-gold" />
                {data.shop.shop_title}
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-black text-white">
                Álbum Lycoris TCG
              </h1>
              <p className="text-xs text-zinc-400">
                {getNextTcgDropSummary(data.config)} · {data.config.cards_per_pack} cartas por pacotinho
              </p>
            </div>

            <div className="w-full md:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {data.linked ? (
                <button
                  type="button"
                  onClick={openFirstPack}
                  className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-600 via-lycoris-600 to-amber-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg"
                >
                  <Package className="w-4 h-4 shrink-0" />
                  {sealedCount > 0
                    ? `Abrir Pacotinhos (${sealedCount})`
                    : 'Ir para Pacotinhos'}
                </button>
              ) : (
                <Link
                  href={shopUrl}
                  className="px-4 py-2.5 rounded-2xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg"
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  Entrar na Loja para Colecionar
                </Link>
              )}
            </div>
          </div>

          {/* Barra de Progresso */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-zinc-300">
                Progresso da Coleção:{' '}
                <strong className="text-white font-mono">
                  {discoveredCount}/{totalCards}
                </strong>{' '}
                cartas descobertas
              </span>
              <span className="text-gothic-gold font-mono">{progressPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-lycoris-600 via-rose-500 to-gothic-gold transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Abas */}
          <div className="grid grid-cols-3 sm:inline-flex gap-1.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-1">
            <button
              type="button"
              onClick={() => setTab('album')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                tab === 'album'
                  ? 'bg-lycoris-700 text-white border border-lycoris-400/50'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              Álbum
            </button>
            <button
              type="button"
              onClick={() => setTab('packs')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                tab === 'packs'
                  ? 'bg-lycoris-700 text-white border border-lycoris-400/50'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>Pacotes</span>
              {sealedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-mono font-black leading-none">
                  {sealedCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('trades')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                tab === 'trades'
                  ? 'bg-lycoris-700 text-white border border-lycoris-400/50'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Trocas</span>
              {pendingIncomingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-zinc-950 text-[10px] font-mono font-black leading-none">
                  {pendingIncomingCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* ===================== ABA: ÁLBUM (VITRINE ABERTA) ===================== */}
        {tab === 'album' && (
          <section className="space-y-4">
            {/* Filtros */}
            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-3.5 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <div className="relative lg:col-span-2">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar carta, #número ou tema..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                  />
                </div>
                <select
                  value={selectedSetId}
                  onChange={(e) => setSelectedSetId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                >
                  <option value="all">Todas as coleções</option>
                  {data.sets.map((s) => {
                    const origin = getTcgSetOriginMeta(s);
                    const suffix =
                      s.allow_shop_buy === false ? ` · ${origin.shortLabel}` : '';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name}{suffix}
                      </option>
                    );
                  })}
                </select>
                <select
                  value={selectedRarity}
                  onChange={(e) => setSelectedRarity(e.target.value as 'all' | TcgRarity)}
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                >
                  <option value="all">Todas as raridades</option>
                  {TCG_RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {TCG_RARITY_META[r].label}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedTag}
                  onChange={(e) => setSelectedTag(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                >
                  <option value="all">Todos os temas</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {selectedAlbumSet && selectedAlbumSet.allow_shop_buy === false && (() => {
                const origin = getTcgSetOriginMeta(selectedAlbumSet);
                return (
                  <div className="rounded-xl bg-black/55 border border-zinc-800 px-3 py-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-300">
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider shrink-0 ${origin.badgeCls}`}
                    >
                      {origin.label}
                    </span>
                    <span>
                      {selectedAlbumSet.allow_checkin_drop !== false
                        ? 'Disponível apenas em drops de Check-in e presentes.'
                        : 'Coleção exclusiva de eventos e presentes da loja.'}
                    </span>
                  </div>
                );
              })()}

              {data.linked && (
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', 'Todas'],
                      ['owned', 'Descobertas'],
                      ['missing', 'Faltando'],
                      ['duplicates', 'Repetidas'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setOwnershipFilter(id)}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                        ownershipFilter === id
                          ? 'bg-gothic-gold text-zinc-950 border-gothic-gold'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filteredCards.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/70 border border-dashed border-zinc-800 p-10 text-center text-xs text-zinc-400">
                Nenhuma carta encontrada com os filtros atuais.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {filteredCards.map((card) => {
                  const uc = ownedMap.get(card.id);
                  const qty = uc?.quantity || 0;
                  const locked = uc?.locked_qty || 0;
                  const isOwned = qty > 0;
                  const meta = TCG_RARITY_META[card.rarity];

                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setInspectCard(card)}
                      className="group text-left rounded-2xl bg-zinc-950/90 border border-zinc-800/90 hover:border-gothic-gold/55 p-1.5 space-y-1.5 transition-all hover:-translate-y-0.5 focus:outline-none"
                    >
                      <div
                        className={`relative aspect-[5/7] rounded-xl overflow-hidden border-2 bg-black ${
                          isOwned
                            ? meta.isChameleon
                              ? 'lycoris-legendary-card'
                              : meta.borderCls
                            : 'border-zinc-800'
                        } ${
                          isOwned && card.rarity === 'legendary'
                            ? 'lycoris-tcg-foil-legendary'
                            : isOwned && card.rarity === 'epic'
                            ? 'lycoris-tcg-foil-epic'
                            : ''
                        }`}
                      >
                        {isOwned && card.image_url ? (
                          <img
                            src={card.image_url}
                            alt={card.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <>
                            <img
                              src={TCG_ASSETS.cardBack}
                              alt={`Carta bloqueada #${card.card_number}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover brightness-[0.38] saturate-75"
                            />
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center bg-black/35">
                              <Lock className="w-5 h-5 text-zinc-300/90" />
                              <span className="font-mono text-[11px] font-black text-zinc-200">
                                #{String(card.card_number).padStart(3, '0')}
                              </span>
                            </div>
                          </>
                        )}

                        <span
                          className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full border text-[8px] font-black uppercase tracking-wider ${meta.badgeCls}`}
                        >
                          {meta.shortLabel}
                        </span>

                        {isOwned && qty > 1 && (
                          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-black/85 border border-gothic-gold/70 text-gothic-gold font-mono text-[10px] font-black leading-none">
                            x{qty}
                          </span>
                        )}

                        {locked > 0 && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/60 text-amber-200 text-[9px] font-bold inline-flex items-center gap-0.5">
                            <ArrowLeftRight className="w-2.5 h-2.5" />
                            {locked}
                          </span>
                        )}
                      </div>

                      <div className="px-1 pb-0.5">
                        <p className="text-[11px] font-bold text-white truncate">
                          {isOwned ? card.name : 'Carta Desconhecida'}
                        </p>
                        <p className="text-[10px] text-zinc-500 font-mono truncate">
                          #{String(card.card_number).padStart(3, '0')}
                          {card.element_tag ? ` · ${card.element_tag}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ===================== ABA: PACOTES ===================== */}
        {tab === 'packs' && (
          <section className="space-y-4">
            {/* Compra opcional de pacotes */}
            {data.config.pack_shop_enabled && buyableSets.length > 0 && (
              <div className="rounded-3xl bg-gradient-to-r from-[#1c0c15] via-[#100d15] to-[#1a1309] border border-gothic-gold/45 p-4 sm:p-5 flex flex-col md:flex-row items-center gap-5">
                <img
                  src={TCG_ASSETS.packClosed}
                  alt="Pacotinho Lycoris TCG"
                  className="w-24 sm:w-28 aspect-[3/4] object-contain shrink-0 drop-shadow-2xl lycoris-tcg-pack-float"
                />
                <div className="flex-1 space-y-2 text-center md:text-left">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/50 text-[10px] font-black uppercase tracking-wider text-gothic-gold">
                    <ShoppingBag className="w-3 h-3" />
                    Loja de Pacotinhos
                  </span>
                  <h2 className="font-serif text-lg sm:text-xl font-black text-white">
                    {buyableSets.length === 1
                      ? `Booster: ${buyableSets[0].name} (${data.config.cards_per_pack} cartas)`
                      : `Booster Lycoris TCG (${data.config.cards_per_pack} cartas)`}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Conteúdo sorteado apenas no momento do rasgo.{' '}
                    {remainingBuys !== null
                      ? `Restam ${remainingBuys} de ${data.config.pack_daily_buy_limit} compra(s) hoje.`
                      : 'Sem limite diário de compra.'}
                  </p>
                  {buyableSets.length > 1 && (
                    <select
                      value={effectiveBuySetId}
                      onChange={(e) => setBuySetId(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                    >
                      <option value="">Todas as coleções da loja</option>
                      {buyableSets.map((s) => (
                        <option key={s.id} value={s.id}>
                          Somente: {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="w-full md:w-auto flex flex-col items-stretch md:items-end gap-2 shrink-0">
                  <p className="font-mono text-lg font-black text-gothic-gold text-center md:text-right">
                    {data.config.pack_shop_price.toLocaleString('pt-BR')} {currencyName}
                  </p>
                  {data.linked ? (
                    <button
                      type="button"
                      disabled={
                        buyingPack ||
                        (remainingBuys !== null && remainingBuys <= 0) ||
                        (data.wallet?.balance || 0) < data.config.pack_shop_price
                      }
                      onClick={handleBuyPack}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-black uppercase tracking-wider shadow-lg"
                    >
                      {buyingPack ? 'Comprando...' : 'Comprar Pacotinho'}
                    </button>
                  ) : (
                    <Link
                      href={shopUrl}
                      className="px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold text-center"
                    >
                      Entre na Loja
                    </Link>
                  )}
                </div>
              </div>
            )}

            {/* Pacotes Lacrados do Jogador */}
            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 sm:p-5 space-y-3">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <Package className="w-4 h-4 text-gothic-gold" />
                Seus Pacotinhos Lacrados ({sealedCount})
              </h3>
              {!data.linked ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  Entre com sua carteira vinculada na loja principal para abrir e armazenar pacotinhos.
                </p>
              ) : sealedCount === 0 ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  Você não tem pacotinhos fechados agora. Faça check-in nos dias de drop ou compre um acima.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {data.sealedPacks.map((pack) => {
                    const sourceLabel =
                      pack.source === 'checkin'
                        ? 'Check-in'
                        : pack.source === 'shop_buy'
                        ? 'Loja'
                        : 'Presente';
                    const sName = pack.set_id ? setMap.get(pack.set_id)?.name : 'Coleção Geral';
                    return (
                      <div
                        key={pack.id}
                        className="rounded-2xl bg-black/70 border border-gothic-gold/35 p-3 flex flex-col items-center text-center gap-2.5"
                      >
                        <img
                          src={TCG_ASSETS.packClosed}
                          alt="Pacotinho fechado"
                          className="w-24 sm:w-28 aspect-[3/4] object-contain drop-shadow-xl"
                        />
                        <div className="space-y-0.5">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-lycoris-950 border border-lycoris-500/50 text-[9px] font-black uppercase text-lycoris-200">
                            {sourceLabel}
                          </span>
                          <p className="text-xs font-bold text-white truncate max-w-[140px]">
                            {sName || 'Coleção Geral'}
                          </p>
                          <p className="text-[10px] text-zinc-400 font-mono">
                            {pack.cards_count} cartas
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActivePackId(pack.id)}
                          className="w-full py-2 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 text-white text-[11px] font-black uppercase tracking-wider"
                        >
                          Rasgar Agora
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ===================== ABA: TROCAS P2P ===================== */}
        {tab === 'trades' && (
          <section className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 sm:p-5 space-y-4">
            {!data.config.trades_enabled ? (
              <p className="text-xs text-zinc-400 text-center py-8">
                As trocas entre jogadores estão desativadas no momento.
              </p>
            ) : !data.linked ? (
              <p className="text-xs text-zinc-400 text-center py-8">
                Entre com sua carteira vinculada na loja principal para enviar ou receber propostas de troca.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTradeSubTab('incoming')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                      tradeSubTab === 'incoming'
                        ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    Recebidas ({incomingTrades.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTradeSubTab('sent')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                      tradeSubTab === 'sent'
                        ? 'bg-amber-950/80 border-gothic-gold/60 text-gothic-gold'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    Enviadas ({sentTrades.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTradeSubTab('new')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 ${
                      tradeSubTab === 'new'
                        ? 'bg-lycoris-700 border-lycoris-400 text-white'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    <Send className="w-3 h-3" />
                    Nova Troca
                  </button>
                </div>

                {tradeSubTab === 'new' && (
                  <div className="rounded-2xl bg-black/65 border border-zinc-800 p-4 space-y-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-zinc-300">
                          1. Sua carta para oferecer
                        </label>
                        <select
                          value={offerCardId}
                          onChange={(e) => {
                            setOfferCardId(e.target.value);
                            setConfirmLastCopy(false);
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                        >
                          <option value="">Selecione uma carta...</option>
                          {myTradeableCards.map((c) => {
                            const uc = ownedMap.get(c.id);
                            const free = Math.max(0, (uc?.quantity || 0) - (uc?.locked_qty || 0));
                            return (
                              <option key={c.id} value={c.id}>
                                #{String(c.card_number).padStart(3, '0')} {c.name} ({TCG_RARITY_META[c.rarity].shortLabel} · {free} livre)
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-zinc-300">
                          2. Jogador parceiro
                        </label>
                        <select
                          value={targetPartnerId}
                          onChange={(e) => {
                            setTargetPartnerId(e.target.value);
                            setRequestCardId('');
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                        >
                          <option value="">Escolha quem tem cartas...</option>
                          {data.tradePartners.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.display_nick} ({p.cards.length} cartas disponíveis)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-zinc-300">
                          3. Carta desejada
                        </label>
                        <select
                          value={requestCardId}
                          disabled={!selectedPartner}
                          onChange={(e) => setRequestCardId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white disabled:opacity-45 focus:border-gothic-gold focus:outline-none"
                        >
                          <option value="">Selecione a carta...</option>
                          {(selectedPartner?.cards || []).map((entry) => {
                            const c = cardMap.get(entry.card_id);
                            if (!c) return null;
                            const mine = ownedMap.get(c.id)?.quantity || 0;
                            const num = String(c.card_number).padStart(3, '0');
                            const setName = setMap.get(c.set_id)?.name || 'Coleção';
                            const rarityShort = TCG_RARITY_META[c.rarity].shortLabel;
                            return (
                              <option key={c.id} value={c.id}>
                                {mine === 0
                                  ? `#${num} · ${setName} (${rarityShort}) · FALTA NO ÁLBUM`
                                  : `#${num} ${c.name} (${rarityShort} · Você tem ${mine})`}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>

                    <input
                      type="text"
                      maxLength={160}
                      value={tradeNote}
                      onChange={(e) => setTradeNote(e.target.value)}
                      placeholder="Recado opcional para o parceiro..."
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                    />

                    {offerIsLastCopy && (
                      <div className="rounded-xl bg-amber-950/65 border border-amber-400/60 px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <span>
                          Atenção: esta é sua <strong>última cópia livre</strong> no álbum. Se a troca for aceita, ela deixará sua coleção até você obtê-la novamente.
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!offerCardId || !targetPartnerId || !requestCardId || submittingTrade}
                      onClick={handleCreateTrade}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-amber-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {submittingTrade
                        ? 'Enviando...'
                        : offerIsLastCopy && !confirmLastCopy
                        ? 'Confirmar Envio da Última Cópia'
                        : 'Enviar Proposta de Troca'}
                    </button>
                  </div>
                )}

                {(tradeSubTab === 'incoming' || tradeSubTab === 'sent') && (
                  <div className="space-y-2.5">
                    {(tradeSubTab === 'incoming' ? incomingTrades : sentTrades).length === 0 ? (
                      <p className="text-xs text-zinc-500 text-center py-6">
                        Nenhuma proposta nesta aba ainda.
                      </p>
                    ) : (
                      (tradeSubTab === 'incoming' ? incomingTrades : sentTrades).map((t) => {
                        const offerC = cardMap.get(t.offer_card_id);
                        const reqC = cardMap.get(t.request_card_id);
                        const formatTradeCardLabel = (c?: TcgCard) => {
                          if (!c) return 'Carta';
                          const num = String(c.card_number).padStart(3, '0');
                          const mine = ownedMap.get(c.id)?.quantity || 0;
                          if (mine > 0) return `#${num} ${c.name}`;
                          const setName = setMap.get(c.set_id)?.name || 'Coleção';
                          return `Carta #${num} (${setName} · ${TCG_RARITY_META[c.rarity].shortLabel})`;
                        };
                        const isPending = t.status === 'pending';
                        const statusMap: Record<string, { label: string; cls: string }> = {
                          pending: { label: 'Pendente', cls: 'bg-amber-950 border-amber-400/50 text-amber-200' },
                          accepted: { label: 'Aceita', cls: 'bg-emerald-950 border-emerald-400/50 text-emerald-200' },
                          rejected: { label: 'Recusada', cls: 'bg-rose-950 border-rose-400/50 text-rose-200' },
                          cancelled: { label: 'Cancelada', cls: 'bg-zinc-900 border-zinc-700 text-zinc-400' },
                          expired: { label: 'Expirada', cls: 'bg-zinc-900 border-zinc-700 text-zinc-500' },
                        };
                        const st = statusMap[t.status] || statusMap.pending;
                        return (
                          <div
                            key={t.id}
                            className="rounded-2xl bg-black/65 border border-zinc-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}>
                                  {st.label}
                                </span>
                                <span className="font-bold text-white">
                                  {tradeSubTab === 'incoming'
                                    ? `${t.proposer_nick} propôs:`
                                    : `Para ${t.target_nick}:`}
                                </span>
                              </div>
                              <p className="text-xs text-zinc-300">
                                {t.offer_qty}x{' '}
                                <strong className="text-emerald-300">{formatTradeCardLabel(offerC)}</strong>{' '}
                                <ArrowLeftRight className="w-3 h-3 inline mx-1 text-zinc-500" />
                                {t.request_qty}x{' '}
                                <strong className="text-amber-200">{formatTradeCardLabel(reqC)}</strong>
                              </p>
                              {t.note && <p className="text-[11px] text-zinc-400 italic">{t.note}</p>}
                            </div>

                            {isPending && (
                              <div className="flex items-center gap-2 shrink-0">
                                {tradeSubTab === 'incoming' ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyTradeId === t.id}
                                      onClick={() => handleRespondTrade(t.id, 'accept')}
                                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      Aceitar
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyTradeId === t.id}
                                      onClick={() => handleRespondTrade(t.id, 'reject')}
                                      className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-rose-900 text-zinc-200 text-xs font-bold disabled:opacity-50"
                                    >
                                      Recusar
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyTradeId === t.id}
                                    onClick={() => handleRespondTrade(t.id, 'cancel')}
                                    className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-rose-900 text-zinc-200 text-xs font-bold disabled:opacity-50"
                                  >
                                    Cancelar
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {/* Modal de Inspeção da Carta */}
      {inspectCard && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md lycoris-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectCard(null);
          }}
        >
          <div className="relative w-full max-w-md rounded-3xl bg-gradient-to-b from-[#160b14] to-[#08080c] border border-zinc-700 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setInspectCard(null)}
              aria-label="Fechar inspeção"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>

            {(() => {
              const meta = TCG_RARITY_META[inspectCard.rarity];
              const isOwned = inspectOwnedQty > 0;
              return (
                <>
                  <div className="flex justify-center pt-1">
                    <div
                      style={{ boxShadow: isOwned ? meta.glowShadow : undefined }}
                      className={`relative w-[220px] sm:w-[240px] aspect-[5/7] rounded-2xl overflow-hidden border-2 bg-black ${
                        isOwned
                          ? meta.isChameleon
                            ? 'lycoris-legendary-card'
                            : meta.borderCls
                          : 'border-zinc-800'
                      } ${
                        isOwned && inspectCard.rarity === 'legendary'
                          ? 'lycoris-tcg-foil-legendary'
                          : isOwned && inspectCard.rarity === 'epic'
                          ? 'lycoris-tcg-foil-epic'
                          : ''
                      }`}
                    >
                      {isOwned && inspectCard.image_url ? (
                        <img
                          src={inspectCard.image_url}
                          alt={inspectCard.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <>
                          <img
                            src={TCG_ASSETS.cardBack}
                            alt={`Carta bloqueada #${inspectCard.card_number}`}
                            className="w-full h-full object-cover brightness-[0.38] saturate-75"
                          />
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/35">
                            <Lock className="w-7 h-7 text-zinc-300/90" />
                            <span className="text-[11px] font-bold text-zinc-200">
                              Não descoberta
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-center space-y-1.5">
                    <div className="flex items-center justify-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${meta.badgeCls}`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono text-xs text-zinc-400">
                        #{String(inspectCard.card_number).padStart(3, '0')}
                      </span>
                    </div>
                    <h3
                      className={`font-serif text-xl font-black ${
                        isOwned && meta.isChameleon ? 'lycoris-legendary-text' : 'text-white'
                      }`}
                    >
                      {isOwned ? inspectCard.name : 'Carta Desconhecida'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span>
                        {setMap.get(inspectCard.set_id)?.name || 'Coleção'}
                        {inspectCard.element_tag ? ` · ${inspectCard.element_tag}` : ''}
                      </span>
                      {(() => {
                        const cardSet = setMap.get(inspectCard.set_id);
                        if (!cardSet || cardSet.allow_shop_buy !== false) return null;
                        const origin = getTcgSetOriginMeta(cardSet);
                        return (
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider shrink-0 ${origin.badgeCls}`}
                          >
                            {origin.label}
                          </span>
                        );
                      })()}
                    </div>
                    {isOwned && inspectCard.flavor_text && (
                      <p className="text-xs text-zinc-300 italic pt-1 leading-relaxed">
                        {inspectCard.flavor_text}
                      </p>
                    )}
                  </div>

                  {isOwned && data.linked && (
                    <div className="rounded-2xl bg-black/60 border border-zinc-800 p-3 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Cópias no álbum</span>
                        <span className="font-mono font-bold text-white">
                          {inspectOwnedQty}
                          {inspectLockedQty > 0 ? ` (${inspectLockedQty} em troca)` : ''}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        {inspectDisenchantAvail > 0 && inspectDisenchantUnit > 0 && (
                          <button
                            type="button"
                            disabled={disenchantingCardId === inspectCard.id}
                            onClick={() => void handleDisenchant(inspectCard.id, 1)}
                            className="flex-1 py-2 rounded-xl bg-amber-950/80 hover:bg-amber-900 border border-gothic-gold/55 text-gothic-gold text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Coins className="w-3.5 h-3.5" />
                            Trocar 1 (+{inspectDisenchantUnit} {currencyName})
                          </button>
                        )}
                        {data.config.trades_enabled &&
                          inspectOwnedQty - inspectLockedQty >=
                            (data.config.only_duplicates_tradeable ? 2 : 1) && (
                            <button
                              type="button"
                              onClick={() => {
                                setOfferCardId(inspectCard.id);
                                setInspectCard(null);
                                setTab('trades');
                                setTradeSubTab('new');
                              }}
                              className="flex-1 py-2 rounded-xl bg-lycoris-700 hover:bg-lycoris-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              Propor Troca
                            </button>
                          )}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Overlay de Abertura de Pacotinho (Zero Spoiler) */}
      <TcgPackOpenOverlay
        open={Boolean(activePack)}
        packId={activePack?.id || null}
        packLabel={
          activePack?.set_id
            ? setMap.get(activePack.set_id)?.name || 'Pacotinho Lycoris TCG'
            : 'Pacotinho Lycoris TCG'
        }
        cardsCount={activePack?.cards_count || data.config.cards_per_pack}
        shopKey={shopKey}
        currencyName={currencyName}
        remainingPacksCount={data.sealedPacks.filter((p) => p.id !== activePack?.id).length}
        onClose={() => {
          setActivePackId(null);
          void loadData(true);
        }}
        onOpened={() => {
          // Recarrega silenciosamente depois que o resumo for fechado
        }}
        onOpenNext={() => {
          if (nextPackId) setActivePackId(nextPackId);
          else setActivePackId(null);
        }}
        onQuickDisenchant={handleQuickDisenchantFromPack}
      />
    </div>
  );
}
