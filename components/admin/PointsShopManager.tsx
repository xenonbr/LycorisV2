"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Copy,
  Check,
  ExternalLink,
  Plus,
  Edit3,
  Trash2,
  Upload,
  Settings2,
  Gift,
  Eye,
  EyeOff,
  Sparkles,
  X,
  Package,
  Search,
  History,
  CheckCircle2,
  Clock,
  XCircle,
  Disc3,
  RotateCcw,
  Layers,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  GripVertical,
  Save,
  KeyRound,
  Rocket,
  Power,
  MessageSquare,
  Users,
} from 'lucide-react';
import { LycorisPetalIcon } from '@/components/GrimoireIcons';
import {
  PointsConfig,
  PointsShopConfig,
  PointsShopFeedback,
  PointsShopItem,
  PointsShopItemVariant,
  PointsShopRedemption,
  PointsShopRedemptionStatus,
  SupporterPointsRecord,
} from '@/lib/types';
import { api, compressImageFile } from './adminApi';
import PointsAccountsSection from './PointsAccountsSection';
import PointsFeedbacksSection from './PointsFeedbacksSection';

interface AdminShopWheelOption {
  id: string;
  title: string;
  accent_color: string;
  slice_count: number;
  livepix_enabled: boolean;
  livepix_min_amount: number;
}

interface VariantDraft {
  id: string;
  label: string;
  price_points: string;
  stock: string;
}

export type PointsShopFocusSection = 'catalog' | 'feedbacks' | 'accounts' | 'redemptions';

interface PointsShopManagerProps {
  pointsConfig: PointsConfig;
  supporters: SupporterPointsRecord[];
  onRefreshPoints: () => Promise<void> | void;
  notify: (type: 'success' | 'error', text: string) => void;
  focusSection?: PointsShopFocusSection | null;
  focusNonce?: number;
}

