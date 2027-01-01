"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckSquare,
  FolderPlus,
  Gift,
  Layers,
  Link2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SupporterPointsRecord } from '@/lib/types';
import {
  TCG_ASSETS,
  TCG_RARITIES,
  TCG_RARITY_META,
  TCG_WEEKDAY_LABELS,
  getNextTcgDropSummary,
  getTcgLimitedBadgeMeta,
  getTcgSetOriginMeta,
  normalizeTcgConfig,
  resolveTcgPackImages,
  getTcgSetPackPrice,
  type TcgCard,
  type TcgConfig,
  type TcgDropMode,
  type TcgRarity,
  type TcgSet,
  type TcgTradeRecord,
} from '@/lib/tcg';
import { api, compressImageFile } from './adminApi';
import GrimoireTcgCollectionsTab, {
  type AdminTcgCollectorRecord,
} from './GrimoireTcgCollectionsTab';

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
  collectorsCount?: number;
  unprotectedCount?: number;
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

async function uploadCardWebp(file: File): Promise<{ url: string; previewUrl: string | null }> {
  const compressed = await compressImageFile(file, 700, 0.84);
  const fd = new FormData();
  fd.append('file', compressed);
  fd.append('folder', 'tcg_cards');
  const res = await api('/api/upload', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'Falha ao enviar imagem WebP.');
  }
  return {
    url: String(data.url),
    previewUrl: typeof data.previewUrl === 'string' ? data.previewUrl : null,
  };
}

async function uploadPackArtWebp(file: File): Promise<string> {
  const compressed = await compressImageFile(file, 720, 0.86);
  const fd = new FormData();
  fd.append('file', compressed);
  fd.append('folder', 'points');
  const res = await api('/api/upload', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || 'Falha ao enviar arte do pacotinho.');
  }
  return String(data.url);
}

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function filterAndRankSupporters(
  supporters: SupporterPointsRecord[],
  rawQuery: string,
  onlyLinked = false
): SupporterPointsRecord[] {
  const q = normalizeSearchText(rawQuery).replace(/^@/, '');
  const pool = onlyLinked
    ? supporters.filter((s) => s.wallet_link_status === 'linked')
    : supporters;
  if (!q) return pool;

  const ranked: Array<{ s: SupporterPointsRecord; score: number }> = [];
  for (const s of pool) {
    const nickNorm = normalizeSearchText(s.display_nick || '');
    const userNorm = normalizeSearchText(s.wallet_link_username || '').replace(/^@/, '');
    if (nickNorm.startsWith(q)) {
      ranked.push({ s, score: 0 });
    } else if (userNorm && userNorm.startsWith(q)) {
      ranked.push({ s, score: 1 });
    } else if (nickNorm.includes(q)) {
      ranked.push({ s, score: 2 });
    } else if (userNorm && userNorm.includes(q)) {
      ranked.push({ s, score: 3 });
    }
  }
  ranked.sort((a, b) => a.score - b.score || Number(b.s.balance || 0) - Number(a.s.balance || 0));
  return ranked.map((r) => r.s);
}

interface FreeNumberInputProps {
  value: number;
  min?: number;
  max?: number;
  fallback?: number;
  allowDecimal?: boolean;
  onChangeValue: (next: number) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}

