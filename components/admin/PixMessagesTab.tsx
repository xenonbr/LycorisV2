"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Zap,
  RefreshCw,
  Search,
  Trash2,
  Download,
  Settings,
  MessageSquareText,
  Users,
  Coins,
  Flag,
  Sparkles,
  Filter,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Calendar,
} from 'lucide-react';
import { PixIntegrationConfig, PixMessageRecord } from '@/lib/types';
import { api, escapeCsvCell } from './adminApi';

interface PixMessagesTabProps {
  messages: PixMessageRecord[];
  setMessages: React.Dispatch<React.SetStateAction<PixMessageRecord[]>>;
  integration: PixIntegrationConfig | null;
  setIntegration: React.Dispatch<React.SetStateAction<PixIntegrationConfig | null>>;
  onOpenSettings: () => void;
  showToast: (msg: string) => void;
}

const SOURCE_LABELS: Record<string, { label: string; cls: string }> = {
  livepix: {
    label: 'LivePix',
    cls: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
  },
  wheel_webhook: {
    label: 'LivePix • Roleta',
    cls: 'bg-emerald-950/70 border-gothic-gold/50 text-gothic-gold',
  },
  sync: {
    label: 'Sincronizado',
    cls: 'bg-sky-950/70 border-sky-500/45 text-sky-300',
  },
  test: {
    label: 'Teste',
    cls: 'bg-amber-950/70 border-amber-500/50 text-amber-300',
  },
};

type SortMode = 'newest' | 'oldest' | 'highest' | 'lowest';
type SourceFilter = 'all' | 'livepix' | 'wheel_webhook' | 'sync' | 'test';
type TextFilter = 'all' | 'with_text' | 'without_text';
type PeriodFilter =
  | 'all'
  | 'today'
  | 'yesterday'
  | '24h'
  | '7d'
  | '15d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'custom';

function toLocalDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseLocalDateBound(dateStr: string, timeStr: string, isEnd: boolean): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  let hh = isEnd ? 23 : 0;
  let mm = isEnd ? 59 : 0;
  const ss = isEnd ? 59 : 0;
  const ms = isEnd ? 999 : 0;
  if (timeStr && /^\d{2}:\d{2}$/.test(timeStr)) {
    const [th, tm] = timeStr.split(':').map(Number);
    if (Number.isFinite(th) && Number.isFinite(tm)) {
      hh = th;
      mm = tm;
    }
  }
  const dt = new Date(y, m - 1, d, hh, mm, ss, ms);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

function computePeriodBounds(
  period: PeriodFilter,
  customStartDate: string,
  customEndDate: string,
  customStartTime: string,
  customEndTime: string
): { fromMs: number | null; toMs: number | null } {
  if (period === 'all') return { fromMs: null, toMs: null };
  const now = new Date();
  const nowMs = now.getTime();

  if (period === '24h') {
    return { fromMs: nowMs - 24 * 60 * 60 * 1000, toMs: null };
  }
  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { fromMs: start.getTime(), toMs: null };
  }
  if (period === 'yesterday') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
    return { fromMs: start.getTime(), toMs: end.getTime() };
  }
  if (period === '7d') {
    return { fromMs: nowMs - 7 * 24 * 60 * 60 * 1000, toMs: null };
  }
  if (period === '15d') {
    return { fromMs: nowMs - 15 * 24 * 60 * 60 * 1000, toMs: null };
  }
  if (period === '30d') {
    return { fromMs: nowMs - 30 * 24 * 60 * 60 * 1000, toMs: null };
  }
  if (period === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { fromMs: start.getTime(), toMs: null };
  }
  if (period === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { fromMs: start.getTime(), toMs: end.getTime() };
  }
  if (period === 'custom') {
    const fromMs = parseLocalDateBound(customStartDate, customStartTime, false);
    const toMs = parseLocalDateBound(customEndDate, customEndTime, true);
    if (fromMs !== null && toMs !== null && fromMs > toMs) {
      return { fromMs: toMs, toMs: fromMs };
    }
    return { fromMs, toMs };
  }
  return { fromMs: null, toMs: null };
}

