"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  RefreshCw,
  Settings2,
  Plus,
  Minus,
  Search,
  Download,
  History,
  Trophy,
  Sparkles,
  Trash2,
  ArrowUpDown,
  ShoppingBag,
  Check,
  Database,
  Upload,
  X,
  CheckSquare,
  Square,
  AlertTriangle,
  Flame,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Gift,
  BookOpen,
  Link2,
  Link2Off,
  Ban,
  FlaskConical,
  Layers,
} from 'lucide-react';
import {
  EnigmaLockIcon,
  LycorisFlameIcon,
  LycorisPetalIcon,
  LycorisTrophyIcon,
  NitroBadgeIcon,
} from '@/components/GrimoireIcons';
import {
  CheckinHistoryItem,
  PointsConfig,
  PointsLedgerEntry,
  StreakRankEntry,
  SupporterPointsRecord,
  SupporterWalletLinkState,
} from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { api, compressImageFile, escapeCsvCell, formatBytes } from './adminApi';
import PointsShopManager, { PointsShopFocusSection } from './PointsShopManager';
import GrimoireAdminPanel, { GrimoireAdminSubTab } from './GrimoireAdminPanel';
import GrimoireTcgAdminTab from './GrimoireTcgAdminTab';
import PointsJarAdminPanel from './PointsJarAdminPanel';

export type PointsTabInitialView = 'wallets' | 'ledger' | 'shop' | 'grimoire' | 'checkin' | 'jar' | 'tcg';

function CurrencyBadgeIcon({
  config,
  sizeClass = 'w-5 h-5',
}: {
  config: Pick<PointsConfig, 'currency_symbol' | 'currency_icon_url' | 'currency_name'>;
  sizeClass?: string;
}) {
  if (config.currency_icon_url?.trim()) {
    return (
      <img
        src={config.currency_icon_url}
        alt={config.currency_name}
        className={`${sizeClass} object-contain inline-block shrink-0`}
      />
    );
  }
  return <LycorisPetalIcon className={sizeClass} />;
}

interface PointsTabProps {
  initialSupporters?: SupporterPointsRecord[];
  initialConfig?: PointsConfig | null;
  initialView?: PointsTabInitialView;
  initialGrimoireSubTab?: GrimoireAdminSubTab;
  focusShopSection?: PointsShopFocusSection | null;
  focusNonce?: number;
  onStatus?: (type: 'success' | 'error', text: string) => void;
  onDataChange?: (summary: {
    supporters: SupporterPointsRecord[];
    config: PointsConfig | null;
  }) => void;
}

const PAGE_SIZE = 12;

const REASON_LABELS: Record<PointsLedgerEntry['reason'], { label: string; tone: string }> = {
  pix: {
    label: 'PIX LivePix',
    tone: 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300',
  },
  backfill: {
    label: 'Histórico PIX',
    tone: 'bg-sky-950/70 border-sky-500/40 text-sky-300',
  },
  daily_checkin: {
    label: 'Check-in Diário',
    tone: 'bg-orange-950/80 border-orange-500/50 text-orange-300',
  },
  manual_add: {
    label: 'Crédito Manual',
    tone: 'bg-amber-950/70 border-gothic-gold/50 text-gothic-gold',
  },
  manual_remove: {
    label: 'Desconto Manual',
    tone: 'bg-rose-950/70 border-rose-500/40 text-rose-300',
  },
  shop_redeem: {
    label: 'Resgate Loja',
    tone: 'bg-purple-950/70 border-purple-500/40 text-purple-300',
  },
  shop_refund: {
    label: 'Reembolso Loja',
    tone: 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300',
  },
  transfer_in: {
    label: 'Transferência (+)',
    tone: 'bg-sky-950/70 border-sky-500/40 text-sky-300',
  },
  transfer_out: {
    label: 'Transferência (-)',
    tone: 'bg-rose-950/70 border-rose-500/40 text-rose-300',
  },
  transfer_reversal: {
    label: 'Estorno P2P',
    tone: 'bg-amber-950/70 border-amber-500/40 text-amber-300',
  },
  reset: {
    label: 'Reset',
    tone: 'bg-zinc-900 border-zinc-700 text-zinc-400',
  },
  wheel_win: {
    label: 'Roleta (+)',
    tone: 'bg-emerald-950/80 border-emerald-400/50 text-emerald-300',
  },
  wheel_loss: {
    label: 'Roleta (-)',
    tone: 'bg-rose-950/80 border-rose-500/40 text-rose-300',
  },
  grimoire_buy: {
    label: 'Grimório (Compra)',
    tone: 'bg-purple-950/80 border-purple-500/45 text-purple-200',
  },
  grimoire_use: {
    label: 'Grimório (Relíquia)',
    tone: 'bg-amber-950/80 border-gothic-gold/50 text-gothic-gold',
  },
  grimoire_curse: {
    label: 'Grimório (Maldição)',
    tone: 'bg-rose-950/85 border-rose-500/55 text-rose-200',
  },
  grimoire_defense: {
    label: 'Grimório (Defesa)',
    tone: 'bg-sky-950/85 border-sky-400/50 text-sky-200',
  },
  grimoire_seal: {
    label: 'Grimório (Selo)',
    tone: 'bg-red-950/85 border-red-500/50 text-red-200',
  },
  jar_break: {
    label: 'Jarro Quebrou',
    tone: 'bg-gradient-to-r from-rose-950/85 to-amber-950/75 border-gothic-gold/55 text-rose-100',
  },
};