function FreeNumberInput({
  value,
  min = 0,
  max,
  fallback,
  allowDecimal = false,
  onChangeValue,
  className,
  placeholder,
  ariaLabel,
}: FreeNumberInputProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const cleaned = allowDecimal
      ? raw.replace(',', '.').replace(/[^0-9.]/g, '')
      : raw.replace(/\D+/g, '');
    if (cleaned === '' || cleaned === '.') {
      const fb = fallback !== undefined ? fallback : min;
      setDraft(String(fb));
      onChangeValue(fb);
      return;
    }
    let parsed = allowDecimal
      ? Math.round(Number(cleaned) * 100) / 100
      : Math.trunc(Number(cleaned));
    if (!Number.isFinite(parsed)) parsed = fallback !== undefined ? fallback : min;
    if (parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;
    setDraft(String(parsed));
    onChangeValue(parsed);
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const nextRaw = allowDecimal
          ? e.target.value.replace(',', '.').replace(/[^0-9.]/g, '')
          : e.target.value.replace(/\D+/g, '');
        setDraft(nextRaw);
        if (nextRaw !== '' && nextRaw !== '.') {
          const parsed = allowDecimal ? Number(nextRaw) : Math.trunc(Number(nextRaw));
          if (Number.isFinite(parsed)) {
            onChangeValue(parsed);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      className={className}
    />
  );
}

function GrimoireTcgAdminTab({
  currencyName,
  supporters,
  onNotify,
}: GrimoireTcgAdminTabProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tableReady, setTableReady] = useState(true);
  const [section, setSection] = useState<'rules' | 'catalog' | 'collections' | 'gift'>('rules');

  const [config, setConfig] = useState<TcgConfig>(() => normalizeTcgConfig('master', null));
  const [streakDaysText, setStreakDaysText] = useState('2, 5, 7, 10, 14');
  const [sets, setSets] = useState<TcgSet[]>([]);
  const [cards, setCards] = useState<TcgCard[]>([]);

  // % efetiva real de cada edicao no drop diario (pesos relativos entre colecoes elegiveis)
  const dropShares = useMemo(() => {
    const eligible = sets.filter(
      (s) =>
        s.is_active !== false &&
        s.allow_checkin_drop !== false &&
        cards.some(
          (c) =>
            c.set_id === s.id &&
            c.is_active !== false &&
            c.droppable !== false &&
            (c.max_supply == null || Number(c.supply_count || 0) < Number(c.max_supply))
        )
    );
    const total = eligible.reduce((acc, s) => acc + Math.max(1, Number(s.checkin_drop_weight ?? 100)), 0);
    const map = new Map<string, number>();
    if (total <= 0) return map;
    for (const s of eligible) {
      map.set(s.id, (Math.max(1, Number(s.checkin_drop_weight ?? 100)) / total) * 100);
    }
    return map;
  }, [sets, cards]);
  const [trades, setTrades] = useState<TcgTradeRecord[]>([]);
  const [collections, setCollections] = useState<AdminTcgCollectorRecord[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    totalCards: 0,
    activeCards: 0,
    totalSealedPacks: 0,
    totalOpenedPacks: 0,
    pendingTrades: 0,
  });

  // Catálogo / filtros
  const [cardSearch, setCardSearch] = useState('');
  const [filterSetId, setFilterSetId] = useState('all');
  const [filterRarity, setFilterRarity] = useState<'all' | TcgRarity>('all');

  // Nova coleção & gestão de origem
  const [newSetName, setNewSetName] = useState('');
  const [newSetDesc, setNewSetDesc] = useState('');
  const [newSetAllowShop, setNewSetAllowShop] = useState(true);
  const [newSetAllowCheckin, setNewSetAllowCheckin] = useState(true);
  const [newSetPackPrice, setNewSetPackPrice] = useState('');
  const [newSetDropWeight, setNewSetDropWeight] = useState(100);
  const [savingSet, setSavingSet] = useState(false);
  const [patchingSetId, setPatchingSetId] = useState<string | null>(null);
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [editSetName, setEditSetName] = useState('');
  const [editSetDesc, setEditSetDesc] = useState('');
  const [editSetPackPrice, setEditSetPackPrice] = useState('');
  const [editSetDropWeight, setEditSetDropWeight] = useState(100);
  const [editSetPackClosedUrl, setEditSetPackClosedUrl] = useState<string | null>(null);
  const [editSetPackOpenUrl, setEditSetPackOpenUrl] = useState<string | null>(null);
  const [uploadingPackArt, setUploadingPackArt] = useState<string | null>(null);

  // Adicionar / editar 1 carta
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editingCardOriginalSetId, setEditingCardOriginalSetId] = useState<string | null>(null);
  const [cardFormSetId, setCardFormSetId] = useState('');
  const [cardFormName, setCardFormName] = useState('');
  const [cardFormRarity, setCardFormRarity] = useState<TcgRarity>('common');
  const [cardFormTag, setCardFormTag] = useState('');
  const [cardFormNumber, setCardFormNumber] = useState('');
  const [cardFormFlavor, setCardFormFlavor] = useState('');
  const [cardFormCustomDisenchant, setCardFormCustomDisenchant] = useState('');
  const [cardFormMaxSupply, setCardFormMaxSupply] = useState('');
  const [cardFormImageUrl, setCardFormImageUrl] = useState('');
  const [cardFormPreviewUrl, setCardFormPreviewUrl] = useState('');
  const [migratingVault, setMigratingVault] = useState(false);
  const [migrateVaultStatus, setMigrateVaultStatus] = useState('');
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
  const [giftBulkSupporterIds, setGiftBulkSupporterIds] = useState<string[]>([]);
  const [giftNote, setGiftNote] = useState('');
  const [giftSearch, setGiftSearch] = useState('');
  const [giftOnlyLinked, setGiftOnlyLinked] = useState(true);
  const [giftHighlightIdx, setGiftHighlightIdx] = useState(0);
  const [giftType, setGiftType] = useState<'pack' | 'card'>('pack');
  const [giftPackQty, setGiftPackQty] = useState(1);
  const [giftSetId, setGiftSetId] = useState('');
  const [giftMinRarity, setGiftMinRarity] = useState('');
  const [giftCardId, setGiftCardId] = useState('');
  const [giftCardSearch, setGiftCardSearch] = useState('');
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

  const hasLoadedRef = useRef(false);

  const loadAll = useCallback(
    async (silent = false) => {
      const shouldBlock = !silent && !hasLoadedRef.current;
      if (shouldBlock) setLoading(true);
      else setRefreshing(true);
      try {
        const res = await api('/api/points/tcg');
        const json = await res.json();
        if (!res.ok) {
          notify('error', json?.error || 'Erro ao carregar Lycoris TCG.');
          return;
        }
        setTableReady(json.tableReady !== false);
        const cfg = normalizeTcgConfig('master', json.config || null);
        if (!hasLoadedRef.current) {
          setConfig(cfg);
          setStreakDaysText((cfg.drop_streak_days || []).join(', '));
        }
        const fetchedSets = (json.sets || []) as TcgSet[];
        setSets(fetchedSets);
        setCards((json.cards || []) as TcgCard[]);
        setTrades((json.trades || []) as TcgTradeRecord[]);
        setCollections(
          Array.isArray(json.collections) ? (json.collections as AdminTcgCollectorRecord[]) : []
        );
        if (json.stats) setStats(json.stats as AdminStats);
        if (fetchedSets.length > 0) {
          setCardFormSetId((prev) => prev || fetchedSets[0].id);
          setBulkSetId((prev) => prev || fetchedSets[0].id);
        }
        hasLoadedRef.current = true;
      } catch {
        notify('error', 'Erro de conexão ao carregar Lycoris TCG.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify]
  );

  const handleRefreshCollections = useCallback(async () => {
    await loadAll(true);
  }, [loadAll]);

  const handleJumpToGift = useCallback((supporterId: string, isLinked: boolean) => {
    setGiftSupporterId(supporterId);
    if (!isLinked) setGiftOnlyLinked(false);
    setSection('gift');
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    setGiftHighlightIdx(0);
  }, [giftSearch, giftOnlyLinked]);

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
          allow_shop_buy: newSetAllowShop,
          allow_checkin_drop: newSetAllowCheckin,
          pack_price: newSetPackPrice.trim() === '' ? null : Number(newSetPackPrice),
          checkin_drop_weight: newSetDropWeight,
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
      setNewSetAllowShop(true);
      setNewSetAllowCheckin(true);
      setNewSetPackPrice('');
      setNewSetDropWeight(100);
      notify('success', 'Coleção criada!');
      await loadAll(true);
    } finally {
      setSavingSet(false);
    }
  };

  const handlePatchSet = async (
    setId: string,
    patch: {
      is_active?: boolean;
      allow_shop_buy?: boolean;
      allow_checkin_drop?: boolean;
      pack_price?: number | null;
      checkin_drop_weight?: number;
      name?: string;
      description?: string;
      pack_closed_url?: string | null;
      pack_open_url?: string | null;
    },
    successMsg?: string
  ) => {
    if (patchingSetId) return;
    setPatchingSetId(setId);
    try {
      const res = await api('/api/points/tcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'patch_set',
          id: setId,
          ...patch,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok || !json?.set) {
        notify('error', json?.error || 'Erro ao atualizar coleção.');
        return false;
      }
      setSets((prev) =>
        prev.map((s) => (s.id === setId ? { ...s, ...json.set } : s))
      );
      if (successMsg) notify('success', successMsg);
      await loadAll(true);
      return true;
    } catch {
      notify('error', 'Erro de conexão ao atualizar coleção.');
      return false;
    } finally {
      setPatchingSetId(null);
    }
  };

  const handleUploadPackArt = async (
    target: 'global-closed' | 'global-open' | 'set-closed' | 'set-open',
    file: File
  ) => {
    setUploadingPackArt(target);
    try {
      const url = await uploadPackArtWebp(file);
      if (target === 'global-closed') {
        setConfig((p) => ({ ...p, default_pack_closed_url: url }));
        notify('success', 'Arte do pacotinho padrão (fechado) enviada! Clique em Salvar.');
      } else if (target === 'global-open') {
        setConfig((p) => ({ ...p, default_pack_open_url: url }));
        notify('success', 'Arte do pacotinho padrão (aberto) enviada! Clique em Salvar.');
      } else if (target === 'set-closed') {
        setEditSetPackClosedUrl(url);
        notify('success', 'PNG do pacotinho fechado da coleção enviado! Clique em Salvar.');
      } else {
        setEditSetPackOpenUrl(url);
        notify('success', 'PNG do pacotinho aberto da coleção enviado! Clique em Salvar.');
      }
    } catch (err: any) {
      notify('error', err?.message || 'Erro ao enviar PNG do pacotinho.');
    } finally {
      setUploadingPackArt(null);
    }
  };

  const startEditSet = (set: TcgSet) => {
    setEditingSetId(set.id);
    setEditSetName(set.name);
    setEditSetDesc(set.description || '');
    setEditSetPackPrice(set.pack_price != null ? String(set.pack_price) : '');
    setEditSetDropWeight(Math.max(1, Number(set.checkin_drop_weight ?? 100)));
    setEditSetPackClosedUrl(set.pack_closed_url || null);
    setEditSetPackOpenUrl(set.pack_open_url || null);
  };

  const saveEditSet = async (setId: string) => {
    const cleanName = editSetName.trim();
    if (!cleanName) {
      notify('error', 'Nome da coleção não pode ficar vazio.');
      return;
    }
    const ok = await handlePatchSet(
      setId,
      {
        name: cleanName,
        description: editSetDesc.trim(),
        pack_price: editSetPackPrice.trim() === '' ? null : Number(editSetPackPrice),
        checkin_drop_weight: editSetDropWeight,
        pack_closed_url: editSetPackClosedUrl || null,
        pack_open_url: editSetPackOpenUrl || null,
      },
      'Coleção atualizada!'
    );
    if (ok) {
      setEditingSetId(null);
    }
  };

  const resetCardForm = () => {
    setEditingCardId(null);
    setEditingCardOriginalSetId(null);
    setCardFormName('');
    setCardFormRarity('common');
    setCardFormTag('');
    setCardFormNumber('');
    setCardFormFlavor('');
    setCardFormCustomDisenchant('');
    setCardFormMaxSupply('');
    setCardFormImageUrl('');
    setCardFormPreviewUrl('');
    setCardFormDroppable(true);
    setCardFormActive(true);
  };

  const startEditCard = (card: TcgCard) => {
    setEditingCardId(card.id);
    setEditingCardOriginalSetId(card.set_id);
    setCardFormSetId(card.set_id);
    setCardFormName(card.name);
    setCardFormRarity(card.rarity);
    setCardFormTag(card.element_tag || '');
    setCardFormNumber(String(card.card_number));
    setCardFormFlavor(card.flavor_text || '');
    setCardFormCustomDisenchant(
      typeof card.custom_disenchant_value === 'number' ? String(card.custom_disenchant_value) : ''
    );
    setCardFormMaxSupply(
      typeof card.max_supply === 'number' && card.max_supply > 0 ? String(card.max_supply) : ''
    );
    setCardFormImageUrl(card.raw_image_url || card.image_url || '');
    setCardFormPreviewUrl(card.image_url || '');
    setCardFormDroppable(card.droppable);
    setCardFormActive(card.is_active);
    setSection('catalog');
  };

  const handleUploadSingle = async (file: File) => {
    setUploadingSingle(true);
    try {
      const { url, previewUrl } = await uploadCardWebp(file);
      setCardFormImageUrl(url);
      setCardFormPreviewUrl(previewUrl || url);
      if (!cardFormName.trim()) {
        setCardFormName(fileNameToCardTitle(file.name));
      }
      notify('success', 'Imagem enviada ao cofre privado em WebP!');
    } catch (err: any) {
      notify('error', err?.message || 'Erro ao enviar imagem.');
    } finally {
      setUploadingSingle(false);
    }
  };

  const handleMigratePrivateVault = async () => {
    if (migratingVault) return;
    setMigratingVault(true);
    setMigrateVaultStatus('Iniciando blindagem no cofre privado...');
    let totalMigrated = 0;
    let totalFailed = 0;
    let lastErrors: string[] = [];
    try {
      for (let round = 0; round < 20; round++) {
        const res = await api('/api/points/tcg', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'migrate_private_storage', limit: 20 }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.ok) {
          throw new Error(json?.error || 'Falha durante a migração para o cofre privado.');
        }
        const migrated = Number(json.migrated || 0);
        const failed = Number(json.failed || 0);
        const remaining = Number(json.remaining || 0);
        totalMigrated += migrated;
        totalFailed += failed;
        if (Array.isArray(json.errors) && json.errors.length > 0) {
          lastErrors = json.errors as string[];
        }
        setMigrateVaultStatus(
          `Blindadas: ${totalMigrated} · Restantes: ${remaining}${totalFailed > 0 ? ` · Falhas: ${totalFailed}` : ''}`
        );
        if (remaining <= 0 || (migrated === 0 && failed >= 0)) {
          break;
        }
      }
      await loadAll(true);
      if (totalFailed > 0) {
        notify(
          'error',
          `${totalMigrated} carta(s) blindada(s), ${totalFailed} falha(s). ${lastErrors[0] || ''}`
        );
      } else {
        notify('success', `${totalMigrated} carta(s) blindada(s) no cofre privado!`);
      }
    } catch (err: any) {
      notify('error', err?.message || 'Erro ao blindar cartas no cofre privado.');
    } finally {
      setMigratingVault(false);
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
          max_supply:
            cardFormMaxSupply.trim() === '' || Number(cardFormMaxSupply) <= 0
              ? null
              : Math.round(Number(cardFormMaxSupply)),
          droppable: cardFormDroppable,
          is_active: cardFormActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        notify('error', json?.error || 'Erro ao salvar carta.');
        return;
      }
      if (typeof json?.renumberedTo === 'number') {
        const fromFmt = String(json.renumberedFrom ?? cardFormNumber).padStart(3, '0');
        const toFmt = String(json.renumberedTo).padStart(3, '0');
        notify(
          'success',
          `Carta movida de coleção e renumerada de #${fromFmt} para #${toFmt}!`
        );
      } else {
        notify('success', editingCardId ? 'Carta atualizada!' : 'Carta adicionada ao álbum!');
      }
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
        const { url } = await uploadCardWebp(d.file);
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
    if (giftBusy) return;
    const isBulkPack = giftType === 'pack' && giftBulkSupporterIds.length > 0;
    if (!isBulkPack && !giftSupporterId) return;
    const safeQty = Math.max(1, Math.min(20, Math.round(Number(giftPackQty) || 1)));
    setGiftPackQty(safeQty);
    setGiftBusy(true);
    try {
      const cleanNote = giftNote.trim().slice(0, 200);
      const payload = isBulkPack
        ? {
            action: 'gift_pack_bulk',
            supporter_ids: giftBulkSupporterIds,
            qty: safeQty,
            set_id: giftSetId || null,
            guaranteed_min_rarity: giftMinRarity || null,
            note: cleanNote,
          }
        : giftType === 'pack'
        ? {
            action: 'gift_pack',
            supporter_id: giftSupporterId,
            qty: safeQty,
            set_id: giftSetId || null,
            guaranteed_min_rarity: giftMinRarity || null,
            note: cleanNote,
          }
        : {
            action: 'gift_card',
            supporter_id: giftSupporterId,
            card_id: giftCardId,
            qty: safeQty,
            note: cleanNote,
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
      if (isBulkPack) {
        notify(
          'success',
          `${json.packsTotal} pacotinho(s) enviado(s) (${json.qtyEach}x para ${json.recipientsCount} jogador(es)) com notificação!`
        );
        setGiftBulkSupporterIds([]);
      } else {
        notify(
          'success',
          giftType === 'pack'
            ? `${safeQty} pacotinho(s) enviado(s) para ${json.nick} com notificação!`
            : `${safeQty}x ${json.cardName} enviada(s) para ${json.nick} com notificação!`
        );
      }
      setGiftNote('');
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

  const linkedSupportersCount = useMemo(
    () => supporters.filter((s) => s.wallet_link_status === 'linked').length,
    [supporters]
  );

  const giftFilteredSupporters = useMemo(
    () => filterAndRankSupporters(supporters, giftSearch, giftOnlyLinked),
    [supporters, giftSearch, giftOnlyLinked]
  );

  const giftSelectedSupporter = useMemo(
    () => supporters.find((s) => s.id === giftSupporterId) || null,
    [supporters, giftSupporterId]
  );

  const giftFilteredCards = useMemo(() => {
    const q = normalizeSearchText(giftCardSearch);
    if (!q) return cards;
    return cards.filter((c) => {
      const nameHit = normalizeSearchText(c.name).includes(q);
      const tagHit = normalizeSearchText(c.element_tag || '').includes(q);
      const rarityHit = normalizeSearchText(TCG_RARITY_META[c.rarity].label).includes(q);
      const numHit = String(c.card_number).padStart(3, '0').includes(q.replace(/^#/, ''));
      return nameHit || tagHit || rarityHit || numHit;
    });
  }, [cards, giftCardSearch]);

  const giftSelectedCard = useMemo(
    () => cards.find((c) => c.id === giftCardId) || null,
    [cards, giftCardId]
  );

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

  return (
    <div className="space-y-4">
      {/* Resumo / Header */}
      <div className="rounded-2xl bg-zinc-950/85 border border-gothic-gold/30 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h4 className="font-serif text-base font-bold text-white flex items-center gap-2 flex-wrap">
            <Layers className="w-4 h-4 text-gothic-gold" />
            Administração — Lycoris TCG
            {refreshing && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-gothic-gold">
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                Atualizando...
              </span>
            )}
          </h4>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {stats.activeCards}/{stats.totalCards} cartas ativas · {stats.totalSealedPacks} pacotes lacrados ·{' '}
            {stats.totalOpenedPacks} abertos · {stats.pendingTrades} trocas pendentes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['rules', 'Regras & Drops'],
              ['catalog', `Cartas & Lotes (${stats.totalCards})`],
              ['collections', `Coleções (${collections.length})`],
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
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadAll(true)}
            title="Atualizar dados do TCG"
            aria-label="Atualizar dados do TCG"
            className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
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
              <FreeNumberInput
                value={config.cards_per_pack}
                min={1}
                max={10}
                fallback={3}
                onChangeValue={(next) => setConfig((p) => ({ ...p, cards_per_pack: next }))}
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-300">
                Preço Padrão na Loja ({currencyName}) — fallback
              </label>
              <FreeNumberInput
                value={config.pack_shop_price}
                min={0}
                fallback={0}
                onChangeValue={(next) => setConfig((p) => ({ ...p, pack_shop_price: next }))}
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-300">
                Limite compra/dia (0 = livre)
              </label>
              <FreeNumberInput
                value={config.pack_daily_buy_limit}
                min={0}
                max={100}
                fallback={0}
                onChangeValue={(next) => setConfig((p) => ({ ...p, pack_daily_buy_limit: next }))}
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
                  <FreeNumberInput
                    value={config.drop_every_days}
                    min={1}
                    max={365}
                    fallback={2}
                    onChangeValue={(next) => setConfig((p) => ({ ...p, drop_every_days: next }))}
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
                      <FreeNumberInput
                        value={config.rarity_odds[r]}
                        min={0}
                        max={100}
                        fallback={0}
                        allowDecimal
                        onChangeValue={(next) =>
                          setConfig((p) => ({
                            ...p,
                            rarity_odds: {
                              ...p.rarity_odds,
                              [r]: next,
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
                      <FreeNumberInput
                        value={config.disenchant_values[r]}
                        min={0}
                        fallback={0}
                        onChangeValue={(next) =>
                          setConfig((p) => ({
                            ...p,
                            disenchant_values: {
                              ...p.disenchant_values,
                              [r]: next,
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
              <FreeNumberInput
                value={config.daily_trade_limit}
                min={1}
                max={100}
                fallback={5}
                onChangeValue={(next) =>
                  setConfig((p) => ({
                    ...p,
                    daily_trade_limit: next,
                  }))
                }
                className="w-16 px-2 py-1 rounded-lg bg-black border border-zinc-700 font-mono text-white"
              />
            </div>
          </div>

          {/* Arte padrão global dos pacotinhos */}
          <div className="rounded-xl bg-black/50 border border-zinc-800/90 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-gothic-gold shrink-0" />
                <span className="text-xs font-bold text-white">
                  Pacotinho Padrão Global (Fechado &amp; Aberto)
                </span>
              </div>
              {(config.default_pack_closed_url || config.default_pack_open_url) && (
                <button
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      default_pack_closed_url: null,
                      default_pack_open_url: null,
                    }))
                  }
                  className="text-[10px] font-bold text-rose-300 hover:text-rose-200"
                >
                  Restaurar Oficial
                </button>
              )}
            </div>
            <p className="text-[10px] text-zinc-400">
              Usado quando uma coleção não tiver pacotinho próprio. Envie PNGs transparentes (convertidos em WebP mantendo transparência). Lembre-se de clicar em <strong>Salvar</strong> no topo após enviar.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['global-closed', 'global-open'] as const).map((target) => {
                const isClosed = target === 'global-closed';
                const currentUrl = isClosed
                  ? config.default_pack_closed_url
                  : config.default_pack_open_url;
                const preview =
                  currentUrl || (isClosed ? TCG_ASSETS.packClosed : TCG_ASSETS.packOpen);
                return (
                  <div
                    key={target}
                    className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-2.5 flex items-center gap-3"
                  >
                    <img
                      src={preview}
                      alt={isClosed ? 'Pacotinho padrão fechado' : 'Pacotinho padrão aberto'}
                      className="w-12 h-16 object-contain rounded-lg bg-black/70 border border-zinc-800 p-1 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-[11px] font-bold text-zinc-200">
                        {isClosed ? 'PNG Fechado' : 'PNG Aberto'}
                        {currentUrl && (
                          <span className="ml-1.5 text-[9px] font-mono text-emerald-300">
                            custom
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="cursor-pointer px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/45 text-gothic-gold text-[10px] font-bold inline-flex items-center gap-1">
                          <Upload className="w-3 h-3" />
                          {uploadingPackArt === target ? 'Enviando...' : 'Enviar PNG'}
                          <input
                            type="file"
                            accept="image/png,image/webp,image/*"
                            className="hidden"
                            disabled={Boolean(uploadingPackArt)}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleUploadPackArt(target, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {currentUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((p) =>
                                isClosed
                                  ? { ...p, default_pack_closed_url: null }
                                  : { ...p, default_pack_open_url: null }
                              )
                            }
                            className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-rose-950/70 border border-zinc-700 text-zinc-400 hover:text-rose-200 text-[10px] font-bold"
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================== SEÇÃO 2: CARTAS & LOTES ===================== */}
      {section === 'catalog' && (
        <div className="space-y-4">
          {Number(stats.unprotectedCount || 0) > 0 && (
            <div className="rounded-2xl bg-amber-950/45 border border-amber-400/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h5 className="text-xs font-black text-amber-200 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                  Cofre Privado — {stats.unprotectedCount} carta(s) ainda em URL pública
                </h5>
                <p className="text-[11px] text-zinc-200 leading-relaxed">
                  Mova as cartas existentes para o bucket privado <code className="px-1 py-0.5 rounded bg-black/60 text-gothic-gold">tcg-cards-private</code> com URLs assinadas (remove automaticamente as cópias antigas do bucket público). Este aviso some sozinho ao zerar.
                </p>
                {migrateVaultStatus && (
                  <p className="text-[11px] font-mono text-amber-300">{migrateVaultStatus}</p>
                )}
              </div>
              <button
                type="button"
                disabled={migratingVault}
                onClick={() => void handleMigratePrivateVault()}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-55 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <ShieldCheck className={`w-3.5 h-3.5 ${migratingVault ? 'animate-pulse' : ''}`} />
                {migratingVault
                  ? 'Blindando...'
                  : `Blindar ${stats.unprotectedCount} cartas no Cofre Privado`}
              </button>
            </div>
          )}

          {/* Coleções (Expansões & Regras de Origem) */}
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-lycoris-400" />
                Coleções (Expansões & Regras de Origem)
              </h5>
              <span className="text-[10px] font-mono text-zinc-400">
                {sets.length} {sets.length === 1 ? 'coleção' : 'coleções'}
              </span>
            </div>

            <div className="space-y-2 rounded-xl bg-black/45 border border-zinc-800/80 p-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="Nova coleção (ex.: Lote Verão 2027)"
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
                  {savingSet ? 'Criando...' : 'Criar'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newSetAllowShop}
                    onChange={(e) => setNewSetAllowShop(e.target.checked)}
                    className="rounded border-zinc-600 bg-black text-amber-500 focus:ring-amber-500"
                  />
                  <span>Comprável na Loja</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newSetAllowCheckin}
                    onChange={(e) => setNewSetAllowCheckin(e.target.checked)}
                    className="rounded border-zinc-600 bg-black text-sky-500 focus:ring-sky-500"
                  />
                  <span>Cai no Check-in</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-400">
                    Preço do pacotinho ({currencyName}) — vazio = preço padrão
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newSetPackPrice}
                    onChange={(e) => setNewSetPackPrice(e.target.value.replace(/\D+/g, '').slice(0, 7))}
                    placeholder={`Padrão: ${config.pack_shop_price}`}
                    className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white focus:border-gothic-gold focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-400">
                    Peso no Drop do Check-in (1 a 10000, padrão 100)
                  </label>
                  <FreeNumberInput
                    value={newSetDropWeight}
                    min={1}
                    max={10000}
                    fallback={100}
                    onChangeValue={setNewSetDropWeight}
                    className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-white"
                  />
                </div>
              </div>
            </div>

            {sets.length > 0 && (
              <div className="space-y-2">
                {sets.map((s) => {
                  const setCardCount = cards.filter((c) => c.set_id === s.id).length;
                  const origin = getTcgSetOriginMeta(s);
                  const shopOn = s.allow_shop_buy !== false;
                  const checkinOn = s.allow_checkin_drop !== false;
                  const activeOn = s.is_active !== false;
                  const isBusy = patchingSetId === s.id;
                  const isEditing = editingSetId === s.id;

                  return (
                    <div
                      key={s.id}
                      className="rounded-xl bg-black/60 border border-zinc-800/90 p-3 space-y-2"
                    >
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editSetName}
                              onChange={(e) => setEditSetName(e.target.value)}
                              maxLength={80}
                              placeholder="Nome da coleção"
                              className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editSetDesc}
                              onChange={(e) => setEditSetDesc(e.target.value)}
                              maxLength={300}
                              placeholder="Descrição curta"
                              className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {(['set-closed', 'set-open'] as const).map((target) => {
                              const isClosed = target === 'set-closed';
                              const urlVal = isClosed ? editSetPackClosedUrl : editSetPackOpenUrl;
                              const fallbackPreview = isClosed
                                ? config.default_pack_closed_url || TCG_ASSETS.packClosed
                                : editSetPackClosedUrl ||
                                  config.default_pack_open_url ||
                                  TCG_ASSETS.packOpen;
                              return (
                                <div
                                  key={target}
                                  className="rounded-lg bg-zinc-950/90 border border-zinc-800 p-2 flex items-center gap-2.5"
                                >
                                  <img
                                    src={urlVal || fallbackPreview}
                                    alt={isClosed ? 'Pacote fechado' : 'Pacote aberto'}
                                    className="w-10 h-12 object-contain rounded bg-black/70 border border-zinc-800 p-0.5 shrink-0"
                                  />
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <p className="text-[10px] font-bold text-zinc-200 truncate">
                                      {isClosed ? 'Pacotinho Fechado' : 'Pacotinho Aberto'}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1">
                                      <label className="cursor-pointer px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/45 text-gothic-gold text-[10px] font-bold inline-flex items-center gap-1">
                                        <Upload className="w-2.5 h-2.5" />
                                        {uploadingPackArt === target ? 'Enviando...' : 'PNG'}
                                        <input
                                          type="file"
                                          accept="image/png,image/webp,image/*"
                                          className="hidden"
                                          disabled={Boolean(uploadingPackArt)}
                                          onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) void handleUploadPackArt(target, f);
                                            e.target.value = '';
                                          }}
                                        />
                                      </label>
                                      {urlVal && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            isClosed
                                              ? setEditSetPackClosedUrl(null)
                                              : setEditSetPackOpenUrl(null)
                                          }
                                          className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-rose-950/70 border border-zinc-700 text-zinc-400 hover:text-rose-200 text-[10px] font-bold"
                                        >
                                          Padrão
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-zinc-400">
                                Preço do pacotinho ({currencyName}) — vazio = padrão ({config.pack_shop_price})
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={editSetPackPrice}
                                onChange={(e) =>
                                  setEditSetPackPrice(e.target.value.replace(/\D+/g, '').slice(0, 7))
                                }
                                placeholder={`Padrão: ${config.pack_shop_price}`}
                                className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-mono text-white focus:border-gothic-gold focus:outline-none"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-zinc-400">
                                Peso no Drop do Check-in (1 a 10000)
                              </label>
                              <FreeNumberInput
                                value={editSetDropWeight}
                                min={1}
                                max={10000}
                                fallback={100}
                                onChangeValue={setEditSetDropWeight}
                                className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-mono text-white"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setEditingSetId(null)}
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || Boolean(uploadingPackArt) || !editSetName.trim()}
                              onClick={() => void saveEditSet(s.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-[11px] font-bold text-white inline-flex items-center gap-1"
                            >
                              <Save className="w-3 h-3" />
                              {isBusy ? 'Salvando...' : 'Salvar'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={resolveTcgPackImages(s, config).closedUrl}
                              alt={`Pacotinho ${s.name}`}
                              className="w-8 h-10 object-contain rounded bg-black/60 border border-zinc-800 p-0.5 shrink-0"
                            />
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-white truncate">
                                  {s.name}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider shrink-0 ${origin.badgeCls}`}
                                >
                                  {origin.label}
                                </span>
                                {s.pack_closed_url && (
                                  <span className="px-1.5 py-0.5 rounded-full border bg-amber-950/75 border-gothic-gold/50 text-gothic-gold text-[9px] font-bold shrink-0">
                                    Pacote próprio
                                  </span>
                                )}
                                <span className="px-1.5 py-0.5 rounded-full border bg-zinc-900 border-zinc-700 text-zinc-200 text-[9px] font-bold shrink-0">
                                  {getTcgSetPackPrice(s, config).toLocaleString('pt-BR')} {currencyName}
                                  {s.pack_price == null ? ' (padrão)' : ''}
                                </span>
                                {checkinOn && activeOn && dropShares.has(s.id) && (
                                  <span className="px-1.5 py-0.5 rounded-full border bg-sky-950/70 border-sky-500/45 text-sky-200 text-[9px] font-bold shrink-0">
                                    Drop: {(dropShares.get(s.id) || 0).toFixed(1).replace('.', ',')}% (peso {Math.max(1, Number(s.checkin_drop_weight ?? 100))})
                                  </span>
                                )}
                                <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                                  {setCardCount} {setCardCount === 1 ? 'carta' : 'cartas'}
                                </span>
                              </div>
                              {s.description && (
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {s.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handlePatchSet(
                                  s.id,
                                  { allow_shop_buy: !shopOn },
                                  !shopOn
                                    ? `"${s.name}" liberada para compra na loja.`
                                    : `"${s.name}" bloqueada para compra na loja.`
                                )
                              }
                              title="Permitir ou bloquear compra na Loja de Pacotinhos"
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-colors disabled:opacity-50 ${
                                shopOn
                                  ? 'bg-amber-950/75 border-amber-400/60 text-amber-200 hover:bg-amber-900/75'
                                  : 'bg-zinc-900 border-zinc-700 text-zinc-500 hover:text-zinc-300'
                              }`}
                            >
                              Loja: {shopOn ? 'ON' : 'OFF'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handlePatchSet(
                                  s.id,
                                  { allow_checkin_drop: !checkinOn },
                                  !checkinOn
                                    ? `"${s.name}" liberada nos drops de Check-in.`
                                    : `"${s.name}" removida dos drops de Check-in.`
                                )
                              }
                              title="Permitir ou bloquear nos drops de Check-in e presentes gerais"
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-colors disabled:opacity-50 ${
                                checkinOn
                                  ? 'bg-sky-950/75 border-sky-400/60 text-sky-200 hover:bg-sky-900/75'
                                  : 'bg-zinc-900 border-zinc-700 text-zinc-500 hover:text-zinc-300'
                              }`}
                            >
                              Check-in: {checkinOn ? 'ON' : 'OFF'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handlePatchSet(
                                  s.id,
                                  { is_active: !activeOn },
                                  !activeOn
                                    ? `"${s.name}" ativada.`
                                    : `"${s.name}" pausada.`
                                )
                              }
                              title="Ativar ou pausar esta coleção inteira"
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-colors disabled:opacity-50 ${
                                activeOn
                                  ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-200 hover:bg-emerald-900/75'
                                  : 'bg-rose-950/70 border-rose-500/50 text-rose-200 hover:bg-rose-900/70'
                              }`}
                            >
                              Ativa: {activeOn ? 'ON' : 'OFF'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEditSet(s)}
                              aria-label={`Editar coleção ${s.name}`}
                              title="Editar nome e descrição"
                              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white disabled:opacity-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <p className="text-[10px] text-zinc-500 leading-relaxed">
                  Coleções com <strong>Loja OFF</strong> somem da loja e nunca saem em pacotes comprados. Coleções com <strong>Check-in OFF</strong> não caem em drops diários nem em presentes gerais (saem apenas quando você escolher a coleção exata em Presentear).
                </p>
              </div>
            )}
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
                  onChange={(e) => {
                    const nextSetId = e.target.value;
                    setCardFormSetId(nextSetId);
                    if (
                      editingCardId &&
                      editingCardOriginalSetId &&
                      nextSetId !== editingCardOriginalSetId
                    ) {
                      setCardFormNumber('');
                    }
                  }}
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
                  type="number"
                  min={0}
                  max={99999}
                  value={cardFormMaxSupply}
                  onChange={(e) => setCardFormMaxSupply(e.target.value)}
                  placeholder="Tiragem máx. (0 = ilimitada)"
                  title="Limite global de cópias em circulação (deixe vazio ou 0 para ilimitada)"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white font-mono"
                />
                <input
                  type="text"
                  value={cardFormFlavor}
                  onChange={(e) => setCardFormFlavor(e.target.value)}
                  placeholder="Frase / lore da carta (opcional)"
                  className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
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
                  {cardFormPreviewUrl || cardFormImageUrl ? (
                    <img
                      src={cardFormPreviewUrl || cardFormImageUrl}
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
                  const limited = getTcgLimitedBadgeMeta(c);
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl bg-black/75 border p-1.5 space-y-1 ${
                        c.is_active ? 'border-zinc-800' : 'border-rose-900 opacity-55'
                      }`}
                    >
                      <div className={`relative aspect-[5/7] rounded-lg overflow-hidden border ${meta.borderCls}`}>
                        <img
                          src={c.image_url || TCG_ASSETS.cardBack}
                          alt={c.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-full border text-[8px] font-black uppercase ${meta.badgeCls}`}>
                          {meta.shortLabel}
                        </span>
                        {limited && (
                          <span
                            className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black ${limited.badgeCls}`}
                            title={`Tiragem limitada: ${limited.used} de ${limited.max} em circulação`}
                          >
                            {limited.shortLabel}
                          </span>
                        )}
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

      {/* ===================== SEÇÃO 3: COLEÇÕES DOS PARTICIPANTES ===================== */}
      {section === 'collections' && (
        <GrimoireTcgCollectionsTab
          currencyName={currencyName}
          supporters={supporters}
          sets={sets}
          cards={cards}
          config={config}
          collections={collections}
          onNotify={notify}
          onRefresh={handleRefreshCollections}
          onJumpToGift={handleJumpToGift}
        />
      )}

      {/* ===================== SEÇÃO 4: PRESENTEAR & TROCAS ===================== */}
      {section === 'gift' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-serif text-sm font-bold text-gothic-gold flex items-center gap-2">
                <Gift className="w-4 h-4" />
                Presentear Jogador
              </h5>
              <span className="text-[10px] font-mono text-zinc-400">
                {giftFilteredSupporters.length} {giftFilteredSupporters.length === 1 ? 'resultado' : 'resultados'}
              </span>
            </div>

            <div className="space-y-2.5">
              {/* Busca digitável de destinatário */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 flex items-center">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
                    <input
                      type="text"
                      value={giftSearch}
                      onChange={(e) => setGiftSearch(e.target.value)}
                      onKeyDown={(e) => {
                        const list = giftFilteredSupporters.slice(0, 80);
                        if (e.key === 'Escape') {
                          setGiftSearch('');
                          setGiftHighlightIdx(0);
                        } else if (e.key === 'ArrowDown' && list.length > 0) {
                          e.preventDefault();
                          setGiftHighlightIdx((prev) => (prev + 1) % list.length);
                        } else if (e.key === 'ArrowUp' && list.length > 0) {
                          e.preventDefault();
                          setGiftHighlightIdx((prev) => (prev - 1 + list.length) % list.length);
                        } else if (e.key === 'Enter' && list.length > 0) {
                          e.preventDefault();
                          const picked = list[Math.min(giftHighlightIdx, list.length - 1)];
                          if (picked) setGiftSupporterId(picked.id);
                        }
                      }}
                      placeholder="Digite o nick ou @usuario..."
                      aria-label="Buscar apoiador por nick ou @usuario"
                      className="w-full pl-8 pr-8 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
                    />
                    {giftSearch && (
                      <button
                        type="button"
                        onClick={() => setGiftSearch('')}
                        aria-label="Limpar busca de apoiador"
                        className="absolute right-2 p-0.5 rounded text-zinc-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setGiftOnlyLinked((v) => !v)}
                    className={`px-3 py-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                      giftOnlyLinked
                        ? 'bg-emerald-950/75 border-emerald-500/60 text-emerald-200'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Só vinculadas ({linkedSupportersCount})</span>
                  </button>
                </div>

                {giftType === 'pack' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-zinc-400 font-semibold mr-1">
                      Envio em massa:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setGiftBulkSupporterIds(
                          giftFilteredSupporters.slice(0, 200).map((s) => s.id)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold"
                    >
                      Selecionar filtrados ({Math.min(200, giftFilteredSupporters.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setGiftBulkSupporterIds(
                          supporters
                            .filter((s) => s.wallet_link_status === 'linked')
                            .slice(0, 200)
                            .map((s) => s.id)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-500/45 text-emerald-200 font-bold"
                    >
                      Todas vinculadas ({linkedSupportersCount})
                    </button>
                    {giftBulkSupporterIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setGiftBulkSupporterIds([])}
                        className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-rose-200 font-bold"
                      >
                        Limpar ({giftBulkSupporterIds.length})
                      </button>
                    )}
                  </div>
                )}

                {giftType === 'pack' && giftBulkSupporterIds.length > 0 && (
                  <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/45 px-3 py-2 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>
                      <strong>{giftBulkSupporterIds.length}</strong> jogador(es) selecionado(s) para receber{' '}
                      <strong>{giftPackQty}x</strong> pacotinho(s) cada ({giftBulkSupporterIds.length * giftPackQty} no total).
                    </span>
                  </div>
                )}

                {giftSelectedSupporter && !(giftType === 'pack' && giftBulkSupporterIds.length > 0) && (
                  <div className="rounded-xl bg-amber-950/40 border border-gothic-gold/50 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gothic-gold truncate flex items-center gap-1.5">
                        {giftSelectedSupporter.display_nick}
                        {giftSelectedSupporter.wallet_link_status === 'linked' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold shrink-0">
                            <Link2 className="w-2.5 h-2.5 shrink-0" />
                            {giftSelectedSupporter.wallet_link_username
                              ? `@${giftSelectedSupporter.wallet_link_username.replace(/^@/, '')}`
                              : 'Vinculada'}
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-400">
                        Saldo: {Number(giftSelectedSupporter.balance || 0).toLocaleString('pt-BR')} {currencyName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGiftSupporterId('')}
                      aria-label="Limpar destinatário selecionado"
                      className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="max-h-48 overflow-y-auto rounded-xl border border-zinc-800/90 bg-black/50 divide-y divide-zinc-800/70">
                  {giftFilteredSupporters.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-zinc-500">
                      Nenhum participante encontrado
                      {giftSearch ? ` para "${giftSearch}"` : ''}
                      {giftOnlyLinked ? ' com carteira vinculada' : ''}.
                    </div>
                  ) : (
                    giftFilteredSupporters.slice(0, 80).map((s, idx) => {
                      const isBulkChecked = giftType === 'pack' && giftBulkSupporterIds.includes(s.id);
                      const isSelected =
                        giftType === 'pack' && giftBulkSupporterIds.length > 0
                          ? isBulkChecked
                          : s.id === giftSupporterId;
                      const isHighlighted = idx === giftHighlightIdx;
                      const isLinked = s.wallet_link_status === 'linked';
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onMouseEnter={() => setGiftHighlightIdx(idx)}
                          onClick={() => {
                            if (giftType === 'pack' && giftBulkSupporterIds.length > 0) {
                              setGiftBulkSupporterIds((prev) =>
                                prev.includes(s.id)
                                  ? prev.filter((id) => id !== s.id)
                                  : prev.length < 200
                                  ? [...prev, s.id]
                                  : prev
                              );
                            } else {
                              setGiftSupporterId(s.id);
                            }
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'bg-amber-950/60 border-l-2 border-l-gothic-gold text-white'
                              : isHighlighted
                              ? 'bg-zinc-900/90 text-zinc-100'
                              : 'text-zinc-200 hover:bg-zinc-900/70'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {giftType === 'pack' && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setGiftBulkSupporterIds((prev) =>
                                    prev.includes(s.id)
                                      ? prev.filter((id) => id !== s.id)
                                      : prev.length < 200
                                      ? [...prev, s.id]
                                      : prev
                                  );
                                }}
                                className="text-zinc-400 hover:text-gothic-gold shrink-0"
                                role="checkbox"
                                aria-checked={isBulkChecked}
                                aria-label={`Marcar ${s.display_nick} para envio em massa`}
                              >
                                {isBulkChecked ? (
                                  <CheckSquare className="w-4 h-4 text-gothic-gold" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </span>
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`text-xs font-bold truncate ${
                                    isSelected ? 'text-gothic-gold' : 'text-white'
                                  }`}
                                >
                                  {s.display_nick}
                                </span>
                                {isLinked ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold shrink-0">
                                    <Link2 className="w-2.5 h-2.5 shrink-0" />
                                    {s.wallet_link_username
                                      ? `@${s.wallet_link_username.replace(/^@/, '')}`
                                      : 'Vinculada'}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700/80 text-zinc-400 text-[9px] font-semibold shrink-0">
                                    Sem vínculo
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] font-mono text-zinc-400">
                                Saldo: {Number(s.balance || 0).toLocaleString('pt-BR')} {currencyName}
                              </p>
                            </div>
                          </div>
                          {isSelected && (
                            <span className="px-2 py-0.5 rounded-full bg-gothic-gold text-black text-[9px] font-extrabold shrink-0">
                              {giftType === 'pack' && giftBulkSupporterIds.length > 0 ? 'Marcado' : 'Selecionado'}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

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
                  onClick={() => {
                    setGiftType('card');
                    setGiftBulkSupporterIds([]);
                  }}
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
                    <option value="">Todas as coleções de drop (Check-in)</option>
                    {sets.map((s) => {
                      const origin = getTcgSetOriginMeta(s);
                      const suffix =
                        !s.is_active || s.allow_shop_buy === false
                          ? ` — ${origin.shortLabel}`
                          : '';
                      return (
                        <option key={s.id} value={s.id}>
                          {s.name}{suffix}
                        </option>
                      );
                    })}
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
                <div className="space-y-2">
                  <div className="relative flex items-center">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
                    <input
                      type="text"
                      value={giftCardSearch}
                      onChange={(e) => setGiftCardSearch(e.target.value)}
                      placeholder="Buscar carta por nome, #, tema ou raridade..."
                      aria-label="Buscar carta para presentear"
                      className="w-full pl-8 pr-8 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
                    />
                    {giftCardSearch && (
                      <button
                        type="button"
                        onClick={() => setGiftCardSearch('')}
                        aria-label="Limpar busca de carta"
                        className="absolute right-2 p-0.5 rounded text-zinc-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {giftSelectedCard && (() => {
                    const selLim = getTcgLimitedBadgeMeta(giftSelectedCard);
                    return (
                      <div className="rounded-xl bg-amber-950/35 border border-gothic-gold/45 px-2.5 py-2 flex items-center gap-2.5">
                        <img
                          src={giftSelectedCard.image_url || TCG_ASSETS.cardBack}
                          alt={giftSelectedCard.name}
                          className="w-8 h-11 rounded object-cover border border-zinc-700 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-gothic-gold truncate flex items-center gap-1.5">
                            #{String(giftSelectedCard.card_number).padStart(3, '0')} {giftSelectedCard.name}
                            {selLim && (
                              <span className={`px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black shrink-0 ${selLim.badgeCls}`}>
                                {selLim.label}
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-zinc-400">
                            {TCG_RARITY_META[giftSelectedCard.rarity].label}
                            {giftSelectedCard.element_tag ? ` · ${giftSelectedCard.element_tag}` : ''}
                            {selLim?.soldOut ? ' · Sem vagas disponíveis para envio' : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setGiftCardId('')}
                          aria-label="Limpar carta selecionada"
                          className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })()}

                  <div className="max-h-48 overflow-y-auto rounded-xl border border-zinc-800/90 bg-black/50 divide-y divide-zinc-800/70">
                    {giftFilteredCards.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-zinc-500">
                        Nenhuma carta encontrada para &ldquo;{giftCardSearch}&rdquo;.
                      </div>
                    ) : (
                      giftFilteredCards.slice(0, 80).map((c) => {
                        const meta = TCG_RARITY_META[c.rarity];
                        const lim = getTcgLimitedBadgeMeta(c);
                        const isSelected = c.id === giftCardId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setGiftCardId(c.id)}
                            className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 transition-colors ${
                              isSelected
                                ? 'bg-amber-950/60 border-l-2 border-l-gothic-gold'
                                : 'hover:bg-zinc-900/80'
                            }`}
                          >
                            <img
                              src={c.image_url || TCG_ASSETS.cardBack}
                              alt={c.name}
                              loading="lazy"
                              className={`w-7 h-10 rounded object-cover border shrink-0 ${meta.borderCls}`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                                <span className="truncate">
                                  #{String(c.card_number).padStart(3, '0')} {c.name}
                                </span>
                                {lim && (
                                  <span className={`px-1.5 py-0.5 rounded-full border text-[8px] font-mono font-black shrink-0 ${lim.badgeCls}`}>
                                    {lim.shortLabel}
                                  </span>
                                )}
                              </p>
                              <p className="text-[10px] truncate" style={{ color: meta.colorHex }}>
                                {meta.shortLabel}
                                {c.element_tag ? ` · ${c.element_tag}` : ''}
                                {lim?.soldOut ? ' · ESGOTADA' : ''}
                              </p>
                            </div>
                            {isSelected && (
                              <span className="px-2 py-0.5 rounded-full bg-gothic-gold text-black text-[9px] font-extrabold shrink-0">
                                OK
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              <input
                type="text"
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                maxLength={200}
                placeholder="Recado opcional que aparece na notificação do jogador..."
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
              />

              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs text-zinc-400">Qtd (1–20):</span>
                <FreeNumberInput
                  value={giftPackQty}
                  min={1}
                  max={20}
                  fallback={1}
                  onChangeValue={setGiftPackQty}
                  ariaLabel="Quantidade de pacotes ou cartas para presentear"
                  className="w-20 px-2.5 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs font-mono text-white focus:border-gothic-gold focus:outline-none"
                />
                <button
                  type="button"
                  disabled={
                    giftBusy ||
                    (giftType === 'pack'
                      ? giftBulkSupporterIds.length === 0 && !giftSupporterId
                      : !giftSupporterId ||
                        !giftCardId ||
                        Boolean(getTcgLimitedBadgeMeta(giftSelectedCard)?.soldOut))
                  }
                  onClick={handleGift}
                  className="ml-auto px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-lycoris-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-black"
                >
                  {giftBusy
                    ? 'Enviando...'
                    : giftType === 'pack' && giftBulkSupporterIds.length > 0
                    ? `Enviar para ${giftBulkSupporterIds.length} jogador(es)`
                    : 'Enviar Presente'}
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

export default React.memo(GrimoireTcgAdminTab);
