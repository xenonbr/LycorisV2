"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  FolderPlus,
  Gift,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SupporterPointsRecord } from '@/lib/types';
import {
  TCG_RARITIES,
  TCG_RARITY_META,
  TCG_WEEKDAY_LABELS,
  getNextTcgDropSummary,
  normalizeTcgConfig,
  type TcgCard,
  type TcgConfig,
  type TcgDropMode,
  type TcgRarity,
  type TcgSet,
  type TcgTradeRecord,
} from '@/lib/tcg';
import { api, compressImageFile } from './adminApi';

interface GrimoireTcgAdminTabProps {
  currencyName: string;
  supporters: SupporterPointsRecord[];
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

interface AdminStats {
  totalCards: number;
  activeCards: number;
  totalSealedPacks: number;
  totalOpenedPacks: number;
  pendingTrades: number;
}

interface BulkDraftItem {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  rarity: TcgRarity;
  elementTag: string;
}

function fileNameToCardTitle(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'Nova Carta';
  return base
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 80);
}

async function uploadCardWebp(file: File): Promise<string> {
  const compressed = await compressImageFile(file, 700, 0.84);
  const fd = new FormData();
  fd.append('file', compressed);
  fd.append('folder', 'points');
  const res = await api('/api/upload', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'Falha ao enviar imagem WebP.');
  }
  return String(data.url);
}

