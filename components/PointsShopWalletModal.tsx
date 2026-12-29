"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Wallet,
  X,
  LogIn,
  UserPlus,
  KeyRound,
  Send,
  ShoppingBag,
  ReceiptText,
  Link2,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  LogOut,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
  ShieldCheck,
  Search,
  Disc3,
  Minus,
  Plus,
  Eye,
  EyeOff,
  Copy,
  Check,
} from 'lucide-react';
import { PointsShopItemVariant, SupporterLinkStatus, WalletCheckinState } from '@/lib/types';
import { applyShopMerchantDiscount, stripEmojis } from '@/lib/grimoire';
import { GrimoireRelicIcon } from './GrimoireIcons';
import { collectDeviceFingerprint } from '@/lib/deviceFingerprint';

export interface WalletMeResponse {
  authenticated: boolean;
  account: {
    id: string;
    username: string;
    display_name: string;
    supporter_id: string | null;
    requested_supporter_id: string | null;
    requested_nick: string | null;
    link_status: SupporterLinkStatus;
    is_blocked: boolean;
  } | null;
  wallet: {
    id: string;
    display_nick: string;
    balance: number;
    total_earned: number;
    total_spent: number;
    pix_count: number;
    is_nitro_booster?: boolean;
    rank: number | null;
  } | null;
  ledger: {
    id: string;
    delta: number;
    reason: string;
    note: string;
    amount_brl?: number | null;
    created_at: string;
  }[];
  redemptions: {
    id: string;
    item_name: string;
    item_image_url?: string | null;
    price_points: number;
    status: string;
    note?: string | null;
    delivery_code?: string | null;
    source?: string;
    delivered_at?: string | null;
    refunded_at?: string | null;
    created_at: string;
  }[];
  prizes?: import('@/lib/types').WalletPrizeDeliveryItem[];
  adminNotifications?: import('@/lib/types').AdminWalletNotification[];
  dailyTransferred: number;
  checkin?: WalletCheckinState | null;
}

export interface WalletDirectoryEntry {
  id: string;
  display_nick: string;
}

interface CurrencyMeta {
  currency_name: string;
  currency_symbol: string;
  currency_icon_url?: string | null;
}

interface ShopWalletRules {
  transfers_enabled: boolean;
  self_redeem_enabled: boolean;
  allow_self_create_wallet?: boolean;
  self_create_wallet_requires_approval?: boolean;
  transfer_min_amount: number;
  transfer_daily_limit: number;
  transfer_fee_percent: number;
}

interface PointsShopWalletModalProps {
  open: boolean;
  initialTab?: 'transfer' | 'redemptions' | 'ledger';
  onClose: () => void;
  shopKey: string;
  currency: CurrencyMeta;
  rules: ShopWalletRules;
  walletMe: WalletMeResponse | null;
  walletDirectory: WalletDirectoryEntry[];
  onRefreshAll: () => Promise<void>;
}

const REASON_LABELS: Record<string, { label: string; color: string }> = {
  pix: { label: 'PIX', color: 'text-emerald-300 bg-emerald-950/70 border-emerald-500/35' },
  backfill: { label: 'PIX', color: 'text-emerald-300 bg-emerald-950/70 border-emerald-500/35' },
  daily_checkin: { label: 'Check-in', color: 'text-orange-300 bg-orange-950/75 border-orange-500/45' },
  transfer_in: { label: 'Recebido', color: 'text-sky-300 bg-sky-950/70 border-sky-500/35' },
  transfer_out: { label: 'Enviado', color: 'text-rose-300 bg-rose-950/70 border-rose-500/35' },
  transfer_reversal: { label: 'Estorno', color: 'text-amber-300 bg-amber-950/70 border-amber-500/35' },
  shop_redeem: { label: 'Resgate', color: 'text-purple-300 bg-purple-950/70 border-purple-500/35' },
  shop_refund: { label: 'Reembolso', color: 'text-emerald-300 bg-emerald-950/70 border-emerald-500/35' },
  manual_add: { label: 'Bônus', color: 'text-gothic-gold bg-amber-950/70 border-gothic-gold/40' },
  manual_remove: { label: 'Ajuste', color: 'text-zinc-300 bg-zinc-900 border-zinc-700' },
  jar_break: { label: 'Jarro Quebrou', color: 'text-rose-200 bg-gradient-to-r from-rose-950/85 to-amber-950/75 border-gothic-gold/50' },
};

function useModalScrollLock(locked: boolean, onEscape?: () => void) {
  useEffect(() => {
    if (!locked || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevHtmlScrollBehavior = html.style.scrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    const prevBodyPaddingRight = body.style.paddingRight;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onEscape) {
        onEscape();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.paddingRight = prevBodyPaddingRight;

      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, scrollY);
      html.style.scrollBehavior = prevHtmlScrollBehavior;
    };
  }, [locked, onEscape]);
}

