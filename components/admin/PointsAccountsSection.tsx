"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  PointsConfig,
  PointsTransferRecord,
  SupporterAccountAdminItem,
  SupporterLinkCodeRecord,
  SupporterPointsRecord,
} from '@/lib/types';
import { api } from './adminApi';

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
  const [showSettings, setShowSettings] = useState(false);

  // Settings form
  const [transfersEnabled, setTransfersEnabled] = useState(true);
  const [selfRedeemEnabled, setSelfRedeemEnabled] = useState(true);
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
                    <select
                      value={selectedWalletId}
                      onChange={(e) =>
                        setApproveWalletMap((prev) => ({ ...prev, [acc.id]: e.target.value }))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-white max-w-[180px]"
                    >
                      <option value="">Selecionar carteira...</option>
                      {unlinkedSupporters.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.display_nick} ({Number(s.balance || 0).toLocaleString('pt-BR')})
                        </option>
                      ))}
                    </select>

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
        <div className="text-xs text-zinc-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
          <span>Gerar código de vínculo rápido (1 uso) para enviar no privado:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={codeWalletId}
            onChange={(e) => setCodeWalletId(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white max-w-[220px]"
          >
            <option value="">Escolher carteira livre...</option>
            {unlinkedSupporters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.display_nick} ({Number(s.balance || 0).toLocaleString('pt-BR')})
              </option>
            ))}
          </select>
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
          {activeCodes.slice(0, 8).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => copyText(c.code)}
              className="px-2 py-0.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-mono inline-flex items-center gap-1"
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
          ))}
        </div>
      )}

      {/* Abas: Contas | Transferências P2P */}
      <div className="flex items-center gap-1.5 border-b border-zinc-800/80 pb-2">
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

      {/* Lista de Contas */}
      {activeTab === 'accounts' && (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {accounts.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              Nenhuma conta de apoiador criada nesta loja ainda.
            </p>
          ) : (
            accounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xl bg-black/45 border border-zinc-800/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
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
                          setGeneratedBanner({
                            label: `Código de reset de senha (30 min) para @${data.username}`,
                            code: String(data.code),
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
                        if (confirm(`Desvincular a carteira "${acc.linked_nick}" de @${acc.username}?`)) {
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
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Histórico de Transferências P2P */}
      {activeTab === 'transfers' && (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {transfers.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              Nenhuma transferência entre apoiadores registrada ainda.
            </p>
          ) : (
            transfers.map((tr) => (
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