export default function PixMessagesTab({
  messages,
  setMessages,
  integration,
  setIntegration,
  onOpenSettings,
  showToast,
}: PixMessagesTabProps) {
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [textFilter, setTextFilter] = useState<TextFilter>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [customStartTime, setCustomStartTime] = useState('');
  const [customEndTime, setCustomEndTime] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);

  const isLivePixConnected = Boolean(
    integration?.livepix_client_id && integration?.livepix_has_secret
  );

  const refreshMessages = useCallback(async () => {
    try {
      const { fromMs, toMs } = computePeriodBounds(
        periodFilter,
        customStartDate,
        customEndDate,
        customStartTime,
        customEndTime
      );
      const qs = new URLSearchParams();
      if (fromMs !== null) qs.set('from', new Date(fromMs).toISOString());
      if (toMs !== null) qs.set('to', new Date(toMs).toISOString());
      const queryStr = qs.toString();
      const res = await api(`/api/pix-messages${queryStr ? `?${queryStr}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.messages)) setMessages(data.messages);
        if (data?.integration) setIntegration(data.integration);
      }
    } catch {
      // ignora oscilação momentânea
    }
  }, [
    setMessages,
    setIntegration,
    periodFilter,
    customStartDate,
    customEndDate,
    customStartTime,
    customEndTime,
  ]);

  // Recarrega imediatamente quando o filtro de período/intervalo mudar + polling a cada 5s
  useEffect(() => {
    refreshMessages();
    const interval = window.setInterval(() => {
      if (!document.hidden) refreshMessages();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [refreshMessages]);

  // Volta para página 1 sempre que qualquer filtro ou busca mudar
  useEffect(() => {
    setCurrentPage(1);
  }, [
    search,
    sortMode,
    sourceFilter,
    textFilter,
    periodFilter,
    customStartDate,
    customEndDate,
    customStartTime,
    customEndTime,
    minAmount,
    pageSize,
  ]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          data.imported > 0
            ? `${data.imported} nova(s) mensagem(ns) sincronizada(s) da LivePix!`
            : `LivePix sincronizada (${data.fetched ?? 0} verificadas, tudo em dia).`
        );
        await refreshMessages();
      } else {
        showToast(data?.error || 'Conecte sua conta LivePix em Configurações primeiro.');
      }
    } catch {
      showToast('Erro de conexão ao sincronizar.');
    } finally {
      setSyncing(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await api('/api/pix-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' }),
      });
      if (res.ok) {
        showToast('Mensagem PIX de teste registrada!');
        await refreshMessages();
      }
    } catch {
      showToast('Erro ao registrar teste.');
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await api(`/api/pix-messages?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== id));
        showToast('Mensagem removida.');
      }
    } catch {
      showToast('Erro ao remover mensagem.');
    }
  };

  const handleClearAll = async () => {
    if (!confirm('Limpar todo o histórico de Mensagens PIX registradas?')) return;
    try {
      const res = await api('/api/pix-messages?all=1', { method: 'DELETE' });
      if (res.ok) {
        setMessages([]);
        showToast('Histórico limpo.');
      }
    } catch {
      showToast('Erro ao limpar histórico.');
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setSortMode('newest');
    setSourceFilter('all');
    setTextFilter('all');
    setPeriodFilter('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setCustomStartTime('');
    setCustomEndTime('');
    setMinAmount('');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      sortMode !== 'newest' ||
      sourceFilter !== 'all' ||
      textFilter !== 'all' ||
      periodFilter !== 'all' ||
      customStartDate ||
      customEndDate ||
      minAmount.trim()
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minVal = minAmount.trim() !== '' ? Number(minAmount) : null;
    const { fromMs, toMs } = computePeriodBounds(
      periodFilter,
      customStartDate,
      customEndDate,
      customStartTime,
      customEndTime
    );

    const list = messages.filter((m) => {
      if (q) {
        const hitNick = m.sender_nick.toLowerCase().includes(q);
        const hitMsg = m.message.toLowerCase().includes(q);
        if (!hitNick && !hitMsg) return false;
      }
      if (sourceFilter !== 'all' && m.source !== sourceFilter) return false;
      if (textFilter === 'with_text' && !m.message.trim()) return false;
      if (textFilter === 'without_text' && m.message.trim().length > 0) return false;
      if (minVal !== null && Number.isFinite(minVal) && minVal > 0) {
        const amt = m.amount_brl != null ? Number(m.amount_brl) : 0;
        if (amt < minVal) return false;
      }
      if (fromMs !== null || toMs !== null) {
        const ts = Date.parse(m.created_at);
        if (Number.isNaN(ts)) return false;
        if (fromMs !== null && ts < fromMs) return false;
        if (toMs !== null && ts > toMs) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') {
        return Date.parse(a.created_at) - Date.parse(b.created_at);
      }
      if (sortMode === 'highest') {
        return Number(b.amount_brl ?? 0) - Number(a.amount_brl ?? 0);
      }
      if (sortMode === 'lowest') {
        return Number(a.amount_brl ?? 0) - Number(b.amount_brl ?? 0);
      }
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [
    messages,
    search,
    sortMode,
    sourceFilter,
    textFilter,
    periodFilter,
    customStartDate,
    customEndDate,
    customStartTime,
    customEndTime,
    minAmount,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginated = filtered.slice(startIdx, startIdx + pageSize);

  // Números de página visíveis (com elipse quando houver muitas páginas)
  const pageNumbers = useMemo(() => {
    const pages: (number | 'ellipsis')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push('ellipsis');
      const from = Math.max(2, safePage - 1);
      const to = Math.min(totalPages - 1, safePage + 1);
      for (let i = from; i <= to; i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push('ellipsis');
      pages.push(totalPages);
    }
    return pages;
  }, [totalPages, safePage]);

  const handleExportCsv = () => {
    const header = 'Nickname,ValorBRL,Mensagem,Origem,DataHora\n';
    const rows = filtered
      .map((m) => {
        const nick = escapeCsvCell(m.sender_nick || '');
        const val = m.amount_brl != null ? Number(m.amount_brl).toFixed(2) : '';
        const msg = escapeCsvCell(m.message || '');
        const src = escapeCsvCell(m.source);
        const dt = escapeCsvCell(new Date(m.created_at).toLocaleString('pt-BR'));
        return `${nick},${val},${msg},${src},${dt}`;
      })
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mensagens-pix-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exportado!');
  };

  const stats = useMemo(() => {
    const totalAmount = filtered.reduce(
      (sum, m) => sum + (m.amount_brl != null ? Number(m.amount_brl) : 0),
      0
    );
    const uniqueSenders = new Set(
      filtered.map((m) => m.sender_nick.trim().toLowerCase()).filter(Boolean)
    ).size;
    return { totalAmount, uniqueSenders };
  }, [filtered]);

  return (
    <div className="space-y-6">
      {/* Estatísticas Rápidas (refletem o filtro ativo) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              {hasActiveFilters ? 'Mensagens Filtradas' : 'Mensagens Registradas'}
            </span>
            <p className="font-serif text-2xl font-bold text-white mt-1">{filtered.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <MessageSquareText className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Total em Apoios
            </span>
            <p className="font-serif text-2xl font-bold text-gothic-gold mt-1">
              R$ {stats.totalAmount.toFixed(2).replace('.', ',')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-950/60 border border-gothic-gold/40 flex items-center justify-center text-gothic-gold">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Apoiadores Únicos
            </span>
            <p className="font-serif text-2xl font-bold text-white mt-1">{stats.uniqueSenders}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-lycoris-950/70 border border-lycoris-600/40 flex items-center justify-center text-lycoris-400">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Barra de Ações + Filtros */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Sincronizando...' : 'Sincronizar LivePix Agora'}
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
              Simular Mensagem
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-gothic-gold" />
              Exportar CSV
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              isLivePixConnected
                ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300 hover:bg-emerald-950/70'
                : 'bg-amber-950/50 border-gothic-gold/50 text-gothic-gold hover:bg-amber-900/60'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            {isLivePixConnected ? 'LivePix Conectado' : 'Conectar LivePix'}
          </button>
        </div>

        {/* Busca + Limpar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nickname ou texto da mensagem..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
            />
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-red-950/50 border border-zinc-800 hover:border-red-800/70 text-zinc-400 hover:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Limpar tudo
            </button>
          )}
        </div>

        {/* Grade de Filtros */}
        <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-gothic-gold" />
              Filtros e Ordenação
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] font-semibold text-lycoris-400 hover:text-lycoris-300 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Limpar filtros
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 focus:outline-none focus:border-lycoris-500"
            >
              <option value="newest">Mais recentes primeiro</option>
              <option value="oldest">Mais antigas primeiro</option>
              <option value="highest">Maior valor (R$)</option>
              <option value="lowest">Menor valor (R$)</option>
            </select>

            <select
              value={periodFilter}
              onChange={(e) => {
                const next = e.target.value as PeriodFilter;
                setPeriodFilter(next);
                if (next === 'custom' && !customStartDate && !customEndDate) {
                  const todayStr = toLocalDateInputValue(new Date());
                  setCustomStartDate(todayStr);
                  setCustomEndDate(todayStr);
                }
              }}
              className={`px-3 py-2 text-xs rounded-xl bg-zinc-900 border text-zinc-200 focus:outline-none focus:border-lycoris-500 ${
                periodFilter !== 'all' ? 'border-lycoris-500/70' : 'border-zinc-800'
              }`}
            >
              <option value="all">Todo o período</option>
              <option value="today">Somente hoje</option>
              <option value="yesterday">Ontem</option>
              <option value="24h">Últimas 24 horas</option>
              <option value="7d">Últimos 7 dias</option>
              <option value="15d">Últimos 15 dias</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="this_month">Este mês</option>
              <option value="last_month">Mês passado</option>
              <option value="custom">Intervalo personalizado...</option>
            </select>

            <select
              value={textFilter}
              onChange={(e) => setTextFilter(e.target.value as TextFilter)}
              className="px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 focus:outline-none focus:border-lycoris-500"
            >
              <option value="all">Com ou sem texto</option>
              <option value="with_text">Apenas com mensagem</option>
              <option value="without_text">Apenas sem texto</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              className="px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 focus:outline-none focus:border-lycoris-500"
            >
              <option value="all">Todas as origens</option>
              <option value="livepix">LivePix (Webhook)</option>
              <option value="wheel_webhook">LivePix • Roleta</option>
              <option value="sync">Sincronizado</option>
              <option value="test">Teste</option>
            </select>

            <input
              type="number"
              min="0"
              step="1"
              placeholder="Valor mín. (R$)"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
            />
          </div>

          {/* Barra de Intervalo Personalizado (Data + Hora opcional) */}
          {periodFilter === 'custom' && (
            <div className="rounded-xl bg-zinc-900/75 border border-lycoris-500/35 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-lycoris-200 inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-gothic-gold" />
                  Intervalo Personalizado de Datas
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const today = toLocalDateInputValue(new Date());
                      setCustomStartDate(today);
                      setCustomEndDate(today);
                      setCustomStartTime('');
                      setCustomEndTime('');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-semibold text-zinc-300"
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() - 1);
                      const yest = toLocalDateInputValue(d);
                      setCustomStartDate(yest);
                      setCustomEndDate(yest);
                      setCustomStartTime('');
                      setCustomEndTime('');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-semibold text-zinc-300"
                  >
                    Ontem
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const end = new Date();
                      const start = new Date();
                      start.setDate(start.getDate() - 6);
                      setCustomStartDate(toLocalDateInputValue(start));
                      setCustomEndDate(toLocalDateInputValue(end));
                      setCustomStartTime('');
                      setCustomEndTime('');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-semibold text-zinc-300"
                  >
                    7 dias
                  </button>
                  {(customStartDate || customEndDate || customStartTime || customEndTime) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomStartDate('');
                        setCustomEndDate('');
                        setCustomStartTime('');
                        setCustomEndTime('');
                      }}
                      className="px-2 py-0.5 rounded-lg bg-zinc-950 hover:bg-red-950/60 border border-zinc-800 text-[10px] font-semibold text-zinc-400 hover:text-red-300"
                    >
                      Limpar datas
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Data inicial</label>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white focus:outline-none focus:border-lycoris-500 [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">
                    Hora inicial (opcional)
                  </label>
                  <input
                    type="time"
                    value={customStartTime}
                    onChange={(e) => setCustomStartTime(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white focus:outline-none focus:border-lycoris-500 [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Data final</label>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white focus:outline-none focus:border-lycoris-500 [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">
                    Hora final (opcional)
                  </label>
                  <input
                    type="time"
                    value={customEndTime}
                    onChange={(e) => setCustomEndTime(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white focus:outline-none focus:border-lycoris-500 [color-scheme:dark]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Feed de Mensagens PIX Paginado */}
      <div className="space-y-3">
        {paginated.length === 0 ? (
          <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-10 text-center space-y-2">
            <Zap className="w-9 h-9 text-emerald-500/50 mx-auto" />
            <p className="font-serif text-base font-bold text-zinc-300">
              {hasActiveFilters
                ? 'Nenhuma mensagem corresponde aos filtros selecionados'
                : 'Nenhuma Mensagem PIX registrada ainda'}
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              {hasActiveFilters
                ? 'Tente ajustar ou limpar os filtros acima.'
                : 'Conecte sua conta LivePix em Configurações e clique em Sincronizar LivePix Agora.'}
            </p>
          </div>
        ) : (
          paginated.map((item) => {
            const badge = SOURCE_LABELS[item.source] || SOURCE_LABELS.livepix;
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 hover:border-emerald-500/35 p-4 transition-all space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-serif text-sm font-bold text-white">
                      {item.sender_nick}
                    </span>
                    {item.amount_brl != null && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-xs font-bold font-mono">
                        R$ {Number(item.amount_brl).toFixed(2).replace('.', ',')}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    {item.flagged && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-950/80 border border-red-600/60 text-red-300 text-[10px] font-bold">
                        <Flag className="w-2.5 h-2.5" /> Sinalizada
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-zinc-500">
                      {new Date(item.created_at).toLocaleString('pt-BR')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="Remover mensagem"
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400 hover:border-red-900"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {item.message ? (
                  <p className="text-sm text-zinc-200 leading-relaxed bg-black/40 border border-zinc-800/70 rounded-xl px-3.5 py-2.5 whitespace-pre-wrap break-words">
                    {item.message}
                  </p>
                ) : (
                  <p className="text-xs italic text-zinc-500">
                    (Apoio enviado sem mensagem de texto)
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Barra de Paginação Numerada */}
      {filtered.length > 0 && (
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <span>
              Exibindo{' '}
              <strong className="text-zinc-200">
                {startIdx + 1}–{Math.min(startIdx + pageSize, filtered.length)}
              </strong>{' '}
              de <strong className="text-zinc-200">{filtered.length}</strong>
            </span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="px-2 py-1 text-xs rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200"
            >
              <option value={10}>10 / página</option>
              <option value={20}>20 / página</option>
              <option value={50}>50 / página</option>
            </select>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-800 text-zinc-300 text-xs font-semibold inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Anterior</span>
              </button>

              {pageNumbers.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`e-${idx}`} className="px-1.5 text-xs text-zinc-500">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCurrentPage(item)}
                    className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold border transition-all ${
                      item === safePage
                        ? 'bg-lycoris-600/25 border-lycoris-500 text-white shadow-lycoris-glow'
                        : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-800 text-zinc-300 text-xs font-semibold inline-flex items-center gap-1"
              >
                <span className="hidden sm:inline">Próxima</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