export default function PointsShopManager({
  pointsConfig,
  supporters,
  onRefreshPoints,
  notify,
  focusSection = null,
  focusNonce = 0,
}: PointsShopManagerProps) {
  const [loading, setLoading] = useState(true);
  const [shopConfig, setShopConfig] = useState<PointsShopConfig | null>(null);
  const [items, setItems] = useState<PointsShopItem[]>([]);
  const [redemptions, setRedemptions] = useState<PointsShopRedemption[]>([]);
  const [feedbacks, setFeedbacks] = useState<PointsShopFeedback[]>([]);
  const [wheels, setWheels] = useState<AdminShopWheelOption[]>([]);
  const [accountsSummary, setAccountsSummary] = useState<{ total: number; pending: number }>({
    total: 0,
    pending: 0,
  });
  const [shopSubTab, setShopSubTab] = useState<'catalog' | 'feedbacks' | 'accounts' | 'history'>(
    'catalog'
  );
  const [savingWheelSelect, setSavingWheelSelect] = useState(false);
  const [redemptionFilter, setRedemptionFilter] = useState<'all' | PointsShopRedemptionStatus>('all');
  const [redemptionSearch, setRedemptionSearch] = useState('');
  const [updatingRedemptionId, setUpdatingRedemptionId] = useState<string | null>(null);
  const [codeEditorId, setCodeEditorId] = useState<string | null>(null);
  const [codeEditorValue, setCodeEditorValue] = useState('');
  const [copiedAdminCodeId, setCopiedAdminCodeId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Personalização da loja
  const [showShopSettings, setShowShopSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  // Formulário de Criar / Editar Item
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('100');
  const [itemBadge, setItemBadge] = useState('');
  const [itemStock, setItemStock] = useState('');
  const [itemDailyLimit, setItemDailyLimit] = useState('');
  const [itemVariants, setItemVariants] = useState<VariantDraft[]>([]);
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemActive, setItemActive] = useState(true);
  const [itemAllowSeal, setItemAllowSeal] = useState(true);
  const [itemRewardType, setItemRewardType] = useState<'item' | 'wheel_spin'>('item');
  const [itemWheelId, setItemWheelId] = useState('');
  const [itemSpinCount, setItemSpinCount] = useState('1');
  const [savingItem, setSavingItem] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [uploadingItemImg, setUploadingItemImg] = useState(false);

  // Painel de Resgate pelo Streamer
  const [showRedeem, setShowRedeem] = useState(false);
  const [redeemItemId, setRedeemItemId] = useState('');
  const [redeemVariantId, setRedeemVariantId] = useState('');
  const [redeemQuantity, setRedeemQuantity] = useState('1');
  const [redeemNick, setRedeemNick] = useState('');
  const [redeemUserSearch, setRedeemUserSearch] = useState('');
  const [redeemUserOpen, setRedeemUserOpen] = useState(false);
  const [redeemItemSearch, setRedeemItemSearch] = useState('');
  const [redeemItemOpen, setRedeemItemOpen] = useState(false);
  const [redeemNote, setRedeemNote] = useState('');
  const [redeemDeliveredNow, setRedeemDeliveredNow] = useState(false);
  const [redeeming, setRedeeming] = useState(false);

  const selectedRedeemSupporter = useMemo(
    () => supporters.find((s) => s.display_nick === redeemNick) || null,
    [supporters, redeemNick]
  );

  const selectedRedeemItem = useMemo(
    () => items.find((it) => it.id === redeemItemId) || null,
    [items, redeemItemId]
  );

  const selectedRedeemVariants = useMemo<PointsShopItemVariant[]>(
    () =>
      selectedRedeemItem &&
      selectedRedeemItem.reward_type !== 'wheel_spin' &&
      Array.isArray(selectedRedeemItem.variants)
        ? selectedRedeemItem.variants
        : [],
    [selectedRedeemItem]
  );

  const selectedRedeemVariant = useMemo(
    () =>
      selectedRedeemVariants.length > 0
        ? selectedRedeemVariants.find((v) => v.id === redeemVariantId) ||
          selectedRedeemVariants.find(
            (v) => v.stock === null || v.stock === undefined || v.stock > 0
          ) ||
          selectedRedeemVariants[0]
        : null,
    [selectedRedeemVariants, redeemVariantId]
  );

  useEffect(() => {
    if (!selectedRedeemItem) {
      setRedeemVariantId('');
      setRedeemQuantity('1');
      return;
    }
    const vars =
      selectedRedeemItem.reward_type !== 'wheel_spin' && Array.isArray(selectedRedeemItem.variants)
        ? selectedRedeemItem.variants
        : [];
    if (vars.length > 0) {
      const firstAvail =
        vars.find((v) => v.stock === null || v.stock === undefined || v.stock > 0) || vars[0];
      setRedeemVariantId(firstAvail?.id || '');
    } else {
      setRedeemVariantId('');
    }
    setRedeemQuantity('1');
  }, [selectedRedeemItem]);

  const filteredRedeemSupporters = useMemo(() => {
    const q = redeemUserSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const list = q
      ? supporters.filter((s) =>
          s.display_nick
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .includes(q)
        )
      : supporters;
    return list.slice(0, 15);
  }, [supporters, redeemUserSearch]);

  const filteredRedeemItems = useMemo(() => {
    const q = redeemItemSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const list = q
      ? items.filter((it) =>
          `${it.name} ${it.badge_label || ''}`
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .includes(q)
        )
      : items;
    return list.slice(0, 15);
  }, [items, redeemItemSearch]);

  // Busca, filtro de categoria e paginação no catálogo do admin
  const [adminSearch, setAdminSearch] = useState('');
  const [adminCategory, setAdminCategory] = useState<string>('all');
  const [adminPage, setAdminPage] = useState(1);
  const ADMIN_PAGE_SIZE = 6;

  // Modo de reordenação da ordem de exposição dos itens no catálogo
  const [reorderMode, setReorderMode] = useState(false);
  const [reorderDraftIds, setReorderDraftIds] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);

  useEffect(() => {
    setAdminPage(1);
  }, [adminSearch, adminCategory]);

  const adminCategories = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    items.forEach((it) => {
      const raw = (it.badge_label || '').trim();
      if (!raw) return;
      const key = raw.toLowerCase();
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, label: raw, count: 1 });
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [items]);

  const filteredAdminItems = useMemo(() => {
    const q = adminSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return items.filter((item) => {
      if (adminCategory !== 'all') {
        const cat = (item.badge_label || '').trim().toLowerCase();
        if (cat !== adminCategory) return false;
      }
      if (q) {
        const hay = `${item.name} ${item.description || ''} ${item.badge_label || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, adminSearch, adminCategory]);

  const adminTotalPages = Math.max(1, Math.ceil(filteredAdminItems.length / ADMIN_PAGE_SIZE));
  const safeAdminPage = Math.min(adminPage, adminTotalPages);
  const paginatedAdminItems = filteredAdminItems.slice(
    (safeAdminPage - 1) * ADMIN_PAGE_SIZE,
    safeAdminPage * ADMIN_PAGE_SIZE
  );

  const loadShop = useCallback(async () => {
    try {
      const res = await api('/api/points/shop');
      if (res.ok) {
        const data = await res.json();
        if (data?.shopConfig) setShopConfig(data.shopConfig);
        if (Array.isArray(data?.items)) setItems(data.items);
        if (Array.isArray(data?.redemptions)) setRedemptions(data.redemptions);
        if (Array.isArray(data?.feedbacks)) setFeedbacks(data.feedbacks);
        if (Array.isArray(data?.wheels)) setWheels(data.wheels);
        if (data?.accountsSummary) {
          setAccountsSummary({
            total: Math.max(0, Number(data.accountsSummary.total || 0)),
            pending: Math.max(0, Number(data.accountsSummary.pending || 0)),
          });
        }
      }
    } catch {
      // ignora erro temporário
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShop();
  }, [loadShop, pointsConfig.currency_name]);

  useEffect(() => {
    if (loading || !focusSection) return;
    if (focusSection === 'redemptions') {
      setShopSubTab('history');
      setRedemptionFilter('pending');
    } else if (focusSection === 'accounts') {
      setShopSubTab('accounts');
    } else if (focusSection === 'feedbacks') {
      setShopSubTab('feedbacks');
    }
    const targetId =
      focusSection === 'redemptions'
        ? 'points-shop-redemptions'
        : focusSection === 'accounts'
        ? 'points-shop-accounts'
        : focusSection === 'feedbacks'
        ? 'points-shop-feedbacks'
        : null;
    if (!targetId || typeof document === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch {
          el.scrollIntoView();
        }
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loading, focusSection, focusNonce]);

  const [onboardingCurrencyName, setOnboardingCurrencyName] = useState(
    pointsConfig.currency_name || 'Pétalas'
  );
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [togglingShopActive, setTogglingShopActive] = useState(false);

  useEffect(() => {
    setOnboardingCurrencyName(pointsConfig.currency_name || 'Pétalas');
  }, [pointsConfig.currency_name]);

  const isDraftKey = /^rascunho-[0-9a-f]{8}$/i.test(String(shopConfig?.shop_key || '').trim());
  const previewCurrencySlug = useMemo(() => {
    const slug = String(onboardingCurrencyName || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '');
    return slug || 'sua-moeda';
  }, [onboardingCurrencyName]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const publicShopUrl =
    shopConfig?.shop_key && !isDraftKey
      ? `${origin}/loja-pontos/${encodeURIComponent(shopConfig.shop_key)}`
      : '';

  const handleOnboardingSetup = async (publish: boolean) => {
    const cleanCurrency = onboardingCurrencyName.trim();
    if (cleanCurrency.length < 2) {
      notify('error', 'Digite um nome para a sua moeda (mínimo 2 caracteres).');
      return;
    }
    setOnboardingSaving(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'onboarding_setup',
          currency_name: cleanCurrency,
          publish,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.shopConfig) {
        setShopConfig(data.shopConfig);
        await onRefreshPoints();
        notify(
          'success',
          publish
            ? `Loja colocada no ar em /loja-pontos/${data.shopConfig.shop_key}!`
            : `Moeda "${cleanCurrency}" salva! Link reservado: /loja-pontos/${data.shopConfig.shop_key}`
        );
      } else {
        notify('error', data?.error || 'Erro ao configurar loja.');
      }
    } catch {
      notify('error', 'Erro de conexão ao configurar loja.');
    } finally {
      setOnboardingSaving(false);
    }
  };

  const handleToggleShopActive = async (nextActive: boolean) => {
    setTogglingShopActive(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_shop_active',
          is_active: nextActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.shopConfig) {
        setShopConfig(data.shopConfig);
        notify(
          'success',
          nextActive
            ? `Loja colocada no ar em /loja-pontos/${data.shopConfig.shop_key}!`
            : 'Loja pausada (offline). Visitantes verão o aviso de loja em preparação.'
        );
      } else {
        notify('error', data?.error || 'Erro ao alterar status da loja.');
      }
    } catch {
      notify('error', 'Erro de conexão ao alterar status da loja.');
    } finally {
      setTogglingShopActive(false);
    }
  };

  const handleCopyLink = async () => {
    if (!publicShopUrl) return;
    try {
      await navigator.clipboard.writeText(publicShopUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = publicShopUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedLink(true);
    notify('success', 'Link exclusivo da sua Loja de Pontos copiado!');
    setTimeout(() => setCopiedLink(false), 2400);
  };

  const uploadCompressedImage = async (file: File, maxDim: number, quality: number) => {
    const compressed = await compressImageFile(file, maxDim, quality);
    const fd = new FormData();
    fd.append('file', compressed);
    const res = await api('/api/upload', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.url) {
      throw new Error(data?.error || 'Falha ao enviar imagem.');
    }
    return String(data.url);
  };

  const handleUploadBanner = async (file: File) => {
    setUploadingBanner(true);
    try {
      const isGif =
        file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
      let url = '';
      if (isGif) {
        if (file.size > 6 * 1024 * 1024) {
          throw new Error(
            'GIF muito grande! Envie um GIF otimizado com no máximo 6MB.'
          );
        }
        const fd = new FormData();
        fd.append('file', file);
        fd.append('folder', 'points');
        const res = await api('/api/upload', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.url) {
          throw new Error(data?.error || 'Falha ao enviar GIF.');
        }
        url = String(data.url);
      } else {
        url = await uploadCompressedImage(file, 1600, 0.82);
      }
      setShopConfig((prev) => (prev ? { ...prev, banner_url: url } : prev));
      notify(
        'success',
        isGif
          ? 'Banner GIF animado enviado! Clique em Salvar Personalização.'
          : 'Banner enviado! Clique em Salvar Personalização.'
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao enviar banner.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleUploadItemImage = async (file: File) => {
    setUploadingItemImg(true);
    try {
      const url = await uploadCompressedImage(file, 900, 0.84);
      setItemImageUrl(url);
      notify('success', 'Imagem do item enviada!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao enviar imagem.');
    } finally {
      setUploadingItemImg(false);
    }
  };

  const handleSaveShopSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopConfig) return;
    setSavingSettings(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_shop_config',
          shop_title: shopConfig.shop_title,
          shop_subtitle: shopConfig.shop_subtitle,
          redeem_instructions: shopConfig.redeem_instructions,
          banner_url: shopConfig.banner_url,
          accent_color: shopConfig.accent_color,
          is_active: shopConfig.is_active,
          show_ranking: shopConfig.show_ranking,
          show_super_wins: shopConfig.show_super_wins,
          show_wheel_showcase: shopConfig.show_wheel_showcase !== false,
          show_feedbacks: shopConfig.show_feedbacks !== false,
          featured_wheel_id: shopConfig.featured_wheel_id || null,
          livepix_url: shopConfig.livepix_url || '',
          livepix_instructions: shopConfig.livepix_instructions || '',
          discord_invite_url: shopConfig.discord_invite_url || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.shopConfig) {
        setShopConfig(data.shopConfig);
        notify('success', 'Personalização da Loja salva!');
      } else {
        notify('error', data?.error || 'Erro ao salvar loja.');
      }
    } catch {
      notify('error', 'Erro de conexão ao salvar loja.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQuickWheelUpdate = async (patch: {
    featured_wheel_id?: string | null;
    show_wheel_showcase?: boolean;
  }) => {
    if (!shopConfig) return;
    setSavingWheelSelect(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_featured_wheel',
          ...patch,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.shopConfig) {
        setShopConfig(data.shopConfig);
        if (patch.show_wheel_showcase !== undefined) {
          notify(
            'success',
            patch.show_wheel_showcase
              ? 'Bloco da Roleta ativado na página da Loja!'
              : 'Bloco da Roleta ocultado na página da Loja.'
          );
        } else {
          notify('success', 'Roleta exibida na Loja atualizada!');
        }
      } else {
        notify('error', data?.error || 'Erro ao atualizar roleta da loja.');
      }
    } catch {
      notify('error', 'Erro de conexão ao atualizar roleta da loja.');
    } finally {
      setSavingWheelSelect(false);
    }
  };

  const resetItemForm = () => {
    setEditingItemId(null);
    setItemName('');
    setItemDesc('');
    setItemPrice('100');
    setItemBadge('');
    setItemStock('');
    setItemDailyLimit('');
    setItemVariants([]);
    setItemImageUrl('');
    setItemActive(true);
    setItemAllowSeal(true);
    setItemRewardType('item');
    setItemWheelId('');
    setItemSpinCount('1');
  };

  const handleStartEditItem = (item: PointsShopItem) => {
    setEditingItemId(item.id);
    setItemName(item.name);
    setItemDesc(item.description || '');
    setItemPrice(String(item.price_points));
    setItemBadge(item.badge_label || '');
    setItemStock(item.stock !== null && item.stock !== undefined ? String(item.stock) : '');
    setItemDailyLimit(
      item.daily_limit !== null && item.daily_limit !== undefined ? String(item.daily_limit) : ''
    );
    const existingVars = Array.isArray(item.variants) ? item.variants : [];
    setItemVariants(
      existingVars.map((v) => ({
        id: v.id,
        label: v.label,
        price_points: String(v.price_points),
        stock: v.stock !== null && v.stock !== undefined ? String(v.stock) : '',
      }))
    );
    setItemImageUrl(item.image_url || '');
    setItemActive(item.is_active !== false);
    setItemAllowSeal(item.allow_merchant_seal !== false);
    setItemRewardType(item.reward_type === 'wheel_spin' ? 'wheel_spin' : 'item');
    setItemWheelId(item.wheel_id || '');
    setItemSpinCount(String(Math.max(1, Number(item.spin_count || 1))));
  };

  const handleAddVariantDraft = () => {
    if (itemVariants.length >= 16) return;
    setItemVariants((prev) => [
      ...prev,
      {
        id: `var-${Date.now().toString(36)}-${prev.length + 1}`,
        label: '',
        price_points: prev.length === 0 ? itemPrice || '100' : '',
        stock: '',
      },
    ]);
  };

  const handleUpdateVariantDraft = (idx: number, patch: Partial<VariantDraft>) => {
    setItemVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const handleRemoveVariantDraft = (idx: number) => {
    setItemVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (itemRewardType === 'wheel_spin' && !itemWheelId) {
      notify('error', 'Selecione qual roleta será girada neste resgate.');
      return;
    }

    const preparedVariants: PointsShopItemVariant[] =
      itemRewardType === 'item'
        ? itemVariants
            .filter((v) => v.label.trim().length > 0)
            .map((v) => ({
              id: v.id,
              label: v.label.trim().slice(0, 48),
              price_points: Math.max(0, Math.trunc(Number(v.price_points) || 0)),
              stock: v.stock.trim() === '' ? null : Math.max(0, Math.trunc(Number(v.stock) || 0)),
            }))
        : [];

    if (itemRewardType === 'item' && itemVariants.length > 0 && preparedVariants.length === 0) {
      notify('error', 'Preencha o nome de pelo menos uma variação ou remova as variações vazias.');
      return;
    }

    const effectivePrice =
      preparedVariants.length > 0
        ? Math.min(...preparedVariants.map((v) => v.price_points))
        : Number(itemPrice);

    setSavingItem(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: editingItemId ? 'update_item' : 'create_item',
          ...(editingItemId ? { id: editingItemId } : {}),
          name: itemName,
          description: itemDesc,
          price_points: effectivePrice,
          badge_label: itemBadge,
          stock:
            preparedVariants.length > 0 || itemStock.trim() === '' ? null : Number(itemStock),
          daily_limit: itemDailyLimit.trim() === '' ? null : Number(itemDailyLimit),
          variants: preparedVariants,
          image_url: itemImageUrl,
          is_active: itemActive,
          allow_merchant_seal: itemAllowSeal,
          reward_type: itemRewardType,
          wheel_id: itemRewardType === 'wheel_spin' ? itemWheelId : null,
          spin_count:
            itemRewardType === 'wheel_spin'
              ? Math.max(1, Math.min(50, Math.trunc(Number(itemSpinCount) || 1)))
              : 1,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify('success', editingItemId ? 'Item atualizado!' : 'Item criado na Loja de Pontos!');
        resetItemForm();
        await loadShop();
      } else {
        notify('error', data?.error || 'Erro ao salvar item.');
      }
    } catch {
      notify('error', 'Erro de conexão ao salvar item.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleItemActive = async (item: PointsShopItem) => {
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_item',
          id: item.id,
          is_active: !item.is_active,
        }),
      });
      if (res.ok) {
        await loadShop();
        notify('success', item.is_active ? 'Item ocultado da loja pública.' : 'Item ativado na loja pública!');
      }
    } catch {
      notify('error', 'Erro ao alterar visibilidade.');
    }
  };

  const handleDuplicateItem = async (item: PointsShopItem) => {
    setDuplicatingId(item.id);
    try {
      const baseName = item.name.trim();
      const copyName =
        baseName.length + 8 <= 90 ? `${baseName} (Cópia)` : `${baseName.slice(0, 82)} (Cópia)`;
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_item',
          name: copyName,
          description: item.description || '',
          price_points: Number(item.price_points || 0),
          badge_label: item.badge_label || '',
          stock: item.stock !== undefined ? item.stock : null,
          daily_limit: item.daily_limit !== undefined ? item.daily_limit : null,
          variants: Array.isArray(item.variants) ? item.variants : [],
          image_url: item.image_url || '',
          is_active: item.is_active !== false,
          reward_type: item.reward_type === 'wheel_spin' ? 'wheel_spin' : 'item',
          wheel_id: item.reward_type === 'wheel_spin' ? item.wheel_id || null : null,
          spin_count: item.reward_type === 'wheel_spin' ? Number(item.spin_count || 1) : 1,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await loadShop();
        notify('success', `Item "${item.name}" duplicado!`);
      } else {
        notify('error', data?.error || 'Erro ao duplicar item.');
      }
    } catch {
      notify('error', 'Erro de conexão ao duplicar item.');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDeleteItem = async (item: PointsShopItem) => {
    if (!confirm(`Excluir o item "${item.name}" da Loja de Pontos?`)) return;
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_item', id: item.id }),
      });
      if (res.ok) {
        if (editingItemId === item.id) resetItemForm();
        await loadShop();
        notify('success', 'Item excluído da loja.');
      }
    } catch {
      notify('error', 'Erro ao excluir item.');
    }
  };

  const handleEnterReorderMode = () => {
    setReorderDraftIds(items.map((it) => it.id));
    setDraggingItemId(null);
    setDragOverItemId(null);
    setReorderMode(true);
  };

  const handleCancelReorderMode = () => {
    setReorderMode(false);
    setDraggingItemId(null);
    setDragOverItemId(null);
  };

  const moveDraftItem = (id: string, direction: 'up' | 'down' | 'top') => {
    setReorderDraftIds((prev) => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const next = [...prev];
      if (direction === 'top') {
        if (idx === 0) return prev;
        next.splice(idx, 1);
        next.unshift(id);
        return next;
      }
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= next.length) return prev;
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return next;
    });
  };

  const moveDraftItemByDrag = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setReorderDraftIds((prev) => {
      const fromIdx = prev.indexOf(sourceId);
      const toIdx = prev.indexOf(targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleSaveOrder = async () => {
    if (reorderDraftIds.length === 0) {
      setReorderMode(false);
      return;
    }
    setSavingOrder(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reorder_items',
          ordered_ids: reorderDraftIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await loadShop();
        setReorderMode(false);
        setDraggingItemId(null);
        setDragOverItemId(null);
        notify('success', 'Ordem de exposição da loja atualizada!');
      } else {
        notify('error', data?.error || 'Erro ao salvar ordem dos itens.');
      }
    } catch {
      notify('error', 'Erro de conexão ao salvar ordem dos itens.');
    } finally {
      setSavingOrder(false);
    }
  };

  const reorderDraftItems = useMemo(() => {
    if (!reorderMode) return [];
    const byId = new Map(items.map((it) => [it.id, it]));
    const ordered: PointsShopItem[] = [];
    const seen = new Set<string>();
    for (const id of reorderDraftIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        seen.add(id);
        ordered.push(found);
      }
    }
    for (const it of items) {
      if (!seen.has(it.id)) {
        seen.add(it.id);
        ordered.push(it);
      }
    }
    return ordered;
  }, [reorderMode, reorderDraftIds, items]);

  const hasOrderChanged = useMemo(() => {
    if (!reorderMode) return false;
    if (reorderDraftItems.length !== items.length) return true;
    return reorderDraftItems.some((it, idx) => items[idx]?.id !== it.id);
  }, [reorderMode, reorderDraftItems, items]);

  const itemPositionMap = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((it, idx) => map.set(it.id, idx + 1));
    return map;
  }, [items]);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemItemId || !redeemNick.trim()) {
      notify('error', 'Escolha o apoiador e o item para resgatar.');
      return;
    }
    const qty = Math.max(1, Math.min(50, Math.trunc(Number(redeemQuantity) || 1)));
    setRedeeming(true);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'redeem_item',
          item_id: redeemItemId,
          variant_id: selectedRedeemVariant?.id || null,
          quantity: qty,
          supporter_nick: redeemNick.trim(),
          note: redeemNote.trim(),
          status: redeemDeliveredNow ? 'delivered' : 'pending',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify('success', data?.message || 'Resgate registrado e pontos descontados!');
        setRedeemNote('');
        setRedeemQuantity('1');
        setRedeemDeliveredNow(false);
        setShowRedeem(false);
        await Promise.all([loadShop(), onRefreshPoints()]);
      } else {
        notify('error', data?.error || 'Não foi possível concluir o resgate.');
      }
    } catch {
      notify('error', 'Erro de conexão ao registrar resgate.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleUpdateRedemptionStatus = async (
    redemption: PointsShopRedemption,
    status: PointsShopRedemptionStatus,
    refund = false
  ) => {
    if (
      status === 'cancelled' &&
      refund &&
      !confirm(
        `Cancelar e estornar ${Number(redemption.price_points || 0).toLocaleString('pt-BR')} ${
          pointsConfig.currency_name
        } para ${redemption.supporter_nick} (e devolver +1 ao estoque se controlado)?`
      )
    ) {
      return;
    }
    setUpdatingRedemptionId(redemption.id);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_redemption_status',
          id: redemption.id,
          status,
          ...(refund ? { refund: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.redemption) {
        setRedemptions((prev) =>
          prev.map((r) => (r.id === redemption.id ? data.redemption : r))
        );
        if (refund) {
          notify(
            'success',
            `Resgate cancelado e estornado (${Number(data.refunded_points || 0).toLocaleString(
              'pt-BR'
            )} ${pointsConfig.currency_name} devolvidos${data.restocked ? ' + estoque reposto' : ''}).`
          );
          await loadShop();
          await onRefreshPoints();
        } else {
          const label =
            status === 'delivered'
              ? 'Entregue / Concluído'
              : status === 'cancelled'
              ? 'Cancelado'
              : 'Pendente';
          notify('success', `Resgate de ${redemption.supporter_nick} marcado como ${label}.`);
        }
      } else {
        notify('error', data?.error || 'Erro ao atualizar status.');
      }
    } catch {
      notify('error', 'Erro de conexão ao atualizar status.');
    } finally {
      setUpdatingRedemptionId(null);
    }
  };

  const handleSaveDeliveryCode = async (
    redemption: PointsShopRedemption,
    markDelivered: boolean
  ) => {
    const cleanCode = codeEditorValue.trim();
    if (markDelivered && !cleanCode) {
      notify('error', 'Digite ou cole o código de resgate antes de enviar.');
      return;
    }

    const nextStatus: PointsShopRedemptionStatus = markDelivered
      ? 'delivered'
      : redemption.status;

    setUpdatingRedemptionId(redemption.id);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_redemption_status',
          id: redemption.id,
          status: nextStatus,
          delivery_code: cleanCode || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.redemption) {
        setRedemptions((prev) =>
          prev.map((r) => (r.id === redemption.id ? data.redemption : r))
        );
        setCodeEditorId(null);
        setCodeEditorValue('');
        notify(
          'success',
          cleanCode
            ? markDelivered
              ? `Código enviado para a conta de ${redemption.supporter_nick} e marcado como Entregue!`
              : `Código de resgate salvo na conta de ${redemption.supporter_nick}!`
            : 'Código de resgate removido deste registro.'
        );
      } else {
        notify('error', data?.error || 'Erro ao salvar código de resgate.');
      }
    } catch {
      notify('error', 'Erro de conexão ao salvar código de resgate.');
    } finally {
      setUpdatingRedemptionId(null);
    }
  };

  const handleDeleteRedemption = async (redemption: PointsShopRedemption) => {
    if (!confirm(`Remover o registro de resgate "${redemption.item_name}" de ${redemption.supporter_nick}?`)) {
      return;
    }
    setUpdatingRedemptionId(redemption.id);
    try {
      const res = await api('/api/points/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_redemption', id: redemption.id }),
      });
      if (res.ok) {
        setRedemptions((prev) => prev.filter((r) => r.id !== redemption.id));
        notify('success', 'Registro removido do histórico de resgates.');
      }
    } catch {
      notify('error', 'Erro ao remover registro.');
    } finally {
      setUpdatingRedemptionId(null);
    }
  };

  const redemptionCounts = useMemo(() => {
    let pending = 0;
    let delivered = 0;
    let cancelled = 0;
    redemptions.forEach((r) => {
      if (r.status === 'delivered') delivered += 1;
      else if (r.status === 'cancelled') cancelled += 1;
      else pending += 1;
    });
    return { total: redemptions.length, pending, delivered, cancelled };
  }, [redemptions]);

  const filteredRedemptions = useMemo(() => {
    const q = redemptionSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return redemptions.filter((r) => {
      if (redemptionFilter !== 'all' && r.status !== redemptionFilter) return false;
      if (q) {
        const hay = `${r.supporter_nick} ${r.item_name} ${r.note || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [redemptions, redemptionFilter, redemptionSearch]);

  const renderCurrencyIcon = (size = 'w-4 h-4') =>
    pointsConfig.currency_icon_url?.trim() ? (
      <img
        src={pointsConfig.currency_icon_url}
        alt={pointsConfig.currency_name}
        className={`${size} object-contain inline-block shrink-0`}
      />
    ) : (
      <LycorisPetalIcon className={size} />
    );

  if (loading) {
    return (
      <div className="py-10 text-center text-xs text-zinc-400">
        Carregando sua Loja de Pontos...
      </div>
    );
  }

  const currencyStepDone = !isDraftKey && pointsConfig.currency_name.trim().length >= 2;
  const itemsStepDone = items.length > 0;

  return (
    <div className="space-y-5 pt-2">
      {/* Card de Configuração Inicial quando a Loja estiver OFFLINE */}
      {shopConfig && !shopConfig.is_active && (
        <div className="rounded-2xl bg-gradient-to-br from-amber-950/50 via-zinc-950/95 to-lycoris-950/40 border border-gothic-gold/55 p-4 sm:p-5 space-y-4 shadow-[0_0_35px_-14px_rgba(218,175,55,0.35)]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-950/85 border border-gothic-gold/60 text-gothic-gold text-[10px] font-bold uppercase tracking-wider">
                  <Power className="w-3 h-3" />
                  Loja Offline · Em Configuração
                </span>
              </div>
              <h3 className="font-serif text-base font-bold text-white">
                Configure sua loja antes de colocá-la no ar
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Toda nova loja começa desligada para evitar links genéricos e conflitos entre
                streamers. Defina o nome da sua moeda, cadastre seus prêmios e clique em{' '}
                <strong className="text-white">Colocar Loja no Ar</strong> quando estiver pronto.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Passo 1: Nome da Moeda & Link */}
            <div className="rounded-xl bg-black/55 border border-zinc-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center ${
                      currencyStepDone
                        ? 'bg-emerald-500/20 border border-emerald-500/60 text-emerald-300'
                        : 'bg-amber-950 border border-gothic-gold/60 text-gothic-gold'
                    }`}
                  >
                    {currencyStepDone ? '✓' : '1'}
                  </span>
                  Nome da sua Moeda
                </span>
                {currencyStepDone && (
                  <span className="text-[10px] font-semibold text-emerald-400">Definida</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={30}
                  value={onboardingCurrencyName}
                  onChange={(e) => setOnboardingCurrencyName(e.target.value)}
                  placeholder="Ex.: Lycoris, Rubis, Coins..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 focus:border-gothic-gold text-xs text-white placeholder-zinc-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={onboardingSaving || onboardingCurrencyName.trim().length < 2}
                  onClick={() => handleOnboardingSetup(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-gothic-gold/50 text-gothic-gold text-[11px] font-bold shrink-0"
                >
                  {onboardingSaving ? '...' : 'Salvar'}
                </button>
              </div>
              <p className="text-[10px] text-zinc-400 font-mono truncate">
                Link: <span className="text-gothic-gold">/loja-pontos/{previewCurrencySlug}</span>
              </p>
            </div>

            {/* Passo 2: Personalizar & 1º Item */}
            <div className="rounded-xl bg-black/55 border border-zinc-800/90 p-3.5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center ${
                        itemsStepDone
                          ? 'bg-emerald-500/20 border border-emerald-500/60 text-emerald-300'
                          : 'bg-zinc-900 border border-zinc-700 text-zinc-300'
                      }`}
                    >
                      {itemsStepDone ? '✓' : '2'}
                    </span>
                    Catálogo &amp; Visual
                  </span>
                  {itemsStepDone && (
                    <span className="text-[10px] font-semibold text-emerald-400">
                      {items.length} {items.length === 1 ? 'item' : 'itens'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 leading-snug">
                  {itemsStepDone
                    ? 'Você já tem prêmios cadastrados! Personalize o título ou banner se desejar.'
                    : 'Adicione pelo menos 1 prêmio ou giro de roleta no formulário abaixo e ajuste o visual.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShopSettings(true)}
                className="w-full py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5 text-gothic-gold" />
                Personalizar Título &amp; Banner
              </button>
            </div>

            {/* Passo 3: Publicar Loja */}
            <div className="rounded-xl bg-black/55 border border-lycoris-500/40 p-3.5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center bg-lycoris-950 border border-lycoris-500/60 text-lycoris-300">
                    3
                  </span>
                  Publicar para o Público
                </span>
                <p className="text-[11px] text-zinc-400 leading-snug">
                  Salva sua moeda, gera seu link exclusivo definitivo e libera a página para seus
                  apoiadores.
                </p>
              </div>
              <button
                type="button"
                disabled={onboardingSaving || onboardingCurrencyName.trim().length < 2}
                onClick={() => handleOnboardingSetup(true)}
                className="w-full py-2 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-md transition-all"
              >
                <Rocket className="w-3.5 h-3.5" />
                {onboardingSaving ? 'Publicando...' : 'Colocar Loja no Ar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barra do Link Público Exclusivo da Loja */}
      <div className="rounded-2xl bg-gradient-to-r from-lycoris-950/60 via-zinc-950/90 to-amber-950/30 border border-lycoris-500/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-gothic-gold" />
            <span className="text-xs font-bold text-white">
              Link Exclusivo da Sua Loja de Pontos
            </span>
            {shopConfig?.is_active ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase">
                Ativa
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold text-[10px] font-bold uppercase">
                Offline
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {shopConfig?.is_active && (
              <button
                type="button"
                disabled={togglingShopActive}
                onClick={() => handleToggleShopActive(false)}
                title="Pausar loja temporariamente (fica offline para o público)"
                className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 hover:border-amber-500/50 text-zinc-300 hover:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Power className="w-3.5 h-3.5" />
                {togglingShopActive ? '...' : 'Pausar Loja'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRedeem((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-amber-950/75 hover:bg-amber-900/80 border border-gothic-gold/55 text-gothic-gold text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Gift className="w-3.5 h-3.5" />
              Registrar Resgate
            </button>
            <button
              type="button"
              onClick={() => setShowShopSettings((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                showShopSettings
                  ? 'bg-lycoris-950/80 border-lycoris-500 text-lycoris-200'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              Personalizar Loja
            </button>
          </div>
        </div>

        <p className="text-[11px] text-zinc-400">
          Esta página é <strong>exclusiva da sua conta</strong> (o final do link acompanha
          automaticamente o nome da sua moeda) e mostra seu catálogo, consulta de pontos, ranking,
          roleta ao vivo e feedbacks. Os apoiadores podem resgatar direto pela carteira ou você pode
          lançar manualmente em <strong>Registrar Resgate</strong>.
        </p>

        {isDraftKey && !shopConfig?.is_active ? (
          <div className="rounded-xl bg-black/50 border border-dashed border-zinc-700 px-3.5 py-2.5 text-xs text-zinc-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              Seu link exclusivo será gerado automaticamente assim que você definir o{' '}
              <strong className="text-gothic-gold">Nome da sua Moeda</strong> no Passo 1 acima.
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <input
              readOnly
              value={publicShopUrl}
              className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono rounded-xl bg-black/60 border border-zinc-800 text-zinc-200 truncate"
            />
            <button
              type="button"
              onClick={handleCopyLink}
              className="px-3.5 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Copiado!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copiar Link
                </>
              )}
            </button>
            {publicShopUrl && (
              <a
                href={publicShopUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 text-gothic-gold" />
                Abrir Loja
              </a>
            )}
          </div>
        )}

        {/* Seletor rápido da Roleta exibida no bloco central da Loja */}
        {shopConfig && (
          <div className="pt-2.5 border-t border-zinc-800/70 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Disc3 className="w-4 h-4 text-lycoris-400 shrink-0" />
              <div className="min-w-0">
                <span className="block text-xs font-bold text-white">
                  Roleta no Bloco Central da Loja
                </span>
                <span className="block text-[10px] text-zinc-400">
                  Mostra todos os itens entre o Rank e Superprêmios — quando qualquer roleta girar, ela entra ao vivo com o resultado.
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {wheels.length === 0 ? (
                <span className="text-[11px] text-zinc-500 italic">
                  Nenhuma roleta criada ainda
                </span>
              ) : (
                <>
                  <select
                    disabled={savingWheelSelect}
                    value={shopConfig.featured_wheel_id || ''}
                    onChange={(e) =>
                      handleQuickWheelUpdate({
                        featured_wheel_id: e.target.value || null,
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-700 hover:border-lycoris-500/70 text-xs text-zinc-100 focus:outline-none focus:border-lycoris-500 disabled:opacity-50 max-w-[240px]"
                  >
                    <option value="">
                      Automático ({wheels[0]?.title || 'Primeira roleta'})
                    </option>
                    {wheels.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title} ({w.slice_count} itens)
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={savingWheelSelect}
                    onClick={() =>
                      handleQuickWheelUpdate({
                        show_wheel_showcase: shopConfig.show_wheel_showcase === false,
                      })
                    }
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50 ${
                      shopConfig.show_wheel_showcase !== false
                        ? 'bg-emerald-950/75 border-emerald-500/45 text-emerald-300 hover:bg-emerald-900/70'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {shopConfig.show_wheel_showcase !== false ? (
                      <>
                        <Eye className="w-3.5 h-3.5" /> Visível
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" /> Oculto
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Painel de Resgate feito pelo Streamer (baixa de pontos com busca rápida) */}
      {showRedeem && (
        <form
          onSubmit={handleRedeem}
          className="rounded-2xl bg-amber-950/20 border border-gothic-gold/45 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-gothic-gold inline-flex items-center gap-1.5">
              <Gift className="w-4 h-4" />
              Registrar Resgate (Desconta Pontos do Apoiador)
            </span>
            <button
              type="button"
              onClick={() => setShowRedeem(false)}
              className="p-1 rounded-lg text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-start">
            {/* Combobox pesquisável: Apoiador */}
            <div className="relative">
              <label className="block text-[11px] text-zinc-400 mb-1">Apoiador *</label>
              {selectedRedeemSupporter ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950 border border-gothic-gold/60 text-xs">
                  <div className="min-w-0 truncate">
                    <span className="font-bold text-white">
                      {selectedRedeemSupporter.display_nick}
                    </span>
                    <span className="ml-1.5 font-mono text-[11px] text-gothic-gold">
                      ({Number(selectedRedeemSupporter.balance || 0).toLocaleString('pt-BR')})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRedeemNick('');
                      setRedeemUserSearch('');
                      setRedeemUserOpen(true);
                    }}
                    title="Trocar apoiador"
                    className="text-zinc-400 hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={redeemUserSearch}
                    onFocus={() => setRedeemUserOpen(true)}
                    onBlur={() => setTimeout(() => setRedeemUserOpen(false), 160)}
                    onChange={(e) => {
                      setRedeemUserSearch(e.target.value);
                      setRedeemUserOpen(true);
                    }}
                    placeholder={`Buscar entre ${supporters.length} apoiadores...`}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
                  />
                  {redeemUserOpen && (
                    <div className="absolute z-30 mt-1 w-full rounded-xl bg-zinc-950 border border-zinc-700 shadow-2xl max-h-52 overflow-y-auto divide-y divide-zinc-800/70">
                      {filteredRedeemSupporters.length === 0 ? (
                        <div className="px-3 py-3 text-[11px] text-zinc-500 text-center">
                          Nenhum apoiador encontrado.
                        </div>
                      ) : (
                        filteredRedeemSupporters.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setRedeemNick(s.display_nick);
                              setRedeemUserSearch('');
                              setRedeemUserOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-zinc-900 flex items-center justify-between gap-2 text-xs transition-colors"
                          >
                            <span className="font-semibold text-zinc-100 truncate">
                              {s.display_nick}
                            </span>
                            <span className="font-mono text-[11px] text-gothic-gold shrink-0">
                              {Number(s.balance || 0).toLocaleString('pt-BR')}
                            </span>
                          </button>
                        ))
                      )}
                      {supporters.length > filteredRedeemSupporters.length && !redeemUserSearch.trim() && (
                        <div className="px-3 py-1.5 text-[10px] text-zinc-500 text-center bg-black/40">
                          Digite para filtrar todos os {supporters.length} apoiadores
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Combobox pesquisável: Item resgatado */}
            <div className="relative">
              <label className="block text-[11px] text-zinc-400 mb-1">Item resgatado *</label>
              {selectedRedeemItem ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950 border border-gothic-gold/60 text-xs">
                  <div className="min-w-0 truncate">
                    <span className="font-bold text-white">
                      {selectedRedeemItem.name}
                      {selectedRedeemVariant ? ` — ${selectedRedeemVariant.label}` : ''}
                    </span>
                    <span className="ml-1.5 font-mono text-[11px] text-gothic-gold">
                      (
                      {Number(
                        selectedRedeemVariant
                          ? selectedRedeemVariant.price_points
                          : selectedRedeemItem.price_points || 0
                      ).toLocaleString('pt-BR')}
                      )
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRedeemItemId('');
                      setRedeemVariantId('');
                      setRedeemItemSearch('');
                      setRedeemItemOpen(true);
                    }}
                    title="Trocar item"
                    className="text-zinc-400 hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={redeemItemSearch}
                    onFocus={() => setRedeemItemOpen(true)}
                    onBlur={() => setTimeout(() => setRedeemItemOpen(false), 160)}
                    onChange={(e) => {
                      setRedeemItemSearch(e.target.value);
                      setRedeemItemOpen(true);
                    }}
                    placeholder={`Buscar entre ${items.length} itens...`}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
                  />
                  {redeemItemOpen && (
                    <div className="absolute z-30 mt-1 w-full rounded-xl bg-zinc-950 border border-zinc-700 shadow-2xl max-h-52 overflow-y-auto divide-y divide-zinc-800/70">
                      {filteredRedeemItems.length === 0 ? (
                        <div className="px-3 py-3 text-[11px] text-zinc-500 text-center">
                          Nenhum item encontrado.
                        </div>
                      ) : (
                        filteredRedeemItems.map((it) => {
                          const itVars =
                            it.reward_type !== 'wheel_spin' && Array.isArray(it.variants)
                              ? it.variants
                              : [];
                          const soldOut =
                            itVars.length > 0
                              ? itVars.every(
                                  (v) => v.stock !== null && v.stock !== undefined && v.stock <= 0
                                )
                              : it.stock !== null && it.stock !== undefined && it.stock <= 0;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              disabled={soldOut}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                if (soldOut) return;
                                setRedeemItemId(it.id);
                                setRedeemItemSearch('');
                                setRedeemItemOpen(false);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-zinc-900 disabled:opacity-40 flex items-center justify-between gap-2 text-xs transition-colors"
                            >
                              <span className="font-semibold text-zinc-100 truncate">
                                {it.name}
                                {itVars.length > 0 && (
                                  <span className="ml-1 text-[10px] text-zinc-400">
                                    ({itVars.length} opções)
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-[11px] text-gothic-gold shrink-0">
                                {soldOut
                                  ? 'Esgotado'
                                  : itVars.length > 0
                                  ? `${Math.min(...itVars.map((v) => v.price_points)).toLocaleString('pt-BR')}+`
                                  : Number(it.price_points || 0).toLocaleString('pt-BR')}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Observação (opcional)</label>
              <input
                type="text"
                maxLength={120}
                placeholder="Ex: Entregue no Discord"
                value={redeemNote}
                onChange={(e) => setRedeemNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-gothic-gold"
              />
            </div>

            <div className="pt-0 md:pt-5 space-y-2">
              {(() => {
                const unitPrice = selectedRedeemVariant
                  ? Number(selectedRedeemVariant.price_points || 0)
                  : Number(selectedRedeemItem?.price_points || 0);
                const qty = Math.max(1, Math.min(50, Math.trunc(Number(redeemQuantity) || 1)));
                const totalNeeded = unitPrice * qty;
                return (
                  <button
                    type="submit"
                    disabled={
                      redeeming ||
                      !selectedRedeemSupporter ||
                      !selectedRedeemItem ||
                      Number(selectedRedeemSupporter.balance || 0) < totalNeeded
                    }
                    className="w-full py-2 px-4 rounded-xl bg-gothic-gold hover:brightness-110 disabled:opacity-45 text-black text-xs font-extrabold transition-all"
                  >
                    {redeeming ? 'Resgatando...' : 'Confirmar Resgate'}
                  </button>
                );
              })()}
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={redeemDeliveredNow}
                  onChange={(e) => setRedeemDeliveredNow(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-500 rounded cursor-pointer"
                />
                <span>Marcar como já entregue</span>
              </label>
            </div>
          </div>

          {/* Seletor de Variação + Quantidade quando um item está selecionado */}
          {selectedRedeemItem && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {selectedRedeemVariants.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-400 font-semibold">Variação:</span>
                  {selectedRedeemVariants.map((v) => {
                    const vSoldOut = v.stock !== null && v.stock !== undefined && v.stock <= 0;
                    const active = selectedRedeemVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={vSoldOut}
                        onClick={() => setRedeemVariantId(v.id)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors disabled:opacity-35 ${
                          active
                            ? 'bg-lycoris-600/30 border-gothic-gold text-white'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                        }`}
                      >
                        {v.label} · {Number(v.price_points || 0).toLocaleString('pt-BR')}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="inline-flex items-center gap-2">
                <label className="text-[11px] text-zinc-400 font-semibold">Quantidade:</label>
                <input
                  type="number"
                  min={1}
                  max={
                    selectedRedeemItem.reward_type === 'wheel_spin'
                      ? Math.max(1, Math.floor(50 / Math.max(1, Number(selectedRedeemItem.spin_count || 1))))
                      : 20
                  }
                  value={redeemQuantity}
                  onChange={(e) => setRedeemQuantity(e.target.value)}
                  className="w-16 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-center text-white focus:outline-none focus:border-gothic-gold"
                />
                {selectedRedeemItem.reward_type === 'wheel_spin' && (
                  <span className="text-[11px] font-mono text-lycoris-300 font-bold">
                    = {Math.max(1, Math.trunc(Number(redeemQuantity) || 1)) * Math.max(1, Number(selectedRedeemItem.spin_count || 1))} giro(s)
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Resumo instantâneo de saldo após o resgate */}
          {selectedRedeemSupporter && selectedRedeemItem && (() => {
            const bal = Number(selectedRedeemSupporter.balance || 0);
            const unitPrice = selectedRedeemVariant
              ? Number(selectedRedeemVariant.price_points || 0)
              : Number(selectedRedeemItem.price_points || 0);
            const qty = Math.max(1, Math.min(50, Math.trunc(Number(redeemQuantity) || 1)));
            const price = unitPrice * qty;
            const after = bal - price;
            const label = selectedRedeemVariant
              ? `${selectedRedeemItem.name} — ${selectedRedeemVariant.label}`
              : selectedRedeemItem.name;
            return (
              <div
                className={`rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 border ${
                  after >= 0
                    ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                    : 'bg-red-950/35 border-red-500/40 text-red-200'
                }`}
              >
                <span>
                  {after >= 0 ? (
                    <>
                      <strong>{selectedRedeemSupporter.display_nick}</strong> tem saldo suficiente
                      para <strong>{label}{qty > 1 ? ` (${qty}×)` : ''}</strong>{' '}
                      <span className="font-mono">({price.toLocaleString('pt-BR')})</span>.
                    </>
                  ) : (
                    <>
                      Saldo insuficiente para <strong>{selectedRedeemSupporter.display_nick}</strong>{' '}
                      (faltam{' '}
                      <strong className="font-mono">
                        {Math.abs(after).toLocaleString('pt-BR')} {pointsConfig.currency_name}
                      </strong>
                      ).
                    </>
                  )}
                </span>
                {after >= 0 && (
                  <span className="font-mono font-bold text-gothic-gold">
                    Saldo após resgate: {after.toLocaleString('pt-BR')} {pointsConfig.currency_name}
                  </span>
                )}
              </div>
            );
          })()}
        </form>
      )}

      {/* Personalização da Loja */}
      {showShopSettings && shopConfig && (
        <form
          onSubmit={handleSaveShopSettings}
          className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
              Personalizar Página Pública da Loja
            </span>
            <button
              type="button"
              onClick={() => setShowShopSettings(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Título da Loja</label>
              <input
                type="text"
                maxLength={80}
                value={shopConfig.shop_title}
                onChange={(e) => setShopConfig({ ...shopConfig, shop_title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Subtítulo</label>
              <input
                type="text"
                maxLength={220}
                value={shopConfig.shop_subtitle}
                onChange={(e) => setShopConfig({ ...shopConfig, shop_subtitle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Cor de Destaque</label>
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800">
                <input
                  type="color"
                  value={shopConfig.accent_color || '#E11D48'}
                  onChange={(e) =>
                    setShopConfig({ ...shopConfig, accent_color: e.target.value.toUpperCase() })
                  }
                  className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                />
                <span className="text-xs font-mono text-zinc-300">
                  {shopConfig.accent_color || '#E11D48'}
                </span>
              </div>
            </div>
          </div>

          {/* Links externos: LivePix (Depositar Moeda) & Convite do Discord */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] text-emerald-300 font-semibold mb-1">
                Link do LivePix (botão &ldquo;Depositar {pointsConfig.currency_name}&rdquo;)
              </label>
              <input
                type="url"
                maxLength={400}
                placeholder="https://livepix.gg/seunick"
                value={shopConfig.livepix_url || ''}
                onChange={(e) => setShopConfig({ ...shopConfig, livepix_url: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[10px] text-zinc-500 mt-1">
                Exibido apenas para quem tem carteira conectada. Deixe vazio para ocultar o botão.
              </p>
            </div>

            <div>
              <label className="block text-[11px] text-indigo-300 font-semibold mb-1">
                Link de Convite do Discord (botão público)
              </label>
              <input
                type="url"
                maxLength={400}
                placeholder="https://discord.gg/seuservidor"
                value={shopConfig.discord_invite_url || ''}
                onChange={(e) =>
                  setShopConfig({ ...shopConfig, discord_invite_url: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[10px] text-zinc-500 mt-1">
                Visível para todos os visitantes (com ou sem login). Deixe vazio para ocultar.
              </p>
            </div>
          </div>

          {Boolean(shopConfig.livepix_url?.trim()) && (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Observação extra no modal &ldquo;Depositar {pointsConfig.currency_name}&rdquo; (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Ex.: Os pontos caem automaticamente em até 1 minuto após o PIX!"
                value={shopConfig.livepix_instructions || ''}
                onChange={(e) =>
                  setShopConfig({ ...shopConfig, livepix_instructions: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500 resize-none"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Banner da Loja (opcional)</label>
            <div className="flex items-center gap-2">
                <input
                  type="url"
                  placeholder="URL da imagem/GIF ou envie um arquivo"
                  value={shopConfig.banner_url || ''}
                  onChange={(e) => setShopConfig({ ...shopConfig, banner_url: e.target.value })}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
                />
                <label className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 hover:border-lycoris-500 text-xs text-zinc-200 cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                  <Upload className="w-3.5 h-3.5 text-lycoris-400" />
                  {uploadingBanner ? '...' : 'Foto / GIF'}
                  <input
                    type="file"
                    accept="image/*,image/gif"
                    disabled={uploadingBanner}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadBanner(f);
                      e.target.value = '';
                    }}
                  />
                </label>
            </div>
            <p className="text-[10px] text-zinc-500 mt-1">
              Aceita PNG, JPG, WebP ou GIF animado otimizado (máx. 6MB).
            </p>
          </div>

          {wheels.length > 0 && (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Roleta exibida no Bloco Central (entre Rank de Pontos e Superprêmios)
              </label>
              <select
                value={shopConfig.featured_wheel_id || ''}
                onChange={(e) =>
                  setShopConfig({
                    ...shopConfig,
                    featured_wheel_id: e.target.value || null,
                  })
                }
                className="w-full md:w-1/2 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-lycoris-500"
              >
                <option value="">
                  Automático ({wheels[0]?.title || 'Primeira roleta'})
                </option>
                {wheels.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title} ({w.slice_count} itens)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shopConfig.is_active !== false}
                  onChange={(e) => setShopConfig({ ...shopConfig, is_active: e.target.checked })}
                  className="w-3.5 h-3.5 accent-emerald-500 rounded"
                />
                <span>Loja pública ativa</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shopConfig.show_ranking !== false}
                  onChange={(e) => setShopConfig({ ...shopConfig, show_ranking: e.target.checked })}
                  className="w-3.5 h-3.5 accent-amber-400 rounded"
                />
                <span>Exibir Rank de Pontos</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shopConfig.show_wheel_showcase !== false}
                  onChange={(e) =>
                    setShopConfig({ ...shopConfig, show_wheel_showcase: e.target.checked })
                  }
                  className="w-3.5 h-3.5 accent-lycoris-500 rounded"
                />
                <span>Exibir Roleta ao Vivo</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shopConfig.show_super_wins !== false}
                  onChange={(e) =>
                    setShopConfig({ ...shopConfig, show_super_wins: e.target.checked })
                  }
                  className="w-3.5 h-3.5 accent-cyan-400 rounded"
                />
                <span>Exibir Últimos Superprêmios</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-bold"
            >
              {savingSettings ? 'Salvando...' : 'Salvar Personalização'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-abas da Loja de Pontos (Catálogo / Feedbacks / Contas / Histórico) */}
      <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 w-full sm:w-auto rounded-2xl bg-zinc-950/90 border border-zinc-800 p-1.5">
        {(
          [
            {
              id: 'catalog' as const,
              label: 'Catálogo',
              count: items.length,
              pending: 0,
              icon: ShoppingBag,
              activeCls:
                'bg-gradient-to-r from-lycoris-600 to-amber-600 text-white shadow-md shadow-lycoris-900/40',
            },
            {
              id: 'feedbacks' as const,
              label: 'Feedbacks',
              count: feedbacks.length,
              pending: 0,
              icon: MessageSquare,
              activeCls:
                'bg-gradient-to-r from-lycoris-600 to-rose-600 text-white shadow-md shadow-lycoris-900/40',
            },
            {
              id: 'accounts' as const,
              label: 'Contas',
              count: accountsSummary.total,
              pending: accountsSummary.pending,
              icon: Users,
              activeCls:
                'bg-gradient-to-r from-lycoris-600 to-amber-600 text-white shadow-md shadow-lycoris-900/40',
            },
            {
              id: 'history' as const,
              label: 'Histórico',
              count: redemptionCounts.total,
              pending: redemptionCounts.pending,
              icon: History,
              activeCls:
                'bg-gradient-to-r from-lycoris-600 to-amber-600 text-white shadow-md shadow-lycoris-900/40',
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = shopSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setShopSubTab(tab.id)}
              className={`px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                isActive
                  ? tab.activeCls
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-900/80'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              <span
                className={`text-[10px] font-mono ${
                  isActive ? 'text-white/90' : 'text-zinc-500'
                }`}
              >
                ({tab.count})
              </span>
              {tab.pending > 0 && (
                <span
                  title={`${tab.pending} pendência(s)`}
                  className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-black leading-none"
                >
                  {tab.pending}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Grade principal: Formulário de Item + Catálogo */}
      {shopSubTab === 'catalog' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lycoris-tab-panel">
        {/* Formulário: Criar / Editar Item */}
        <form
          onSubmit={handleSaveItem}
          className={`lg:col-span-5 rounded-2xl bg-zinc-900/70 border p-5 space-y-3.5 h-fit ${
            editingItemId ? 'border-gothic-gold/60' : 'border-zinc-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-lycoris-400" />
              {editingItemId ? 'Editar Item da Loja' : 'Novo Item na Loja'}
            </h3>
            {editingItemId && (
              <button
                type="button"
                onClick={resetItemForm}
                className="text-[11px] text-zinc-400 hover:text-white underline"
              >
                Cancelar edição
              </button>
            )}
          </div>

          {/* Tipo de Recompensa: Produto Comum vs Giro na Roleta */}
          <div className="space-y-2">
            <label className="block text-[11px] text-zinc-400">Tipo de Recompensa</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setItemRewardType('item')}
                className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  itemRewardType === 'item'
                    ? 'bg-zinc-800 border-gothic-gold/60 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Gift className="w-3.5 h-3.5 text-gothic-gold" />
                Prêmio / Produto
              </button>
              <button
                type="button"
                onClick={() => {
                  setItemRewardType('wheel_spin');
                  if (!itemWheelId && wheels.length > 0) {
                    setItemWheelId(wheels[0].id);
                  }
                  if (!itemBadge.trim()) {
                    setItemBadge('Roleta');
                  }
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  itemRewardType === 'wheel_spin'
                    ? 'bg-lycoris-950/80 border-lycoris-500 text-lycoris-100 shadow-[0_0_16px_-4px_rgba(225,29,72,0.55)]'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5 text-lycoris-400" />
                Giro na Roleta
              </button>
            </div>

            {itemRewardType === 'wheel_spin' && (
              <div className="rounded-xl bg-lycoris-950/30 border border-lycoris-500/40 p-3 space-y-2.5">
                {wheels.length === 0 ? (
                  <p className="text-[11px] text-amber-300">
                    Você ainda não criou nenhuma roleta na aba Wheel of Fortune. Crie uma roleta
                    primeiro para vincular aqui.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-lycoris-200 font-semibold mb-1">
                          Qual roleta girar? *
                        </label>
                        <select
                          required
                          value={itemWheelId}
                          onChange={(e) => setItemWheelId(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg bg-zinc-950 border border-lycoris-500/40 text-xs text-white focus:outline-none focus:border-lycoris-400"
                        >
                          <option value="">Selecione uma roleta...</option>
                          {wheels.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.title} ({w.slice_count} fatias)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-lycoris-200 font-semibold mb-1">
                          Giros (1–50)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          required
                          value={itemSpinCount}
                          onChange={(e) => setItemSpinCount(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg bg-zinc-950 border border-lycoris-500/40 text-xs font-mono text-gothic-gold focus:outline-none focus:border-gothic-gold"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-zinc-300 leading-relaxed">
                      Ao resgatar este item (pelo usuário na loja ou no botão Resgatar), a roleta
                      escolhida <strong>gira automaticamente ao vivo</strong> com o nick do
                      apoiador (acima de 10 giros ativa o Multi-Giro Gacha!).
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Nome do Item *</label>
            <input
              required
              maxLength={90}
              placeholder={
                itemRewardType === 'wheel_spin'
                  ? 'Ex: 1 Giro na Roleta de Prêmios, Pacote 5 Giros...'
                  : 'Ex: Caneca Exclusiva, VIP 1 Mês, Escolher Jogo...'
              }
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Preço ({pointsConfig.currency_name}) *
              </label>
              <input
                required={itemRewardType === 'wheel_spin' || itemVariants.length === 0}
                disabled={itemRewardType === 'item' && itemVariants.length > 0}
                type="number"
                min={0}
                step={1}
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono font-bold text-gothic-gold focus:outline-none focus:border-gothic-gold disabled:opacity-45"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Estoque total (vazio = ∞)
              </label>
              <input
                disabled={itemRewardType === 'item' && itemVariants.length > 0}
                type="number"
                min={0}
                step={1}
                placeholder="Ilimitado"
                value={itemStock}
                onChange={(e) => setItemStock(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500 disabled:opacity-45"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {itemRewardType === 'wheel_spin'
                  ? 'Limite giros/dia (vazio = ∞)'
                  : 'Limite por dia (vazio = ∞)'}
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                step={1}
                placeholder="Ilimitado"
                value={itemDailyLimit}
                onChange={(e) => setItemDailyLimit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-amber-200 placeholder-zinc-600 focus:outline-none focus:border-gothic-gold"
              />
            </div>
          </div>

          {itemRewardType === 'wheel_spin' && (
            <p className="text-[10px] text-zinc-400 -mt-1.5">
              O apoiador poderá escolher a <strong>quantidade de giros</strong> (ex.: 4× = 2.000{' '}
              {pointsConfig.currency_name}) respeitando o limite diário (reinicia às 00h BRT).
            </p>
          )}

          {/* Variações do Produto (ex.: Gift Card R$15, R$30, R$50, R$100 em um só card) */}
          {itemRewardType === 'item' && (
            <div className="rounded-xl bg-zinc-950/75 border border-zinc-800/90 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-gothic-gold" />
                  Variações do Produto ({itemVariants.length})
                </span>
                <button
                  type="button"
                  disabled={itemVariants.length >= 16}
                  onClick={handleAddVariantDraft}
                  className="px-2.5 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900/70 disabled:opacity-40 border border-gothic-gold/50 text-gothic-gold text-[10px] font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Adicionar Variação
                </button>
              </div>

              {itemVariants.length === 0 ? (
                <p className="text-[10px] text-zinc-500 leading-relaxed">
                  Opcional — use para unificar opções com preços diferentes em um único card (ex.:{' '}
                  <strong className="text-zinc-300">R$15</strong>,{' '}
                  <strong className="text-zinc-300">R$30</strong>,{' '}
                  <strong className="text-zinc-300">R$50</strong>,{' '}
                  <strong className="text-zinc-300">R$100</strong>).
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-[10px] text-amber-300/90">
                    Preço e estoque definidos por variação abaixo (o card exibirá todas as opções
                    unificadas).
                  </p>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {itemVariants.map((v, idx) => (
                      <div key={v.id} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          required
                          maxLength={48}
                          placeholder="Ex: R$50"
                          value={v.label}
                          onChange={(e) =>
                            handleUpdateVariantDraft(idx, { label: e.target.value })
                          }
                          className="col-span-5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                        />
                        <input
                          type="number"
                          required
                          min={0}
                          step={1}
                          placeholder="Pontos"
                          value={v.price_points}
                          onChange={(e) =>
                            handleUpdateVariantDraft(idx, { price_points: e.target.value })
                          }
                          className="col-span-3 px-2 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-mono font-bold text-gothic-gold placeholder-zinc-600 focus:outline-none focus:border-gothic-gold"
                        />
                        <input
                          type="number"
                          min={0}
                          step={1}
                          placeholder="Est. ∞"
                          value={v.stock}
                          onChange={(e) =>
                            handleUpdateVariantDraft(idx, { stock: e.target.value })
                          }
                          className="col-span-3 px-2 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveVariantDraft(idx)}
                          title="Remover variação"
                          className="col-span-1 p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/70 border border-zinc-800 text-zinc-400 hover:text-red-400 flex items-center justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Tag / Categoria (opcional)
            </label>
            <input
              type="text"
              maxLength={28}
              placeholder="Ex: Físico, VIP, Live, Digital"
              value={itemBadge}
              onChange={(e) => setItemBadge(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Descrição</label>
            <textarea
              rows={2}
              maxLength={360}
              placeholder="Explique o que a pessoa ganha ao resgatar este item..."
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500 resize-none"
            />
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Foto do Item (opcional)</label>
            <div className="flex items-center gap-2">
              <input
                type="url"
                placeholder="URL da foto ou envie abaixo"
                value={itemImageUrl}
                onChange={(e) => setItemImageUrl(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
              />
              <label className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 hover:border-lycoris-500 text-xs text-zinc-200 cursor-pointer inline-flex items-center gap-1 shrink-0">
                <Upload className="w-3.5 h-3.5 text-lycoris-400" />
                {uploadingItemImg ? '...' : 'Foto'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingItemImg}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadItemImage(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {itemImageUrl && (
              <div className="mt-2 relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-800">
                <img src={itemImageUrl} alt="Prévia" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setItemImageUrl('')}
                  className="absolute top-1 right-1 p-0.5 rounded bg-black/75 text-zinc-300 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={itemActive}
              onChange={(e) => setItemActive(e.target.checked)}
              className="w-3.5 h-3.5 accent-emerald-500 rounded"
            />
            <span>Visível na loja pública</span>
          </label>

          <button
            type="submit"
            disabled={savingItem}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-bold shadow-md transition-all"
          >
            {savingItem
              ? 'Salvando...'
              : editingItemId
              ? 'Salvar Alterações do Item'
              : 'Adicionar Item à Loja'}
          </button>
        </form>

        {/* Lista de Itens Cadastrados */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                <Package className="w-4 h-4 text-gothic-gold" />
                Itens no Catálogo ({reorderMode ? items.length : filteredAdminItems.length}
                {!reorderMode && filteredAdminItems.length !== items.length
                  ? ` de ${items.length}`
                  : ''}
                )
              </h3>
              {items.length > 1 && !reorderMode && (
                <button
                  type="button"
                  onClick={handleEnterReorderMode}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/40 hover:border-gothic-gold/70 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  Mudar Ordem
                </button>
              )}
            </div>

            {items.length > 0 && !reorderMode && (
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Buscar item..."
                  className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
                {adminSearch && (
                  <button
                    type="button"
                    onClick={() => setAdminSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {!reorderMode && adminCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAdminCategory('all')}
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold transition-colors ${
                  adminCategory === 'all'
                    ? 'bg-lycoris-600 border-lycoris-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                Todos ({items.length})
              </button>
              {adminCategories.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setAdminCategory(cat.key)}
                  className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold transition-colors ${
                    adminCategory === cat.key
                      ? 'bg-lycoris-600 border-lycoris-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat.label} ({cat.count})
                </button>
              ))}
            </div>
          )}

          {reorderMode ? (
            <div className="rounded-2xl bg-zinc-950/90 border border-gothic-gold/40 p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-zinc-800/80">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-gothic-gold flex items-center gap-1.5">
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    Ordem de Exposição na Loja
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Use as setas <span className="text-zinc-200 font-semibold">↑ ↓</span> (ou arraste no PC) para definir quais itens aparecem primeiro.
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={savingOrder}
                    onClick={handleCancelReorderMode}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-300 text-xs font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={savingOrder || !hasOrderChanged}
                    onClick={handleSaveOrder}
                    className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingOrder ? 'Salvando...' : 'Salvar Ordem'}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {reorderDraftItems.map((item, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === reorderDraftItems.length - 1;
                  const isDragging = draggingItemId === item.id;
                  const isDragOver = dragOverItemId === item.id && draggingItemId !== item.id;
                  const variants =
                    item.reward_type !== 'wheel_spin' && Array.isArray(item.variants)
                      ? item.variants
                      : [];
                  const hasVariants = variants.length > 0;
                  const minPrice = hasVariants
                    ? Math.min(...variants.map((v) => Number(v.price_points || 0)))
                    : Number(item.price_points || 0);
                  const maxPrice = hasVariants
                    ? Math.max(...variants.map((v) => Number(v.price_points || 0)))
                    : minPrice;

                  return (
                    <div
                      key={item.id}
                      draggable={!savingOrder}
                      onDragStart={(e) => {
                        setDraggingItemId(item.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', item.id);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverItemId !== item.id) {
                          setDragOverItemId(item.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverItemId === item.id) {
                          setDragOverItemId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const sourceId = draggingItemId || e.dataTransfer.getData('text/plain');
                        if (sourceId && sourceId !== item.id) {
                          moveDraftItemByDrag(sourceId, item.id);
                        }
                        setDraggingItemId(null);
                        setDragOverItemId(null);
                      }}
                      onDragEnd={() => {
                        setDraggingItemId(null);
                        setDragOverItemId(null);
                      }}
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-2.5 transition-all select-none ${
                        isDragging
                          ? 'opacity-45 border-lycoris-500 bg-lycoris-950/30'
                          : isDragOver
                          ? 'border-gothic-gold bg-amber-950/25 shadow-[0_0_16px_rgba(218,175,55,0.2)]'
                          : 'border-zinc-800 bg-black/50 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="hidden sm:flex items-center text-zinc-600 cursor-grab active:cursor-grabbing shrink-0">
                          <GripVertical className="w-4 h-4" />
                        </div>

                        <span
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center font-mono text-[11px] font-extrabold shrink-0 ${
                            idx === 0
                              ? 'bg-amber-950/80 border-gothic-gold/60 text-gothic-gold'
                              : idx < 3
                              ? 'bg-lycoris-950/70 border-lycoris-500/45 text-lycoris-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                          }`}
                        >
                          #{idx + 1}
                        </span>

                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-10 h-10 rounded-lg object-cover border border-zinc-800 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-600 shrink-0">
                            {item.reward_type === 'wheel_spin' ? (
                              <Disc3 className="w-4 h-4 text-lycoris-400" />
                            ) : (
                              <ShoppingBag className="w-4 h-4" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-white truncate">
                              {item.name}
                            </span>
                            {!item.is_active && (
                              <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[9px] font-semibold text-zinc-400 shrink-0">
                                Oculto
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400 mt-0.5">
                            <span className="inline-flex items-center gap-1 font-mono font-bold text-gothic-gold">
                              {renderCurrencyIcon('w-3 h-3')}
                              {hasVariants && maxPrice > minPrice
                                ? `${minPrice.toLocaleString('pt-BR')} – ${maxPrice.toLocaleString('pt-BR')}`
                                : minPrice.toLocaleString('pt-BR')}
                            </span>
                            {item.badge_label && (
                              <span className="text-lycoris-300/90 font-semibold truncate">
                                • {item.badge_label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isFirst || savingOrder}
                          onClick={() => moveDraftItem(item.id, 'top')}
                          title="Enviar para 1º lugar"
                          className="p-2 sm:p-1.5 rounded-lg bg-zinc-900 hover:bg-amber-950/60 disabled:opacity-25 border border-zinc-800 hover:border-gothic-gold/50 text-zinc-300 hover:text-gothic-gold transition-colors"
                        >
                          <ArrowUpToLine className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isFirst || savingOrder}
                          onClick={() => moveDraftItem(item.id, 'up')}
                          title="Subir 1 posição"
                          className="p-2 sm:p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-25 border border-zinc-700 text-zinc-200 hover:text-white transition-colors"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isLast || savingOrder}
                          onClick={() => moveDraftItem(item.id, 'down')}
                          title="Descer 1 posição"
                          className="p-2 sm:p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-25 border border-zinc-700 text-zinc-200 hover:text-white transition-colors"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/50 border border-dashed border-zinc-800 p-8 text-center space-y-2">
              <ShoppingBag className="w-7 h-7 text-zinc-600 mx-auto" />
              <p className="text-xs text-zinc-400">
                Nenhum item criado ainda. Adicione o primeiro prêmio ao lado para montar seu catálogo!
              </p>
            </div>
          ) : filteredAdminItems.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/50 border border-dashed border-zinc-800 p-8 text-center space-y-2">
              <p className="text-xs text-zinc-400">Nenhum item encontrado com esse filtro.</p>
              <button
                type="button"
                onClick={() => {
                  setAdminSearch('');
                  setAdminCategory('all');
                }}
                className="text-xs font-semibold text-lycoris-300 hover:text-white underline"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {paginatedAdminItems.map((item) => {
                const variants =
                  item.reward_type !== 'wheel_spin' && Array.isArray(item.variants)
                    ? item.variants
                    : [];
                const hasVariants = variants.length > 0;
                const isSoldOut = hasVariants
                  ? variants.every(
                      (v) => v.stock !== null && v.stock !== undefined && v.stock <= 0
                    )
                  : item.stock !== null && item.stock !== undefined && item.stock <= 0;
                const minPrice = hasVariants
                  ? Math.min(...variants.map((v) => Number(v.price_points || 0)))
                  : Number(item.price_points || 0);
                const maxPrice = hasVariants
                  ? Math.max(...variants.map((v) => Number(v.price_points || 0)))
                  : minPrice;
                const dailyLimit =
                  item.daily_limit !== null && item.daily_limit !== undefined
                    ? Number(item.daily_limit)
                    : null;
                const dailyUsed = Number(item.daily_used_today || 0);
                const positionNum = itemPositionMap.get(item.id) ?? 0;

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                      !item.is_active
                        ? 'bg-zinc-950/60 border-zinc-800/70 opacity-65'
                        : 'bg-zinc-950/90 border-zinc-800 hover:border-lycoris-500/40'
                    }`}
                  >
                    <div className="flex gap-3">
                      <div className="relative shrink-0 w-16 h-16">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-16 h-16 rounded-xl object-cover border border-zinc-800"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-600">
                            {item.reward_type === 'wheel_spin' ? (
                              <Disc3 className="w-6 h-6 text-lycoris-400" />
                            ) : (
                              <ShoppingBag className="w-6 h-6" />
                            )}
                          </div>
                        )}
                        {positionNum > 0 && (
                          <span
                            title={`Posição #${positionNum} na ordem de exposição da loja`}
                            className="absolute -top-1.5 -left-1.5 px-1.5 py-0.5 rounded-md bg-zinc-950/95 border border-zinc-700/90 text-[9px] font-mono font-bold text-zinc-300 shadow"
                          >
                            #{positionNum}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <h4 className="text-xs font-bold text-white truncate">{item.name}</h4>
                          {item.badge_label && (
                            <span className="px-1.5 py-0.5 rounded bg-lycoris-950/80 border border-lycoris-500/40 text-[9px] font-bold text-lycoris-200 shrink-0">
                              {item.badge_label}
                            </span>
                          )}
                        </div>
                        {item.reward_type === 'wheel_spin' && (
                          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-lycoris-950/75 border border-lycoris-500/45 text-[10px] font-semibold text-lycoris-200">
                            <Disc3 className="w-3 h-3 text-gothic-gold shrink-0" />
                            <span className="truncate">
                              ×{Math.max(1, Number(item.spin_count || 1))}{' '}
                              {Number(item.spin_count || 1) > 1 ? 'Giros' : 'Giro'} ·{' '}
                              {wheels.find((w) => w.id === item.wheel_id)?.title || 'Roleta'}
                            </span>
                          </div>
                        )}
                        {item.description && (
                          <p className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                            {item.description}
                          </p>
                        )}
                        {hasVariants && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {variants.map((v) => {
                              const vOut =
                                v.stock !== null && v.stock !== undefined && v.stock <= 0;
                              return (
                                <span
                                  key={v.id}
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${
                                    vOut
                                      ? 'bg-red-950/50 border-red-500/40 text-red-300/80 line-through'
                                      : 'bg-zinc-900 border-zinc-700/80 text-zinc-200'
                                  }`}
                                >
                                  {v.label} · {Number(v.price_points || 0).toLocaleString('pt-BR')}
                                  {v.stock !== null && v.stock !== undefined ? ` (${v.stock})` : ''}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="inline-flex items-center gap-1 text-xs font-mono font-extrabold text-gothic-gold">
                            {renderCurrencyIcon('w-3.5 h-3.5')}
                            {hasVariants && maxPrice > minPrice
                              ? `${minPrice.toLocaleString('pt-BR')} – ${maxPrice.toLocaleString('pt-BR')}`
                              : minPrice.toLocaleString('pt-BR')}
                          </span>
                          {!hasVariants && item.stock !== null && item.stock !== undefined && (
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                isSoldOut
                                  ? 'bg-red-950/70 border-red-500/40 text-red-300'
                                  : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                              }`}
                            >
                              {isSoldOut ? 'Esgotado' : `Estoque: ${item.stock}`}
                            </span>
                          )}
                          {dailyLimit !== null && (
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                dailyUsed >= dailyLimit
                                  ? 'bg-red-950/70 border-red-500/40 text-red-300'
                                  : 'bg-amber-950/60 border-gothic-gold/40 text-gothic-gold'
                              }`}
                            >
                              Hoje: {dailyUsed}/{dailyLimit}
                              {item.reward_type === 'wheel_spin' ? ' giros' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-zinc-800/80">
                      <button
                        type="button"
                        disabled={isSoldOut}
                        onClick={() => {
                          setRedeemItemId(item.id);
                          setShowRedeem(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 disabled:opacity-40 border border-gothic-gold/40 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Gift className="w-3 h-3" /> Resgatar
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleItemActive(item)}
                          title={item.is_active ? 'Ocultar da loja' : 'Mostrar na loja'}
                          className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white"
                        >
                          {item.is_active ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-zinc-500" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={duplicatingId === item.id}
                          onClick={() => handleDuplicateItem(item)}
                          title="Duplicar item"
                          className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-800 text-zinc-400 hover:text-cyan-300"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditItem(item)}
                          title="Editar item"
                          className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          title="Excluir item"
                          className="p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 border border-zinc-800 text-zinc-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {adminTotalPages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
                <button
                  type="button"
                  disabled={safeAdminPage <= 1}
                  onClick={() => setAdminPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 h-8 rounded-lg text-xs font-semibold border bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-35 transition-colors"
                >
                  Anterior
                </button>
                {Array.from({ length: adminTotalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setAdminPage(p)}
                    className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold border transition-colors ${
                      safeAdminPage === p
                        ? 'bg-lycoris-600 border-lycoris-500 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safeAdminPage >= adminTotalPages}
                  onClick={() => setAdminPage((p) => Math.min(adminTotalPages, p + 1))}
                  className="px-2.5 h-8 rounded-lg text-xs font-semibold border bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-35 transition-colors"
                >
                  Próxima
                </button>
              </div>
            )}
            </>
          )}
        </div>
      </div>
      )}

      {/* Feedbacks de Prêmios Recebidos (Roleta & Loja) */}
      {shopSubTab === 'feedbacks' && (
      <div id="points-shop-feedbacks" className="scroll-mt-6 lycoris-tab-panel">
        <PointsFeedbacksSection
          feedbacks={feedbacks}
          showFeedbacks={shopConfig?.show_feedbacks !== false}
          onReload={loadShop}
          notify={notify}
        />
      </div>
      )}

      {/* Contas de Apoiadores, Transferências P2P e Regras de Auto-Resgate */}
      {shopSubTab === 'accounts' && (
      <div id="points-shop-accounts" className="scroll-mt-6 lycoris-tab-panel">
        <PointsAccountsSection
          pointsConfig={pointsConfig}
          supporters={supporters}
          onRefreshParent={async () => {
            await loadShop();
            await onRefreshPoints();
          }}
          notify={notify}
        />
      </div>
      )}

      {/* Histórico de Resgates (Controle de Entrega / Conclusão) */}
      {shopSubTab === 'history' && (
      <div
        id="points-shop-redemptions"
        className="scroll-mt-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-3.5 sm:p-5 space-y-4 lycoris-tab-panel"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <History className="w-4 h-4 text-gothic-gold shrink-0" />
            <h3 className="font-serif text-sm font-bold text-white">
              Histórico de Resgates ({redemptionCounts.total})
            </h3>
            {redemptionCounts.pending > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-300 text-[10px] font-bold">
                {redemptionCounts.pending} pendente{redemptionCounts.pending > 1 ? 's' : ''}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={redemptionSearch}
                onChange={(e) => setRedemptionSearch(e.target.value)}
                placeholder="Buscar por nick ou item..."
                className="w-full pl-8 pr-7 py-2 sm:py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
              />
              {redemptionSearch && (
                <button
                  type="button"
                  onClick={() => setRedemptionSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Todos (${redemptionCounts.total})` },
                  { id: 'pending', label: `Pendentes (${redemptionCounts.pending})` },
                  { id: 'delivered', label: `Entregues (${redemptionCounts.delivered})` },
                  { id: 'cancelled', label: `Cancelados (${redemptionCounts.cancelled})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRedemptionFilter(f.id)}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                    redemptionFilter === f.id
                      ? 'bg-lycoris-600 border-lycoris-500 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredRedemptions.length === 0 ? (
          <div className="rounded-xl bg-black/35 border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
            {redemptions.length === 0
              ? 'Nenhum resgate registrado ainda. Quando você registrar um resgate pelo botão "Registrar Resgate", ele aparecerá aqui para controle de entrega.'
              : 'Nenhum resgate encontrado com este filtro.'}
          </div>
        ) : (
          <div className="rounded-xl bg-black/40 border border-zinc-800/80 divide-y divide-zinc-800/70 max-h-[560px] overflow-y-auto">
            {filteredRedemptions.map((rec) => {
              const isBusy = updatingRedemptionId === rec.id;
              const statusBadge =
                rec.status === 'delivered'
                  ? {
                      label: 'Entregue',
                      cls: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
                      Icon: CheckCircle2,
                    }
                  : rec.status === 'cancelled'
                  ? {
                      label: 'Cancelado',
                      cls: 'bg-red-950/80 border-red-500/50 text-red-300',
                      Icon: XCircle,
                    }
                  : {
                      label: 'Pendente',
                      cls: 'bg-amber-950/80 border-amber-500/50 text-amber-300',
                      Icon: Clock,
                    };
              const StatusIcon = statusBadge.Icon;
              const isWheelRedemption = Number(rec.spins_count || 0) > 0;
              const isEditingCode = codeEditorId === rec.id;
              const hasDeliveryCode = Boolean(rec.delivery_code && rec.delivery_code.trim());

              return (
                <div
                  key={rec.id}
                  className="p-3.5 sm:px-4 sm:py-3.5 space-y-3 text-xs"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {rec.item_image_url ? (
                        <img
                          src={rec.item_image_url}
                          alt={rec.item_name}
                          className="w-11 h-11 rounded-xl object-cover border border-zinc-800 shrink-0 mt-0.5"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-600 shrink-0 mt-0.5">
                          <Gift className="w-4 h-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        {/* Linha 1: Nick + Item */}
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
                          <span className="font-bold text-white break-words">
                            {rec.supporter_nick}
                          </span>
                          <span className="text-zinc-500">→</span>
                          <span className="font-semibold text-gothic-gold break-words">
                            {rec.item_name}
                          </span>
                        </div>

                        {/* Linha 2: Badges de status + Valor */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${statusBadge.cls}`}
                          >
                            <StatusIcon className="w-3 h-3" />
                            {statusBadge.label}
                          </span>
                          {rec.source === 'self_service' && (
                            <span className="px-2 py-0.5 rounded-full bg-lycoris-950/80 border border-lycoris-500/45 text-lycoris-200 text-[10px] font-bold shrink-0">
                              Auto-resgate
                            </span>
                          )}
                          {hasDeliveryCode && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold text-[10px] font-bold shrink-0">
                              <KeyRound className="w-2.5 h-2.5" />
                              Código enviado
                            </span>
                          )}
                          {rec.refunded_at && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold shrink-0">
                              Estornado
                            </span>
                          )}
                          {Number(rec.discount_percent || 0) > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold text-[10px] font-mono font-bold shrink-0">
                              -{Number(rec.discount_percent)}% Selo
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-900/90 border border-zinc-800 font-mono text-[10px] font-bold text-zinc-200 shrink-0">
                            {renderCurrencyIcon('w-3 h-3')}
                            -{Number(rec.price_points || 0).toLocaleString('pt-BR')}
                          </span>
                        </div>

                        {/* Linha 3: Datas */}
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400">
                          <span>
                            Resgatado:{' '}
                            <span className="text-zinc-300">
                              {new Date(rec.created_at).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                          {rec.status === 'delivered' && rec.delivered_at && (
                            <span className="text-emerald-400">
                              Entregue:{' '}
                              {new Date(rec.delivered_at).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>

                        {/* Linha 4: Observação / detalhes */}
                        {rec.note && (
                          <p className="text-[11px] text-zinc-300 italic bg-zinc-900/65 border border-zinc-800/70 rounded-lg px-2.5 py-1.5 leading-relaxed break-words">
                            {rec.note}
                          </p>
                        )}

                        {/* Linha 5: Código entregue na conta do apoiador */}
                        {hasDeliveryCode && !isEditingCode && (
                          <div className="rounded-lg bg-amber-950/25 border border-gothic-gold/35 px-2.5 py-2 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-gothic-gold">
                                <KeyRound className="w-3 h-3" />
                                Código enviado para a conta do usuário:
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(rec.delivery_code || '');
                                    setCopiedAdminCodeId(rec.id);
                                    setTimeout(() => {
                                      setCopiedAdminCodeId((prev) => (prev === rec.id ? null : prev));
                                    }, 1800);
                                  } catch {
                                    // silencioso
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1 shrink-0"
                              >
                                {copiedAdminCodeId === rec.id ? (
                                  <>
                                    <Check className="w-2.5 h-2.5 text-emerald-400" />
                                    Copiado
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-2.5 h-2.5" />
                                    Copiar
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="font-mono text-[11px] text-amber-100 whitespace-pre-wrap break-all bg-black/55 rounded px-2 py-1 border border-zinc-800/80">
                              {rec.delivery_code}
                            </pre>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Barra de ações (embaixo no mobile, à direita no desktop) */}
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2.5 border-t border-zinc-800/70 lg:pt-0 lg:border-t-0 lg:shrink-0">
                      {!isWheelRedemption && rec.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (isEditingCode) {
                              setCodeEditorId(null);
                              setCodeEditorValue('');
                            } else {
                              setCodeEditorId(rec.id);
                              setCodeEditorValue(rec.delivery_code || '');
                            }
                          }}
                          title="Enviar ou editar código de resgate direto na conta do apoiador"
                          className={`px-3 py-1.5 rounded-lg disabled:opacity-40 border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            isEditingCode
                              ? 'bg-gothic-gold text-black border-gothic-gold'
                              : 'bg-amber-950/65 hover:bg-amber-900/70 border-gothic-gold/50 text-gothic-gold'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {hasDeliveryCode ? 'Editar Código' : 'Entregar Código'}
                        </button>
                      )}
                      {rec.status !== 'delivered' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateRedemptionStatus(rec, 'delivered')}
                          title="Marcar como Entregue / Concluído"
                          className="px-3 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/70 disabled:opacity-40 border border-emerald-500/50 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Entregue
                        </button>
                      )}
                      {rec.status !== 'pending' && !rec.refunded_at && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateRedemptionStatus(rec, 'pending')}
                          title="Voltar para Pendente"
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Clock className="w-3 h-3" />
                          Pendente
                        </button>
                      )}
                      {rec.status !== 'cancelled' && !rec.refunded_at && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateRedemptionStatus(rec, 'cancelled', true)}
                          title="Cancelar e estornar pontos + estoque"
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/70 disabled:opacity-40 border border-zinc-700 hover:border-red-500/50 text-zinc-300 hover:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Estornar
                        </button>
                      )}
                      {rec.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateRedemptionStatus(rec, 'cancelled', false)}
                          title="Apenas marcar como Cancelado (sem estornar)"
                          className="p-2 sm:p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 disabled:opacity-40 border border-zinc-800 text-zinc-400 hover:text-red-300"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteRedemption(rec)}
                        title="Excluir registro do histórico"
                        className="p-2 sm:p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 disabled:opacity-40 border border-zinc-800 text-zinc-400 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Painel inline para colar/enviar código de resgate direto para a conta do apoiador */}
                  {isEditingCode && (
                    <div className="rounded-xl bg-zinc-950 border border-gothic-gold/45 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-gothic-gold flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5" />
                          Código de resgate para {rec.supporter_nick}
                        </label>
                        <span className="text-[10px] text-zinc-400">
                          Visível apenas na conta do usuário (Minha Carteira › Resgates)
                        </span>
                      </div>

                      <textarea
                        rows={2}
                        maxLength={600}
                        value={codeEditorValue}
                        onChange={(e) => setCodeEditorValue(e.target.value)}
                        placeholder="Cole aqui o código de resgate (ex.: XXXX-YYYY-ZZZZ ou múltiplos códigos em linhas separadas)..."
                        className="w-full px-3 py-2 rounded-lg bg-black/80 border border-zinc-800 focus:border-gothic-gold text-xs font-mono text-amber-100 placeholder-zinc-600 focus:outline-none resize-y"
                      />

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setCodeEditorId(null);
                            setCodeEditorValue('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-[11px] font-semibold"
                        >
                          Cancelar
                        </button>
                        {rec.status !== 'delivered' ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy || !codeEditorValue.trim()}
                              onClick={() => handleSaveDeliveryCode(rec, false)}
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-gothic-gold/45 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Save className="w-3 h-3" />
                              Apenas Salvar
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || !codeEditorValue.trim()}
                              onClick={() => handleSaveDeliveryCode(rec, true)}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-sm"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isBusy ? 'Enviando...' : 'Enviar Código e Marcar Entregue'}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveDeliveryCode(rec, false)}
                            className="px-3.5 py-1.5 rounded-lg bg-gothic-gold hover:brightness-110 disabled:opacity-40 text-black text-[11px] font-bold inline-flex items-center gap-1.5"
                          >
                            <Save className="w-3.5 h-3.5" />
                            {isBusy
                              ? 'Salvando...'
                              : codeEditorValue.trim()
                              ? 'Salvar Código'
                              : 'Remover Código'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
