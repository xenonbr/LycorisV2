"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Link2,
  CheckCircle2,
  XCircle,
  KeyRound,
  Ban,
  Unlock,
  Unlink,
  RefreshCw,
  ArrowRightLeft,
  RotateCcw,
  Copy,
  Check,
  Settings2,
  Clock,
  ShieldAlert,
  Sparkles,
  Search,
  X,
  ChevronDown,
  Trash2,
} from 'lucide-react';
import {
  PointsConfig,
  PointsTransferRecord,
  SupporterAccountAdminItem,
  SupporterLinkCodeRecord,
  SupporterPointsRecord,
} from '@/lib/types';
import { api } from './adminApi';

function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

interface SupporterSearchComboboxProps {
  options: SupporterPointsRecord[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  currencyName: string;
  compact?: boolean;
}

function SupporterSearchCombobox({
  options,
  value,
  onChange,
  placeholder = 'Buscar apoiador por nick...',
  currencyName,
  compact = false,
}: SupporterSearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(
    () => options.find((o) => o.id === value) || null,
    [options, value]
  );

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return options;
    const starts: SupporterPointsRecord[] = [];
    const contains: SupporterPointsRecord[] = [];
    for (const item of options) {
      const nick = normalizeSearchText(item.display_nick);
      if (nick.startsWith(q)) starts.push(item);
      else if (nick.includes(q)) contains.push(item);
    }
    return [...starts, ...contains];
  }, [options, query]);

  const visible = filtered.slice(0, 30);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, open]);

  const handleSelect = (item: SupporterPointsRecord) => {
    onChange(item.id);
    setQuery('');
    setOpen(false);
  };

  return (
    <div
      ref={containerRef}
      className={`relative ${compact ? 'w-56 sm:w-60' : 'w-64 sm:w-72'}`}
    >
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          value={open ? query : selected ? `${selected.display_nick} (${Number(selected.balance || 0).toLocaleString('pt-BR')})` : query}
          onFocus={() => {
            setOpen(true);
            if (selected) setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
            if (value) onChange('');
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlightIdx((i) => Math.min(Math.max(visible.length - 1, 0), i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlightIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && open && visible[highlightIdx]) {
              e.preventDefault();
              handleSelect(visible[highlightIdx]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className={`w-full pl-8 pr-7 ${
            compact ? 'py-1.5 text-[11px] rounded-lg' : 'py-1.5 text-xs rounded-xl'
          } bg-zinc-950 border ${
            selected ? 'border-gothic-gold/55 text-white' : 'border-zinc-700 text-zinc-200'
          } placeholder-zinc-500 focus:outline-none focus:border-lycoris-500`}
        />
        {value || query ? (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(true);
            }}
            className="absolute right-2 text-zinc-400 hover:text-white"
            title="Limpar seleção"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2 pointer-events-none" />
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl bg-[#0d0d14] border border-zinc-700/90 shadow-[0_12px_36px_rgba(0,0,0,0.85)] overflow-hidden">
          <div className="max-h-56 overflow-y-auto divide-y divide-zinc-800/60">
            {visible.length === 0 ? (
              <div className="px-3 py-3 text-[11px] text-zinc-500 text-center">
                Nenhum apoiador encontrado para “{query}”.
              </div>
            ) : (
              visible.map((item, idx) => {
                const isActive = idx === highlightIdx;
                const isSelected = item.id === value;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(item);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      isActive
                        ? 'bg-lycoris-600/25 text-white'
                        : isSelected
                        ? 'bg-zinc-900 text-gothic-gold'
                        : 'text-zinc-200 hover:bg-zinc-900/80'
                    }`}
                  >
                    <span className="font-semibold truncate">{item.display_nick}</span>
                    <span className="font-mono text-[11px] text-gothic-gold shrink-0">
                      {Number(item.balance || 0).toLocaleString('pt-BR')}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          {filtered.length > visible.length && (
            <div className="px-3 py-1.5 bg-zinc-950/90 border-t border-zinc-800 text-[10px] text-zinc-400 text-center">
              Exibindo {visible.length} de {filtered.length} carteiras ({currencyName}) — digite
              para refinar
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PointsAccountsSectionProps {
  pointsConfig: PointsConfig;
  supporters: SupporterPointsRecord[];
  onRefreshParent: () => Promise<void> | void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export default function PointsAccountsSection({
  pointsConfig,
  supporters,
  onRefreshParent,
  notify,
}: PointsAccountsSectionProps) {
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<SupporterAccountAdminItem[]>([]);
  const [activeCodes, setActiveCodes] = useState<SupporterLinkCodeRecord[]>([]);
  const [transfers, setTransfers] = useState<PointsTransferRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'accounts' | 'transfers'>('accounts');
  const [listSearch, setListSearch] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  // Settings form
  const [transfersEnabled, setTransfersEnabled] = useState(true);
  const [selfRedeemEnabled, setSelfRedeemEnabled] = useState(true);
  const [allowSelfCreateWallet, setAllowSelfCreateWallet] = useState(true);
  const [selfCreateRequiresApproval, setSelfCreateRequiresApproval] = useState(false);
  const [minAmount, setMinAmount] = useState(10);
  const [dailyLimit, setDailyLimit] = useState(5000);
  const [feePercent, setFeePercent] = useState(0);
  const [savingSettings, setSavingSettings] = useState(false);

  // Quick link code generator
  const [codeWalletId, setCodeWalletId] = useState('');
  const [generatedBanner, setGeneratedBanner] = useState<{
    label: string;
    code: string;
  } | null>(null);
  const [resetCodesByAccount, setResetCodesByAccount] = useState<Record<string, string>>({});
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Per-pending-account wallet override selector
  const [approveWalletMap, setApproveWalletMap] = useState<Record<string, string>>({});

  const loadAccountsData = useCallback(async () => {
    try {
      const res = await api('/api/points/accounts');
      if (res.ok) {
        const data = await res.json();
        setAccounts(data.accounts || []);
        setActiveCodes(data.activeCodes || []);
        setTransfers(data.transfers || []);
        if (data.settings) {
          setTransfersEnabled(Boolean(data.settings.transfers_enabled));
          setSelfRedeemEnabled(Boolean(data.settings.self_redeem_enabled));
          setAllowSelfCreateWallet(data.settings.allow_self_create_wallet !== false);
          setSelfCreateRequiresApproval(Boolean(data.settings.self_create_wallet_requires_approval));
          setMinAmount(Number(data.settings.transfer_min_amount ?? 10));
          setDailyLimit(Number(data.settings.transfer_daily_limit ?? 5000));
          setFeePercent(Number(data.settings.transfer_fee_percent ?? 0));
        }
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccountsData();
  }, [loadAccountsData]);

  const pendingAccounts = useMemo(
    () => accounts.filter((a) => a.link_status === 'pending'),
    [accounts]
  );

  const linkedSupporterIds = useMemo(() => {
    const set = new Set<string>();
    for (const a of accounts) {
      if (a.supporter_id) set.add(a.supporter_id);
    }
    return set;
  }, [accounts]);

  const unlinkedSupporters = useMemo(
    () => supporters.filter((s) => !linkedSupporterIds.has(s.id)),
    [supporters, linkedSupporterIds]
  );

  const filteredAccounts = useMemo(() => {
    const q = normalizeSearchText(listSearch);
    if (!q) return accounts;
    return accounts.filter((a) => {
      const hay = normalizeSearchText(
        `${a.username} ${a.display_name} ${a.linked_nick || ''} ${a.requested_nick || ''}`
      );
      return hay.includes(q);
    });
  }, [accounts, listSearch]);

  const filteredTransfers = useMemo(() => {
    const q = normalizeSearchText(listSearch);
    if (!q) return transfers;
    return transfers.filter((t) => {
      const hay = normalizeSearchText(`${t.from_nick} ${t.to_nick} ${t.message || ''}`);
      return hay.includes(q);
    });
  }, [transfers, listSearch]);

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedCode(text);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const runAction = async (
    payload: Record<string, unknown>,
    busyKey: string,
    onSuccess?: (data: Record<string, unknown>) => void
  ) => {
    setBusyId(busyKey);
    try {
      const res = await api('/api/points/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('error', data?.error || 'Não foi possível concluir a ação.');
      } else {
        if (onSuccess) onSuccess(data);
        else if (data?.message) notify('success', String(data.message));
        await loadAccountsData();
        await onRefreshParent();
      }
    } catch {
      notify('error', 'Erro de conexão.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api('/api/points/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_wallet_settings',
          transfers_enabled: transfersEnabled,
          self_redeem_enabled: selfRedeemEnabled,
          allow_self_create_wallet: allowSelfCreateWallet,
          self_create_wallet_requires_approval: selfCreateRequiresApproval,
          transfer_min_amount: minAmount,
          transfer_daily_limit: dailyLimit,
          transfer_fee_percent: feePercent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify('success', 'Regras de transferências e auto-resgate salvas!');
        await onRefreshParent();
      } else {
        notify('error', data?.error || 'Erro ao salvar regras.');
      }
    } catch {
      notify('error', 'Erro de conexão.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="rounded-2xl bg-zinc-950/90 border border-lycoris-500/30 p-5 space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Users className="w-4 h-4 text-lycoris-400" />
          <h3 className="font-serif text-base font-bold text-white">
            Contas de Apoiadores, Transferências P2P &amp; Auto-Resgate
          </h3>
          {pendingAccounts.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-lycoris-600 text-white text-[10px] font-bold animate-pulse">
              {pendingAccounts.length} vínculo{pendingAccounts.length > 1 ? 's' : ''} pendente
              {pendingAccounts.length > 1 ? 's' : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              showSettings
                ? 'bg-lycoris-950/80 border-lycoris-500 text-lycoris-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Regras P2P / Resgate
          </button>
          <button
            type="button"
            onClick={loadAccountsData}
            className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300"
            title="Atualizar lista"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Resumo rápido de status */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span
          className={`px-2.5 py-1 rounded-full border font-semibold ${
            transfersEnabled
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
          }`}
        >
          Transferências P2P: {transfersEnabled ? 'Ativas' : 'Desativadas'}
        </span>
        <span
          className={`px-2.5 py-1 rounded-full border font-semibold ${
            selfRedeemEnabled
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
          }`}
        >
          Auto-Resgate na Loja: {selfRedeemEnabled ? 'Ativo' : 'Desativado'}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400">
          Taxa: {feePercent}% · Mín: {minAmount} · Limite/dia:{' '}
          {dailyLimit > 0 ? dailyLimit.toLocaleString('pt-BR') : 'Ilimitado'}
        </span>
      </div>

      {/* Painel de Regras */}
      {showSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl bg-black/50 border border-zinc-800 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-white">Transferências entre usuários</p>
                <p className="text-[10px] text-zinc-400">
                  Permite apoiadores enviarem {pointsConfig.currency_name} entre si.
                </p>
              </div>
              <input
                type="checkbox"
                checked={transfersEnabled}
                onChange={(e) => setTransfersEnabled(e.target.checked)}
                className="w-4 h-4 accent-lycoris-600"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-white">Auto-Resgate de itens na loja</p>
                <p className="text-[10px] text-zinc-400">
                  Apoiador vinculado resgata itens direto pela página pública.
                </p>
              </div>
              <input
                type="checkbox"
                checked={selfRedeemEnabled}
                onChange={(e) => setSelfRedeemEnabled(e.target.checked)}
                className="w-4 h-4 accent-lycoris-600"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-emerald-500/30 px-3.5 py-2.5 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-white">
                  Permitir criar nova carteira sem PIX
                </p>
                <p className="text-[10px] text-zinc-400">
                  Usuários novos criam carteira zerada para participar do Check-in Diário.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowSelfCreateWallet}
                onChange={(e) => setAllowSelfCreateWallet(e.target.checked)}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>

            <label
              className={`flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 cursor-pointer transition-opacity ${
                allowSelfCreateWallet ? '' : 'opacity-45 pointer-events-none'
              }`}
            >
              <div>
                <p className="text-xs font-bold text-white">
                  Exigir aprovação manual p/ nova carteira
                </p>
                <p className="text-[10px] text-zinc-400">
                  Desligado = libera automaticamente na hora (padrão).
                </p>
              </div>
              <input
                type="checkbox"
                checked={selfCreateRequiresApproval}
                onChange={(e) => setSelfCreateRequiresApproval(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-zinc-300">
                Mínimo por envio ({pointsConfig.currency_name})
              </label>
              <input
                type="number"
                min={1}
                value={minAmount}
                onChange={(e) => setMinAmount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-zinc-300">
                Limite diário (0 = ilimitado)
              </label>
              <input
                type="number"
                min={0}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-zinc-300">
                Taxa de envio (0% a 50%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={feePercent}
                onChange={(e) => setFeePercent(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-bold"
            >
              {savingSettings ? 'Salvando...' : 'Salvar Regras'}
            </button>
          </div>
        </form>
      )}

      {/* Banner de código gerado (vínculo ou reset de senha) */}
      {generatedBanner && (
        <div className="rounded-2xl bg-amber-950/40 border border-gothic-gold/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-amber-200 font-semibold">{generatedBanner.label}: </span>
            <code className="px-2 py-0.5 rounded bg-black/70 border border-gothic-gold/40 text-gothic-gold font-mono font-bold text-sm">
              {generatedBanner.code}
            </code>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => copyText(generatedBanner.code)}
              className="px-3 py-1 rounded-lg bg-gothic-gold text-black font-bold text-[11px] inline-flex items-center gap-1"
            >
              {copiedCode === generatedBanner.code ? (
                <>
                  <Check className="w-3 h-3" /> Copiado!
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" /> Copiar código
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setGeneratedBanner(null)}
              className="text-zinc-400 hover:text-white px-1.5"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Pedidos de Vínculo Pendentes (Aprovação em 1 clique) */}
      {pendingAccounts.length > 0 && (
        <div className="rounded-2xl bg-lycoris-950/30 border border-lycoris-500/45 p-4 space-y-2.5">
          <div className="text-xs font-bold text-lycoris-300 flex items-center gap-1.5">
            <Clock className="w-4 h-4" />
            Pedidos de Vínculo Aguardando Sua Aprovação ({pendingAccounts.length})
          </div>
          <div className="space-y-2">
            {pendingAccounts.map((acc) => {
              const selectedWalletId =
                approveWalletMap[acc.id] ?? acc.requested_supporter_id ?? '';
              return (
                <div
                  key={acc.id}
                  className="rounded-xl bg-black/60 border border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-white">
                      @{acc.username}{' '}
                      <span className="text-zinc-400 font-normal">({acc.display_name})</span>
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Pediu vínculo com:{' '}
                      <strong className="text-gothic-gold">
                        {acc.requested_nick || 'Não especificado'}
                      </strong>
                      {acc.requested_balance != null && (
                        <span className="ml-1 font-mono text-emerald-300">
                          ({acc.requested_balance.toLocaleString('pt-BR')} {pointsConfig.currency_name})
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <SupporterSearchCombobox
                      options={unlinkedSupporters}
                      value={selectedWalletId}
                      onChange={(id) =>
                        setApproveWalletMap((prev) => ({ ...prev, [acc.id]: id }))
                      }
                      placeholder="Buscar carteira livre..."
                      currencyName={pointsConfig.currency_name}
                      compact
                    />

                    <button
                      type="button"
                      disabled={busyId === acc.id || !selectedWalletId}
                      onClick={() =>
                        runAction(
                          {
                            action: 'approve_link',
                            account_id: acc.id,
                            supporter_id: selectedWalletId,
                          },
                          acc.id
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Aprovar
                    </button>
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() =>
                        runAction({ action: 'reject_link', account_id: acc.id }, acc.id)
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 border border-zinc-700 hover:border-red-500/40 text-zinc-300 hover:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Gerador rápido de Código de Vínculo */}
      <div className="rounded-xl bg-black/45 border border-zinc-800/80 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="text-xs text-zinc-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
            <span>Gerar código de vínculo de carteira (LYC-...) para enviar no privado:</span>
          </div>
          <p className="text-[11px] text-zinc-500 pl-5">
            Apenas para vincular carteira. Para redefinir senha, clique em{' '}
            <strong className="text-zinc-300">Reset Senha</strong> na conta abaixo (código{' '}
            <span className="font-mono text-gothic-gold">RST-...</span>).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SupporterSearchCombobox
            options={unlinkedSupporters}
            value={codeWalletId}
            onChange={setCodeWalletId}
            placeholder={`Buscar entre ${unlinkedSupporters.length} carteiras livres...`}
            currencyName={pointsConfig.currency_name}
          />
          <button
            type="button"
            disabled={!codeWalletId || busyId === 'gen-code'}
            onClick={() =>
              runAction(
                { action: 'generate_link_code', supporter_id: codeWalletId },
                'gen-code',
                (data) => {
                  setGeneratedBanner({
                    label: `Código de vínculo para ${data.supporter_nick}`,
                    code: String(data.code),
                  });
                  setCodeWalletId('');
                  notify('success', `Código ${data.code} gerado!`);
                }
              )
            }
            className="px-3.5 py-1.5 rounded-xl bg-gothic-gold hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Link2 className="w-3.5 h-3.5" />
            Gerar Código
          </button>
        </div>
      </div>

      {activeCodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-zinc-500">Códigos ativos:</span>
          {activeCodes.slice(0, 12).map((c) => (
            <div
              key={c.id}
              className="rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 inline-flex items-center overflow-hidden"
            >
              <button
                type="button"
                onClick={() => copyText(c.code)}
                className="px-2 py-0.5 hover:bg-zinc-800 font-mono inline-flex items-center gap-1 transition-colors"
                title={`Clique para copiar (${c.supporter_nick})`}
              >
                <span className="text-gothic-gold font-bold">{c.code}</span>
                <span className="text-zinc-400 font-sans">({c.supporter_nick})</span>
                {copiedCode === c.code ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3 text-zinc-500" />
                )}
              </button>
              <button
                type="button"
                disabled={busyId === `code-${c.id}`}
                onClick={() => {
                  if (
                    confirm(
                      `Desativar o código ${c.code} (${c.supporter_nick})? Ele não poderá mais ser usado.`
                    )
                  ) {
                    runAction(
                      { action: 'revoke_link_code', code_id: c.id },
                      `code-${c.id}`,
                      () => {
                        setGeneratedBanner((prev) => (prev?.code === c.code ? null : prev));
                      }
                    );
                  }
                }}
                aria-label={`Desativar código ${c.code}`}
                title="Desativar código não usado"
                className="px-1.5 py-0.5 border-l border-zinc-700/80 text-zinc-400 hover:text-red-300 hover:bg-red-950/60 disabled:opacity-50 transition-colors inline-flex items-center justify-center"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}

          {activeCodes.length > 1 && (
            <button
              type="button"
              disabled={busyId === 'revoke-all-codes'}
              onClick={() => {
                if (
                  confirm(
                    `Desativar todos os ${activeCodes.length} códigos de vínculo ativos não usados?`
                  )
                ) {
                  runAction(
                    { action: 'revoke_link_code', revoke_all: true },
                    'revoke-all-codes',
                    () => {
                      setGeneratedBanner((prev) =>
                        prev?.code?.startsWith('LYC-') ? null : prev
                      );
                    }
                  );
                }
              }}
              className="px-2 py-0.5 rounded-lg bg-red-950/40 hover:bg-red-950/75 border border-red-500/35 text-red-300 text-[10px] font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <X className="w-3 h-3" />
              Desativar todos
            </button>
          )}
        </div>
      )}

      {/* Abas: Contas | Transferências P2P + Busca Rápida */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'accounts'
                ? 'bg-lycoris-600 text-white'
                : 'bg-zinc-900 text-zinc-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Contas ({accounts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transfers')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'transfers'
                ? 'bg-lycoris-600 text-white'
                : 'bg-zinc-900 text-zinc-400 hover:text-white'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Transferências P2P ({transfers.length})
          </button>
        </div>

        <div className="relative w-full sm:w-60">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={listSearch}
            onChange={(e) => setListSearch(e.target.value)}
            placeholder={
              activeTab === 'accounts'
                ? 'Filtrar por @usuário ou nick...'
                : 'Filtrar por remetente ou destino...'
            }
            className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
          />
          {listSearch && (
            <button
              type="button"
              onClick={() => setListSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Lista de Contas */}
      {activeTab === 'accounts' && (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {filteredAccounts.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              {listSearch
                ? `Nenhuma conta encontrada para “${listSearch}”.`
                : 'Nenhuma conta de apoiador criada nesta loja ainda.'}
            </p>
          ) : (
            filteredAccounts.map((acc) => {
              const inlineResetCode = resetCodesByAccount[acc.id];
              return (
                <div
                  key={acc.id}
                  className="rounded-xl bg-black/45 border border-zinc-800/80 px-3.5 py-2.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white">@{acc.username}</span>
                        {acc.link_status === 'linked' && acc.linked_nick ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                            Carteira: {acc.linked_nick} ·{' '}
                            {Number(acc.linked_balance || 0).toLocaleString('pt-BR')}
                          </span>
                        ) : acc.link_status === 'pending' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                            Pendente ({acc.requested_nick})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-400 text-[10px]">
                            Sem vínculo
                          </span>
                        )}
                        {acc.is_blocked && (
                          <span className="px-2 py-0.5 rounded-full bg-red-950/80 border border-red-500/45 text-red-300 text-[10px] font-bold inline-flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" /> Bloqueada
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() =>
                          runAction(
                            { action: 'generate_reset_code', account_id: acc.id },
                            acc.id,
                            (data) => {
                              const codeStr = String(data.code);
                              setResetCodesByAccount((prev) => ({ ...prev, [acc.id]: codeStr }));
                              setGeneratedBanner({
                                label: `Código de reset de senha (30 min) para @${data.username}`,
                                code: codeStr,
                              });
                              notify('success', `Código de reset gerado para @${data.username}.`);
                            }
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200 inline-flex items-center gap-1"
                        title="Gerar código temporário para o usuário trocar a senha"
                      >
                        <KeyRound className="w-3 h-3 text-gothic-gold" />
                        Reset Senha
                      </button>

                      {acc.link_status === 'linked' && (
                        <button
                          type="button"
                          disabled={busyId === acc.id}
                          onClick={() => {
                            if (
                              confirm(`Desvincular a carteira "${acc.linked_nick}" de @${acc.username}?`)
                            ) {
                              runAction({ action: 'unlink_account', account_id: acc.id }, acc.id);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-300 inline-flex items-center gap-1"
                        >
                          <Unlink className="w-3 h-3" />
                          Desvincular
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() =>
                          runAction(
                            {
                              action: 'toggle_block',
                              account_id: acc.id,
                              is_blocked: !acc.is_blocked,
                            },
                            acc.id
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] inline-flex items-center gap-1 ${
                          acc.is_blocked
                            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                            : 'bg-zinc-900 hover:bg-red-950/60 border-zinc-700 hover:border-red-500/40 text-zinc-300 hover:text-red-300'
                        }`}
                      >
                        {acc.is_blocked ? (
                          <>
                            <Unlock className="w-3 h-3" /> Desbloquear
                          </>
                        ) : (
                          <>
                            <Ban className="w-3 h-3" /> Bloquear
                          </>
                        )}
                      </button>

                      {acc.link_status !== 'linked' && !acc.supporter_id && (
                        <button
                          type="button"
                          disabled={busyId === acc.id}
                          onClick={() => {
                            if (
                              confirm(
                                `Deletar permanentemente a conta @${acc.username} (sem carteira vinculada)? Esta ação não pode ser desfeita.`
                              )
                            ) {
                              runAction(
                                { action: 'delete_account', account_id: acc.id },
                                acc.id,
                                () => {
                                  setResetCodesByAccount((prev) => {
                                    const next = { ...prev };
                                    delete next[acc.id];
                                    return next;
                                  });
                                }
                              );
                            }
                          }}
                          title="Deletar conta sem carteira vinculada"
                          className="px-2.5 py-1 rounded-lg bg-red-950/45 hover:bg-red-950/80 border border-red-500/40 hover:border-red-500/70 text-[11px] text-red-300 hover:text-red-200 inline-flex items-center gap-1 disabled:opacity-50 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          Deletar
                        </button>
                      )}
                    </div>
                  </div>

                  {inlineResetCode && (
                    <div className="rounded-lg bg-amber-950/45 border border-gothic-gold/45 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] text-amber-200 font-semibold">
                          Código de reset (30 min):
                        </span>
                        <code className="px-2 py-0.5 rounded bg-black/70 border border-gothic-gold/40 text-gothic-gold font-mono font-bold text-xs">
                          {inlineResetCode}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(inlineResetCode)}
                        className="px-2.5 py-1 rounded-lg bg-gothic-gold text-black font-bold text-[11px] inline-flex items-center gap-1"
                      >
                        {copiedCode === inlineResetCode ? (
                          <>
                            <Check className="w-3 h-3" /> Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copiar
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Histórico de Transferências P2P */}
      {activeTab === 'transfers' && (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {filteredTransfers.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              {listSearch
                ? `Nenhuma transferência encontrada para “${listSearch}”.`
                : 'Nenhuma transferência entre apoiadores registrada ainda.'}
            </p>
          ) : (
            filteredTransfers.map((tr) => (
              <div
                key={tr.id}
                className="rounded-xl bg-black/45 border border-zinc-800/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-white">{tr.from_nick}</span>
                    <span className="text-zinc-500">→</span>
                    <span className="font-bold text-gothic-gold">{tr.to_nick}</span>
                    <span className="font-mono font-bold text-emerald-300">
                      {tr.net_amount.toLocaleString('pt-BR')} {pointsConfig.currency_name}
                    </span>
                    {tr.fee_amount > 0 && (
                      <span className="text-[10px] text-amber-300 font-mono">
                        (taxa {tr.fee_amount})
                      </span>
                    )}
                    {tr.status === 'reversed' && (
                      <span className="px-1.5 py-0.5 rounded bg-red-950/80 border border-red-500/40 text-red-300 text-[10px] font-bold">
                        Estornada
                      </span>
                    )}
                  </div>
                  {tr.message && <p className="text-[11px] text-zinc-400">“{tr.message}”</p>}
                  <p className="text-[10px] text-zinc-500">
                    {new Date(tr.created_at).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>

                {tr.status === 'completed' && (
                  <button
                    type="button"
                    disabled={busyId === tr.id}
                    onClick={() => {
                      if (
                        confirm(
                          `Estornar transferência de ${tr.gross_amount} ${pointsConfig.currency_name} (${tr.from_nick} → ${tr.to_nick})?`
                        )
                      ) {
                        runAction({ action: 'reverse_transfer', transfer_id: tr.id }, tr.id);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-red-950/60 border border-zinc-700 hover:border-red-500/40 text-[11px] text-zinc-300 hover:text-red-300 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Estornar
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