export default function PointsTab({
  initialSupporters = [],
  initialConfig = null,
  initialView: rawInitialView = 'wallets',
  initialGrimoireSubTab,
  focusShopSection = null,
  focusNonce = 0,
  onStatus,
  onDataChange,
}: PointsTabProps) {
  const hasInitialData = initialSupporters.length > 0 || initialConfig !== null;
  const [loading, setLoading] = useState(!hasInitialData);
  const [config, setConfig] = useState<PointsConfig>(
    initialConfig || {
      owner_id: 'master',
      currency_name: 'Pétalas',
      currency_symbol: '',
      points_per_brl: 10,
      min_pix_amount: 0,
      bonus_multiplier: 1,
      auto_award_enabled: true,
      checkin_enabled: false,
      checkin_daily_points: 10,
      checkin_streak_days: 7,
      checkin_streak_bonus: 50,
      checkin_repeat_bonus: true,
    }
  );
  // Compatibilidade: navegacao legada 'grimoire' + sub-aba 'tcg' agora abre a aba propria do TCG.
  const initialView: PointsTabInitialView =
    rawInitialView === 'grimoire' && (initialGrimoireSubTab as string | undefined) === 'tcg'
      ? 'tcg'
      : rawInitialView;
  const [supporters, setSupporters] = useState<SupporterPointsRecord[]>(initialSupporters);
  const [ledger, setLedger] = useState<PointsLedgerEntry[]>([]);

  // Sub-aba: carteiras vs extrato vs loja vs jarro
  const [viewMode, setViewMode] = useState<'wallets' | 'ledger' | 'shop'>(
    initialView === 'grimoire' ||
    initialView === 'checkin' ||
    initialView === 'jar' ||
    initialView === 'tcg'
      ? 'wallets'
      : initialView
  );
  const [showConfig, setShowConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [showCheckinConfig, setShowCheckinConfig] = useState(initialView === 'checkin');
  const [showGrimoireConfig, setShowGrimoireConfig] = useState(initialView === 'grimoire');
  const [showJarConfig, setShowJarConfig] = useState(initialView === 'jar');
  const [showTcgConfig, setShowTcgConfig] = useState(initialView === 'tcg');
  const [tcgEnabled, setTcgEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api('/api/points/tcg?mode=status');
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && typeof json?.enabled === 'boolean') setTcgEnabled(json.enabled);
      } catch {
        /* indicador opcional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showTcgConfig]);

  useEffect(() => {
    if (focusNonce > 0) {
      if (initialView === 'grimoire') {
        setShowGrimoireConfig(true);
        setShowCheckinConfig(false);
        setShowJarConfig(false);
        setShowTcgConfig(false);
        setShowConfig(false);
      } else if (initialView === 'checkin') {
        setShowCheckinConfig(true);
        setShowGrimoireConfig(false);
        setShowJarConfig(false);
        setShowTcgConfig(false);
        setShowConfig(false);
      } else if (initialView === 'jar') {
        setShowJarConfig(true);
        setShowGrimoireConfig(false);
        setShowCheckinConfig(false);
        setShowTcgConfig(false);
        setShowConfig(false);
      } else if (initialView === 'tcg') {
        setShowTcgConfig(true);
        setShowJarConfig(false);
        setShowGrimoireConfig(false);
        setShowCheckinConfig(false);
        setShowConfig(false);
      } else {
        setShowGrimoireConfig(false);
        setShowCheckinConfig(false);
        setShowJarConfig(false);
        setShowTcgConfig(false);
        setViewMode(initialView);
      }
    }
  }, [initialView, focusNonce]);
  const [savingCheckinConfig, setSavingCheckinConfig] = useState(false);
  const [checkinSubTab, setCheckinSubTab] = useState<'ranking' | 'history'>('ranking');
  const [checkinSearch, setCheckinSearch] = useState('');
  const [checkinPage, setCheckinPage] = useState(1);
  useEffect(() => {
    setCheckinPage(1);
  }, [checkinSubTab, checkinSearch, showCheckinConfig]);
  const [streakRankData, setStreakRankData] = useState<{
    today: string;
    activeRanking: StreakRankEntry[];
    history: CheckinHistoryItem[];
    totalActiveCount: number;
    claimedTodayCount: number;
  }>({
    today: '',
    activeRanking: [],
    history: [],
    totalActiveCount: 0,
    claimedTodayCount: 0,
  });
  const [secretUnlocks, setSecretUnlocks] = useState<
    Array<{
      id: string;
      supporter_id: string;
      display_nick: string;
      bonus_awarded: number;
      unlocked_at: string;
    }>
  >([]);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [backfilling, setBackfilling] = useState(false);

  // Formulário de ajuste manual
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustNick, setAdjustNick] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('100');
  const [adjustType, setAdjustType] = useState<'add' | 'remove'>('add');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Editor em massa
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOp, setBulkOp] = useState<'add' | 'remove' | 'set' | 'multiply'>('add');
  const [bulkValue, setBulkValue] = useState('100');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Filtros e paginação
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'balance' | 'total_earned' | 'total_brl' | 'recent'>('balance');
  const [walletFilter, setWalletFilter] = useState<'all' | SupporterWalletLinkState>('all');
  const [internalShopFocus, setInternalShopFocus] = useState<{
    section: PointsShopFocusSection | null;
    nonce: number;
  }>({ section: null, nonce: 0 });
  const [page, setPage] = useState(1);

  const onStatusRef = useRef(onStatus);
  const onDataChangeRef = useRef(onDataChange);
  const editingConfigRef = useRef(false);
  onStatusRef.current = onStatus;
  onDataChangeRef.current = onDataChange;
  editingConfigRef.current = Boolean(showConfig || showCheckinConfig);

  const loadPoints = useCallback(async (silent = false, skipSync = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api(skipSync ? '/api/points?nosync=1' : '/api/points');
      const data = await res.json();
      if (!res.ok) {
        if (!silent) onStatusRef.current?.('error', data.error || 'Erro ao carregar sistema de pontos.');
        return;
      }
      // Não sobrescreve rascunho de edição enquanto o admin estiver com o painel de configuração aberto
      if (data.config && (!silent || !editingConfigRef.current)) {
        setConfig(data.config);
      }
      const supList: SupporterPointsRecord[] = Array.isArray(data.supporters)
        ? data.supporters
        : [];
      setSupporters(supList);
      setLedger(Array.isArray(data.ledger) ? data.ledger : []);
      if (Array.isArray(data.secretUnlocks)) {
        setSecretUnlocks(data.secretUnlocks);
      }
      if (data.streakRank) {
        setStreakRankData({
          today: String(data.streakRank.today || ''),
          activeRanking: Array.isArray(data.streakRank.activeRanking)
            ? data.streakRank.activeRanking
            : [],
          history: Array.isArray(data.streakRank.history) ? data.streakRank.history : [],
          totalActiveCount: Number(data.streakRank.totalActiveCount || 0),
          claimedTodayCount: Number(data.streakRank.claimedTodayCount || 0),
        });
      }
      onDataChangeRef.current?.({ supporters: supList, config: data.config || null });
    } catch {
      if (!silent) onStatusRef.current?.('error', 'Erro de conexão ao carregar sistema de pontos.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 1. Leitura instantânea do Supabase (sem bloquear na LivePix externa)
    loadPoints(hasInitialData, true).then(() => {
      // 2. Sync silencioso em segundo plano para buscar novos PIX
      loadPoints(true, false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadPoints]);

  // Atualização em tempo real via Supabase Realtime (isolada por owner_id) + polling leve
  const ownerIdForRealtime = config.owner_id;
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden) loadPoints(true);
    }, 20000);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase && ownerIdForRealtime) {
      try {
        channel = supabase
          .channel(`points-events-${ownerIdForRealtime}`)
          .on('broadcast', { event: 'points-updated' }, () => loadPoints(true))
          .subscribe();
      } catch {
        channel = null;
      }
    }

    return () => {
      window.clearInterval(interval);
      if (supabase && channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao encerrar canal
        }
      }
    };
  }, [loadPoints, ownerIdForRealtime]);

  const handleUploadCurrencyIcon = async (file: File) => {
    setUploadingIcon(true);
    try {
      // Comprime para WebP (max 256px, preserva transparência PNG e poupa espaço no Storage)
      let fileToSend = file;
      try {
        fileToSend = await compressImageFile(file, 256, 0.85);
      } catch {
        // fallback caso o navegador falhe na conversão
      }
      const fd = new FormData();
      fd.append('file', fileToSend);
      const res = await api('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        onStatusRef.current?.('error', data?.error || 'Erro ao enviar ícone da moeda.');
        return;
      }
      setConfig((prev) => ({ ...prev, currency_icon_url: data.url }));
      onStatusRef.current?.(
        'success',
        `Ícone enviado e comprimido (${formatBytes(file.size)} → ${formatBytes(fileToSend.size)})! Clique em Salvar Regras.`
      );
    } catch {
      onStatusRef.current?.('error', 'Erro de conexão ao enviar ícone da moeda.');
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_config',
          currency_name: config.currency_name,
          currency_symbol: config.currency_symbol,
          currency_icon_url: config.currency_icon_url || null,
          points_per_brl: Number(config.points_per_brl),
          min_pix_amount: Number(config.min_pix_amount),
          bonus_multiplier: Number(config.bonus_multiplier),
          auto_award_enabled: config.auto_award_enabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onStatus?.('error', data.error || 'Falha ao salvar configuração.');
        return;
      }
      if (data.config) {
        setConfig(data.config);
        onDataChangeRef.current?.({ supporters, config: data.config });
      }
      onStatusRef.current?.('success', 'Regras do sistema de pontos salvas!');
      setShowConfig(false);
    } catch {
      onStatus?.('error', 'Erro ao salvar configuração de pontos.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveCheckinConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCheckinConfig(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_checkin_config',
          checkin_enabled: Boolean(config.checkin_enabled),
          checkin_daily_points: Math.max(0, Math.trunc(Number(config.checkin_daily_points ?? 10))),
          checkin_streak_days: Math.max(2, Math.trunc(Number(config.checkin_streak_days ?? 7))),
          checkin_streak_bonus: Math.max(0, Math.trunc(Number(config.checkin_streak_bonus ?? 50))),
          checkin_repeat_bonus: config.checkin_repeat_bonus !== false,
          checkin_streak_progression_enabled: config.checkin_streak_progression_enabled !== false,
          checkin_streak_step_percent: Math.max(
            0,
            Math.min(100, Math.trunc(Number(config.checkin_streak_step_percent ?? 10)))
          ),
          checkin_streak_max_bonus_percent: Math.max(
            0,
            Math.min(500, Math.trunc(Number(config.checkin_streak_max_bonus_percent ?? 100)))
          ),
          checkin_secret_enabled: Boolean(config.checkin_secret_enabled),
          checkin_secret_riddle: String(config.checkin_secret_riddle || ''),
          checkin_secret_answer: String(config.checkin_secret_answer || ''),
          checkin_secret_bonus: Math.max(
            0,
            Math.trunc(Number(config.checkin_secret_bonus ?? 100))
          ),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onStatus?.('error', data.error || 'Falha ao salvar Check-in Diário.');
        return;
      }
      if (data.config) {
        setConfig(data.config);
        onDataChangeRef.current?.({ supporters, config: data.config });
      }
      if (Array.isArray(data.secretUnlocks)) {
        setSecretUnlocks(data.secretUnlocks);
      }
      onStatusRef.current?.(
        'success',
        config.checkin_enabled
          ? 'Check-in Diário & Ofensiva salvos e ativos na loja!'
          : 'Configuração de Check-in Diário salva (desativado).'
      );
      setShowCheckinConfig(false);
    } catch {
      onStatus?.('error', 'Erro ao salvar configuração de Check-in Diário.');
    } finally {
      setSavingCheckinConfig(false);
    }
  };

  const handleBackfill = async () => {
    setBackfilling(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'backfill' }),
      });
      const data = await res.json();
      if (!res.ok) {
        onStatus?.('error', data.error || 'Erro ao importar histórico PIX.');
        return;
      }
      if (data.creditedCount > 0) {
        onStatus?.(
          'success',
          `${data.creditedCount} PIX importados! +${Number(data.totalPointsAwarded).toLocaleString('pt-BR')} ${config.currency_name} creditados.`
        );
      } else {
        onStatus?.('success', 'Todos os PIX já estavam contabilizados nos pontos!');
      }
      await loadPoints(true);
    } catch {
      onStatus?.('error', 'Erro de conexão ao importar histórico PIX.');
    } finally {
      setBackfilling(false);
    }
  };

  const handleSyncLivePix = async () => {
    setSyncing(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        onStatus?.('error', data.error || 'Falha ao sincronizar LivePix.');
      } else {
        onStatus?.(
          'success',
          data.imported > 0
            ? `${data.imported} novo(s) PIX sincronizado(s) e convertidos em ${config.currency_name}!`
            : 'LivePix sincronizado — nenhum PIX novo pendente.'
        );
      }
      await loadPoints(true);
    } catch {
      onStatus?.('error', 'Erro ao sincronizar LivePix.');
    } finally {
      setSyncing(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawQty = Math.abs(Math.trunc(Number(adjustAmount) || 0));
    if (!adjustNick.trim() || rawQty <= 0) {
      onStatus?.('error', 'Informe o nickname e uma quantidade válida de pontos.');
      return;
    }
    const delta = adjustType === 'add' ? rawQty : -rawQty;
    setAdjusting(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjust',
          display_nick: adjustNick.trim(),
          delta,
          note: adjustNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onStatus?.('error', data.error || 'Erro ao ajustar pontos.');
        return;
      }
      onStatus?.(
        'success',
        `${delta > 0 ? '+' : ''}${delta.toLocaleString('pt-BR')} ${config.currency_name} para ${adjustNick.trim()}!`
      );
      setAdjustNote('');
      setShowAdjust(false);
      await loadPoints(true);
    } catch {
      onStatus?.('error', 'Erro de conexão ao ajustar pontos.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleQuickAdjust = (nick: string, type: 'add' | 'remove') => {
    setAdjustNick(nick);
    setAdjustType(type);
    setAdjustAmount('50');
    setShowAdjust(true);
  };

  const handleDeleteWallet = async (wallet: SupporterPointsRecord) => {
    if (!confirm(`Remover a carteira de pontos de "${wallet.display_nick}"?`)) return;
    try {
      const res = await api(`/api/points?id=${encodeURIComponent(wallet.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        onStatusRef.current?.('error', 'Erro ao remover carteira.');
        return;
      }
      onStatusRef.current?.('success', `Carteira de ${wallet.display_nick} removida.`);
      await loadPoints(true, true);
    } catch {
      onStatusRef.current?.('error', 'Erro ao remover carteira.');
    }
  };

  const handleToggleNitro = async (wallet: SupporterPointsRecord) => {
    const nextVal = !Boolean(wallet.is_nitro_booster);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_nitro',
          supporter_id: wallet.id,
          is_nitro_booster: nextVal,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onStatusRef.current?.('error', json?.error || 'Erro ao alterar selo Nitro.');
        return;
      }
      onStatusRef.current?.(
        'success',
        json?.message ||
          (nextVal
            ? `Check-in 2x Nitro ativado para ${wallet.display_nick}!`
            : `Selo Nitro removido de ${wallet.display_nick}.`)
      );
      await loadPoints(true, true);
    } catch {
      onStatusRef.current?.('error', 'Erro de conexão ao alterar selo Nitro.');
    }
  };

  const toggleSelectWallet = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      onStatusRef.current?.('error', 'Selecione ao menos uma carteira para editar em massa.');
      return;
    }
    const num = Number(bulkValue);
    if (!Number.isFinite(num) || num < 0 || (bulkOp !== 'set' && num === 0)) {
      onStatusRef.current?.('error', 'Informe um valor numérico válido.');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_adjust',
          mode: bulkOp,
          value: num,
          ids,
          note: bulkNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onStatusRef.current?.('error', data.error || 'Erro ao aplicar edição em massa.');
        return;
      }
      onStatusRef.current?.(
        'success',
        `Edição em massa aplicada em ${data.updatedCount || 0} carteira(s)!`
      );
      setBulkNote('');
      setSelectedIds(new Set());
      await loadPoints(true, true);
    } catch {
      onStatusRef.current?.('error', 'Erro de conexão na edição em massa.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteSelected = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      onStatusRef.current?.('error', 'Selecione ao menos uma carteira para excluir.');
      return;
    }
    if (
      !confirm(
        `Tem certeza que deseja excluir ${ids.length} carteira(s) selecionada(s) e seu histórico?`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      const res = await api('/api/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_delete', ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        onStatusRef.current?.('error', data.error || 'Erro ao excluir selecionados.');
        return;
      }
      onStatusRef.current?.('success', `${ids.length} carteira(s) removida(s)!`);
      setSelectedIds(new Set());
      await loadPoints(true, true);
    } catch {
      onStatusRef.current?.('error', 'Erro de conexão ao excluir selecionados.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteAllWallets = async () => {
    if (supporters.length === 0) return;
    if (
      !confirm(
        `ATENÇÃO: Isso vai apagar TODAS as ${supporters.length} carteiras e todo o extrato de pontos da sua conta!\n\nDepois você poderá começar do zero ou usar "Importar Histórico PIX" novamente.\n\nDeseja continuar?`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      const res = await api('/api/points?all=1', { method: 'DELETE' });
      if (!res.ok) {
        onStatusRef.current?.('error', 'Erro ao apagar todas as carteiras.');
        return;
      }
      onStatusRef.current?.('success', 'Todas as carteiras e extrato de pontos foram apagados.');
      setSelectedIds(new Set());
      setBulkMode(false);
      await loadPoints(true, true);
    } catch {
      onStatusRef.current?.('error', 'Erro de conexão ao apagar tudo.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Posição', 'Apoiador', 'Saldo Atual', 'Total Ganho', 'Total Gasto', 'Total PIX (R$)', 'Qtd PIX'];
    const rows = filteredSupporters.map((s, idx) => [
      String(idx + 1),
      escapeCsvCell(s.display_nick),
      String(s.balance),
      String(s.total_earned),
      String(s.total_spent),
      Number(s.total_brl || 0).toFixed(2).replace('.', ','),
      String(s.pix_count),
    ]);
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lycoris-pontos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const walletLinkCounts = useMemo(() => {
    let linked = 0;
    let blocked = 0;
    let pending = 0;
    let unlinked = 0;
    for (const s of supporters) {
      const st = s.wallet_link_status || 'unlinked';
      if (st === 'linked') linked++;
      else if (st === 'blocked') blocked++;
      else if (st === 'pending') pending++;
      else unlinked++;
    }
    return { all: supporters.length, linked, blocked, pending, unlinked };
  }, [supporters]);

  const openAccountsSection = useCallback(() => {
    setViewMode('shop');
    setInternalShopFocus({ section: 'accounts', nonce: Date.now() });
  }, []);

  const filteredSupporters = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = supporters;
    if (walletFilter !== 'all') {
      list = list.filter((s) => (s.wallet_link_status || 'unlinked') === walletFilter);
    }
    list = q
      ? list.filter(
          (s) =>
            s.display_nick.toLowerCase().includes(q) ||
            s.nick_normalized.includes(q) ||
            (s.wallet_link_username || '').toLowerCase().includes(q)
        )
      : [...list];

    list.sort((a, b) => {
      if (sortBy === 'total_earned') return b.total_earned - a.total_earned;
      if (sortBy === 'total_brl') return Number(b.total_brl) - Number(a.total_brl);
      if (sortBy === 'recent') {
        return Date.parse(b.last_activity_at) - Date.parse(a.last_activity_at);
      }
      return b.balance - a.balance || b.total_earned - a.total_earned;
    });
    return list;
  }, [supporters, search, sortBy, walletFilter]);

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ledger;
    return ledger.filter(
      (l) =>
        l.display_nick.toLowerCase().includes(q) ||
        (l.note || '').toLowerCase().includes(q)
    );
  }, [ledger, search]);

  useEffect(() => {
    setPage(1);
  }, [search, sortBy, viewMode, walletFilter]);

  const activeItems = viewMode === 'wallets' ? filteredSupporters : filteredLedger;
  const totalPages = Math.max(1, Math.ceil(activeItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;

  const totalBalance = useMemo(
    () => supporters.reduce((acc, s) => acc + (Number(s.balance) || 0), 0),
    [supporters]
  );
  const totalSpent = useMemo(
    () => supporters.reduce((acc, s) => acc + (Number(s.total_spent) || 0), 0),
    [supporters]
  );
  const effectiveRate =
    Math.round(Number(config.points_per_brl || 0) * Number(config.bonus_multiplier || 1) * 100) /
    100;

  return (
    <div className="space-y-6">
      {/* 3 Cards de Resumo */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              {config.currency_name} em Circulação
            </p>
            <p className="font-serif text-3xl font-bold text-gothic-gold mt-1 inline-flex items-center gap-2">
              <CurrencyBadgeIcon config={config} sizeClass="w-7 h-7" />
              <span>{totalBalance.toLocaleString('pt-BR')}</span>
            </p>
            {totalSpent > 0 && (
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {totalSpent.toLocaleString('pt-BR')} já resgatados
              </p>
            )}
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold shrink-0">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Apoiadores com Carteira
            </p>
            <p className="font-serif text-3xl font-bold text-white mt-1">
              {supporters.length}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              agrupados automaticamente por nick
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-lycoris-950/70 border border-lycoris-600/40 flex items-center justify-center text-lycoris-400 shrink-0">
            <LycorisTrophyIcon className="w-6 h-6" />
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Taxa de Conversão PIX
            </p>
            <div className="flex items-center gap-2 mt-1">
              <p className="font-serif text-2xl font-bold text-emerald-400 inline-flex items-center gap-1.5">
                <span>R$ 1 = {effectiveRate}</span>
                <CurrencyBadgeIcon config={config} sizeClass="w-6 h-6" />
              </p>
              {config.bonus_multiplier > 1 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-gothic-gold/60 text-gothic-gold text-[10px] font-bold">
                  {config.bonus_multiplier}x BÔNUS
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {config.auto_award_enabled ? 'Crédito automático ativo' : 'Crédito automático pausado'}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Barra de Ações */}
      <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncLivePix}
            disabled={syncing}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando...' : 'Sincronizar LivePix'}
          </button>

          <button
            type="button"
            onClick={handleBackfill}
            disabled={backfilling}
            title="Importa todos os PIX já registrados em Mensagens PIX que ainda não geraram pontos (nunca duplica)"
            className="px-3.5 py-2 rounded-xl bg-sky-950/80 hover:bg-sky-900/80 border border-sky-500/50 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Database className="w-3.5 h-3.5" />
            {backfilling ? 'Importando...' : 'Importar Histórico PIX'}
          </button>

          <button
            type="button"
            onClick={() => setShowAdjust((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-amber-950/70 hover:bg-amber-900/70 border border-gothic-gold/50 text-gothic-gold text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajustar Pontos
          </button>

          <button
            type="button"
            onClick={() => {
              setBulkMode((v) => {
                const next = !v;
                if (next) setViewMode('wallets');
                else setSelectedIds(new Set());
                return next;
              });
            }}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              bulkMode
                ? 'bg-purple-950/80 border-purple-400/70 text-purple-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5 text-purple-300" />
            Edição em Massa
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={supporters.length === 0}
            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={() => {
              setShowGrimoireConfig(false);
              setShowJarConfig(false);
              setShowTcgConfig(false);
              setShowCheckinConfig((v) => !v);
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              showCheckinConfig
                ? 'bg-orange-950/80 border-orange-400/75 text-orange-200'
                : config.checkin_enabled
                ? 'bg-orange-950/45 hover:bg-orange-950/75 border-orange-500/45 text-orange-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <LycorisFlameIcon className="w-4 h-4" />
            <span>Check-in Diário</span>
            <span
              className={`w-2 h-2 rounded-full ${
                config.checkin_enabled ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowCheckinConfig(false);
              setShowJarConfig(false);
              setShowTcgConfig(false);
              setShowGrimoireConfig((v) => !v);
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              showGrimoireConfig
                ? 'bg-lycoris-950/90 border-gothic-gold/75 text-gothic-gold'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-gothic-gold" />
            <span>Grimório</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowCheckinConfig(false);
              setShowGrimoireConfig(false);
              setShowTcgConfig(false);
              setShowJarConfig((v) => !v);
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              showJarConfig
                ? 'bg-rose-950/90 border-rose-400/75 text-rose-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5 text-lycoris-400" />
            <span>Jarro</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowCheckinConfig(false);
              setShowGrimoireConfig(false);
              setShowJarConfig(false);
              setShowTcgConfig((v) => !v);
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              showTcgConfig
                ? 'bg-lycoris-950/90 border-gothic-gold/75 text-gothic-gold'
                : tcgEnabled
                ? 'bg-lycoris-950/45 hover:bg-lycoris-950/75 border-lycoris-500/45 text-lycoris-100'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-lycoris-400" />
            <span>Lycoris TCG</span>
            <span
              className={`w-2 h-2 rounded-full ${
                tcgEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className={`sm:ml-auto px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              showConfig
                ? 'bg-lycoris-950/80 border-lycoris-500 text-lycoris-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Regras &amp; Moeda
          </button>
        </div>

        {/* Painel de Configuração do Check-in Diário & Ofensiva */}
        {showCheckinConfig && (
          <form
            onSubmit={handleSaveCheckinConfig}
            className="pt-3.5 mt-1 border-t border-zinc-800 space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="space-y-0.5">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <CalendarCheck2 className="w-4 h-4 text-orange-400" />
                  Check-in Diário &amp; Ofensiva (Calendário na Loja)
                </h4>
                <p className="text-[11px] text-zinc-400">
                  Usuários com conta criada e carteira vinculada podem resgatar pontos todo dia e
                  ganhar bônus mantendo a ofensiva de dias seguidos (fuso de Brasília).
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white cursor-pointer select-none shrink-0 self-start sm:self-auto">
                <input
                  type="checkbox"
                  checked={Boolean(config.checkin_enabled)}
                  onChange={(e) => setConfig({ ...config, checkin_enabled: e.target.checked })}
                  className="w-4 h-4 accent-orange-500 rounded"
                />
                <span>{config.checkin_enabled ? 'Check-in Ativo' : 'Ativar Check-in'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Pontos por Check-in Diário
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={config.checkin_daily_points ?? 10}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      checkin_daily_points: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-gothic-gold focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Dias seguidos p/ Bônus (Ofensiva)
                </label>
                <input
                  type="number"
                  min={2}
                  max={365}
                  value={config.checkin_streak_days ?? 7}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      checkin_streak_days: Math.max(2, Math.trunc(Number(e.target.value) || 2)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-orange-300 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Bônus Extra ao Completar Ofensiva
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={config.checkin_streak_bonus ?? 50}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      checkin_streak_bonus: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-emerald-300 focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.checkin_repeat_bonus !== false}
                    onChange={(e) =>
                      setConfig({ ...config, checkin_repeat_bonus: e.target.checked })
                    }
                    className="w-4 h-4 accent-orange-500 rounded"
                  />
                  <span>
                    Repetir bônus a cada ciclo completo (ex.: dia {config.checkin_streak_days ?? 7},{' '}
                    {(config.checkin_streak_days ?? 7) * 2}, {(config.checkin_streak_days ?? 7) * 3}
                    ...)
                  </span>
                </label>

                <div className="rounded-xl bg-black/45 border border-gothic-gold/30 p-3 space-y-2.5 mt-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gothic-gold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={config.checkin_streak_progression_enabled !== false}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          checkin_streak_progression_enabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-amber-500 rounded"
                    />
                    <span className="inline-flex items-center gap-1.5">
                      <LycorisFlameIcon className="w-3.5 h-3.5 shrink-0" />
                      Progressão Semanal da Ofensiva (+% por ciclo completo — Ceifador zera este
                      buff)
                    </span>
                  </label>
                  {config.checkin_streak_progression_enabled !== false && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-bold text-zinc-400 mb-1">
                          Aumento por ciclo (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={config.checkin_streak_step_percent ?? 10}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              checkin_streak_step_percent: Math.max(
                                0,
                                Math.min(100, Number(e.target.value || 0))
                              ),
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-mono text-gothic-gold focus:outline-none focus:border-gothic-gold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-bold text-zinc-400 mb-1">
                          Teto máximo do bônus (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={config.checkin_streak_max_bonus_percent ?? 100}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              checkin_streak_max_bonus_percent: Math.max(
                                0,
                                Math.min(500, Number(e.target.value || 0))
                              ),
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-mono text-emerald-300 focus:outline-none focus:border-gothic-gold"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Enigma do Jardim — Check-in Selado por Palavra Secreta */}
                <div className="rounded-xl bg-gradient-to-br from-purple-950/35 via-black/55 to-lycoris-950/25 border border-purple-500/40 p-3.5 space-y-3 mt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-purple-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(config.checkin_secret_enabled)}
                        onChange={(e) =>
                          setConfig({ ...config, checkin_secret_enabled: e.target.checked })
                        }
                        className="w-4 h-4 accent-purple-500 rounded"
                      />
                      <span className="inline-flex items-center gap-1.5">
                        <EnigmaLockIcon unlocked={false} className="w-4 h-4 shrink-0" />
                        Enigma do Jardim (Check-in Selado por Palavra Secreta)
                      </span>
                    </label>
                    {config.checkin_secret_enabled && (
                      <span className="px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-400/50 text-[10px] font-bold text-purple-200">
                        Decifraram: {secretUnlocks.length}
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Quando ativo, o Check-in fica selado até o usuário descobrir a palavra secreta
                    (em live, Discord ou resolvendo a charada). Quem acertar ganha o bônus na hora;
                    quem não acertar até virar o dia perde a ofensiva (mesmo com Pétala Congelada).
                    Trocar a palavra inicia uma nova rodada automaticamente.
                  </p>

                  {config.checkin_secret_enabled && (
                    <div className="space-y-2.5 pt-1">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-bold text-zinc-400 mb-1">
                          Charada / Pista (exibida na loja)
                        </label>
                        <textarea
                          rows={2}
                          maxLength={600}
                          value={config.checkin_secret_riddle || ''}
                          onChange={(e) =>
                            setConfig({ ...config, checkin_secret_riddle: e.target.value })
                          }
                          placeholder="Ex.: Sou vermelha como o crepúsculo e floresço no outono. Quem sou eu? (Ou pegue a palavra no Discord/Live!)"
                          className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-purple-400"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] uppercase tracking-wider font-bold text-zinc-400 mb-1">
                            Palavra Secreta (ignora acentos/maiúsculas)
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={config.checkin_secret_answer || ''}
                            onChange={(e) =>
                              setConfig({ ...config, checkin_secret_answer: e.target.value })
                            }
                            placeholder="Ex.: Lycoris"
                            className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-purple-500/45 text-xs font-mono text-purple-100 focus:outline-none focus:border-purple-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase tracking-wider font-bold text-zinc-400 mb-1">
                            Bônus de acerto ({config.currency_name})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={1000000}
                            value={config.checkin_secret_bonus ?? 100}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                checkin_secret_bonus: Math.max(0, Number(e.target.value || 0)),
                              })
                            }
                            className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-mono text-gothic-gold focus:outline-none focus:border-gothic-gold"
                          />
                        </div>
                      </div>

                      {secretUnlocks.length > 0 && (
                        <div className="rounded-lg bg-black/50 border border-zinc-800 p-2.5 space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            Participantes que já decifraram esta rodada ({secretUnlocks.length}):
                          </p>
                          <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                            {secretUnlocks.map((u) => (
                              <span
                                key={u.id}
                                className="px-2 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-500/35 text-[11px] text-emerald-100 font-semibold"
                              >
                                {u.display_nick}
                                {u.bonus_awarded > 0 && (
                                  <span className="text-gothic-gold font-mono ml-1">
                                    +{u.bonus_awarded}
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-zinc-400">
                  Resumo:{' '}
                  <strong className="text-gothic-gold">
                    +{Number(config.checkin_daily_points ?? 10).toLocaleString('pt-BR')}{' '}
                    {config.currency_name}
                  </strong>{' '}
                  por dia e{' '}
                  <strong className="text-emerald-300">
                    +{Number(config.checkin_streak_bonus ?? 50).toLocaleString('pt-BR')}{' '}
                    {config.currency_name}
                  </strong>{' '}
                  de bônus ao completar{' '}
                  <strong className="text-orange-300">
                    {config.checkin_streak_days ?? 7} dias seguidos
                  </strong>
                  .
                </p>
              </div>

              <button
                type="submit"
                disabled={savingCheckinConfig}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-600 to-lycoris-600 hover:brightness-110 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                {savingCheckinConfig ? 'Salvando...' : 'Salvar Check-in Diário'}
              </button>
            </div>
          </form>
        )}

        {/* Painel de Configuração da Moeda e Taxas */}
        {showConfig && (
          <form
            onSubmit={handleSaveConfig}
            className="pt-3 mt-1 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Nome da Moeda
              </label>
              <input
                type="text"
                maxLength={32}
                value={config.currency_name}
                onChange={(e) => setConfig({ ...config, currency_name: e.target.value })}
                placeholder="Ex: Pétalas, Lycoris Coins"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Símbolo / Ícone PNG
              </label>
              <div className="flex items-center gap-1.5">
                {config.currency_icon_url ? (
                  <div className="flex-1 flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-gothic-gold/50">
                    <img
                      src={config.currency_icon_url}
                      alt={config.currency_name}
                      className="w-6 h-6 object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setConfig({ ...config, currency_icon_url: null })}
                      title="Remover ícone PNG e voltar para emoji"
                      className="p-1 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    maxLength={8}
                    value={config.currency_symbol}
                    onChange={(e) => setConfig({ ...config, currency_symbol: e.target.value })}
                    placeholder="TXT"
                    className="w-16 px-2 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white text-center focus:outline-none focus:border-lycoris-500"
                  />
                )}
                <label
                  title="Enviar PNG/imagem para simbolizar a moeda (comprimido automaticamente para WebP transparente)"
                  className="px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-gothic-gold text-zinc-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-gothic-gold" />
                  <span>{uploadingIcon ? '...' : 'PNG'}</span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/gif"
                    disabled={uploadingIcon}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadCurrencyIcon(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Pontos por R$ 1,00
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100000"
                value={config.points_per_brl}
                onChange={(e) =>
                  setConfig({ ...config, points_per_brl: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-gothic-gold focus:outline-none focus:border-gothic-gold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Multiplicador Bônus
              </label>
              <select
                value={config.bonus_multiplier}
                onChange={(e) =>
                  setConfig({ ...config, bonus_multiplier: Number(e.target.value) || 1 })
                }
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-gothic-gold"
              >
                <option value={1}>1x (Normal)</option>
                <option value={1.5}>1.5x (Bônus)</option>
                <option value={2}>2x (Pontos em Dobro)</option>
                <option value={3}>3x (Super Evento)</option>
                <option value={5}>5x (Mega Evento)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                PIX Mínimo (R$)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={config.min_pix_amount}
                onChange={(e) =>
                  setConfig({ ...config, min_pix_amount: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.auto_award_enabled}
                  onChange={(e) =>
                    setConfig({ ...config, auto_award_enabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-rose-500 rounded"
                />
                Creditar {config.currency_name} automaticamente sempre que um novo PIX LivePix chegar
              </label>

              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {savingConfig ? 'Salvando...' : 'Salvar Regras'}
              </button>
            </div>
          </form>
        )}

        {/* Painel de Ajuste Manual (+ / -) */}
        {showAdjust && (
          <form
            onSubmit={handleAdjustSubmit}
            className="pt-3 mt-1 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Nickname do Apoiador
              </label>
              <input
                type="text"
                required
                value={adjustNick}
                onChange={(e) => setAdjustNick(e.target.value)}
                placeholder="Ex: Tales"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-gothic-gold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Operação
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAdjustType('add')}
                  className={`py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 ${
                    adjustType === 'add'
                      ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Plus className="w-3 h-3" /> Dar
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustType('remove')}
                  className={`py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 ${
                    adjustType === 'remove'
                      ? 'bg-rose-950/80 border-rose-500 text-rose-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Minus className="w-3 h-3" /> Tirar
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Quantidade ({config.currency_name})
              </label>
              <input
                type="number"
                min="1"
                required
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-gothic-gold focus:outline-none focus:border-gothic-gold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Motivo (opcional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="Ex: Bônus da live / Resgate"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-lycoris-500"
              />
            </div>

            <button
              type="submit"
              disabled={adjusting}
              className="px-4 py-2 rounded-xl bg-gothic-gold hover:bg-amber-400 disabled:opacity-60 text-zinc-950 text-xs font-black transition-colors"
            >
              {adjusting ? 'Aplicando...' : 'Aplicar Ajuste'}
            </button>
          </form>
        )}

        {/* Painel de Edição em Massa */}
        {bulkMode && (
          <div className="pt-3 mt-1 border-t border-purple-500/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-purple-950/80 border border-purple-500/40 text-purple-200 font-bold">
                  {selectedIds.size} selecionado(s)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const pageSlice = filteredSupporters.slice(pageStart, pageStart + PAGE_SIZE);
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      pageSlice.forEach((s) => next.add(s.id));
                      return next;
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold"
                >
                  Selecionar página
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(filteredSupporters.map((s) => s.id)))}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold"
                >
                  Selecionar todos ({filteredSupporters.length})
                </button>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white text-[11px]"
                  >
                    Limpar seleção
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bulkBusy || selectedIds.size === 0}
                  onClick={handleBulkDeleteSelected}
                  className="px-3 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900/80 disabled:opacity-45 border border-rose-500/50 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Excluir selecionados ({selectedIds.size})
                </button>
                <button
                  type="button"
                  disabled={bulkBusy || supporters.length === 0}
                  onClick={handleDeleteAllWallets}
                  className="px-3 py-1.5 rounded-lg bg-red-950/90 hover:bg-red-900/90 disabled:opacity-45 border border-red-500/60 text-red-200 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <AlertTriangle className="w-3 h-3" />
                  Apagar tudo ({supporters.length})
                </button>
              </div>
            </div>

            <form
              onSubmit={handleBulkApply}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Ação em Massa
                </label>
                <select
                  value={bulkOp}
                  onChange={(e) => setBulkOp(e.target.value as typeof bulkOp)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-purple-400"
                >
                  <option value="add">+ Adicionar pontos</option>
                  <option value="remove">- Remover pontos</option>
                  <option value="set">= Definir saldo exato</option>
                  <option value="multiply">× Multiplicar saldo</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  {bulkOp === 'multiply' ? 'Multiplicador (ex: 2 ou 0.5)' : `Valor (${config.currency_name})`}
                </label>
                <input
                  type="number"
                  step={bulkOp === 'multiply' ? '0.1' : '1'}
                  min="0"
                  required
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-gothic-gold focus:outline-none focus:border-gothic-gold"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Motivo no extrato (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder="Ex: Bônus especial da live / Reset de temporada"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-purple-400"
                />
              </div>

              <button
                type="submit"
                disabled={bulkBusy || selectedIds.size === 0}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-45 text-white text-xs font-bold transition-colors"
              >
                {bulkBusy ? 'Aplicando...' : `Aplicar em ${selectedIds.size}`}
              </button>
            </form>
          </div>
        )}

        {/* Sub-abas + Busca + Ordenação (alterna para Rank de Ofensiva & Histórico quando Check-in Diário está ativo) */}
        {showGrimoireConfig || showJarConfig || showTcgConfig ? null : showCheckinConfig ? (
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-2 border-t border-orange-500/25">
            <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 w-full sm:w-auto rounded-xl bg-zinc-900 border border-orange-500/30 p-1">
              <button
                type="button"
                onClick={() => setCheckinSubTab('ranking')}
                className={`px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  checkinSubTab === 'ranking'
                    ? 'bg-gradient-to-r from-orange-600 to-lycoris-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <LycorisFlameIcon className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Rank de Ofensiva ({streakRankData.activeRanking.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setCheckinSubTab('history')}
                className={`px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  checkinSubTab === 'history'
                    ? 'bg-gradient-to-r from-orange-600 to-lycoris-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Histórico ({streakRankData.history.length})
                </span>
              </button>
            </div>

            <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={checkinSearch}
                onChange={(e) => setCheckinSearch(e.target.value)}
                placeholder={
                  checkinSubTab === 'ranking'
                    ? 'Buscar apoiador no rank de ofensiva...'
                    : 'Buscar no histórico de check-ins por nick ou data...'
                }
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 text-[11px]">
              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-500/35 text-emerald-300 font-bold inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Hoje: {streakRankData.claimedTodayCount}
              </span>
              <button
                type="button"
                onClick={() => setShowCheckinConfig(false)}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white font-semibold transition-colors"
              >
                Voltar p/ Carteiras
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-2 border-t border-zinc-800/80">
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 w-full sm:w-auto rounded-xl bg-zinc-900 border border-zinc-800 p-1">
              <button
                type="button"
                onClick={() => setViewMode('wallets')}
                className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors ${
                  viewMode === 'wallets'
                    ? 'bg-lycoris-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden truncate">Ranking ({supporters.length})</span>
                <span className="hidden sm:inline">Carteiras &amp; Ranking ({supporters.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ledger')}
                className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors ${
                  viewMode === 'ledger'
                    ? 'bg-lycoris-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Extrato ({ledger.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('shop')}
                className={`px-2 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors ${
                  viewMode === 'shop'
                    ? 'bg-gradient-to-r from-lycoris-600 to-amber-600 text-white'
                    : 'text-gothic-gold hover:text-white'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden truncate">Loja</span>
                <span className="hidden sm:inline">Loja de Pontos</span>
              </button>
            </div>

            {viewMode !== 'shop' && (
              <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    viewMode === 'wallets'
                      ? 'Buscar apoiador por nickname...'
                      : 'Buscar no extrato por nick ou motivo...'
                  }
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
              </div>
            )}

            {viewMode === 'wallets' && (
              <div className="flex w-full sm:w-auto items-center gap-2 px-3 py-2 sm:py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
                <ArrowUpDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="flex-1 w-full bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer"
                >
                  <option value="balance" className="bg-zinc-950">Maior Saldo</option>
                  <option value="total_earned" className="bg-zinc-950">Mais Pontos Ganhos</option>
                  <option value="total_brl" className="bg-zinc-950">Maior Valor em R$</option>
                  <option value="recent" className="bg-zinc-950">Atividade Recente</option>
                </select>
              </div>
            )}
          </div>
        )}

        {!showGrimoireConfig && !showCheckinConfig && !showJarConfig && !showTcgConfig && viewMode === 'wallets' && supporters.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(
              [
                {
                  id: 'all',
                  label: 'Todas',
                  count: walletLinkCounts.all,
                  activeCls: 'bg-zinc-100 text-zinc-950 border-zinc-100',
                  idleCls: 'bg-zinc-950/80 text-zinc-300 border-zinc-800 hover:border-zinc-600',
                  icon: null,
                },
                {
                  id: 'linked',
                  label: 'Vinculadas',
                  count: walletLinkCounts.linked,
                  activeCls: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/80',
                  idleCls: 'bg-zinc-950/80 text-emerald-300/80 border-emerald-900/60 hover:border-emerald-500/50',
                  icon: Link2,
                },
                {
                  id: 'pending',
                  label: 'Pendentes',
                  count: walletLinkCounts.pending,
                  activeCls: 'bg-amber-950/90 text-amber-200 border-amber-400/80',
                  idleCls: 'bg-zinc-950/80 text-amber-300/80 border-amber-900/60 hover:border-amber-500/50',
                  icon: Clock,
                },
                ...(walletLinkCounts.blocked > 0 || walletFilter === 'blocked'
                  ? [
                      {
                        id: 'blocked' as const,
                        label: 'Bloqueadas',
                        count: walletLinkCounts.blocked,
                        activeCls: 'bg-red-950/90 text-red-200 border-red-400/80',
                        idleCls: 'bg-zinc-950/80 text-red-300/80 border-red-900/60 hover:border-red-500/50',
                        icon: Ban,
                      },
                    ]
                  : []),
                {
                  id: 'unlinked',
                  label: 'Sem vínculo',
                  count: walletLinkCounts.unlinked,
                  activeCls: 'bg-rose-950/90 text-rose-200 border-rose-400/80',
                  idleCls: 'bg-zinc-950/80 text-zinc-400 border-zinc-800 hover:border-rose-500/40 hover:text-rose-200',
                  icon: Link2Off,
                },
              ] as const
            ).map((chip) => {
              const Icon = chip.icon;
              const isActive = walletFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setWalletFilter(chip.id)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors ${
                    isActive ? chip.activeCls : chip.idleCls
                  }`}
                >
                  {Icon && <Icon className="w-3 h-3 shrink-0" />}
                  <span>{chip.label}</span>
                  <span className="font-mono text-[10px] opacity-85">{chip.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Lista Principal */}
      {showTcgConfig ? (
        <GrimoireTcgAdminTab
          currencyName={config.currency_name}
          supporters={supporters}
          onNotify={(type, text) => onStatusRef.current?.(type, text)}
        />
      ) : showJarConfig ? (
        <PointsJarAdminPanel
          currencyName={config.currency_name}
          currencyIconUrl={config.currency_icon_url}
          onNotify={(type, text) => onStatusRef.current?.(type, text)}
          onPointsChanged={() => {
            void loadPoints(true, true);
          }}
        />
      ) : showGrimoireConfig ? (
        <GrimoireAdminPanel
          currencyName={config.currency_name}
          supporters={supporters}
          initialSubTab={initialGrimoireSubTab}
          focusNonce={focusNonce}
          onNotify={(type, text) => onStatusRef.current?.(type, text)}
        />
      ) : showCheckinConfig ? (
        (() => {
          const q = checkinSearch.trim().toLowerCase();
          const filteredStreakRank = q
            ? streakRankData.activeRanking.filter((r) =>
                r.display_nick.toLowerCase().includes(q)
              )
            : streakRankData.activeRanking;
          const filteredHistory = q
            ? streakRankData.history.filter(
                (h) =>
                  h.display_nick.toLowerCase().includes(q) ||
                  h.checkin_date.includes(q)
              )
            : streakRankData.history;

          if (checkinSubTab === 'ranking') {
            if (filteredStreakRank.length === 0) {
              return (
                <div className="rounded-2xl bg-zinc-950/75 border border-orange-500/25 p-10 text-center space-y-2">
                  <LycorisFlameIcon className="w-10 h-10 opacity-80 mx-auto" />
                  <p className="text-sm font-bold text-white">
                    {q
                      ? `Nenhuma ofensiva ativa encontrada para "${checkinSearch}".`
                      : 'Nenhuma ofensiva ativa ainda'}
                  </p>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Assim que seus apoiadores fizerem check-in diário na loja, o ranking de dias
                    consecutivos aparecerá aqui em tempo real.
                  </p>
                </div>
              );
            }

            const rankTotalPages = Math.max(1, Math.ceil(filteredStreakRank.length / PAGE_SIZE));
            const safeRankPage = Math.min(checkinPage, rankTotalPages);
            const pagedStreakRank = filteredStreakRank.slice(
              (safeRankPage - 1) * PAGE_SIZE,
              safeRankPage * PAGE_SIZE
            );

            return (
              <div className="space-y-3">
                <div className="space-y-2">
                  {pagedStreakRank.map((item, idx) => {
                    const pos = (safeRankPage - 1) * PAGE_SIZE + idx + 1;
                    const medalCls =
                      pos === 1
                        ? 'bg-amber-950/90 border-gothic-gold text-gothic-gold'
                        : pos === 2
                        ? 'bg-zinc-800/90 border-zinc-400 text-zinc-200'
                        : pos === 3
                        ? 'bg-orange-950/90 border-amber-600 text-amber-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400';

                    return (
                      <div
                        key={item.supporter_id}
                        className="rounded-2xl bg-zinc-950/85 border border-zinc-800 hover:border-orange-500/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl border font-mono text-xs font-black flex items-center justify-center shrink-0 ${medalCls}`}
                          >
                            #{pos}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-serif text-sm font-bold text-white truncate">
                                {item.display_nick}
                              </span>
                              {item.claimed_today ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Feito hoje
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-amber-950/75 border border-amber-500/40 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" /> Aguardando hoje
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              Recorde: <strong className="text-zinc-200">{item.best_streak}d</strong> ·{' '}
                              {item.total_checkins}{' '}
                              {item.total_checkins === 1 ? 'check-in' : 'check-ins'} · Total ganho:{' '}
                              <strong className="text-gothic-gold font-mono">
                                +{item.total_points_earned.toLocaleString('pt-BR')}{' '}
                                {config.currency_name}
                              </strong>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-orange-950/90 to-lycoris-950/80 border border-orange-500/55 text-orange-200 text-xs font-extrabold font-mono inline-flex items-center gap-1.5 shadow-[0_0_20px_-8px_rgba(249,115,22,0.55)]">
                            <LycorisFlameIcon className="w-4 h-4" />
                            {item.current_streak}{' '}
                            {item.current_streak === 1 ? 'dia' : 'dias'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {rankTotalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
                    {Array.from({ length: rankTotalPages }, (_, i) => i + 1).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCheckinPage(p)}
                        className={`min-w-[34px] h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                          safeRankPage === p
                            ? 'bg-orange-600 border-orange-500 text-white'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          // Aba: Histórico de Resgates de Check-in
          if (filteredHistory.length === 0) {
            return (
              <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-10 text-center space-y-2">
                <CalendarCheck2 className="w-8 h-8 text-zinc-600 mx-auto" />
                <p className="text-sm font-bold text-white">
                  {q
                    ? `Nenhum check-in encontrado para "${checkinSearch}".`
                    : 'Nenhum resgate de check-in registrado ainda'}
                </p>
              </div>
            );
          }

          const histTotalPages = Math.max(1, Math.ceil(filteredHistory.length / PAGE_SIZE));
          const safeHistPage = Math.min(checkinPage, histTotalPages);
          const pagedHistory = filteredHistory.slice(
            (safeHistPage - 1) * PAGE_SIZE,
            safeHistPage * PAGE_SIZE
          );

          return (
            <div className="space-y-3">
              <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 divide-y divide-zinc-800/70 overflow-hidden">
                {pagedHistory.map((h) => {
                  const [yy, mm, dd] = h.checkin_date.split('-');
                  const brDate = yy && mm && dd ? `${dd}/${mm}/${yy}` : h.checkin_date;
                  const hasBonus = h.bonus_points > 0;
                  return (
                    <div
                      key={h.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-white/[0.015] transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white">{h.display_nick}</span>
                          <span className="px-2 py-0.5 rounded-full bg-orange-950/80 border border-orange-500/45 text-orange-200 text-[10px] font-bold inline-flex items-center gap-1">
                            <LycorisFlameIcon className="w-3.5 h-3.5" />
                            Dia {h.streak_day}
                          </span>
                          {hasBonus && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-950/85 border border-gothic-gold/60 text-gothic-gold text-[10px] font-bold inline-flex items-center gap-1">
                              <Gift className="w-3 h-3" />
                              Bônus +{h.bonus_points.toLocaleString('pt-BR')}!
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          Data oficial: <span className="text-zinc-300 font-mono">{brDate}</span> ·{' '}
                          {new Date(h.created_at).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>

                      <span className="px-2.5 py-1 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs inline-flex items-center gap-1 shrink-0">
                        +{h.total_points.toLocaleString('pt-BR')}
                        <CurrencyBadgeIcon config={config} sizeClass="w-3.5 h-3.5" />
                      </span>
                    </div>
                  );
                })}
              </div>

              {histTotalPages > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
                  {Array.from({ length: histTotalPages }, (_, i) => i + 1).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCheckinPage(p)}
                      className={`min-w-[34px] h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                        safeHistPage === p
                          ? 'bg-orange-600 border-orange-500 text-white'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()
      ) : viewMode === 'shop' ? (
        <PointsShopManager
          pointsConfig={config}
          supporters={supporters}
          onRefreshPoints={() => loadPoints(true, true)}
          notify={(type, text) => onStatusRef.current?.(type, text)}
          focusSection={internalShopFocus.nonce > 0 ? internalShopFocus.section : focusShopSection}
          focusNonce={focusNonce + internalShopFocus.nonce}
        />
      ) : loading ? (
        <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-10 text-center text-xs text-zinc-400">
          Carregando sistema de pontos...
        </div>
      ) : viewMode === 'wallets' ? (
        filteredSupporters.length === 0 ? (
          <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-10 text-center space-y-3">
            {supporters.length === 0 ? (
              <>
                <Coins className="w-10 h-10 text-gothic-gold/60 mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Nenhum apoiador com pontos registrados ainda
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  Clique em <strong>Importar Histórico PIX</strong> acima para converter todos os PIX já
                  recebidos na sua conta em {config.currency_name}, ou aguarde novos PIX via LivePix.
                </p>
              </>
            ) : (
              <>
                <Link2Off className="w-9 h-9 text-zinc-500 mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Nenhum apoiador encontrado com esse filtro
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setWalletFilter('all');
                    setSearch('');
                  }}
                  className="px-4 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 transition-colors"
                >
                  Mostrar todas as carteiras
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredSupporters.slice(pageStart, pageStart + PAGE_SIZE).map((wallet, idx) => {
              const rank = pageStart + idx + 1;
              const isSelected = selectedIds.has(wallet.id);
              const linkState = wallet.wallet_link_status || 'unlinked';
              const linkUser = wallet.wallet_link_username
                ? `@${wallet.wallet_link_username}`
                : null;
              return (
                <div
                  key={wallet.id}
                  onClick={bulkMode ? () => toggleSelectWallet(wallet.id) : undefined}
                  className={`rounded-2xl border px-4 py-3.5 flex flex-col gap-2.5 transition-colors ${
                    bulkMode ? 'cursor-pointer' : ''
                  } ${
                    bulkMode && isSelected
                      ? 'bg-purple-950/30 border-purple-500/70'
                      : 'bg-zinc-950/85 border-zinc-800/90 hover:border-zinc-700'
                  }`}
                >
                  {/* Faixa superior: Vínculo (primeiro) + Nitro 2x */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {linkState === 'linked' ? (
                      <span
                        title={
                          linkUser
                            ? `Carteira vinculada à conta ${linkUser}`
                            : 'Carteira vinculada'
                        }
                        className="px-2 py-0.5 rounded-full border bg-emerald-950/75 border-emerald-500/45 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1 select-none shrink-0"
                      >
                        <Link2 className="w-3 h-3 shrink-0" />
                        Vinculada
                      </span>
                    ) : linkState === 'blocked' ? (
                      <span
                        title={
                          linkUser
                            ? `Conta vinculada (${linkUser}) está bloqueada`
                            : 'Conta vinculada está bloqueada'
                        }
                        className="px-2 py-0.5 rounded-full border bg-red-950/80 border-red-500/55 text-red-300 text-[10px] font-bold inline-flex items-center gap-1 select-none shrink-0"
                      >
                        <Ban className="w-3 h-3 shrink-0" />
                        Bloqueada
                      </span>
                    ) : linkState === 'pending' ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAccountsSection();
                        }}
                        title={
                          linkUser
                            ? `Solicitação pendente de ${linkUser} — clique para abrir Contas`
                            : 'Solicitação de vínculo pendente — clique para abrir Contas'
                        }
                        className="px-2 py-0.5 rounded-full border bg-amber-950/85 border-amber-400/60 text-amber-200 hover:bg-amber-900/70 text-[10px] font-bold inline-flex items-center gap-1 transition-colors shrink-0"
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        Pendente
                      </button>
                    ) : (
                      <span
                        title="Nenhuma conta de apoiador vinculada a esta carteira"
                        className="px-2 py-0.5 rounded-full border bg-zinc-900/90 border-rose-500/35 text-rose-300/85 text-[10px] font-bold inline-flex items-center gap-1 select-none shrink-0"
                      >
                        <Link2Off className="w-3 h-3 shrink-0" />
                        Sem vínculo
                      </span>
                    )}

                    <label
                      onClick={(e) => e.stopPropagation()}
                      title="Apoiador Nitro do Discord — ganha 2x em tudo no Check-in Diário"
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer select-none transition-colors shrink-0 ${
                        wallet.is_nitro_booster
                          ? 'bg-fuchsia-950/85 border-fuchsia-400/70 text-fuchsia-200'
                          : 'bg-zinc-900/90 border-zinc-800 text-zinc-500 hover:text-fuchsia-200 hover:border-fuchsia-500/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(wallet.is_nitro_booster)}
                        onChange={() => handleToggleNitro(wallet)}
                        className="w-3 h-3 accent-fuchsia-500"
                      />
                      <NitroBadgeIcon className="w-3.5 h-3.5" /> Nitro 2x
                    </label>
                  </div>

                  {/* Faixa do meio: Checkbox (se em lote) + Posição + Nome */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    {bulkMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectWallet(wallet.id);
                        }}
                        className="text-purple-300 hover:text-white shrink-0"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-purple-400" />
                        ) : (
                          <Square className="w-4 h-4 text-zinc-500" />
                        )}
                      </button>
                    )}
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 border ${
                        rank === 1
                          ? 'bg-amber-950/80 border-gothic-gold text-gothic-gold'
                          : rank === 2
                          ? 'bg-zinc-800 border-zinc-500 text-zinc-200'
                          : rank === 3
                          ? 'bg-orange-950/70 border-orange-500/60 text-orange-300'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                      }`}
                    >
                      #{rank}
                    </div>
                    <p className="font-serif text-sm sm:text-base font-bold text-white truncate min-w-0">
                      {wallet.display_nick}
                    </p>
                  </div>

                  {/* Faixa inferior: Resumo + Saldo e ações */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/70">
                    <p className="text-[11px] text-zinc-400 min-w-0">
                      {wallet.pix_count} PIX • R${' '}
                      {Number(wallet.total_brl || 0).toFixed(2).replace('.', ',')} • Ganho total:{' '}
                      {Number(wallet.total_earned || 0).toLocaleString('pt-BR')}
                      {wallet.total_spent > 0
                        ? ` • Gasto: ${Number(wallet.total_spent).toLocaleString('pt-BR')}`
                        : ''}
                    </p>

                    <div className="flex items-center gap-2 ml-auto shrink-0">
                      <div className="px-3 py-1.5 rounded-xl bg-amber-950/50 border border-gothic-gold/40 text-gothic-gold font-mono text-sm font-bold inline-flex items-center gap-1.5">
                        <CurrencyBadgeIcon config={config} sizeClass="w-4 h-4" />
                        <span>{Number(wallet.balance || 0).toLocaleString('pt-BR')}</span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleQuickAdjust(wallet.display_nick, 'add');
                        }}
                        title="Adicionar pontos"
                        className="p-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/40 text-emerald-300 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleQuickAdjust(wallet.display_nick, 'remove');
                        }}
                        title="Descontar pontos"
                        className="p-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteWallet(wallet);
                        }}
                        title="Remover carteira"
                        className="p-2 rounded-xl bg-zinc-900 hover:bg-red-950/70 border border-zinc-800 hover:border-red-500/40 text-zinc-500 hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filteredLedger.length === 0 ? (
        <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-10 text-center text-xs text-zinc-400">
          Nenhuma movimentação encontrada no extrato.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredLedger.slice(pageStart, pageStart + PAGE_SIZE).map((entry) => {
            const badge = REASON_LABELS[entry.reason] || REASON_LABELS.pix;
            const isPositive = entry.delta >= 0;
            return (
              <div
                key={entry.id}
                className="rounded-xl bg-zinc-950/85 border border-zinc-800/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-serif font-bold text-white">{entry.display_nick}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.tone}`}
                  >
                    {badge.label}
                  </span>
                  {entry.note && <span className="text-zinc-400">{entry.note}</span>}
                </div>

                <div className="flex items-center gap-3 ml-auto">
                  <span
                    className={`font-mono font-bold inline-flex items-center gap-1 ${
                      isPositive ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <span>
                      {isPositive ? '+' : ''}
                      {Number(entry.delta).toLocaleString('pt-BR')}
                    </span>
                    <CurrencyBadgeIcon config={config} sizeClass="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    {new Date(entry.created_at).toLocaleString('pt-BR')}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Paginação Numerada (apenas Carteiras e Extrato) */}
      {!showCheckinConfig && !showGrimoireConfig && !showJarConfig && !showTcgConfig && viewMode !== 'shop' && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPage(p)}
              className={`min-w-[34px] h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                safePage === p
                  ? 'bg-lycoris-600 border-lycoris-500 text-white'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