export function PointsShopWalletModal({
  open,
  initialTab = 'transfer',
  onClose,
  shopKey,
  currency,
  rules,
  walletMe,
  walletDirectory,
  onRefreshAll,
}: PointsShopWalletModalProps) {
  const [mounted, setMounted] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [walletTab, setWalletTab] = useState<'transfer' | 'redemptions' | 'ledger'>(initialTab);

  // Auth form fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const allowSelfCreate = rules.allow_self_create_wallet !== false;
  const [regLinkMode, setRegLinkMode] = useState<'new' | 'none' | 'nick' | 'code'>(
    allowSelfCreate ? 'new' : 'nick'
  );
  const [regNewWalletNick, setRegNewWalletNick] = useState('');
  const [regSupporterId, setRegSupporterId] = useState('');
  const [regNickText, setRegNickText] = useState('');
  const [regLinkCode, setRegLinkCode] = useState('');
  const [resetCode, setResetCode] = useState('');

  // Link wallet fields (when logged in but unlinked)
  const [createWalletNick, setCreateWalletNick] = useState('');
  const [linkSearch, setLinkSearch] = useState('');
  const [selectedLinkId, setSelectedLinkId] = useState('');
  const [linkCodeInput, setLinkCodeInput] = useState('');

  // Transfer fields
  const [recipientSearch, setRecipientSearch] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferMsg, setTransferMsg] = useState('');

  // Copied redemption delivery code feedback
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) {
      setWalletTab(initialTab);
      setFeedback(null);
      setShowPassword(false);
      setShowConfirmPassword(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [authMode]);

  useModalScrollLock(open, onClose);

  const ownSupporterId = walletMe?.wallet?.id || null;

  const normalizeQ = (raw: string) =>
    String(raw || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const filterDirectory = (list: WalletDirectoryEntry[], rawQuery: string, limit = 15) => {
    const q = normalizeQ(rawQuery);
    if (!q) return { items: list.slice(0, limit), total: list.length };
    const starts: WalletDirectoryEntry[] = [];
    const contains: WalletDirectoryEntry[] = [];
    for (const w of list) {
      const nick = normalizeQ(w.display_nick);
      if (nick.startsWith(q)) starts.push(w);
      else if (nick.includes(q)) contains.push(w);
    }
    const all = [...starts, ...contains];
    return { items: all.slice(0, limit), total: all.length };
  };

  const regNickSearchRes = useMemo(
    () => filterDirectory(walletDirectory, regNickText, 12),
    [walletDirectory, regNickText]
  );

  const filteredLinkOptions = useMemo(
    () => filterDirectory(walletDirectory, linkSearch, 15).items,
    [walletDirectory, linkSearch]
  );

  const recipientSearchRes = useMemo(() => {
    const others = walletDirectory.filter((w) => w.id !== ownSupporterId);
    return filterDirectory(others, recipientSearch, 15);
  }, [walletDirectory, ownSupporterId, recipientSearch]);

  const recipientOptions = recipientSearchRes.items;

  const selectedRecipient = useMemo(
    () => walletDirectory.find((w) => w.id === recipientId) || null,
    [walletDirectory, recipientId]
  );

  if (!open || !mounted) return null;

  const isAuth = Boolean(walletMe?.authenticated && walletMe.account);
  const account = walletMe?.account || null;
  const wallet = walletMe?.wallet || null;
  const balance = Number(wallet?.balance || 0);
  const parsedAmount = Math.max(0, Math.trunc(Number(transferAmount) || 0));
  const feeAmount =
    rules.transfer_fee_percent > 0
      ? Math.floor((parsedAmount * rules.transfer_fee_percent) / 100)
      : 0;
  const netAmount = Math.max(0, parsedAmount - feeAmount);
  const remainingDaily =
    rules.transfer_daily_limit > 0
      ? Math.max(0, rules.transfer_daily_limit - Number(walletMe?.dailyTransferred || 0))
      : null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_key: shopKey, username, password, device_fp }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Erro ao entrar.' });
      } else {
        setPassword('');
        setFeedback({ type: 'success', text: 'Login realizado com sucesso!' });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setFeedback({ type: 'error', text: 'As senhas não conferem.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          username,
          display_name: displayName || username,
          password,
          device_fp,
          ...(regLinkMode === 'new' && allowSelfCreate
            ? {
                create_new_wallet: true,
                wallet_nick: (regNewWalletNick || displayName || username).trim(),
              }
            : regLinkMode === 'code' && regLinkCode.trim()
            ? { link_code: regLinkCode.trim() }
            : regLinkMode === 'nick'
            ? {
                requested_supporter_id: regSupporterId || undefined,
                requested_nick: regNickText.trim() || undefined,
              }
            : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Erro ao criar conta.' });
      } else {
        setPassword('');
        setConfirmPassword('');
        setFeedback({ type: 'success', text: json?.message || 'Conta criada!' });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setFeedback({ type: 'error', text: 'As senhas não conferem.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/points/wallet/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          username,
          reset_code: resetCode.trim(),
          new_password: password,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Erro ao redefinir senha.' });
      } else {
        setPassword('');
        setConfirmPassword('');
        setResetCode('');
        setFeedback({ type: 'success', text: json?.message || 'Senha redefinida!' });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await fetch('/api/points/wallet/logout', { method: 'POST' });
      await onRefreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNewWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNick = (createWalletNick || account?.display_name || account?.username || '').trim();
    if (targetNick.length < 2) {
      setFeedback({ type: 'error', text: 'Informe um nick válido (mínimo 2 caracteres).' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          action: 'create_new_wallet',
          nick: targetNick,
          device_fp,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Não foi possível criar sua carteira.' });
      } else {
        setCreateWalletNick('');
        setFeedback({
          type: 'success',
          text: json?.message || 'Nova carteira criada com sucesso!',
        });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const handleLinkByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCodeInput.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_key: shopKey, link_code: linkCodeInput.trim(), device_fp }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Código inválido.' });
      } else {
        setLinkCodeInput('');
        setFeedback({ type: 'success', text: json?.message || 'Carteira vinculada!' });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLinkId && !linkSearch.trim()) {
      setFeedback({ type: 'error', text: 'Digite ou selecione seu nick do ranking.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          supporter_id: selectedLinkId || undefined,
          nick: linkSearch.trim() || undefined,
          device_fp,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Erro ao solicitar vínculo.' });
      } else {
        setFeedback({ type: 'success', text: json?.message || 'Pedido enviado!' });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientId && !recipientSearch.trim()) {
      setFeedback({ type: 'error', text: 'Selecione ou digite o nick do destinatário.' });
      return;
    }
    if (parsedAmount <= 0) {
      setFeedback({ type: 'error', text: 'Informe a quantidade de pontos.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/points/wallet/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          to_supporter_id: recipientId || undefined,
          to_nick: !recipientId ? recipientSearch.trim() : undefined,
          amount: parsedAmount,
          message: transferMsg.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Erro ao transferir pontos.' });
      } else {
        setTransferAmount('');
        setTransferMsg('');
        setRecipientId('');
        setRecipientSearch('');
        setFeedback({ type: 'success', text: json?.message || 'Transferência concluída!' });
        await onRefreshAll();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Erro de conexão.' });
    } finally {
      setBusy(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overscroll-none touch-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto overscroll-contain touch-pan-y rounded-3xl bg-[#0b0b12] border border-lycoris-500/35 shadow-[0_0_50px_rgba(225,29,72,0.25)] p-5 sm:p-6 space-y-5 text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-lycoris-950/90 border border-lycoris-500/40 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 text-lycoris-400" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-lg font-bold text-white truncate">
                {isAuth ? `Minha Carteira · @${account?.username}` : 'Carteira de Apoiador'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {isAuth
                  ? `Envie ${currency.currency_name}, acompanhe seu extrato e resgate prêmios.`
                  : `Entre ou crie sua conta para transferir ${currency.currency_name} e resgatar prêmios.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isAuth && (
              <button
                type="button"
                onClick={handleLogout}
                disabled={busy}
                title="Sair da conta"
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar modal"
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs border flex items-start gap-2 ${
              feedback.type === 'error'
                ? 'bg-red-950/50 border-red-500/45 text-red-200'
                : 'bg-emerald-950/50 border-emerald-500/45 text-emerald-200'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* ESTADO 1: DESLOGADO */}
        {!isAuth && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-zinc-950 border border-zinc-800/90">
              {(
                [
                  { id: 'login', label: 'Entrar', Icon: LogIn },
                  { id: 'register', label: 'Criar Conta', Icon: UserPlus },
                  { id: 'reset', label: 'Resetar Senha', Icon: KeyRound },
                ] as const
              ).map((tab) => {
                const TabIcon = tab.Icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setAuthMode(tab.id);
                      setFeedback(null);
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      authMode === tab.id
                        ? 'bg-lycoris-600 text-white shadow'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {authMode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-zinc-300">Nome de usuário</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ex.: lupratu"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-zinc-300">Senha</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Sua senha"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                  Entrar na minha carteira
                </button>
              </form>
            )}

            {authMode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Usuário (para login) *
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Ex.: lupratu"
                      className="w-full px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Nome de exibição
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Como quer aparecer"
                      className="w-full px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Senha (mín. 6) *
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full pl-3 pr-10 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Confirmar senha *
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full pl-3 pr-10 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        title={showConfirmPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white transition-colors"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Vínculo ou criação de carteira já no cadastro */}
                <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-gothic-gold inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      Carteira de {currency.currency_name}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ...(allowSelfCreate
                            ? ([{ id: 'new', label: 'Nova Carteira' }] as const)
                            : []),
                          { id: 'nick', label: 'Por Nick' },
                          { id: 'code', label: 'Código' },
                          { id: 'none', label: 'Depois' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setRegLinkMode(m.id)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                            regLinkMode === m.id
                              ? m.id === 'new'
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-lycoris-600 border-lycoris-500 text-white'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {regLinkMode === 'new' && allowSelfCreate && (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={regNewWalletNick}
                        onChange={(e) => setRegNewWalletNick(e.target.value)}
                        placeholder={
                          displayName.trim() || username.trim()
                            ? `Nick da carteira (padrão: ${displayName.trim() || username.trim()})`
                            : 'Nick da carteira (ex: seu nick da live/LivePix)'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-black/70 border border-emerald-500/35 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                      <p className="text-[10px] text-zinc-300 leading-relaxed">
                        <strong className="text-emerald-300">Ainda não mandou PIX?</strong> Criamos
                        sua carteira zerada{' '}
                        {rules.self_create_wallet_requires_approval
                          ? 'para aprovação rápida do streamer'
                          : 'na hora para você começar a ganhar pontos no Check-in Diário'}
                        ! Use o mesmo nick do LivePix para que futuros PIX caiam nela
                        automaticamente.
                      </p>
                    </div>
                  )}

                  {regLinkMode === 'nick' && (
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={regNickText}
                          onChange={(e) => {
                            setRegNickText(e.target.value);
                            setRegSupporterId('');
                          }}
                          placeholder="Digite ou busque seu nick do LivePix..."
                          className="w-full pl-9 pr-8 py-2 rounded-xl bg-black/70 border border-zinc-800 text-xs text-white focus:outline-none focus:border-lycoris-500"
                        />
                        {regNickText && (
                          <button
                            type="button"
                            onClick={() => {
                              setRegNickText('');
                              setRegSupporterId('');
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {regNickSearchRes.items.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
                          {regNickSearchRes.items.map((w) => (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => {
                                setRegSupporterId(w.id);
                                setRegNickText(w.display_nick);
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                regSupporterId === w.id
                                  ? 'bg-lycoris-600 border-lycoris-400 text-white'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                              }`}
                            >
                              {w.display_nick}
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="text-[10px] text-zinc-400">
                        {regNickSearchRes.total > regNickSearchRes.items.length
                          ? `Mostrando ${regNickSearchRes.items.length} de ${regNickSearchRes.total} nicks — digite para filtrar. `
                          : ''}
                        O streamer aprova o vínculo em 1 clique para proteger seu saldo.
                      </p>
                    </div>
                  )}

                  {regLinkMode === 'code' && (
                    <div className="space-y-1">
                      <input
                        type="text"
                        value={regLinkCode}
                        onChange={(e) => setRegLinkCode(e.target.value.toUpperCase())}
                        placeholder="Ex.: LYC-7K9P"
                        className="w-full px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-xs font-mono uppercase text-white focus:outline-none focus:border-lycoris-500"
                      />
                      <p className="text-[10px] text-zinc-400">
                        Código fornecido pelo streamer — vincula sua carteira na hora!
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  Criar Conta
                </button>
              </form>
            )}

            {authMode === 'reset' && (
              <form onSubmit={handleResetPassword} className="space-y-3">
                <p className="text-xs text-zinc-400">
                  Esqueceu sua senha? Peça um <strong>código de redefinição</strong> ao streamer no
                  Discord/live e preencha abaixo.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">Seu usuário</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Ex.: lupratu"
                      className="w-full px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Código de reset (RST-...)
                    </label>
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                      placeholder="RST-XXXXXX"
                      className="w-full px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm font-mono uppercase text-white focus:outline-none focus:border-lycoris-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">Nova senha</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full pl-3 pr-10 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Confirmar nova senha
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                        className="w-full pl-3 pr-10 py-2 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        title={showConfirmPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white transition-colors"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
                >
                  {busy ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  Atualizar Senha e Entrar
                </button>
              </form>
            )}
          </div>
        )}

        {/* ESTADO 2: LOGADO MAS AINDA SEM VÍNCULO APROVADO */}
        {isAuth && account && account.link_status !== 'linked' && (
          <div className="space-y-4">
            {account.link_status === 'pending' && (
              <div className="rounded-2xl bg-amber-950/35 border border-amber-500/40 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                  <Clock className="w-4 h-4" />
                  Pedido de vínculo aguardando aprovação
                </div>
                <p className="text-xs text-zinc-300">
                  Você solicitou vínculo com a carteira{' '}
                  <strong className="text-white">{account.requested_nick || 'selecionada'}</strong>.
                  Avise o streamer no chat/Discord para aprovar em 1 clique — ou use um código de
                  vínculo abaixo para liberar imediatamente.
                </p>
              </div>
            )}

            {account.link_status === 'rejected' && (
              <div className="rounded-2xl bg-red-950/35 border border-red-500/40 p-3.5 text-xs text-red-200 flex items-center gap-2">
                <XCircle className="w-4 h-4 shrink-0 text-red-400" />
                Seu pedido anterior foi recusado. Selecione seu nick correto ou use um código do
                streamer abaixo.
              </div>
            )}

            {/* Criar nova carteira (saldo 0 — para quem ainda não tem PIX registrado) */}
            {allowSelfCreate && (
              <form
                onSubmit={handleCreateNewWallet}
                className="rounded-2xl bg-gradient-to-br from-emerald-950/45 via-zinc-950/90 to-zinc-950/90 border border-emerald-500/45 p-4 space-y-2.5"
              >
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 shrink-0" />
                  <span>
                    Criar Nova Carteira{' '}
                    {rules.self_create_wallet_requires_approval
                      ? '(solicitar criação)'
                      : '(libera na hora)'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  Ainda não enviou nenhum PIX? Crie uma carteira nova zerada agora para começar a
                  ganhar {currency.currency_name} no <strong>Check-in Diário</strong>! Use o mesmo
                  nick do LivePix para que futuros PIX caiam direto nela.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={createWalletNick}
                    onChange={(e) => setCreateWalletNick(e.target.value)}
                    placeholder={`Nick da carteira (padrão: ${account.display_name || account.username})`}
                    className="flex-1 px-3 py-2 rounded-xl bg-black/70 border border-emerald-500/35 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold shrink-0"
                  >
                    {busy ? 'Criando...' : 'Criar Nova Carteira'}
                  </button>
                </div>
              </form>
            )}

            {/* Vínculo imediato por código */}
            <form
              onSubmit={handleLinkByCode}
              className="rounded-2xl bg-zinc-950/90 border border-gothic-gold/35 p-4 space-y-2.5"
            >
              <div className="text-xs font-bold text-gothic-gold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                Tenho um código de vínculo do streamer (libera na hora)
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={linkCodeInput}
                  onChange={(e) => setLinkCodeInput(e.target.value.toUpperCase())}
                  placeholder="Ex.: LYC-7K9P"
                  className="flex-1 px-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-xs font-mono uppercase text-white focus:outline-none focus:border-gothic-gold"
                />
                <button
                  type="submit"
                  disabled={busy || !linkCodeInput.trim()}
                  className="px-4 py-2 rounded-xl bg-gothic-gold hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold shrink-0"
                >
                  Vincular
                </button>
              </div>
            </form>

            {/* Solicitar aprovação pelo nick */}
            <form
              onSubmit={handleRequestLink}
              className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3"
            >
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-lycoris-400" />
                Ou solicite vínculo ao seu nick do LivePix
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={linkSearch}
                  onChange={(e) => {
                    setLinkSearch(e.target.value);
                    setSelectedLinkId('');
                  }}
                  placeholder="Busque seu nick do ranking..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/70 border border-zinc-800 text-xs text-white focus:outline-none focus:border-lycoris-500"
                />
              </div>

              {filteredLinkOptions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {filteredLinkOptions.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setSelectedLinkId(w.id);
                        setLinkSearch(w.display_nick);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                        selectedLinkId === w.id
                          ? 'bg-lycoris-600 border-lycoris-400 text-white'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {w.display_nick}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="submit"
                disabled={busy || (!selectedLinkId && !linkSearch.trim())}
                className="w-full py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {account.link_status === 'pending'
                  ? 'Atualizar Pedido de Vínculo'
                  : 'Solicitar Aprovação de Vínculo'}
              </button>
            </form>
          </div>
        )}

        {/* ESTADO 3: LOGADO E VINCULADO */}
        {isAuth && account && account.link_status === 'linked' && wallet && (
          <div className="space-y-4">
            {/* Card de Saldo */}
            <div className="rounded-2xl bg-gradient-to-br from-lycoris-950/60 via-zinc-950 to-zinc-950 border border-lycoris-500/35 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-zinc-400">
                  Carteira vinculada: <strong className="text-white">{wallet.display_nick}</strong>
                  {wallet.rank ? (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-gothic-gold/15 border border-gothic-gold/40 text-gothic-gold text-[10px] font-bold">
                      #{wallet.rank} no Rank
                    </span>
                  ) : null}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  {currency.currency_icon_url ? (
                    <img
                      src={currency.currency_icon_url}
                      alt={currency.currency_name}
                      className="w-6 h-6 rounded object-contain"
                    />
                  ) : (
                    <span className="text-xl">{currency.currency_symbol}</span>
                  )}
                  <span className="font-mono text-2xl font-black text-white">
                    {balance.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs font-semibold text-zinc-400">
                    {currency.currency_name}
                  </span>
                </div>
              </div>
              <div className="text-right text-[11px] text-zinc-400 space-y-0.5">
                <div>
                  Acumulado:{' '}
                  <span className="font-mono text-emerald-300 font-semibold">
                    +{wallet.total_earned.toLocaleString('pt-BR')}
                  </span>
                </div>
                <div>
                  Gasto em prêmios:{' '}
                  <span className="font-mono text-zinc-200 font-semibold">
                    {wallet.total_spent.toLocaleString('pt-BR')}
                  </span>
                </div>
              </div>
            </div>

            {/* Abas internas */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-zinc-950 border border-zinc-800/90">
              {(
                [
                  { id: 'transfer', label: 'Enviar Pontos', Icon: Send },
                  {
                    id: 'redemptions',
                    label: `Resgates (${walletMe?.redemptions?.length || 0})`,
                    Icon: ShoppingBag,
                  },
                  { id: 'ledger', label: 'Extrato', Icon: ReceiptText },
                ] as const
              ).map((t) => {
                const TabIcon = t.Icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setWalletTab(t.id);
                      setFeedback(null);
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      walletTab === t.id
                        ? 'bg-lycoris-600 text-white shadow'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* ABA 1: TRANSFERIR PONTOS P2P */}
            {walletTab === 'transfer' && (
              <div className="space-y-3">
                {!rules.transfers_enabled ? (
                  <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 text-center text-xs text-zinc-400">
                    Transferências entre apoiadores estão desativadas pelo streamer no momento.
                  </div>
                ) : (
                  <form onSubmit={handleTransfer} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-zinc-300">
                        Para quem deseja enviar?
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={recipientSearch}
                          onChange={(e) => {
                            setRecipientSearch(e.target.value);
                            setRecipientId('');
                          }}
                          onKeyDown={(e) => {
                            if (
                              e.key === 'Enter' &&
                              !recipientId &&
                              recipientSearch.trim() &&
                              recipientOptions.length > 0
                            ) {
                              e.preventDefault();
                              setRecipientId(recipientOptions[0].id);
                              setRecipientSearch(recipientOptions[0].display_nick);
                            }
                          }}
                          placeholder="Digite o nick do destinatário para filtrar..."
                          className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-black/70 border border-zinc-800 text-sm text-white focus:outline-none focus:border-lycoris-500"
                        />
                        {(recipientSearch || recipientId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecipientSearch('');
                              setRecipientId('');
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {selectedRecipient ? (
                        <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-lycoris-950/50 border border-lycoris-500/40 text-xs">
                          <span>
                            Destinatário selecionado:{' '}
                            <strong className="text-white">{selectedRecipient.display_nick}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRecipientId('');
                              setRecipientSearch('');
                            }}
                            className="text-zinc-400 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        recipientOptions.length > 0 && (
                          <div className="space-y-1">
                            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-0.5">
                              {recipientOptions.map((w) => (
                                <button
                                  key={w.id}
                                  type="button"
                                  onClick={() => {
                                    setRecipientId(w.id);
                                    setRecipientSearch(w.display_nick);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-lycoris-500/45 text-[11px] font-semibold text-zinc-200 transition-colors"
                                >
                                  {w.display_nick}
                                </button>
                              ))}
                            </div>
                            {recipientSearchRes.total > recipientOptions.length && (
                              <p className="text-[10px] text-zinc-500">
                                Exibindo {recipientOptions.length} de {recipientSearchRes.total}{' '}
                                apoiadores — digite o nick para filtrar mais rápido.
                              </p>
                            )}
                          </div>
                        )
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <label className="font-semibold text-zinc-300">
                          Quantidade de {currency.currency_name}
                        </label>
                        <span className="text-zinc-400">
                          Mín: {rules.transfer_min_amount}
                          {remainingDaily !== null
                            ? ` · Restante hoje: ${remainingDaily.toLocaleString('pt-BR')}`
                            : ''}
                        </span>
                      </div>
                      <input
                        type="number"
                        min={rules.transfer_min_amount}
                        max={balance}
                        required
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        placeholder={`Ex.: ${Math.max(rules.transfer_min_amount, 50)}`}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-zinc-800 text-sm font-mono text-white focus:outline-none focus:border-lycoris-500"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {[50, 100, 250, 500].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setTransferAmount(String(Math.min(balance, v)))}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-mono text-zinc-300"
                          >
                            {v}
                          </button>
                        ))}
                        {balance > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTransferAmount(
                                String(
                                  remainingDaily !== null
                                    ? Math.min(balance, remainingDaily)
                                    : balance
                                )
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/40 text-[11px] font-semibold text-gothic-gold"
                          >
                            Máx
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300">
                        Recado de presente (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={transferMsg}
                        onChange={(e) => setTransferMsg(e.target.value)}
                        placeholder="Ex.: Pra ajudar a pegar a caneca!"
                        className="w-full px-3.5 py-2 rounded-xl bg-black/70 border border-zinc-800 text-xs text-white focus:outline-none focus:border-lycoris-500"
                      />
                    </div>

                    {parsedAmount > 0 && (
                      <div className="rounded-xl bg-zinc-950 border border-zinc-800/90 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                        <span className="text-zinc-400">
                          {feeAmount > 0 ? (
                            <>
                              Taxa ({rules.transfer_fee_percent}%):{' '}
                              <strong className="text-amber-300">-{feeAmount}</strong> · Destinatário
                              recebe:
                            </>
                          ) : (
                            <>Destinatário recebe (sem taxa):</>
                          )}
                        </span>
                        <span className="font-mono font-black text-emerald-300">
                          +{netAmount.toLocaleString('pt-BR')} {currency.currency_name}
                        </span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy || parsedAmount <= 0 || parsedAmount > balance}
                      className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      {busy ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      Confirmar Envio
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* ABA 2: MEUS RESGATES */}
            {walletTab === 'redemptions' && (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {!walletMe?.redemptions?.length ? (
                  <p className="text-xs text-zinc-500 text-center py-8">
                    Você ainda não resgatou nenhum item na loja.
                  </p>
                ) : (
                  walletMe.redemptions.map((r) => {
                    const badge =
                      r.status === 'delivered'
                        ? {
                            label: 'Entregue',
                            cls: 'bg-emerald-950/80 border-emerald-500/45 text-emerald-300',
                            Icon: CheckCircle2,
                          }
                        : r.status === 'cancelled'
                        ? {
                            label: r.refunded_at ? 'Cancelado (Estornado)' : 'Cancelado',
                            cls: 'bg-red-950/80 border-red-500/45 text-red-300',
                            Icon: XCircle,
                          }
                        : {
                            label: 'Pendente',
                            cls: 'bg-amber-950/80 border-amber-500/45 text-amber-300',
                            Icon: Clock,
                          };
                    const StatusIcon = badge.Icon;
                    const hasCode = Boolean(r.delivery_code && r.delivery_code.trim()) && r.status !== 'cancelled';

                    return (
                      <div
                        key={r.id}
                        className={`rounded-xl bg-zinc-950/90 border p-3 space-y-2.5 text-xs ${
                          hasCode ? 'border-gothic-gold/45 shadow-[0_0_24px_-12px_rgba(218,175,55,0.35)]' : 'border-zinc-800/90'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {r.item_image_url ? (
                              <img
                                src={r.item_image_url}
                                alt={r.item_name}
                                className="w-10 h-10 rounded-lg object-cover border border-zinc-800 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                                <ShoppingBag className="w-4 h-4 text-zinc-500" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-white break-words leading-snug">{r.item_name}</p>
                              <p className="text-[11px] text-zinc-400 font-mono">
                                -{r.price_points.toLocaleString('pt-BR')} {currency.currency_name}
                              </p>
                              {r.note && (
                                <p className="text-[10px] text-zinc-500 break-words mt-0.5">
                                  Obs: {r.note}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}
                            >
                              <StatusIcon className="w-3 h-3" />
                              {badge.label}
                            </span>
                            <p className="text-[10px] text-zinc-500">
                              {new Date(r.created_at).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        </div>

                        {hasCode && (
                          <div className="rounded-xl bg-amber-950/30 border border-gothic-gold/40 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-gothic-gold">
                                <KeyRound className="w-3.5 h-3.5" />
                                Código de Resgate Recebido
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(r.delivery_code || '');
                                    setCopiedCodeId(r.id);
                                    setTimeout(() => {
                                      setCopiedCodeId((prev) => (prev === r.id ? null : prev));
                                    }, 2000);
                                  } catch {
                                    // fallback silencioso
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/45 text-[10px] font-bold text-gothic-gold inline-flex items-center gap-1 transition-colors shrink-0"
                              >
                                {copiedCodeId === r.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span className="text-emerald-300">Copiado!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Copiar código
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="w-full rounded-lg bg-black/75 border border-zinc-800 px-3 py-2 font-mono text-xs text-amber-100 whitespace-pre-wrap break-all select-all">
                              {r.delivery_code}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ABA 3: EXTRATO */}
            {walletTab === 'ledger' && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {!walletMe?.ledger?.length ? (
                  <p className="text-xs text-zinc-500 text-center py-8">
                    Nenhuma movimentação registrada ainda.
                  </p>
                ) : (
                  walletMe.ledger.map((entry) => {
                    const isPositive = entry.delta >= 0;
                    const meta = REASON_LABELS[entry.reason] || {
                      label: entry.reason,
                      color: 'text-zinc-300 bg-zinc-900 border-zinc-700',
                    };
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl bg-zinc-950/90 border border-zinc-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                              isPositive
                                ? 'bg-emerald-950/80 text-emerald-300'
                                : 'bg-rose-950/80 text-rose-300'
                            }`}
                          >
                            {isPositive ? (
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${meta.color}`}
                              >
                                {meta.label}
                              </span>
                              <span className="text-[11px] text-zinc-200 truncate">
                                {stripEmojis(entry.note) || meta.label}
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-500 mt-0.5">
                              {new Date(entry.created_at).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`font-mono font-bold shrink-0 ${
                            isPositive ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {isPositive ? '+' : ''}
                          {entry.delta.toLocaleString('pt-BR')}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

interface RedeemConfirmModalProps {
  item: {
    id: string;
    name: string;
    description: string;
    price_points: number;
    image_url?: string | null;
    stock?: number | null;
    daily_limit?: number | null;
    daily_used_today?: number;
    daily_remaining_today?: number | null;
    variants?: PointsShopItemVariant[];
    reward_type?: 'item' | 'wheel_spin';
    wheel_id?: string | null;
    spin_count?: number;
    wheel_title?: string | null;
    allow_merchant_seal?: boolean;
  } | null;
  initialVariantId?: string | null;
  onClose: () => void;
  shopKey: string;
  currency: CurrencyMeta;
  balance: number;
  activeDiscountPct?: number;
  discountTickets?: Array<{
    id: string;
    discount_percent: number;
    source: string;
    created_at: string;
  }>;
  onRedeemed: (message: string, isWheelSpin?: boolean) => Promise<void>;
}

export function RedeemConfirmModal({
  item,
  initialVariantId = null,
  onClose,
  shopKey,
  currency,
  balance,
  activeDiscountPct = 0,
  discountTickets = [],
  onRedeemed,
}: RedeemConfirmModalProps) {
  const [mounted, setMounted] = useState(false);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [useActiveSeal, setUseActiveSeal] = useState(true);
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (item) {
      setNote('');
      setQuantity(1);
      setError(null);
      setUseActiveSeal(activeDiscountPct > 0 && item.allow_merchant_seal !== false);
      setSelectedTicketId('');
      const vars = Array.isArray(item.variants) ? item.variants : [];
      if (item.reward_type !== 'wheel_spin' && vars.length > 0) {
        const preferred = initialVariantId
          ? vars.find((v) => v.id === initialVariantId)
          : null;
        const firstAvailable =
          preferred ||
          vars.find((v) => v.stock === null || v.stock === undefined || v.stock > 0) ||
          vars[0];
        setSelectedVariantId(firstAvailable?.id || '');
      } else {
        setSelectedVariantId('');
      }
    }
  }, [item, initialVariantId, activeDiscountPct]);

  useModalScrollLock(Boolean(item), () => {
    if (!busy) onClose();
  });

  if (!item || !mounted) return null;

  const isWheelSpin = item.reward_type === 'wheel_spin';
  const variants = !isWheelSpin && Array.isArray(item.variants) ? item.variants : [];
  const hasVariants = variants.length > 0;
  const activeVariant = hasVariants
    ? variants.find((v) => v.id === selectedVariantId) || variants[0]
    : null;

  const spinPerUnit = Math.max(1, Number(item.spin_count || 1));
  const unitPrice = activeVariant ? Number(activeVariant.price_points || 0) : Number(item.price_points || 0);
  const effectiveStock = activeVariant
    ? activeVariant.stock !== undefined
      ? activeVariant.stock
      : null
    : item.stock !== undefined
    ? item.stock
    : null;

  const dailyLimit =
    item.daily_limit !== null && item.daily_limit !== undefined ? Number(item.daily_limit) : null;
  const dailyRemaining =
    dailyLimit !== null
      ? Math.max(
          0,
          item.daily_remaining_today !== null && item.daily_remaining_today !== undefined
            ? Number(item.daily_remaining_today)
            : dailyLimit
        )
      : null;

  // Calcula quantidade máxima permitida para wheel_spin
  const maxBySpins = isWheelSpin ? Math.max(1, Math.floor(50 / spinPerUnit)) : 1;
  const maxByStock = effectiveStock !== null ? Math.max(0, Number(effectiveStock)) : 50;
  const maxByDaily =
    dailyRemaining !== null
      ? isWheelSpin
        ? Math.floor(dailyRemaining / spinPerUnit)
        : dailyRemaining
      : 50;
  const maxByBalance =
    unitPrice > 0 ? Math.floor(Math.max(0, balance) / unitPrice) : maxBySpins;

  const maxAllowedQty = isWheelSpin
    ? Math.max(0, Math.min(maxBySpins, maxByStock, maxByDaily))
    : Math.max(0, Math.min(1, maxByStock, maxByDaily));

  const safeQty = isWheelSpin ? Math.max(1, Math.min(Math.max(1, maxAllowedQty), quantity)) : 1;
  const totalSpins = isWheelSpin ? safeQty * spinPerUnit : 0;

  const sealAllowed = item.allow_merchant_seal !== false && unitPrice > 0;
  const pickedTicket =
    sealAllowed && activeDiscountPct <= 0 && selectedTicketId
      ? discountTickets.find((t) => t.id === selectedTicketId) || null
      : null;
  const appliedDiscountPct = sealAllowed
    ? activeDiscountPct > 0
      ? useActiveSeal
        ? activeDiscountPct
        : 0
      : pickedTicket
      ? Math.max(1, Math.min(95, Number(pickedTicket.discount_percent || 0)))
      : 0
    : 0;

  const originalTotal = unitPrice * safeQty;
  const discountedUnitPrice =
    appliedDiscountPct > 0 ? applyShopMerchantDiscount(unitPrice, appliedDiscountPct) : unitPrice;
  const totalCost =
    appliedDiscountPct > 0
      ? discountedUnitPrice + unitPrice * (safeQty - 1)
      : originalTotal;
  const savingsAmount = Math.max(0, originalTotal - totalCost);
  const afterBalance = balance - totalCost;
  const isVariantSoldOut = effectiveStock !== null && effectiveStock <= 0;
  const isDailyDepleted =
    dailyRemaining !== null && (isWheelSpin ? dailyRemaining < spinPerUnit : dailyRemaining <= 0);

  const quickQtyPresets = [1, 2, 4, 5, 10].filter((q) => q <= maxBySpins);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVariantSoldOut || isDailyDepleted || afterBalance < 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/points/wallet/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          item_id: item.id,
          quantity: safeQty,
          variant_id: activeVariant?.id || null,
          note: isWheelSpin ? '' : note.trim(),
          use_discount: appliedDiscountPct > 0,
          ticket_id: pickedTicket ? pickedTicket.id : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error || 'Não foi possível concluir o resgate.');
      } else {
        await onRedeemed(
          json?.message || `Resgate de "${item.name}" confirmado!`,
          Boolean(json?.wheelSpin || isWheelSpin)
        );
        onClose();
      }
    } catch {
      setError('Erro de conexão ao resgatar.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overscroll-none touch-none"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto overscroll-contain touch-pan-y rounded-3xl bg-[#0b0b12] border border-gothic-gold/45 shadow-[0_0_50px_rgba(218,175,55,0.22)] p-6 space-y-4 text-zinc-100"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            {isWheelSpin ? (
              <Disc3 className="w-5 h-5 text-lycoris-400 animate-spin" style={{ animationDuration: '6s' }} />
            ) : (
              <Sparkles className="w-5 h-5 text-gothic-gold" />
            )}
            <h3 className="font-serif text-lg font-bold text-white">
              {isWheelSpin ? 'Confirmar Giro na Roleta' : 'Confirmar Resgate'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-zinc-950 border border-zinc-800 p-3">
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={item.name}
              className="w-16 h-16 rounded-xl object-cover border border-zinc-800 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
              {isWheelSpin ? (
                <Disc3 className="w-7 h-7 text-lycoris-400" />
              ) : (
                <ShoppingBag className="w-6 h-6 text-zinc-500" />
              )}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-serif font-bold text-white truncate">
              {item.name}
              {activeVariant ? ` — ${activeVariant.label}` : ''}
            </p>
            <p className="text-xs font-mono font-bold text-gothic-gold mt-0.5 flex flex-wrap items-center gap-1.5">
              {appliedDiscountPct > 0 && savingsAmount > 0 && (
                <span className="text-[11px] text-zinc-500 line-through font-normal">
                  {originalTotal.toLocaleString('pt-BR')}
                </span>
              )}
              <span>
                {totalCost.toLocaleString('pt-BR')} {currency.currency_name}
              </span>
              {appliedDiscountPct > 0 && savingsAmount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/40 text-[9px] font-bold text-emerald-300">
                  -{appliedDiscountPct}% Selo
                </span>
              )}
              {isWheelSpin && safeQty > 1 && (
                <span className="text-[10px] font-normal text-zinc-400">
                  ({safeQty}× {unitPrice.toLocaleString('pt-BR')})
                </span>
              )}
            </p>
            {isWheelSpin ? (
              <p className="text-[11px] text-lycoris-300 font-semibold mt-0.5">
                ×{totalSpins} {totalSpins > 1 ? 'giros' : 'giro'} em{' '}
                {item.wheel_title || 'Wheel of Fortune'}
              </p>
            ) : (
              effectiveStock !== null && (
                <p className="text-[10px] text-zinc-400 mt-0.5">
                  {effectiveStock > 0
                    ? `Restam ${effectiveStock} unidade(s) em estoque`
                    : 'Opção esgotada'}
                </p>
              )
            )}
          </div>
        </div>

        {/* Seletor de Variação do Produto (quando houver variações) */}
        {hasVariants && (
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-3.5 space-y-2">
            <span className="block text-[11px] font-bold text-zinc-300">
              Escolha a variação desejada:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {variants.map((v) => {
                const vSoldOut = v.stock !== null && v.stock !== undefined && v.stock <= 0;
                const isSelected = activeVariant?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={vSoldOut}
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all inline-flex items-center gap-1.5 ${
                      vSoldOut
                        ? 'bg-zinc-950 border-zinc-800/70 text-zinc-600 line-through cursor-not-allowed'
                        : isSelected
                        ? 'bg-lycoris-600/25 border-gothic-gold text-white shadow-[0_0_12px_-3px_rgba(218,175,55,0.55)]'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white'
                    }`}
                  >
                    <span>{v.label}</span>
                    <span className="font-mono text-[10px] text-gothic-gold">
                      {Number(v.price_points || 0).toLocaleString('pt-BR')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Seletor de Quantidade para Giros na Roleta */}
        {isWheelSpin && (
          <div className="rounded-2xl bg-zinc-950/90 border border-lycoris-500/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">Quantidade de resgates</span>
              {dailyLimit !== null && dailyRemaining !== null && (
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${
                    dailyRemaining <= 0
                      ? 'bg-red-950/80 border-red-500/50 text-red-300'
                      : 'bg-amber-950/70 border-gothic-gold/45 text-gothic-gold'
                  }`}
                >
                  Restam {dailyRemaining}/{dailyLimit} giros hoje
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-black/70 border border-zinc-800 p-1">
                <button
                  type="button"
                  disabled={safeQty <= 1 || busy}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-35 text-white flex items-center justify-center"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, maxAllowedQty)}
                  value={safeQty}
                  onChange={(e) => {
                    const n = Math.trunc(Number(e.target.value));
                    if (Number.isFinite(n)) {
                      setQuantity(Math.max(1, Math.min(Math.max(1, maxAllowedQty), n)));
                    }
                  }}
                  className="w-14 text-center bg-transparent font-mono text-sm font-black text-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={safeQty >= maxAllowedQty || busy}
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, maxAllowedQty), q + 1))}
                  className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-35 text-white flex items-center justify-center"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="text-right">
                <span className="block text-[10px] text-zinc-400">Total de giros</span>
                <span className="font-mono text-sm font-black text-lycoris-300">
                  ×{totalSpins} {totalSpins > 1 ? 'giros' : 'giro'}
                </span>
              </div>
            </div>

            {quickQtyPresets.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {quickQtyPresets.map((preset) => {
                  const disabledPreset =
                    preset > maxAllowedQty || (unitPrice > 0 && preset > maxByBalance);
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={disabledPreset || busy}
                      onClick={() => setQuantity(preset)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition-colors disabled:opacity-30 ${
                        safeQty === preset
                          ? 'bg-lycoris-600 border-lycoris-400 text-white'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {preset}×
                    </button>
                  );
                })}
                {maxByBalance > 1 && maxAllowedQty > 1 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setQuantity(Math.max(1, Math.min(maxAllowedQty, maxByBalance)))}
                    className="ml-auto px-2 py-1 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 border border-gothic-gold/40 text-[10px] font-bold text-gothic-gold"
                  >
                    Máx ({Math.max(1, Math.min(maxAllowedQty, maxByBalance))}×)
                  </button>
                )}
              </div>
            )}

            <div className="rounded-xl bg-lycoris-950/45 border border-lycoris-500/35 px-3 py-2 text-[11px] text-lycoris-100 flex items-start gap-2">
              <Disc3 className="w-4 h-4 text-lycoris-400 shrink-0 mt-0.5" />
              <span>
                Ao confirmar, a roleta{' '}
                <strong className="text-white">{item.wheel_title || 'vinculada'}</strong> girará{' '}
                <strong>
                  {totalSpins > 1 ? `${totalSpins} vezes` : '1 vez'} ao vivo
                </strong>
                {totalSpins > 10 ? (
                  <>
                    {' '}
                    em <strong className="text-gothic-gold">Modo Multi-Giro Gacha ✦</strong>!
                  </>
                ) : (
                  ' na live e no bloco da roleta desta página!'
                )}
              </span>
            </div>
          </div>
        )}

        {!isWheelSpin && dailyLimit !== null && dailyRemaining !== null && (
          <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 px-3.5 py-2 text-xs flex items-center justify-between">
            <span className="text-zinc-400">Disponível hoje:</span>
            <span
              className={`font-mono font-bold ${
                dailyRemaining <= 0 ? 'text-red-400' : 'text-gothic-gold'
              }`}
            >
              {dailyRemaining}/{dailyLimit} resgate(s)
            </span>
          </div>
        )}

        {!sealAllowed && unitPrice > 0 && (
          <div className="rounded-xl bg-zinc-950/75 border border-zinc-800/80 px-3.5 py-2 text-[11px] text-zinc-400 flex items-center gap-2">
            <GrimoireRelicIcon relicKey="merchant_seal" className="w-4 h-4 opacity-45 shrink-0" />
            <span>Este item não aceita Selo do Mercador.</span>
          </div>
        )}

        {sealAllowed && activeDiscountPct > 0 && (
          <label className="rounded-xl bg-amber-950/35 border border-gothic-gold/50 px-3.5 py-2.5 text-xs flex items-start gap-2.5 cursor-pointer hover:bg-amber-950/50 transition-colors">
            <input
              type="checkbox"
              checked={useActiveSeal}
              onChange={(e) => setUseActiveSeal(e.target.checked)}
              disabled={busy}
              className="mt-0.5 rounded border-gothic-gold/60 accent-amber-500"
            />
            <GrimoireRelicIcon relicKey="merchant_seal" className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-gothic-gold">
                Aplicar Selo do Mercador (-{activeDiscountPct}% OFF em 1 unidade)
              </p>
              <p className="text-[11px] text-amber-100/80 mt-0.5">
                {safeQty > 1
                  ? `1ª unidade: ${discountedUnitPrice.toLocaleString('pt-BR')} · demais ${safeQty - 1}×: ${unitPrice.toLocaleString('pt-BR')}`
                  : `Economia de ${savingsAmount.toLocaleString('pt-BR')} ${currency.currency_name} neste resgate`}
              </p>
            </div>
          </label>
        )}

        {sealAllowed && activeDiscountPct <= 0 && discountTickets.length > 0 && (
          <div className="rounded-xl bg-amber-950/25 border border-gothic-gold/40 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <GrimoireRelicIcon relicKey="merchant_seal" className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-bold text-gothic-gold">
                Usar Selo do Mercador da mochila (em 1 unidade)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelectedTicketId('')}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                  !selectedTicketId
                    ? 'bg-zinc-800 border-zinc-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Não usar
              </button>
              {discountTickets.map((t) => {
                const active = selectedTicketId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition-colors ${
                      active
                        ? 'bg-amber-900/60 border-gothic-gold text-gothic-gold'
                        : 'bg-zinc-950 border-zinc-800 text-amber-200/80 hover:border-gothic-gold/50'
                    }`}
                  >
                    -{t.discount_percent}% OFF
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {appliedDiscountPct > 0 && savingsAmount > 0 && (
          <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/40 px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Subtotal original:</span>
              <span className="font-mono line-through">
                {originalTotal.toLocaleString('pt-BR')} {currency.currency_name}
              </span>
            </div>
            <div className="flex items-center justify-between text-emerald-300 font-semibold">
              <span>Selo do Mercador (-{appliedDiscountPct}% em 1 un.):</span>
              <span className="font-mono">-{savingsAmount.toLocaleString('pt-BR')}</span>
            </div>
            <div className="flex items-center justify-between text-white font-bold pt-1 border-t border-emerald-500/25">
              <span>Total a pagar:</span>
              <span className="font-mono text-gothic-gold">
                {totalCost.toLocaleString('pt-BR')} {currency.currency_name}
              </span>
            </div>
          </div>
        )}

        <div className="rounded-xl bg-zinc-950/90 border border-zinc-800/80 px-3.5 py-2.5 text-xs flex items-center justify-between">
          <span className="text-zinc-400">Seu saldo após o resgate:</span>
          <span className="font-mono font-bold text-white">
            {balance.toLocaleString('pt-BR')} →{' '}
            <span className={afterBalance >= 0 ? 'text-emerald-300' : 'text-red-400'}>
              {afterBalance.toLocaleString('pt-BR')}
            </span>
          </span>
        </div>

        {!isWheelSpin && (
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-zinc-300">
              Seu Discord / contato ou observação para entrega (opcional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: Discord @seunick — detalhes da entrega"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-zinc-800 text-xs text-white focus:outline-none focus:border-gothic-gold"
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-950/50 border border-red-500/45 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-300"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || afterBalance < 0 || isVariantSoldOut || isDailyDepleted}
            className="px-5 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            {busy ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : isWheelSpin ? (
              <Disc3 className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {isWheelSpin
              ? totalSpins > 1
                ? `Girar ${totalSpins}x Agora`
                : 'Girar Roleta Agora'
              : 'Confirmar Resgate'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