export default function GrimoireTcgAdminTab({
  currencyName,
  supporters,
  onNotify,
}: GrimoireTcgAdminTabProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tableReady, setTableReady] = useState(true);
  const [section, setSection] = useState<'rules' | 'catalog' | 'gift'>('rules');

  const [config, setConfig] = useState<TcgConfig>(() => normalizeTcgConfig('master', null));
  const [streakDaysText, setStreakDaysText] = useState('2, 5, 7, 10, 14');
  const [sets, setSets] = useState<TcgSet[]>([]);
  const [cards, setCards] = useState<TcgCard[]>([]);
  const [trades, setTrades] = useState<TcgTradeRecord[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    totalCards: 0,
    activeCards: 0,
    totalSealedPacks: 0,
    totalOpenedPacks: 0,
    pendingTrades: 0,
  });
  const [starterCount, setStarterCount] = useState(77);

  // Catálogo / filtros
  const [cardSearch, setCardSearch] = useState('');
  const [filterSetId, setFilterSetId] = useState('all');
  const [filterRarity, setFilterRarity] = useState<'all' | TcgRarity>('all');
  const [importingStarter, setImportingStarter] = useState(false);

  // Nova coleção
  const [newSetName, setNewSetName] = useState('');
  const [newSetDesc, setNewSetDesc] = useState('');
  const [savingSet, setSavingSet] = useState(false);

  // Adicionar / editar 1 carta
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardFormSetId, setCardFormSetId] = useState('');
  const [cardFormName, setCardFormName] = useState('');
  const [cardFormRarity, setCardFormRarity] = useState<TcgRarity>('common');
  const [cardFormTag, setCardFormTag] = useState('');
  const [cardFormNumber, setCardFormNumber] = useState('');
  const [cardFormFlavor, setCardFormFlavor] = useState('');
  const [cardFormCustomDisenchant, setCardFormCustomDisenchant] = useState('');
  const [cardFormImageUrl, setCardFormImageUrl] = useState('');
  const [cardFormDroppable, setCardFormDroppable] = useState(true);
  const [cardFormActive, setCardFormActive] = useState(true);
  const [uploadingSingle, setUploadingSingle] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  // Upload em lote (futuras atualizações)
  const [bulkSetId, setBulkSetId] = useState('');
  const [bulkDefaultRarity, setBulkDefaultRarity] = useState<TcgRarity>('common');
  const [bulkDefaultTag, setBulkDefaultTag] = useState('');
  const [bulkDrafts, setBulkDrafts] = useState<BulkDraftItem[]>([]);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState('');

  // Presentear
  const [giftSupporterId, setGiftSupporterId] = useState('');
  const [giftType, setGiftType] = useState<'pack' | 'card'>('pack');
  const [giftPackQty, setGiftPackQty] = useState(1);
  const [giftSetId, setGiftSetId] = useState('');
  const [giftMinRarity, setGiftMinRarity] = useState('');
  const [giftCardId, setGiftCardId] = useState('');
  const [giftBusy, setGiftBusy] = useState(false);

  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    onNotifyRef.current?.(type, text);
  }, []);

  const bulkDraftsRef = useRef<BulkDraftItem[]>([]);
  useEffect(() => {
    bulkDraftsRef.current = bulkDrafts;
  }, [bulkDrafts]);

  const loadAll = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api('/api/points/tcg');
        const json = await res.json();
        if (!res.ok) {
          notify('error', json?.error || 'Erro ao carregar Lycoris TCG.');
          return;
        }
        setTableReady(json.tableReady !== false);
        const cfg = normalizeTcgConfig('master', json.config || null);
        setConfig(cfg);
        setStreakDaysText((cfg.drop_streak_days || []).join(', '));
        const fetchedSets = (json.sets || []) as TcgSet[];
        setSets(fetchedSets);
        setCards((json.cards || []) as TcgCard[]);
        setTrades((json.trades || []) as TcgTradeRecord[]);
        if (json.stats) setStats(json.stats as AdminStats);
        if (json.starterCatalogCount) setStarterCount(Number(json.starterCatalogCount));
        if (fetchedSets.length > 0) {
          setCardFormSetId((prev) => prev || fetchedSets[0].id);
          setBulkSetId((prev) => prev || fetchedSets[0].id);
        }
      } catch {
        notify('error', 'Erro de conexão ao carregar Lycoris TCG.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    return () => {
      bulkDraftsRef.current.forEach((d) => URL.revokeObjectURL(d.previewUrl));
    };
  }, []);

  const oddsSum = useMemo(
    () => TCG_RARITIES.reduce((acc, r) => acc + Number(config.rarity_odds[r] || 0), 0),
    [config.rarity_odds]
  );

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    return cards.filter((c) => {
      if (filterSetId !== 'all' && c.set_id !== filterSetId) return false;
      if (filterRarity !== 'all' && c.rarity !== filterRarity) return false;
      if (q) {
        const hit =
          c.name.toLowerCase().includes(q) ||
          c.element_tag.toLowerCase().includes(q) ||
          String(c.card_number).padStart(3, '0').includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [cards, filterSetId, filterRarity, cardSearch]);

  const handleSaveConfig = async () => {
    if (Math.abs(oddsSum - 100) > 0.2) {
      notify('error', `As probabilidades precisam somar 100% (atual: ${oddsSum.toFixed(1)}%).`);
      return;
    }
    setSaving(true);
    try {
      const parsedDays = streakDaysText
        .split(/[\s,;]+/)
        .map((x) => Math.round(Number(x)))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);

      const res = await api('/api/points/tcg', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...config,
          drop_streak_days: parsedDays.length > 0 ? parsedDays : config.drop_streak_days,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('error', json?.error || 'Erro ao salvar configurações.');
        return;
      }
      const nextCfg = normalizeTcgConfig('master', json.config);
      setConfig(nextCfg);
      setStreakDaysText(nextCfg.drop_streak_days.join(', '));
      notify('success', 'Configurações do Lycoris TCG salvas!');
    } catch {
      notify('error', 'Erro de conexão ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportStarter = async () => {
    setImportingStarter(true);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import_starter_catalog' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        notify('error', json?.error || 'Falha ao importar lote oficial.');
        return;
      }
      notify(
        'success',
        `Lote oficial importado! ${json.created} carta(s) nova(s) adicionada(s), ${json.skipped} já existiam.`
      );
      await loadAll(true);
    } catch {
      notify('error', 'Erro de conexão ao importar lote.');
    } finally {
      setImportingStarter(false);
    }
  };

  const handleCreateSet = async () => {
    if (!newSetName.trim() || savingSet) return;
    setSavingSet(true);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_set',
          name: newSetName.trim(),
          description: newSetDesc.trim(),
          sort_order: sets.length,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        notify('error', json?.error || 'Erro ao criar coleção.');
        return;
      }
      setNewSetName('');
      setNewSetDesc('');
      notify('success', 'Coleção criada!');
      await loadAll(true);
    } finally {
      setSavingSet(false);
    }
  };

  const resetCardForm = () => {
    setEditingCardId(null);
    setCardFormName('');
    setCardFormRarity('common');
    setCardFormTag('');
    setCardFormNumber('');
    setCardFormFlavor('');
    setCardFormCustomDisenchant('');
    setCardFormImageUrl('');
    setCardFormDroppable(true);
    setCardFormActive(true);
  };

  const startEditCard = (card: TcgCard) => {
    setEditingCardId(card.id);
    setCardFormSetId(card.set_id);
    setCardFormName(card.name);
    setCardFormRarity(card.rarity);
    setCardFormTag(card.element_tag || '');
    setCardFormNumber(String(card.card_number));
    setCardFormFlavor(card.flavor_text || '');
    setCardFormCustomDisenchant(
      typeof card.custom_disenchant_value === 'number' ? String(card.custom_disenchant_value) : ''
    );
    setCardFormImageUrl(card.image_url);
    setCardFormDroppable(card.droppable);
    setCardFormActive(card.is_active);
    setSection('catalog');
  };

  const handleUploadSingle = async (file: File) => {
    setUploadingSingle(true);
    try {
      const url = await uploadCardWebp(file);
      setCardFormImageUrl(url);
      if (!cardFormName.trim()) {
        setCardFormName(fileNameToCardTitle(file.name));
      }
      notify('success', 'Imagem enviada e comprimida em WebP!');
    } catch (err: any) {
      notify('error', err?.message || 'Erro ao enviar imagem.');
    } finally {
      setUploadingSingle(false);
    }
  };

  const handleSaveCard = async () => {
    if (!cardFormSetId || !cardFormName.trim() || !cardFormImageUrl.trim()) {
      notify('error', 'Selecione a coleção, preencha o nome e envie a imagem da carta.');
      return;
    }
    setSavingCard(true);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_card',
          id: editingCardId || undefined,
          set_id: cardFormSetId,
          card_number: cardFormNumber ? Number(cardFormNumber) : undefined,
          name: cardFormName.trim(),
          rarity: cardFormRarity,
          image_url: cardFormImageUrl.trim(),
          flavor_text: cardFormFlavor.trim(),
          element_tag: cardFormTag.trim(),
          custom_disenchant_value:
            cardFormCustomDisenchant.trim() === '' ? null : Number(cardFormCustomDisenchant),
          droppable: cardFormDroppable,
          is_active: cardFormActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        notify('error', json?.error || 'Erro ao salvar carta.');
        return;
      }
      notify('success', editingCardId ? 'Carta atualizada!' : 'Carta adicionada ao álbum!');
      resetCardForm();
      await loadAll(true);
    } finally {
      setSavingCard(false);
    }
  };

  const handleSelectBulkFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: BulkDraftItem[] = [];
    Array.from(files)
      .slice(0, 40)
      .forEach((file, i) => {
        next.push({
          id: `${Date.now()}-${i}-${file.name}`,
          file,
          previewUrl: URL.createObjectURL(file),
          name: fileNameToCardTitle(file.name),
          rarity: bulkDefaultRarity,
          elementTag: bulkDefaultTag.trim(),
        });
      });
    setBulkDrafts((prev) => [...prev, ...next]);
  };

  const handleUploadBulk = async () => {
    if (!bulkSetId || bulkDrafts.length === 0 || bulkUploading) {
      notify('error', 'Selecione uma coleção e adicione imagens ao lote.');
      return;
    }
    setBulkUploading(true);
    try {
      const prepared: Array<{
        name: string;
        rarity: TcgRarity;
        element_tag: string;
        image_url: string;
      }> = [];

      for (let i = 0; i < bulkDrafts.length; i++) {
        const d = bulkDrafts[i];
        setBulkProgress(`Comprimindo e enviando ${i + 1}/${bulkDrafts.length}...`);
        const url = await uploadCardWebp(d.file);
        prepared.push({
          name: d.name.trim() || `Carta ${i + 1}`,
          rarity: d.rarity,
          element_tag: d.elementTag.trim() || bulkDefaultTag.trim(),
          image_url: url,
        });
      }

      setBulkProgress('Registrando cartas no banco...');
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_create_cards',
          set_id: bulkSetId,
          cards: prepared,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        notify('error', json?.error || 'Falha ao salvar lote.');
        return;
      }

      bulkDrafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));
      setBulkDrafts([]);
      setBulkProgress('');
      notify('success', `${json.created} carta(s) adicionada(s) em lote!`);
      await loadAll(true);
    } catch (err: any) {
      notify('error', err?.message || 'Erro durante o upload do lote.');
    } finally {
      setBulkUploading(false);
      setBulkProgress('');
    }
  };

  const handleDeleteCard = async (id: string, name: string) => {
    if (!window.confirm(`Remover "${name}" do álbum?`)) return;
    const res = await api('/api/points/tcg', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_card', id }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      notify('error', json?.error || 'Erro ao remover carta.');
      return;
    }
    notify('success', 'Carta removida.');
    await loadAll(true);
  };

  const handleGift = async () => {
    if (!giftSupporterId || giftBusy) return;
    setGiftBusy(true);
    try {
      const payload =
        giftType === 'pack'
          ? {
              action: 'gift_pack',
              supporter_id: giftSupporterId,
              qty: giftPackQty,
              set_id: giftSetId || null,
              guaranteed_min_rarity: giftMinRarity || null,
            }
          : {
              action: 'gift_card',
              supporter_id: giftSupporterId,
              card_id: giftCardId,
              qty: giftPackQty,
            };
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        notify('error', json?.error || 'Falha ao enviar presente.');
        return;
      }
      notify(
        'success',
        giftType === 'pack'
          ? `${giftPackQty} pacotinho(s) enviado(s) para ${json.nick}!`
          : `${giftPackQty}x ${json.cardName} enviada(s) para ${json.nick}!`
      );
      await loadAll(true);
    } finally {
      setGiftBusy(false);
    }
  };

  const handleCancelTrade = async (tradeId: string) => {
    const res = await api('/api/points/tcg', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel_trade', trade_id: tradeId }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      notify('error', json?.error || 'Erro ao cancelar troca.');
      return;
    }
    notify('success', 'Troca cancelada e carta destravada.');
    await loadAll(true);
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-gothic-gold" />
        Carregando módulo Lycoris TCG...
      </div>
    );
  }

  if (!tableReady) {
    return (
      <div className="rounded-2xl bg-amber-950/40 border border-amber-500/50 p-5 space-y-2 text-xs text-amber-100">
        <div className="flex items-center gap-2 font-black text-sm text-amber-300">
          <AlertTriangle className="w-4 h-4" />
          Migração SQL Pendente
        </div>
        <p className="text-zinc-200 leading-relaxed">
          Execute o arquivo <code className="px-1.5 py-0.5 rounded bg-black/60 text-gothic-gold">supabase/migration_lycoris_tcg.sql</code> no SQL Editor do Supabase para habilitar o Lycoris TCG e clique em atualizar.
        </p>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadAll(true)}
          className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-zinc-950 font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Verificar Novamente
        </button>
      </div>
    );
  }

  const linkedSupporters = supporters.filter((s) => s.wallet_link_status === 'linked');

  return (
    <div className="space-y-4">
      {/* Resumo / Header */}
      <div className="rounded-2xl bg-zinc-950/85 border border-gothic-gold/30 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h4 className="font-serif text-base font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-gothic-gold" />
            Administração — Lycoris TCG
          </h4>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {stats.activeCards}/{stats.totalCards} cartas ativas · {stats.totalSealedPacks} pacotes lacrados ·{' '}
            {stats.totalOpenedPacks} abertos · {stats.pendingTrades} trocas pendentes
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['rules', 'Regras & Drops'],
              ['catalog', `Cartas & Lotes (${stats.totalCards})`],
              ['gift', 'Presentear & Trocas'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                section === id
                  ? 'bg-gothic-gold text-zinc-950 border-gothic-gold'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ===================== SEÇÃO 1: REGRAS & DROPS ===================== */}
      {section === 'rules' && (
        <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.is_enabled}
                onChange={(e) => setConfig((p) => ({ ...p, is_enabled: e.target.checked }))}
                className="w-4 h-4 accent-amber-500"
              />
              <span className="text-sm font-bold text-white">Ativar Lycoris TCG nesta loja</span>
            </label>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveConfig}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Regras TCG'}
            </button>
          </div>

          {/* Pacotes & Compra */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-300">Cartas por pacote</label>
              <input
                type="number"
                min={1}
                max={10}
                value={config.cards_per_pack}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, cards_per_pack: Math.max(1, Number(e.target.value) || 3) }))
                }
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-300">
                Preço na Loja ({currencyName})
              </label>
              <input
                type="number"
                min={0}
                value={config.pack_shop_price}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, pack_shop_price: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-300">
                Limite compra/dia (0 = livre)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={config.pack_daily_buy_limit}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    pack_daily_buy_limit: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              />
            </div>
            <div className="flex flex-col justify-end gap-1.5 text-xs text-zinc-200 pb-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.pack_shop_enabled}
                  onChange={(e) => setConfig((p) => ({ ...p, pack_shop_enabled: e.target.checked }))}
                  className="w-3.5 h-3.5 accent-amber-500"
                />
                Permitir compra de pacotes
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.last_slot_rare_boost}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, last_slot_rare_boost: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 accent-amber-500"
                />
                Última carta com chance rara 2x
              </label>
            </div>
          </div>

          {/* Drop Independente no Check-in */}
          <div className="rounded-xl bg-black/55 border border-zinc-800 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.drop_enabled}
                  onChange={(e) => setConfig((p) => ({ ...p, drop_enabled: e.target.checked }))}
                  className="w-3.5 h-3.5 accent-amber-500"
                />
                Drop automático no Check-in (independente das relíquias)
              </label>
              <span className="text-[11px] font-semibold text-gothic-gold">
                {getNextTcgDropSummary(config)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={config.drop_mode}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, drop_mode: e.target.value as TcgDropMode }))
                }
                className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white"
              >
                <option value="every_n_days">A cada N dias de ofensiva</option>
                <option value="specific_streak_days">Dias exatos da ofensiva</option>
                <option value="weekdays">Dias da semana (BRT)</option>
              </select>

              {config.drop_mode === 'every_n_days' && (
                <div className="flex items-center gap-2 sm:col-span-2">
                  <span className="text-xs text-zinc-400">Dropar a cada</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={config.drop_every_days}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        drop_every_days: Math.max(1, Number(e.target.value) || 2),
                      }))
                    }
                    className="w-20 px-2.5 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white font-mono"
                  />
                  <span className="text-xs text-zinc-400">dias de ofensiva</span>
                </div>
              )}

              {config.drop_mode === 'specific_streak_days' && (
                <input
                  type="text"
                  value={streakDaysText}
                  onChange={(e) => setStreakDaysText(e.target.value)}
                  placeholder="Ex.: 2, 5, 7, 10, 14"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white font-mono"
                />
              )}

              {config.drop_mode === 'weekdays' && (
                <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                  {TCG_WEEKDAY_LABELS.map((wd) => {
                    const active = config.drop_weekdays.includes(wd.value);
                    return (
                      <button
                        key={wd.value}
                        type="button"
                        onClick={() =>
                          setConfig((p) => {
                            const has = p.drop_weekdays.includes(wd.value);
                            const next = has
                              ? p.drop_weekdays.filter((x) => x !== wd.value)
                              : [...p.drop_weekdays, wd.value].sort((a, b) => a - b);
                            return { ...p, drop_weekdays: next.length > 0 ? next : [wd.value] };
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                          active
                            ? 'bg-gothic-gold text-zinc-950 border-gothic-gold'
                            : 'bg-zinc-950 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {wd.short}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Raridades: Odds & Desencanto */}
          <div className="rounded-xl bg-black/55 border border-zinc-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">
                Probabilidades & Desencanto por Raridade
              </span>
              <span
                className={`text-[11px] font-mono font-bold ${
                  Math.abs(oddsSum - 100) <= 0.2 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                Soma: {oddsSum.toFixed(1)}%
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {TCG_RARITIES.map((r) => {
                const meta = TCG_RARITY_META[r];
                return (
                  <div
                    key={r}
                    className={`rounded-xl border p-2.5 space-y-2 bg-zinc-950/90 ${meta.borderCls}`}
                  >
                    <p className="text-xs font-black" style={{ color: meta.colorHex }}>
                      {meta.label}
                    </p>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400 block">Chance (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={100}
                        value={config.rarity_odds[r]}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            rarity_odds: {
                              ...p.rarity_odds,
                              [r]: Math.max(0, Number(e.target.value) || 0),
                            },
                          }))
                        }
                        className="w-full px-2 py-1 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400 block">
                        Desencanto ({currencyName})
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={config.disenchant_values[r]}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            disenchant_values: {
                              ...p.disenchant_values,
                              [r]: Math.max(0, Number(e.target.value) || 0),
                            },
                          }))
                        }
                        className="w-full px-2 py-1 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Trocas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-zinc-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.trades_enabled}
                onChange={(e) => setConfig((p) => ({ ...p, trades_enabled: e.target.checked }))}
                className="w-3.5 h-3.5 accent-amber-500"
              />
              Ativar trocas P2P
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.only_duplicates_tradeable}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, only_duplicates_tradeable: e.target.checked }))
                }
                className="w-3.5 h-3.5 accent-amber-500"
              />
              Trocar apenas repetidas
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.allow_disenchant_last_copy}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, allow_disenchant_last_copy: e.target.checked }))
                }
                className="w-3.5 h-3.5 accent-amber-500"
              />
              Desencantar última cópia
            </label>
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Limite/dia:</span>
              <input
                type="number"
                min={1}
                max={100}
                value={config.daily_trade_limit}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    daily_trade_limit: Math.max(1, Number(e.target.value) || 5),
                  }))
                }
                className="w-16 px-2 py-1 rounded-lg bg-black border border-zinc-700 font-mono text-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* ===================== SEÇÃO 2: CARTAS & LOTES ===================== */}
      {section === 'catalog' && (
        <div className="space-y-4">
          {/* Importar Lote Oficial + Nova Coleção */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div className="rounded-2xl bg-gradient-to-br from-lycoris-950/60 to-zinc-950 border border-gothic-gold/40 p-4 space-y-2.5">
              <h5 className="font-serif text-sm font-bold text-gothic-gold flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                Lote Oficial Inaugural ({starterCount} cartas WebP)
              </h5>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                Importa automaticamente a coleção <strong>Edição Original — Jardim Carmesim</strong> com as 77 cartas já otimizadas em WebP (0 bytes no Storage da Supabase). Operação idempotente: não duplica cartas já existentes.
              </p>
              <button
                type="button"
                disabled={importingStarter}
                onClick={handleImportStarter}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {importingStarter ? 'Importando...' : `Importar Lote Oficial (${starterCount} cartas)`}
              </button>
            </div>

            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-2.5">
              <h5 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-lycoris-400" />
                Nova Coleção (Expansões Futuras)
              </h5>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="Ex.: Lote Verão 2027"
                  className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
                <input
                  type="text"
                  value={newSetDesc}
                  onChange={(e) => setNewSetDesc(e.target.value)}
                  placeholder="Descrição curta..."
                  className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={!newSetName.trim() || savingSet}
                  onClick={handleCreateSet}
                  className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-45 text-white text-xs font-bold shrink-0"
                >
                  Criar
                </button>
              </div>
              {sets.length > 0 && (
                <p className="text-[10px] text-zinc-500">
                  Coleções ativas: {sets.map((s) => s.name).join(' · ')}
                </p>
              )}
            </div>
          </div>

          {/* Upload Individual */}
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-400" />
                {editingCardId ? 'Editar Carta' : 'Adicionar 1 Carta'}
              </h5>
              {editingCardId && (
                <button
                  type="button"
                  onClick={resetCardForm}
                  className="text-[11px] font-bold text-zinc-400 hover:text-white inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={cardFormSetId}
                  onChange={(e) => setCardFormSetId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                >
                  <option value="">Coleção...</option>
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={cardFormName}
                  onChange={(e) => setCardFormName(e.target.value)}
                  placeholder="Nome da carta"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
                <select
                  value={cardFormRarity}
                  onChange={(e) => setCardFormRarity(e.target.value as TcgRarity)}
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                >
                  {TCG_RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {TCG_RARITY_META[r].label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={cardFormTag}
                  onChange={(e) => setCardFormTag(e.target.value)}
                  placeholder="Tema (ex.: Halloween, Pratus)"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={cardFormNumber}
                  onChange={(e) => setCardFormNumber(e.target.value)}
                  placeholder="# Número (auto)"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white font-mono"
                />
                <input
                  type="number"
                  min={0}
                  value={cardFormCustomDisenchant}
                  onChange={(e) => setCardFormCustomDisenchant(e.target.value)}
                  placeholder="Desencanto custom (opcional)"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white font-mono"
                />
                <input
                  type="text"
                  value={cardFormFlavor}
                  onChange={(e) => setCardFormFlavor(e.target.value)}
                  placeholder="Frase / lore da carta (opcional)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
                <label className="cursor-pointer px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-gothic-gold/55 text-gothic-gold text-xs font-bold inline-flex items-center justify-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingSingle ? 'Enviando...' : 'Subir Arte WebP'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingSingle}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadSingle(f);
                      e.target.value = '';
                    }}
                  />
                </label>

                <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cardFormDroppable}
                        onChange={(e) => setCardFormDroppable(e.target.checked)}
                        className="w-3.5 h-3.5 accent-amber-500"
                      />
                      Pode dropar em pacotes
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cardFormActive}
                        onChange={(e) => setCardFormActive(e.target.checked)}
                        className="w-3.5 h-3.5 accent-amber-500"
                      />
                      Ativa no álbum
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={savingCard || uploadingSingle}
                    onClick={handleSaveCard}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-black"
                  >
                    {savingCard
                      ? 'Salvando...'
                      : editingCardId
                      ? 'Salvar Alterações'
                      : 'Adicionar Carta'}
                  </button>
                </div>
              </div>

              {/* Preview 5:7 */}
              <div className="lg:col-span-3 flex justify-center">
                <div
                  className={`w-28 aspect-[5/7] rounded-xl overflow-hidden border-2 bg-black flex items-center justify-center ${
                    TCG_RARITY_META[cardFormRarity].isChameleon
                      ? 'lycoris-legendary-card'
                      : TCG_RARITY_META[cardFormRarity].borderCls
                  }`}
                >
                  {cardFormImageUrl ? (
                    <img
                      src={cardFormImageUrl}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] text-zinc-600 text-center px-2">
                      Preview 5:7
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Upload em Lote (Futuras Expansões) */}
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-sky-400" />
                  Adicionar Novo Lote (Upload Múltiplo)
                </h5>
                <p className="text-[11px] text-zinc-400">
                  Selecione várias imagens de uma vez para futuras atualizações — tudo é comprimido em WebP automaticamente antes do envio.
                </p>
              </div>
              <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-sky-950 hover:bg-sky-900 border border-sky-400/60 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                Selecionar Imagens
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectBulkFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={bulkSetId}
                onChange={(e) => setBulkSetId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              >
                <option value="">Coleção destino...</option>
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={bulkDefaultRarity}
                onChange={(e) => setBulkDefaultRarity(e.target.value as TcgRarity)}
                className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              >
                {TCG_RARITIES.map((r) => (
                  <option key={r} value={r}>
                    Raridade padrão: {TCG_RARITY_META[r].label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={bulkDefaultTag}
                onChange={(e) => setBulkDefaultTag(e.target.value)}
                placeholder="Tema padrão do lote"
                className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              />
            </div>

            {bulkDrafts.length > 0 && (
              <div className="space-y-2.5">
                <div className="max-h-64 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2 pr-1">
                  {bulkDrafts.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl bg-black/70 border border-zinc-800 p-2 flex items-center gap-2.5"
                    >
                      <img
                        src={d.previewUrl}
                        alt={d.name}
                        className="w-10 h-14 rounded-lg object-cover shrink-0 border border-zinc-700"
                      />
                      <div className="flex-1 grid grid-cols-1 gap-1 min-w-0">
                        <input
                          type="text"
                          value={d.name}
                          onChange={(e) =>
                            setBulkDrafts((prev) =>
                              prev.map((x) => (x.id === d.id ? { ...x, name: e.target.value } : x))
                            )
                          }
                          className="px-2 py-1 rounded bg-zinc-950 border border-zinc-700 text-[11px] text-white"
                        />
                        <div className="flex gap-1">
                          <select
                            value={d.rarity}
                            onChange={(e) =>
                              setBulkDrafts((prev) =>
                                prev.map((x) =>
                                  x.id === d.id ? { ...x, rarity: e.target.value as TcgRarity } : x
                                )
                              )
                            }
                            className="flex-1 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] text-white"
                          >
                            {TCG_RARITIES.map((r) => (
                              <option key={r} value={r}>
                                {TCG_RARITY_META[r].label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={d.elementTag}
                            onChange={(e) =>
                              setBulkDrafts((prev) =>
                                prev.map((x) =>
                                  x.id === d.id ? { ...x, elementTag: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Tema"
                            className="w-24 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] text-white"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(d.previewUrl);
                          setBulkDrafts((prev) => prev.filter((x) => x.id !== d.id));
                        }}
                        className="p-1 rounded hover:bg-rose-900/60 text-zinc-400 hover:text-rose-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">{bulkProgress}</span>
                  <button
                    type="button"
                    disabled={bulkUploading || !bulkSetId}
                    onClick={handleUploadBulk}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-black"
                  >
                    {bulkUploading
                      ? 'Enviando lote...'
                      : `Enviar Lote (${bulkDrafts.length} cartas)`}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Lista / Busca das Cartas Cadastradas */}
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cardSearch}
                  onChange={(e) => setCardSearch(e.target.value)}
                  placeholder="Filtrar por nome, # ou tema..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
              </div>
              <select
                value={filterSetId}
                onChange={(e) => setFilterSetId(e.target.value)}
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
                value={filterRarity}
                onChange={(e) => setFilterRarity(e.target.value as 'all' | TcgRarity)}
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

            {filteredCards.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">
                Nenhuma carta cadastrada neste filtro.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 max-h-[500px] overflow-y-auto pr-1">
                {filteredCards.map((c) => {
                  const meta = TCG_RARITY_META[c.rarity];
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl bg-black/75 border p-1.5 space-y-1 ${
                        c.is_active ? 'border-zinc-800' : 'border-rose-900 opacity-55'
                      }`}
                    >
                      <div className={`relative aspect-[5/7] rounded-lg overflow-hidden border ${meta.borderCls}`}>
                        <img
                          src={c.image_url}
                          alt={c.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-full border text-[8px] font-black uppercase ${meta.badgeCls}`}>
                          {meta.shortLabel}
                        </span>
                      </div>
                      <p className="text-[10px] font-bold text-white truncate">{c.name}</p>
                      <p className="text-[9px] text-zinc-500 font-mono truncate">
                        #{String(c.card_number).padStart(3, '0')} · {c.element_tag}
                      </p>
                      <div className="flex items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => startEditCard(c)}
                          className="flex-1 py-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px] font-bold inline-flex items-center justify-center gap-1"
                        >
                          <Pencil className="w-2.5 h-2.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCard(c.id, c.name)}
                          className="p-1 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-300"
                          title="Excluir carta"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== SEÇÃO 3: PRESENTEAR & TROCAS ===================== */}
      {section === 'gift' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <h5 className="font-serif text-sm font-bold text-gothic-gold flex items-center gap-2">
              <Gift className="w-4 h-4" />
              Presentear Jogador
            </h5>
            <div className="space-y-2.5">
              <select
                value={giftSupporterId}
                onChange={(e) => setGiftSupporterId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              >
                <option value="">Selecione o apoiador vinculado...</option>
                {linkedSupporters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.display_nick}
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setGiftType('pack')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold border ${
                    giftType === 'pack'
                      ? 'bg-lycoris-700 border-lycoris-400 text-white'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  Pacotinho Fechado
                </button>
                <button
                  type="button"
                  onClick={() => setGiftType('card')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold border ${
                    giftType === 'card'
                      ? 'bg-lycoris-700 border-lycoris-400 text-white'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  Carta Específica
                </button>
              </div>

              {giftType === 'pack' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={giftSetId}
                    onChange={(e) => setGiftSetId(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                  >
                    <option value="">Todas as coleções</option>
                    {sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={giftMinRarity}
                    onChange={(e) => setGiftMinRarity(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                  >
                    <option value="">Sem garantia mínima</option>
                    {TCG_RARITIES.map((r) => (
                      <option key={r} value={r}>
                        Última carta: mín. {TCG_RARITY_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <select
                  value={giftCardId}
                  onChange={(e) => setGiftCardId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                >
                  <option value="">Escolha a carta...</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{String(c.card_number).padStart(3, '0')} {c.name} ({TCG_RARITY_META[c.rarity].shortLabel})
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Qtd:</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={giftPackQty}
                  onChange={(e) => setGiftPackQty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                  className="w-20 px-2.5 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  disabled={giftBusy || !giftSupporterId || (giftType === 'card' && !giftCardId)}
                  onClick={handleGift}
                  className="ml-auto px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-black"
                >
                  {giftBusy ? 'Enviando...' : 'Enviar Presente'}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <h5 className="font-serif text-sm font-bold text-white flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-sky-400" />
              Trocas Recentes ({trades.length})
            </h5>
            {trades.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">
                Nenhuma troca registrada ainda.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {trades.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl bg-black/70 border border-zinc-800 p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">
                        {t.proposer_nick} <ArrowLeftRight className="w-3 h-3 inline mx-1 text-zinc-500" />{' '}
                        {t.target_nick}
                      </p>
                      <p className="text-[10px] text-zinc-400 uppercase font-mono">{t.status}</p>
                    </div>
                    {t.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleCancelTrade(t.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-[10px] font-bold"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
