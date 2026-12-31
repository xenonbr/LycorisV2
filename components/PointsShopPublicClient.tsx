"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import {
  ShoppingBag,
  Search,
  Trophy,
  Crown,
  Gem,
  Award,
  Sparkles,
  KeyRound,
  CheckCircle2,
  Package,
  Clock,
  Truck,
  RefreshCw,
  AlertCircle,
  Tag,
  ArrowUpDown,
  X,
  Wallet,
  Send,
  Disc3,
  MessageSquareHeart,
  ZoomIn,
  Download,
  Coins,
  Copy,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Layers,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PointsShopItemVariant,
  PublicPointsJarSummary,
  PublicShopWheel,
  WheelDeliveryStatus,
  WheelSpinRecord,
} from '@/lib/types';
import { formatSuperWinTimeWindow, groupSuperWinsByWindow } from '@/lib/superWinGroups';
import PointsShopWheelBlock from './PointsShopWheelBlock';
import DailyCheckinCard, { PublicStreakRankItem } from './DailyCheckinCard';
import MyPrizesDeliveryCard from './MyPrizesDeliveryCard';
import GrimoireShopSection, {
  GrimoirePayload,
  PendingCurseAlertBanner,
} from './GrimoireShopSection';
import GrimoireSpellFxOverlay, { SpellFxTrigger } from './GrimoireSpellFxOverlay';
import GrimoireEncounterModal, { ActiveEncounterPayload } from './GrimoireEncounterModal';
import CloakedGlitchText from './CloakedGlitchText';
import AdminBonusNotificationModal from './AdminBonusNotificationModal';
import {
  JarAnimationPhase,
  JarBreakCelebration,
  LycorisJarMiniIcon,
  LycorisJarModal,
  requestJarMotionPermission,
} from './LycorisJarVisual';
import { applyShopMerchantDiscount } from '@/lib/grimoire';
import {
  GrimoireRelicIcon,
  LycorisCrownIcon,
  LycorisDiamondIcon,
  LycorisMedalIcon,
  LycorisPetalIcon,
  LycorisTrophyIcon,
  LycorisWheelIcon,
  NitroBadgeIcon,
} from './GrimoireIcons';
import ShopActionToast, { ShopToastMessage } from './ShopActionToast';
import PwaInstallPrompt, { usePwaInstallStatus } from './PwaInstallPrompt';
import {
  PointsShopWalletModal,
  RedeemConfirmModal,
  WalletDirectoryEntry,
  WalletMeResponse,
} from './PointsShopWalletModal';

interface PublicShopFeedback {
  id: string;
  winner_nick: string;
  prize_name: string;
  prize_tier?: 'legendary' | 'diamond' | 'gold' | 'bronze' | 'shop' | null;
  comment: string;
  image_url: string;
  created_at: string;
}

interface PublicShopData {
  shop: {
    shop_key: string;
    shop_title: string;
    shop_subtitle: string;
    redeem_instructions: string;
    banner_url?: string | null;
    accent_color: string;
    is_active: boolean;
    show_ranking: boolean;
    show_super_wins: boolean;
    show_wheel_showcase: boolean;
    show_feedbacks?: boolean;
    featured_wheel_id?: string | null;
    transfers_enabled?: boolean;
    self_redeem_enabled?: boolean;
    allow_self_create_wallet?: boolean;
    self_create_wallet_requires_approval?: boolean;
    transfer_min_amount?: number;
    transfer_daily_limit?: number;
    transfer_fee_percent?: number;
    livepix_url?: string | null;
    livepix_instructions?: string | null;
    discord_invite_url?: string | null;
    realtime_owner_id?: string;
  };
  currency: {
    currency_name: string;
    currency_symbol: string;
    currency_icon_url?: string | null;
    points_per_brl: number;
    bonus_multiplier?: number;
  };
  checkin?: {
    enabled: boolean;
    daily_points: number;
    streak_days: number;
    streak_bonus: number;
    repeat_bonus: boolean;
    progression_enabled?: boolean;
    progression_step_percent?: number;
    progression_max_bonus_percent?: number;
    server_today?: string;
  };
  items: {
    id: string;
    name: string;
    description: string;
    price_points: number;
    image_url?: string | null;
    badge_label?: string | null;
    stock?: number | null;
    daily_limit?: number | null;
    daily_used_today?: number;
    daily_remaining_today?: number | null;
    variants?: PointsShopItemVariant[];
    reward_type?: 'item' | 'wheel_spin';
    wheel_id?: string | null;
    spin_count?: number;
    wheel_title?: string | null;
    is_active: boolean;
    allow_merchant_seal?: boolean;
  }[];
  feedbacks?: PublicShopFeedback[];
  ranking: {
    rank: number;
    display_nick: string;
    balance: number;
    balance_hidden?: boolean;
    total_earned: number;
    pix_count: number;
    is_nitro_booster?: boolean;
  }[];
  cloakedRanking?: {
    rank: number;
    display_nick: string;
    balance: number;
    balance_hidden?: boolean;
    total_earned: number;
    pix_count: number;
    is_nitro_booster?: boolean;
    cloak_slot?: number;
  }[];
  streakRanking?: PublicStreakRankItem[];
  streakActiveCount?: number;
  walletDirectory?: WalletDirectoryEntry[];
  superWins: {
    id: string;
    donor_name: string;
    slice_label: string;
    slice_image_url?: string | null;
    prize_tier: 'legendary' | 'diamond' | 'gold' | 'bronze';
    delivery_status?: WheelDeliveryStatus | null;
    delivery_updated_at?: string | null;
    wheel_title: string;
    created_at: string;
  }[];
  jar?: PublicPointsJarSummary | null;
  tcg?: {
    enabled: boolean;
  };
  wheels: PublicShopWheel[];
  recentSpins: WheelSpinRecord[];
  lookup: {
    found: boolean;
    query: string;
    matches: {
      rank: number;
      display_nick: string;
      balance: number;
      total_earned: number;
      total_spent: number;
      pix_count: number;
      balance_hidden?: boolean;
    }[];
  } | null;
  stats: {
    totalSupporters: number;
  };
}

export default function PointsShopPublicClient({ shopKey }: { shopKey: string }) {
  const [data, setData] = useState<PublicShopData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [nickInput, setNickInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<PublicShopData['lookup']>(null);
  const [tierFilter, setTierFilter] = useState<'all' | 'legendary' | 'diamond' | 'gold' | 'bronze'>('all');
  const [rankDeltas, setRankDeltas] = useState<Record<string, number>>({});

  // Filtros de busca, categoria, ordenação e paginação do catálogo
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [catalogSort, setCatalogSort] = useState<'default' | 'price_asc' | 'price_desc' | 'name'>('default');
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [catalogPage, setCatalogPage] = useState(1);
  const PUBLIC_PAGE_SIZE = 9;

  // Carteira autenticada do apoiador (Transferências P2P + Auto-Resgate)
  const [walletMe, setWalletMe] = useState<WalletMeResponse | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletModalTab, setWalletModalTab] = useState<'transfer' | 'redemptions' | 'ledger'>('transfer');
  const [redeemTarget, setRedeemTarget] = useState<PublicShopData['items'][number] | null>(null);
  const [redeemTargetVariantId, setRedeemTargetVariantId] = useState<string | null>(null);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [redeemToast, setRedeemToast] = useState<string | null>(null);
  const [lightboxFeedback, setLightboxFeedback] = useState<PublicShopFeedback | null>(null);
  const [showAllFeedbacksModal, setShowAllFeedbacksModal] = useState(false);
  const [superWinLightbox, setSuperWinLightbox] = useState<{
    label: string;
    imageUrl: string;
    tier: 'legendary' | 'diamond' | 'gold' | 'bronze';
    donorName: string;
    count: number;
    wheelTitle?: string;
    timeLabel?: string;
  } | null>(null);
  const [showAllSuperWinsModal, setShowAllSuperWinsModal] = useState(false);
  const [jarModalOpen, setJarModalOpen] = useState(false);
  const [jarAnimPhase, setJarAnimPhase] = useState<JarAnimationPhase>('idle');
  const [jarBreakCelebration, setJarBreakCelebration] = useState<JarBreakCelebration | null>(null);
  const jarAnimTimerRef = useRef<number | null>(null);
  const feedbackCarouselRef = useRef<HTMLDivElement | null>(null);
  const pwaStatus = usePwaInstallStatus();
  const [pwaPopupOpen, setPwaPopupOpen] = useState(false);
  const [grimoire, setGrimoire] = useState<GrimoirePayload | null>(null);
  const [grimoireBusy, setGrimoireBusy] = useState<string | null>(null);
  const [vengeanceTargetId, setVengeanceTargetId] = useState<string | null>(null);
  const [spellFx, setSpellFx] = useState<SpellFxTrigger | null>(null);
  const spellFxActiveRef = useRef(false);
  const [actionToast, setActionToast] = useState<ShopToastMessage | null>(null);
  const pendingToastRef = useRef<ShopToastMessage | null>(null);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [copiedNick, setCopiedNick] = useState(false);
  const [pendingEncounter, setPendingEncounter] = useState<ActiveEncounterPayload | null>(null);
  const [encounterModalOpen, setEncounterModalOpen] = useState(false);
  const encounterModalOpenRef = useRef(false);
  const pendingJarBreakRef = useRef<JarBreakCelebration | null>(null);
  const initialEncounterCheckedRef = useRef(false);

  useEffect(() => {
    encounterModalOpenRef.current = encounterModalOpen;
  }, [encounterModalOpen]);
  const [dismissedNotifIds, setDismissedNotifIds] = useState<string[]>([]);
  const [dismissingNotifs, setDismissingNotifs] = useState(false);

  const checkRandomEncounter = useCallback(
    async (trigger = true, autoOpen = true) => {
      try {
        const res = await fetch(
          `/api/points/wallet/grimoire/encounters?shop_key=${encodeURIComponent(shopKey)}${
            trigger ? '&trigger=1' : ''
          }`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const json = await res.json();
        const enc = (json?.encounter || null) as ActiveEncounterPayload | null;
        setPendingEncounter(enc);
        if (enc && autoOpen) {
          const seenKey = `lycoris_enc_seen:${enc.id}`;
          let alreadySeen = false;
          try {
            alreadySeen = Boolean(window.sessionStorage.getItem(seenKey));
          } catch {
            alreadySeen = false;
          }
          if (json?.newlyTriggered || !alreadySeen) {
            setEncounterModalOpen(true);
            try {
              window.sessionStorage.setItem(seenKey, '1');
            } catch {
              // ignora modo privado
            }
          }
        }
      } catch {
        // silencioso
      }
    },
    [shopKey]
  );

  useEffect(() => {
    const isWalletLinked = Boolean(
      walletMe?.authenticated && walletMe?.account?.link_status === 'linked' && walletMe?.wallet
    );
    if (!isWalletLinked) {
      initialEncounterCheckedRef.current = false;
      setPendingEncounter(null);
      return;
    }
    if (initialEncounterCheckedRef.current) return;
    initialEncounterCheckedRef.current = true;
    const timer = window.setTimeout(() => {
      checkRandomEncounter(true, true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [walletMe?.authenticated, walletMe?.account?.link_status, walletMe?.wallet, checkRandomEncounter]);

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const next: ShopToastMessage = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      type,
      text,
    };
    if (spellFxActiveRef.current) {
      pendingToastRef.current = next;
    } else {
      setActionToast(next);
    }
  }, []);

  const triggerSpellFx = useCallback((fx: Omit<SpellFxTrigger, 'id'>) => {
    spellFxActiveRef.current = true;
    // Se um toast acabou de abrir no mesmo tick (ex.: resposta da API antes de fireFx), segura para exibir após a animação
    setActionToast((curr) => {
      if (curr && Date.now() - curr.id < 500) {
        pendingToastRef.current = curr;
        return null;
      }
      return curr;
    });
    setSpellFx({ ...fx, id: Date.now() + Math.floor(Math.random() * 1000) });
  }, []);

  const handleSpellFxDone = useCallback(() => {
    spellFxActiveRef.current = false;
    setSpellFx(null);
    if (pendingToastRef.current) {
      const queued = pendingToastRef.current;
      pendingToastRef.current = null;
      setActionToast(queued);
    }
  }, []);

  const fetchGrimoire = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ shop_key: shopKey });
      const res = await fetch(`/api/points/wallet/grimoire?${qs.toString()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json: GrimoirePayload = await res.json();
        setGrimoire(json);
      }
    } catch {
      // silencioso
    }
  }, [shopKey]);

  const fetchWalletMe = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ key: shopKey });
      const res = await fetch(`/api/points/wallet/me?${qs.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const json: WalletMeResponse = await res.json();
        setWalletMe(json);
      }
    } catch {
      // silencioso
    }
  }, [shopKey]);

  useEffect(() => {
    fetchWalletMe();
    fetchGrimoire();
  }, [fetchWalletMe, fetchGrimoire]);

  const unreadAdminNotifications = useMemo(() => {
    const list = walletMe?.adminNotifications || [];
    if (list.length === 0) return [];
    const dismissed = new Set(dismissedNotifIds);
    return list.filter((n) => !dismissed.has(n.id));
  }, [walletMe?.adminNotifications, dismissedNotifIds]);

  const handleDismissAdminNotifications = useCallback(async () => {
    const ids = unreadAdminNotifications.map((n) => n.id);
    if (ids.length === 0) return;
    setDismissedNotifIds((prev) => Array.from(new Set([...prev, ...ids])));
    setDismissingNotifs(true);
    try {
      const res = await fetch('/api/points/wallet/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_key: shopKey, ids }),
      });
      if (res.ok) {
        await Promise.all([fetchWalletMe(), fetchGrimoire()]);
      }
    } catch {
      // modal já foi fechado localmente para não travar a tela
    } finally {
      setDismissingNotifs(false);
    }
  }, [shopKey, unreadAdminNotifications, fetchWalletMe, fetchGrimoire]);

  const prevBalancesRef = useRef<Map<string, number> | null>(null);
  const lookupQueryRef = useRef<string>('');
  const ownerWheelIdsRef = useRef<Set<string>>(new Set());
  const realtimeDebounceRef = useRef<number | null>(null);
  const deltaClearTimerRef = useRef<number | null>(null);
  const walletAuthenticatedRef = useRef<boolean>(false);
  const rankPollTickRef = useRef<number>(0);

  useEffect(() => {
    walletAuthenticatedRef.current = Boolean(walletMe?.authenticated);
  }, [walletMe?.authenticated]);

  useEffect(() => {
    setCatalogPage(1);
  }, [catalogSearch, selectedCategory, catalogSort, onlyAffordable]);

  const anyFeedbackOverlayOpen = Boolean(
    lightboxFeedback || showAllFeedbacksModal || superWinLightbox || showAllSuperWinsModal || jarModalOpen
  );

  // Trava o scroll da página por trás (desktop + mobile/iOS) quando a galeria ou foto de depoimento/superprêmio/jarro estiver aberta
  useEffect(() => {
    if (!anyFeedbackOverlayOpen || typeof window === 'undefined' || typeof document === 'undefined') {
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

    return () => {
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

      // Restaura a posição exata instantaneamente (sem animar por causa de scroll-smooth no <html>)
      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, scrollY);
      html.style.scrollBehavior = prevHtmlScrollBehavior;
    };
  }, [anyFeedbackOverlayOpen]);

  useEffect(() => {
    if (!anyFeedbackOverlayOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (jarModalOpen) {
          setJarModalOpen(false);
          setJarBreakCelebration(null);
          setJarAnimPhase('idle');
        } else if (superWinLightbox) {
          setSuperWinLightbox(null);
        } else if (lightboxFeedback) {
          setLightboxFeedback(null);
        } else if (showAllSuperWinsModal) {
          setShowAllSuperWinsModal(false);
        } else {
          setShowAllFeedbacksModal(false);
        }
        return;
      }
      if (lightboxFeedback && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const list = data?.feedbacks || [];
        if (list.length <= 1) return;
        const idx = list.findIndex((f) => f.id === lightboxFeedback.id);
        if (idx === -1) return;
        e.preventDefault();
        const nextIdx =
          e.key === 'ArrowRight'
            ? (idx + 1) % list.length
            : (idx - 1 + list.length) % list.length;
        setLightboxFeedback(list[nextIdx]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [anyFeedbackOverlayOpen, jarModalOpen, lightboxFeedback, superWinLightbox, showAllSuperWinsModal, data?.feedbacks]);

  const trackRankChanges = useCallback((nextRanking: PublicShopData['ranking']) => {
    const nextMap = new Map<string, number>();
    for (const row of nextRanking) {
      nextMap.set(row.display_nick, row.balance);
    }

    if (prevBalancesRef.current) {
      const changed: Record<string, number> = {};
      for (const row of nextRanking) {
        const prev = prevBalancesRef.current.get(row.display_nick);
        if (prev !== undefined && prev !== row.balance) {
          changed[row.display_nick] = row.balance - prev;
        } else if (prev === undefined && row.balance > 0) {
          changed[row.display_nick] = row.balance;
        }
      }
      if (Object.keys(changed).length > 0) {
        setRankDeltas(changed);
        if (deltaClearTimerRef.current) {
          window.clearTimeout(deltaClearTimerRef.current);
        }
        deltaClearTimerRef.current = window.setTimeout(() => {
          setRankDeltas({});
        }, 2800);
      }
    }

    prevBalancesRef.current = nextMap;
  }, []);

  const fetchShop = useCallback(
    async (nick?: string) => {
      try {
        const qs = new URLSearchParams({ key: shopKey });
        if (nick && nick.trim()) qs.set('nick', nick.trim());
        const res = await fetch(`/api/points/shop/public?${qs.toString()}`, {
          cache: 'no-store',
        });
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok) return;
        const json: PublicShopData = await res.json();
        ownerWheelIdsRef.current = new Set((json.wheels || []).map((w) => w.id));
        trackRankChanges(json.ranking || []);
        setData(json);
        if (nick !== undefined) {
          setLookupResult(json.lookup);
        }
      } catch {
        // mantém estado atual
      } finally {
        setLoading(false);
        setSearching(false);
      }
    },
    [shopKey, trackRankChanges]
  );

  // Atualização leve em tempo real apenas do Rank de Pontos, Saldo Consultado e Superprêmios
  const fetchLiveRank = useCallback(
    async (freshArg?: unknown) => {
      const isFresh = freshArg === true;
      try {
        const qs = new URLSearchParams({ key: shopKey, rank_only: '1' });
        const activeNick = lookupQueryRef.current.trim();
        if (activeNick) qs.set('nick', activeNick);
        if (isFresh) qs.set('fresh', '1');

        const res = await fetch(`/api/points/shop/public?${qs.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();

        if (Array.isArray(json?.ranking)) {
          trackRankChanges(json.ranking);
        }

        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            currency: json.currency || prev.currency,
            ranking: Array.isArray(json.ranking) ? json.ranking : prev.ranking,
            cloakedRanking: Array.isArray(json.cloakedRanking)
              ? json.cloakedRanking
              : prev.cloakedRanking,
            streakRanking: Array.isArray(json.streakRanking)
              ? json.streakRanking
              : prev.streakRanking,
            streakActiveCount:
              typeof json.streakActiveCount === 'number'
                ? json.streakActiveCount
                : prev.streakActiveCount,
            superWins: Array.isArray(json.superWins) ? json.superWins : prev.superWins,
            stats: json.stats || prev.stats,
            jar: json.jar !== undefined ? json.jar : prev.jar,
          };
        });

        if (activeNick && json?.lookup !== undefined) {
          setLookupResult(json.lookup);
        }

        // Visitante deslogado não faz polling contínuo em wallet/me;
        // e o Grimório passivo atualiza a cada 3 ciclos (~60s), mantendo atualização imediata em ações e eventos Realtime.
        rankPollTickRef.current += 1;
        if (walletAuthenticatedRef.current) {
          fetchWalletMe();
        }
        if (isFresh || rankPollTickRef.current % 3 === 0) {
          fetchGrimoire();
        }
      } catch {
        // ignora oscilação temporária de rede
      }
    },
    [shopKey, trackRankChanges, fetchWalletMe, fetchGrimoire]
  );

  useEffect(() => {
    fetchShop();
  }, [fetchShop]);

  // Supabase Realtime Broadcast + fallback de 20s para o Rank de Pontos atualizar ao vivo na página
  const realtimeOwnerId = data?.shop?.realtime_owner_id || '';
  useEffect(() => {
    if (!realtimeOwnerId) return;

    const scheduleRefresh = (fresh = false) => {
      if (realtimeDebounceRef.current) {
        window.clearTimeout(realtimeDebounceRef.current);
      }
      realtimeDebounceRef.current = window.setTimeout(() => {
        fetchLiveRank(fresh);
      }, 220);
    };

    // Fallback periódico a cada 20s (pausado quando a aba está oculta para economizar banda do Supabase)
    const interval = window.setInterval(() => {
      if (!document.hidden) fetchLiveRank(false);
    }, 20000);
    const onVisible = () => {
      if (!document.hidden) fetchLiveRank(true);
    };
    document.addEventListener('visibilitychange', onVisible);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      try {
        channel = supabase
          .channel(`points-events-${realtimeOwnerId}`)
          .on('broadcast', { event: 'points-updated' }, () => scheduleRefresh(true))
          .on('broadcast', { event: 'jar-updated' }, (msg) => {
            const payload = (msg?.payload || {}) as JarBreakCelebration & { kind?: string };
            if (payload.kind === 'break') {
              scheduleRefresh(true);
              if (walletAuthenticatedRef.current) {
                void fetchWalletMe();
              }
              if (encounterModalOpenRef.current) {
                pendingJarBreakRef.current = payload;
              } else {
                setJarBreakCelebration(payload);
                setJarAnimPhase('breaking');
                setJarModalOpen(true);
                if (jarAnimTimerRef.current) window.clearTimeout(jarAnimTimerRef.current);
                jarAnimTimerRef.current = window.setTimeout(() => {
                  setJarAnimPhase('idle');
                  jarAnimTimerRef.current = null;
                }, 3600);
              }
            } else if (payload.kind === 'fill') {
              scheduleRefresh(true);
              setJarAnimPhase('filling');
              if (jarAnimTimerRef.current) window.clearTimeout(jarAnimTimerRef.current);
              jarAnimTimerRef.current = window.setTimeout(() => {
                setJarAnimPhase('idle');
                jarAnimTimerRef.current = null;
              }, 2200);
            }
          })
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'grimoire_events',
              filter: `owner_id=eq.${realtimeOwnerId}`,
            },
            () => scheduleRefresh(true)
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'wheel_spins',
            },
            (payload) => {
              const row = (payload.new || payload.old) as
                | { wheel_id?: string; prize_tier?: string | null }
                | undefined;
              if (row?.wheel_id && ownerWheelIdsRef.current.has(row.wheel_id) && row.prize_tier) {
                scheduleRefresh(true);
              }
            }
          )
          .subscribe();
      } catch {
        // Fallback automático via polling HTTP caso WebSocket esteja bloqueado no dispositivo
        channel = null;
      }
    }

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      if (realtimeDebounceRef.current) window.clearTimeout(realtimeDebounceRef.current);
      if (deltaClearTimerRef.current) window.clearTimeout(deltaClearTimerRef.current);
      if (jarAnimTimerRef.current) {
        window.clearTimeout(jarAnimTimerRef.current);
        jarAnimTimerRef.current = null;
      }
      if (supabase && channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao encerrar canal
        }
      }
    };
  }, [shopKey, realtimeOwnerId, fetchLiveRank, fetchWalletMe]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = nickInput.trim();
    lookupQueryRef.current = q;
    if (!q) {
      setLookupResult(null);
      return;
    }
    setSearching(true);
    await fetchShop(q);
  };

  const renderCurrencyIcon = (sizeClass = 'w-4 h-4') => {
    if (!data) return null;
    return data.currency.currency_icon_url ? (
      <img
        src={data.currency.currency_icon_url}
        alt={data.currency.currency_name}
        className={`${sizeClass} object-contain inline-block shrink-0`}
      />
    ) : (
      <LycorisPetalIcon className={sizeClass} />
    );
  };

  const allItems = data?.items || [];
  const linkedWallet = walletMe?.authenticated && walletMe.wallet ? walletMe.wallet : null;
  const activeLookupUser =
    (lookupResult?.found ? lookupResult.matches.find((m) => !m.balance_hidden) : null) ||
    (linkedWallet
      ? {
          rank: linkedWallet.rank || 0,
          display_nick: linkedWallet.display_nick,
          balance: linkedWallet.balance,
          total_earned: linkedWallet.total_earned,
          total_spent: linkedWallet.total_spent,
          pix_count: linkedWallet.pix_count,
        }
      : null);

  const activeDiscountPct = Math.max(0, Number(grimoire?.state?.active_discount_percent || 0));
  const discountTickets = useMemo(() => grimoire?.discountTickets || [], [grimoire?.discountTickets]);

  const categories = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    allItems.forEach((it) => {
      const raw = (it.badge_label || '').trim();
      if (!raw) return;
      const key = raw.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, label: raw, count: 1 });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [allItems]);

  const isItemDailyDepleted = (it: PublicShopData['items'][number]) => {
    if (it.daily_limit === null || it.daily_limit === undefined) return false;
    const rem =
      it.daily_remaining_today !== null && it.daily_remaining_today !== undefined
        ? Number(it.daily_remaining_today)
        : Number(it.daily_limit);
    const minNeeded = it.reward_type === 'wheel_spin' ? Math.max(1, Number(it.spin_count || 1)) : 1;
    return rem < minNeeded;
  };

  const getEffectiveShopPrice = useCallback(
    (it: PublicShopData['items'][number], rawPrice: number) => {
      const p = Number(rawPrice || 0);
      if (activeDiscountPct > 0 && it.allow_merchant_seal !== false && p > 0) {
        return applyShopMerchantDiscount(p, activeDiscountPct);
      }
      return p;
    },
    [activeDiscountPct]
  );

  const canUserAffordItem = useCallback(
    (it: PublicShopData['items'][number], balance: number) => {
      if (isItemDailyDepleted(it)) return false;
      const vars = it.reward_type !== 'wheel_spin' && Array.isArray(it.variants) ? it.variants : [];
      if (vars.length > 0) {
        return vars.some(
          (v) =>
            (v.stock === null || v.stock === undefined || v.stock > 0) &&
            balance >= getEffectiveShopPrice(it, Number(v.price_points || 0))
        );
      }
      const isSoldOut = it.stock !== null && it.stock !== undefined && it.stock <= 0;
      return !isSoldOut && balance >= getEffectiveShopPrice(it, Number(it.price_points || 0));
    },
    [getEffectiveShopPrice]
  );

  const affordableCount = useMemo(() => {
    if (!activeLookupUser) return 0;
    return allItems.filter((it) => canUserAffordItem(it, activeLookupUser.balance)).length;
  }, [allItems, activeLookupUser, canUserAffordItem]);

  const filteredItems = useMemo(() => {
    const q = catalogSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const list = allItems.filter((item) => {
      if (selectedCategory !== 'all') {
        const cat = (item.badge_label || '').trim().toLowerCase();
        if (cat !== selectedCategory) return false;
      }
      if (onlyAffordable && activeLookupUser) {
        if (!canUserAffordItem(item, activeLookupUser.balance)) return false;
      }
      if (q) {
        const variantLabels = Array.isArray(item.variants)
          ? item.variants.map((v) => v.label).join(' ')
          : '';
        const hay = `${item.name} ${item.description || ''} ${item.badge_label || ''} ${variantLabels}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (catalogSort === 'price_asc') {
      return [...list].sort((a, b) => a.price_points - b.price_points);
    }
    if (catalogSort === 'price_desc') {
      return [...list].sort((a, b) => b.price_points - a.price_points);
    }
    if (catalogSort === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }
    return list;
  }, [allItems, catalogSearch, selectedCategory, catalogSort, onlyAffordable, activeLookupUser]);

  const catalogTotalPages = Math.max(1, Math.ceil(filteredItems.length / PUBLIC_PAGE_SIZE));
  const safeCatalogPage = Math.min(catalogPage, catalogTotalPages);
  const paginatedItems = filteredItems.slice(
    (safeCatalogPage - 1) * PUBLIC_PAGE_SIZE,
    safeCatalogPage * PUBLIC_PAGE_SIZE
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-20">
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 px-8 py-10 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-lycoris-500 animate-spin mx-auto" />
          <p className="text-sm text-zinc-300 font-medium">Carregando Loja de Pontos...</p>
        </div>
      </div>
    );
  }

  if (notFound || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-20">
        <div className="max-w-md w-full rounded-3xl bg-zinc-950/90 border border-zinc-800 p-8 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-lycoris-500 mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-white">Loja não encontrada</h1>
          <p className="text-sm text-zinc-400">
            Verifique se o link compartilhado pelo streamer está correto.
          </p>
        </div>
      </div>
    );
  }

  const { shop, currency, items, ranking, cloakedRanking = [], superWins, wheels = [], recentSpins = [] } = data;
  const accent = shop.accent_color || '#E11D48';

  if (!shop.is_active) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-20">
        <div className="max-w-md w-full rounded-3xl bg-zinc-950/90 border border-gothic-gold/35 shadow-[0_0_50px_-15px_rgba(218,175,55,0.25)] p-8 text-center space-y-4 backdrop-blur-xl">
          <div className="w-14 h-14 rounded-2xl bg-amber-950/70 border border-gothic-gold/45 flex items-center justify-center mx-auto">
            <ShoppingBag className="w-7 h-7 text-gothic-gold" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/70 border border-gothic-gold/45 text-gothic-gold text-[10px] font-bold uppercase tracking-widest">
            <Clock className="w-3 h-3" />
            Loja Offline · Em Preparação
          </div>
          <h1 className="font-serif text-2xl font-bold text-white">
            {shop.shop_title || 'Loja de Pontos'}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Esta loja ainda está sendo configurada ou foi temporariamente pausada pelo streamer.
            Volte em breve para conferir os prêmios!
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 hover:text-white transition-colors"
            >
              Voltar para Lycoris Garden
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const showWheelBlock = shop.show_wheel_showcase !== false && wheels.length > 0;
  const visiblePanelsCount = [
    Boolean(shop.show_ranking),
    showWheelBlock,
    Boolean(shop.show_super_wins),
  ].filter(Boolean).length;
  const panelGridCols =
    visiblePanelsCount === 3
      ? 'grid-cols-1 lg:grid-cols-3'
      : visiblePanelsCount === 2
      ? 'grid-cols-1 lg:grid-cols-2'
      : 'grid-cols-1';

  const groupedSuperWins = groupSuperWinsByWindow(superWins, {
    fallbackDonor: 'Giro na Live',
  });
  const filteredSuperWinGroups =
    tierFilter === 'all'
      ? groupedSuperWins
      : groupedSuperWins.filter((g) => g.tiers.includes(tierFilter));

  const tierMeta = {
    legendary: {
      label: 'Legendary',
      cls: 'lycoris-legendary-badge border-white/60',
      pillCls: 'lycoris-legendary-badge border-white/50',
      Icon: Crown,
    },
    diamond: {
      label: 'Diamond',
      cls: 'bg-cyan-950/85 border-cyan-400/60 text-cyan-200',
      pillCls: 'bg-cyan-950/60 border-cyan-400/45 text-cyan-200',
      Icon: Gem,
    },
    gold: {
      label: 'Ouro',
      cls: 'bg-amber-950/85 border-gothic-gold/70 text-gothic-gold',
      pillCls: 'bg-amber-950/60 border-gothic-gold/50 text-gothic-gold',
      Icon: Trophy,
    },
    bronze: {
      label: 'Bronze',
      cls: 'bg-orange-950/85 border-amber-600/70 text-amber-400',
      pillCls: 'bg-orange-950/60 border-amber-600/50 text-amber-300',
      Icon: Award,
    },
  } as const;

  return (
    <div className="min-h-screen pt-5 sm:pt-7 pb-20 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        {/* Topo oficial: Flor Lycoris + Lycoris Garden redirecionando para a landing page */}
        <div className="flex justify-center">
          <Link
            href="/"
            aria-label="Ir para a página inicial do Lycoris Garden"
            className="group inline-flex flex-col items-center gap-1.5 px-4 py-1.5 rounded-2xl transition-all hover:bg-white/[0.03]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/favicon.png"
              alt="Lycoris Garden"
              className="w-12 h-12 sm:w-14 sm:h-14 object-contain drop-shadow-[0_0_16px_rgba(225,29,72,0.55)] group-hover:scale-110 transition-transform duration-300"
            />
            <span className="font-serif text-sm sm:text-base font-bold tracking-[0.2em] uppercase text-zinc-100 group-hover:text-white transition-colors">
              Lycoris <span className="text-lycoris-500">Garden</span>
            </span>
          </Link>
        </div>

        {/* Hero / Cabeçalho da Loja */}
        <section
          style={{
            borderColor: `${accent}55`,
            boxShadow: `0 0 60px -20px ${accent}55`,
          }}
          className="relative overflow-hidden rounded-3xl bg-zinc-950/90 border backdrop-blur-xl"
        >
          {shop.banner_url && (
            <div className="relative h-44 sm:h-56 w-full overflow-hidden">
              <img
                src={shop.banner_url}
                alt={shop.shop_title}
                className="w-full h-full object-cover object-[center_25%]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/65 to-transparent" />
            </div>
          )}

          <div className="p-4 sm:p-8 space-y-4 sm:space-y-5 relative z-10">
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-start justify-between gap-4">
              <div className="space-y-2 max-w-2xl min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-gothic-gold/45 text-gothic-gold text-xs font-bold">
                    {renderCurrencyIcon('w-4 h-4')}
                    <span>Moeda: {currency.currency_name}</span>
                  </div>
                  {pwaStatus.showInstallAction && (
                    <button
                      type="button"
                      onClick={() => setPwaPopupOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lycoris-950/90 hover:bg-lycoris-900/90 border border-lycoris-500/55 text-lycoris-200 hover:text-white text-xs font-bold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-gothic-gold" />
                      <span>Instalar App</span>
                    </button>
                  )}
                </div>
                <h1 className="font-serif text-2xl sm:text-4xl font-black text-white tracking-wide break-words">
                  {shop.shop_title}
                </h1>
                {shop.shop_subtitle && (
                  <p className="text-sm text-zinc-300 leading-relaxed">{shop.shop_subtitle}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 w-full sm:w-auto sm:flex sm:items-center">
                {walletMe?.authenticated && walletMe.wallet && (
                  <div className="col-span-2 px-3.5 sm:px-4 py-2.5 rounded-2xl bg-gradient-to-br from-amber-950/60 via-zinc-950/90 to-lycoris-950/50 border border-gothic-gold/55 shadow-[0_0_24px_-8px_rgba(218,175,55,0.55)] text-center min-w-0 sm:min-w-[140px]">
                    <span className="block text-[10px] uppercase tracking-wider text-gothic-gold/90 font-extrabold leading-tight">
                      Seu Saldo
                    </span>
                    <span className="mt-0.5 inline-flex items-center justify-center gap-1.5 font-mono text-xl font-black text-gothic-gold whitespace-nowrap">
                      {renderCurrencyIcon('w-4 h-4')}
                      {walletMe.wallet.balance.toLocaleString('pt-BR')}
                    </span>
                  </div>
                )}
                <div className="px-3 sm:px-4 py-2.5 rounded-2xl bg-zinc-900/85 border border-zinc-800 text-center min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold leading-tight">
                    Itens no Catálogo
                  </span>
                  <span className="font-serif text-xl font-bold text-white">{items.length}</span>
                </div>
                <div className="px-3 sm:px-4 py-2.5 rounded-2xl bg-zinc-900/85 border border-zinc-800 text-center min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold leading-tight">
                    Participantes
                  </span>
                  <span className="font-serif text-xl font-bold text-gothic-gold">
                    {data.stats.totalSupporters}
                  </span>
                </div>
              </div>
            </div>

            {/* Barra de Conta / Carteira do Apoiador */}
            <div className="rounded-2xl bg-gradient-to-r from-lycoris-950/65 via-zinc-900/85 to-zinc-900/85 border border-lycoris-500/35 px-3.5 sm:px-4 py-3.5 flex flex-col gap-3 overflow-hidden">
              {walletMe?.authenticated && walletMe.account ? (
                <>
                  <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-xl bg-lycoris-950 border border-lycoris-500/45 flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4 text-lycoris-300" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate max-w-full">@{walletMe.account.username}</span>
                          {walletMe.wallet?.is_nitro_booster && (
                            <span
                              title="Apoiador Nitro — Check-in 2x ativo!"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-purple-950/90 border border-purple-400/60 text-purple-200 text-[10px] font-extrabold shrink-0"
                            >
                              <NitroBadgeIcon className="w-3 h-3" /> Nitro 2x
                            </span>
                          )}
                          {!walletMe.wallet &&
                            (walletMe.account.link_status === 'pending' ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/40 text-amber-300 text-[10px]">
                                Vínculo pendente
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[10px]">
                                Sem carteira vinculada
                              </span>
                            ))}
                        </p>
                        <p className="text-[11px] text-zinc-400 leading-snug">
                          {walletMe.wallet
                            ? `Carteira "${walletMe.wallet.display_nick}" conectada — envie pontos ou resgate prêmios abaixo!`
                            : 'Clique em Minha Carteira para vincular seu nick de pontos.'}
                        </p>
                      </div>
                    </div>
                    {walletMe.wallet && (
                      <div className="w-full sm:w-auto rounded-xl bg-black/65 border border-gothic-gold/55 px-3.5 py-2 flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 shadow-[0_0_20px_-8px_rgba(218,175,55,0.5)]">
                        <span className="text-[10px] font-black uppercase tracking-wider text-gothic-gold/85 leading-none">
                          Saldo disponível
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono text-base sm:text-lg font-black text-gothic-gold whitespace-nowrap leading-none">
                          {renderCurrencyIcon('w-4 h-4')}
                          <span>{walletMe.wallet.balance.toLocaleString('pt-BR')}</span>
                          <span className="text-[11px] font-bold text-amber-200/85">
                            {currency.currency_name}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="w-full flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10">
                    {walletMe.wallet && shop.livepix_url && (
                      <button
                        type="button"
                        onClick={() => {
                          setCopiedNick(false);
                          setDepositModalOpen(true);
                        }}
                        className="flex-1 sm:flex-none min-w-[130px] justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
                      >
                        <Coins className="w-3.5 h-3.5 shrink-0" />
                        Depositar {currency.currency_name}
                      </button>
                    )}
                    {walletMe.wallet && shop.transfers_enabled !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setWalletModalTab('transfer');
                          setWalletModalOpen(true);
                        }}
                        className="flex-1 sm:flex-none min-w-[125px] justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        Enviar {currency.currency_name}
                      </button>
                    )}
                    {walletMe.redemptions.some(
                      (r) => Boolean(r.delivery_code) && r.status !== 'cancelled'
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          setWalletModalTab('redemptions');
                          setWalletModalOpen(true);
                        }}
                        className="flex-1 sm:flex-none min-w-[125px] justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-amber-950/75 hover:bg-amber-900/75 border border-gothic-gold/55 text-gothic-gold text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
                      >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        Meus Códigos (
                        {
                          walletMe.redemptions.filter(
                            (r) => Boolean(r.delivery_code) && r.status !== 'cancelled'
                          ).length
                        }
                        )
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setWalletModalTab(walletMe.wallet ? 'redemptions' : 'transfer');
                        setWalletModalOpen(true);
                      }}
                      className="flex-1 sm:flex-none min-w-[125px] justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Wallet className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
                      Minha Carteira
                    </button>
                    {data.tcg?.enabled && (
                      <Link
                        href={`/loja-pontos/${encodeURIComponent(shop.shop_key)}/tcg`}
                        className="flex-1 sm:flex-none min-w-[125px] justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-lycoris-950/90 to-amber-950/75 hover:brightness-115 border border-gothic-gold/55 text-gothic-gold text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md transition-all whitespace-nowrap"
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        Álbum TCG
                      </Link>
                    )}
                    {shop.discord_invite_url && (
                      <a
                        href={shop.discord_invite_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 sm:flex-none min-w-[115px] justify-center px-3 sm:px-3.5 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        Discord
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <div className="w-full flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-lycoris-950/80 border border-lycoris-500/40 flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4 text-lycoris-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white">
                        Acesse sua Carteira de {currency.currency_name}
                      </p>
                      <p className="text-[11px] text-zinc-400 leading-snug">
                        Entre ou crie sua conta para enviar pontos para amigos, ver seu extrato e
                        resgatar prêmios direto na loja.
                      </p>
                    </div>
                  </div>
                  <div className="w-full md:w-auto flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setWalletModalTab('transfer');
                        setWalletModalOpen(true);
                      }}
                      style={{ backgroundColor: accent }}
                      className="flex-1 sm:flex-none justify-center px-4 py-2 rounded-xl hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg transition-all whitespace-nowrap"
                    >
                      <Wallet className="w-3.5 h-3.5 shrink-0" />
                      Entrar / Criar Conta
                    </button>
                    {data.tcg?.enabled && (
                      <Link
                        href={`/loja-pontos/${encodeURIComponent(shop.shop_key)}/tcg`}
                        className="flex-1 sm:flex-none justify-center px-3.5 py-2 rounded-xl bg-gradient-to-r from-lycoris-950/90 to-amber-950/75 hover:brightness-115 border border-gothic-gold/55 text-gothic-gold text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md transition-all whitespace-nowrap"
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        Álbum TCG
                      </Link>
                    )}
                    {shop.discord_invite_url && (
                      <a
                        href={shop.discord_invite_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 sm:flex-none justify-center px-3.5 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        Discord
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Alerta Dramático de Maldição Pairando / Selo de Sangue (topo prioritário p/ revide imediato!) */}
        <PendingCurseAlertBanner
          grimoire={grimoire}
          currencyName={currency.currency_name}
          isLinked={Boolean(walletMe?.account?.link_status === 'linked' && walletMe?.wallet)}
          busyAction={grimoireBusy}
          onRespondCurse={async (curseId, responseAction) => {
            const key = `${responseAction}:${curseId || 'state'}`;
            setGrimoireBusy(key);
            try {
              const res = await fetch('/api/points/wallet/grimoire', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  shop_key: shopKey,
                  action: 'respond_curse',
                  curse_id: curseId,
                  response_action: responseAction,
                }),
              });
              const json = await res.json().catch(() => ({}));
              if (!res.ok || !json?.ok) {
                showToast('error', json?.error || 'Não foi possível responder à maldição.');
                return;
              }
              if (responseAction === 'reflect') {
                triggerSpellFx({
                  relicKey: 'lycoris_mirror',
                  variant: json.veil_shattered ? 'veil_shatter' : 'default',
                  title: json.veil_shattered
                    ? 'Véu Rasgado & Refletido!'
                    : 'Maldição Refletida!',
                  subtitle: json.message || 'O Espelho de Lycoris devolveu o golpe!',
                });
              } else if (responseAction === 'purify') {
                triggerSpellFx({
                  relicKey: 'petal_barrier',
                  title: 'Maldição Purificada!',
                  subtitle: json.message || 'A Barreira de Pétalas dissipou a maldição.',
                });
              } else {
                triggerSpellFx({
                  relicKey: 'blood_seal',
                  title: 'Selo de Sangue Quebrado!',
                  subtitle: json.message || 'Seu check-in está livre novamente!',
                });
              }
              showToast('success', json.message || 'Defesa ativada com sucesso!');
              await Promise.all([
                fetchGrimoire(),
                fetchWalletMe(),
                fetchShop(lookupQueryRef.current || undefined),
              ]);
            } finally {
              setGrimoireBusy(null);
            }
          }}
          onVengeance={(targetId) => {
            setVengeanceTargetId(targetId);
            document.getElementById('grimoire-section')?.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        {/* Check-in Diário & Ofensiva com Calendário (visível quando ativado pelo streamer) */}
        {data.checkin?.enabled && (
          <DailyCheckinCard
            shopKey={shopKey}
            currency={currency}
            publicRules={data.checkin}
            isAuthenticated={Boolean(walletMe?.authenticated)}
            isLinked={Boolean(walletMe?.account?.link_status === 'linked' && walletMe?.wallet)}
            checkinState={walletMe?.checkin ?? null}
            elixir2xActive={Boolean(grimoire?.state?.elixir_2x_active)}
            streakRanking={data.streakRanking || []}
            streakActiveCount={data.streakActiveCount || 0}
            currentWalletNick={walletMe?.wallet?.display_nick ?? null}
            onOpenWalletAuth={() => {
              setWalletModalTab('transfer');
              setWalletModalOpen(true);
            }}
            onClaimed={async (msg) => {
              showToast('success', msg);
              await Promise.all([
                fetchWalletMe(),
                fetchGrimoire(),
                fetchShop(lookupQueryRef.current || undefined),
              ]);
              window.setTimeout(() => {
                checkRandomEncounter(true, true);
              }, 2400);
            }}
            onTriggerSpellFx={triggerSpellFx}
            onNotify={showToast}
          />
        )}

        {/* Grimório da Lycoris — Relíquias, Maldições, Mochila e Crônicas do Jardim */}
        <GrimoireShopSection
          shopKey={shopKey}
          currencyName={currency.currency_name}
          accentColor={accent}
          isAuthenticated={Boolean(walletMe?.authenticated)}
          isLinked={Boolean(walletMe?.account?.link_status === 'linked' && walletMe?.wallet)}
          isNitroBooster={Boolean(walletMe?.wallet?.is_nitro_booster)}
          mySupporterId={walletMe?.wallet?.id ?? null}
          myWalletNick={walletMe?.wallet?.display_nick ?? null}
          myBalance={Number(walletMe?.wallet?.balance ?? 0)}
          grimoire={grimoire}
          onRefreshAll={async () => {
            await Promise.all([
              fetchGrimoire(),
              fetchWalletMe(),
              fetchShop(lookupQueryRef.current || undefined),
            ]);
          }}
          onOpenWalletModal={() => {
            setWalletModalTab('transfer');
            setWalletModalOpen(true);
          }}
          preselectedTargetId={vengeanceTargetId}
          onClearPreselectedTarget={() => setVengeanceTargetId(null)}
          onTriggerSpellFx={triggerSpellFx}
          onNotify={showToast}
          pendingEncounter={pendingEncounter}
          onOpenEncounterModal={() => setEncounterModalOpen(true)}
          onCheckEncounter={() => {
            window.setTimeout(() => {
              checkRandomEncounter(true, true);
            }, 2400);
          }}
        />

        {/* Modal de Evento Aleatório do Grimório ("Chamados do Jardim Carmesim") */}
        <GrimoireEncounterModal
          open={encounterModalOpen}
          encounter={pendingEncounter}
          shopKey={shopKey}
          currencyName={currency.currency_name}
          onClose={() => {
            setEncounterModalOpen(false);
            if (pendingJarBreakRef.current) {
              const queued = pendingJarBreakRef.current;
              pendingJarBreakRef.current = null;
              setJarBreakCelebration(queued);
              setJarAnimPhase('breaking');
              setJarModalOpen(true);
              if (jarAnimTimerRef.current) window.clearTimeout(jarAnimTimerRef.current);
              jarAnimTimerRef.current = window.setTimeout(() => {
                setJarAnimPhase('idle');
                jarAnimTimerRef.current = null;
              }, 3600);
            }
          }}
          onResolved={async (result) => {
            setPendingEncounter(null);
            if (result?.jarBroke && result.jarBreakResult) {
              pendingJarBreakRef.current = result.jarBreakResult;
            }
            await Promise.all([
              fetchWalletMe(),
              fetchGrimoire(),
              fetchShop(lookupQueryRef.current || undefined),
            ]);
          }}
        />

        {/* Meus Prêmios & Acompanhamento de Envio (exibido automaticamente para contas vinculadas com prêmios) */}
        {walletMe?.authenticated &&
          walletMe?.account?.link_status === 'linked' &&
          walletMe?.wallet &&
          (walletMe?.prizes?.length ?? 0) > 0 && (
            <MyPrizesDeliveryCard
              shopKey={shopKey}
              prizes={walletMe.prizes || []}
              walletNick={walletMe.wallet.display_nick}
              onPrizesUpdated={() => {
                void fetchWalletMe();
              }}
              onNotify={(type, text) => showToast(type, text)}
            />
          )}

        {/* Consulta de Pontos */}
        <section className="rounded-3xl bg-zinc-950/90 border border-zinc-800 p-6 sm:p-7 space-y-4 backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-bold text-white flex items-center gap-2">
                <Search className="w-5 h-5 text-gothic-gold" />
                Consultar Meus Pontos
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Digite seu nick exatamente como aparece nos seus PIX/LivePix para ver seu saldo e
                posição no ranking.
              </p>
            </div>
          </div>

          <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={nickInput}
                onChange={(e) => setNickInput(e.target.value)}
                placeholder="Digite seu nick para consultar seu saldo..."
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              style={{ backgroundColor: accent }}
              className="px-6 py-3 rounded-xl hover:brightness-110 disabled:opacity-50 text-white text-sm font-bold shadow-lg transition-all shrink-0"
            >
              {searching ? 'Consultando...' : 'Consultar Saldo'}
            </button>
          </form>

          {lookupResult && (
            <div className="pt-1">
              {!lookupResult.found ? (
                <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 px-4 py-4 text-xs text-zinc-400">
                  Nenhum saldo encontrado para{' '}
                  <strong className="text-white">&ldquo;{lookupResult.query}&rdquo;</strong>.
                  Verifique se o nick está igual ao usado na live.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {lookupResult.matches.map((m) =>
                    m.balance_hidden ? (
                      <div
                        key={m.display_nick}
                        className="rounded-2xl lycoris-glitch-row border border-rose-500/50 px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5 relative z-10">
                          <div className="w-11 h-11 rounded-2xl bg-violet-950/90 border border-rose-500/60 flex items-center justify-center">
                            <GrimoireRelicIcon relicKey="crimson_cloak" className="w-6 h-6" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-white">{m.display_nick}</h3>
                            <p className="text-xs text-violet-200/90">
                              Sob Manto da Invisibilidade · Posição e saldo ocultos fora do ranking
                            </p>
                          </div>
                        </div>

                        <div className="text-right relative z-10">
                          <span className="block text-[10px] uppercase tracking-wider text-rose-300/80 font-bold">
                            Fora do Ranking
                          </span>
                          <div className="inline-flex items-center gap-1.5 font-mono text-lg font-black text-violet-100">
                            <CloakedGlitchText kind="balance" seed={1} />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={m.display_nick}
                        className="rounded-2xl bg-gradient-to-r from-amber-950/35 via-zinc-900/90 to-lycoris-950/35 border border-gothic-gold/50 px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5">
                          <div className="w-11 h-11 rounded-2xl bg-amber-950/80 border border-gothic-gold/60 flex items-center justify-center font-serif text-base font-black text-gothic-gold">
                            #{m.rank}
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-white">{m.display_nick}</h3>
                            <p className="text-xs text-zinc-400">
                              Posição #{m.rank} no Rank • Total acumulado:{' '}
                              <span className="text-zinc-200 font-mono">
                                {m.total_earned.toLocaleString('pt-BR')}
                              </span>{' '}
                              {currency.currency_name}
                            </p>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="block text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                            Saldo Disponível
                          </span>
                          <div className="inline-flex items-center gap-1.5 text-2xl font-mono font-black text-gothic-gold">
                            {renderCurrencyIcon('w-6 h-6')}
                            <span>{m.balance.toLocaleString('pt-BR')}</span>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Rank de Pontos + Roleta ao Vivo + Últimos Ganhadores de Superprêmios */}
        {visiblePanelsCount > 0 && (
          <section className={`grid ${panelGridCols} gap-6 items-stretch`}>
            {/* Rank de Pontos */}
            {shop.show_ranking && (
              <div className="rounded-3xl bg-zinc-950/90 border border-zinc-800 p-6 flex flex-col gap-4 backdrop-blur-xl lg:h-[600px]">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <h2 className="font-serif text-xl font-bold text-white flex items-center gap-2">
                    <LycorisCrownIcon className="w-6 h-6" />
                    Rank de Pontos
                  </h2>
                  <span className="text-[11px] font-semibold text-zinc-500">
                    Top {ranking.length}
                  </span>
                </div>

                {ranking.length === 0 && cloakedRanking.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8 lg:flex-1 lg:flex lg:items-center lg:justify-center">
                    Nenhum apoiador no ranking ainda.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[440px] lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto pr-1 pb-1">
                    {cloakedRanking.length > 0 && (
                      <div className="space-y-1.5 pb-2 mb-2 border-b border-rose-500/25">
                        <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-rose-300/90">
                          <GrimoireRelicIcon relicKey="crimson_cloak" className="w-3.5 h-3.5 shrink-0" />
                          <span>Sob o Manto · Fora do Ranking</span>
                        </div>
                        {cloakedRanking.map((row, idx) => (
                          <div
                            key={`cloaked-${row.cloak_slot ?? idx + 1}`}
                            className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 lycoris-glitch-row"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                              <span className="w-7 h-7 rounded-lg border bg-violet-950/90 border-rose-500/60 flex items-center justify-center shrink-0">
                                <GrimoireRelicIcon relicKey="crimson_cloak" className="w-4 h-4" />
                              </span>
                              <CloakedGlitchText kind="name" seed={row.cloak_slot ?? idx + 1} />
                            </div>
                            <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-violet-100 shrink-0 relative z-10">
                              <CloakedGlitchText kind="balance" seed={row.cloak_slot ?? idx + 1} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {ranking.map((row) => {
                      const isTop3 = row.rank <= 3;
                      const delta = rankDeltas[row.display_nick] || 0;
                      const medalCls =
                        row.rank === 1
                          ? 'bg-amber-950/80 border-gothic-gold text-gothic-gold'
                          : row.rank === 2
                          ? 'bg-zinc-800/80 border-zinc-400 text-zinc-200'
                          : row.rank === 3
                          ? 'bg-orange-950/80 border-amber-600 text-amber-400'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400';

                      const rowBgCls =
                        delta > 0
                          ? 'bg-emerald-950/35 border-emerald-400/70 shadow-[0_0_20px_-6px_rgba(16,185,129,0.55)]'
                          : delta < 0
                          ? 'bg-rose-950/35 border-rose-500/65 shadow-[0_0_20px_-6px_rgba(244,63,94,0.5)]'
                          : row.rank === 1
                          ? 'bg-amber-950/20 border-gothic-gold/50'
                          : 'bg-zinc-900/60 border-zinc-800/80';

                      return (
                        <div
                          key={row.display_nick}
                          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 transition-all duration-500 ${rowBgCls}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                            <span
                              className={`w-7 h-7 rounded-lg border text-xs font-mono font-extrabold flex items-center justify-center shrink-0 ${medalCls}`}
                            >
                              {row.rank}
                            </span>
                            <span
                              className={`text-sm truncate ${
                                isTop3 ? 'font-bold text-white' : 'font-medium text-zinc-200'
                              }`}
                            >
                              {row.display_nick}
                            </span>
                            {row.is_nitro_booster && (
                              <span
                                title="Apoiador Nitro 2x"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-950/85 border border-purple-500/45 text-[9px] font-bold text-purple-200 shrink-0"
                              >
                                <NitroBadgeIcon className="w-2.5 h-2.5" /> Nitro
                              </span>
                            )}
                          </div>
                          <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-gothic-gold shrink-0 relative z-10">
                            {delta !== 0 && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-extrabold animate-pulse ${
                                  delta > 0
                                    ? 'bg-emerald-950/90 border border-emerald-400/50 text-emerald-300'
                                    : 'bg-rose-950/90 border border-rose-400/50 text-rose-300'
                                }`}
                              >
                                {delta > 0 ? '+' : ''}
                                {delta.toLocaleString('pt-BR')}
                              </span>
                            )}
                            {renderCurrencyIcon('w-4 h-4')}
                            <span>{row.balance.toLocaleString('pt-BR')}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Bloco Central: Roleta Escolhida & Giros ao Vivo */}
            {showWheelBlock && (
              <div id="shop-wheel-showcase" className="scroll-mt-6 h-full lg:h-[600px]">
                <PointsShopWheelBlock
                  shopKey={shopKey}
                  initialWheels={wheels}
                  initialFeaturedWheelId={shop.featured_wheel_id || null}
                  initialRecentSpins={recentSpins}
                  currency={currency}
                  onSpinFinished={fetchLiveRank}
                />
              </div>
            )}

            {/* Últimos Ganhadores de Superprêmios */}
            {shop.show_super_wins && (
              <div className="rounded-3xl bg-zinc-950/90 border border-gothic-gold/30 p-5 sm:p-6 flex flex-col gap-4 backdrop-blur-xl lg:h-[600px]">
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="font-serif text-xl font-bold text-white flex items-center gap-2 truncate">
                      <LycorisTrophyIcon className="w-6 h-6 shrink-0" />
                      <span>Últimos Superprêmios</span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'Todos', icon: null },
                        {
                          id: 'legendary',
                          label: 'Legendary',
                          icon: <LycorisCrownIcon className="w-3.5 h-3.5" />,
                        },
                        {
                          id: 'diamond',
                          label: 'Diamond',
                          icon: <LycorisDiamondIcon className="w-3.5 h-3.5" />,
                        },
                        {
                          id: 'gold',
                          label: 'Ouro',
                          icon: <LycorisTrophyIcon className="w-3.5 h-3.5" />,
                        },
                        {
                          id: 'bronze',
                          label: 'Bronze',
                          icon: <LycorisMedalIcon rank={3} className="w-3.5 h-3.5" />,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        title={f.label}
                        aria-label={f.label}
                        onClick={() => setTierFilter(f.id)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center justify-center transition-colors ${
                          tierFilter === f.id
                            ? 'bg-lycoris-600 border-lycoris-500 text-white'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {f.icon ? f.icon : f.label}
                      </button>
                    ))}
                    {groupedSuperWins.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAllSuperWinsModal(true)}
                        className="px-2.5 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900/70 border border-gothic-gold/45 text-[11px] font-bold text-gothic-gold transition-colors"
                      >
                        Ver todos
                      </button>
                    )}
                  </div>
                </div>

                {filteredSuperWinGroups.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8 lg:flex-1 lg:flex lg:items-center lg:justify-center">
                    Nenhum ganhador de Superprêmio registrado neste filtro ainda.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-[500px] lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto pr-1 pb-1">
                    {filteredSuperWinGroups.slice(0, 10).map((group) => {
                      const meta = tierMeta[group.highestTier] || tierMeta.gold;
                      const TierIcon = meta.Icon;
                      const deliveryStatus = group.delivery_status || 'pending';
                      const deliveryMeta =
                        deliveryStatus === 'delivered'
                          ? {
                              label: 'Entregue',
                              cls: 'bg-emerald-950/80 border-emerald-500/45 text-emerald-300',
                              Icon: CheckCircle2,
                            }
                          : deliveryStatus === 'shipped'
                          ? {
                              label: 'Enviado',
                              cls: 'bg-violet-950/80 border-violet-500/45 text-violet-300',
                              Icon: Truck,
                            }
                          : deliveryStatus === 'preparing'
                          ? {
                              label: 'Em preparo',
                              cls: 'bg-sky-950/80 border-sky-500/45 text-sky-300',
                              Icon: Package,
                            }
                          : {
                              label: 'Pendente',
                              cls: 'bg-amber-950/70 border-amber-500/40 text-amber-300',
                              Icon: Clock,
                            };
                      const DeliveryIcon = deliveryMeta.Icon;

                      return (
                        <div
                          key={group.id}
                          className="rounded-2xl bg-zinc-900/60 border border-zinc-800/85 p-3 space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                                  group.highestTier === 'legendary'
                                    ? 'lycoris-legendary-badge border-white/60 text-white'
                                    : meta.cls
                                }`}
                              >
                                <TierIcon className="w-3 h-3" />
                                {meta.label}
                              </span>
                              <span className="font-bold text-white truncate">
                                {group.donor_name}
                              </span>
                              {group.totalPrizes > 1 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-gothic-gold/15 border border-gothic-gold/40 text-[10px] font-mono font-bold text-gothic-gold shrink-0">
                                  {group.totalPrizes} prêmios
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Mini-cards visuais com foto dos prêmios ganhos */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {group.prizes.map((p) => {
                              const pMeta = tierMeta[p.tier] || tierMeta.gold;
                              const PIcon = pMeta.Icon;
                              const isLegendary = p.tier === 'legendary';
                              const cardBorderCls = isLegendary
                                ? 'border-white/55 shadow-[0_0_20px_-6px_rgba(236,72,153,0.55)] bg-gradient-to-br from-fuchsia-950/35 via-zinc-950/90 to-cyan-950/35'
                                : p.tier === 'diamond'
                                ? 'border-cyan-400/55 shadow-[0_0_18px_-8px_rgba(34,211,238,0.55)] bg-gradient-to-br from-cyan-950/30 via-zinc-950/90 to-zinc-950/90'
                                : p.tier === 'gold'
                                ? 'border-gothic-gold/55 shadow-[0_0_16px_-8px_rgba(218,175,55,0.45)] bg-gradient-to-br from-amber-950/25 via-zinc-950/90 to-zinc-950/90'
                                : 'border-orange-500/45 bg-gradient-to-br from-orange-950/20 via-zinc-950/90 to-zinc-950/90';
                              const timeWindow = formatSuperWinTimeWindow(
                                group.earliestAt,
                                group.latestAt
                              );

                              return (
                                <div
                                  key={p.key}
                                  className={`group flex items-center gap-2.5 rounded-xl border p-2 transition-all ${cardBorderCls}`}
                                >
                                  {p.image_url ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSuperWinLightbox({
                                          label: p.label,
                                          imageUrl: p.image_url!,
                                          tier: p.tier,
                                          donorName: group.donor_name,
                                          count: p.count,
                                          wheelTitle: group.wheel_titles.join(', '),
                                          timeLabel: timeWindow,
                                        })
                                      }
                                      className="relative w-12 h-12 rounded-lg overflow-hidden bg-black/70 border border-white/15 shrink-0 focus:outline-none hover:ring-2 hover:ring-gothic-gold/70 transition-all"
                                      title={`Ampliar foto de ${p.label}`}
                                    >
                                      <img
                                        src={p.image_url}
                                        alt={p.label}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                      />
                                      <span className="absolute bottom-0.5 right-0.5 p-0.5 rounded bg-black/70 text-zinc-200 opacity-80 group-hover:opacity-100">
                                        <ZoomIn className="w-2.5 h-2.5" />
                                      </span>
                                    </button>
                                  ) : (
                                    <div
                                      className={`w-12 h-12 rounded-lg border flex items-center justify-center shrink-0 ${
                                        isLegendary
                                          ? 'lycoris-legendary-badge border-white/50 text-white'
                                          : pMeta.cls
                                      }`}
                                    >
                                      <PIcon className="w-6 h-6" />
                                    </div>
                                  )}

                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <p className="font-bold text-white text-[11px] leading-tight truncate">
                                        {p.label}
                                      </p>
                                      {p.count > 1 && (
                                        <span className="px-1.5 py-0.5 rounded bg-black/70 border border-gothic-gold/50 text-[10px] font-mono font-black text-gothic-gold shrink-0">
                                          {p.count}×
                                        </span>
                                      )}
                                    </div>
                                    <span
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider ${
                                        isLegendary
                                          ? 'lycoris-legendary-badge border-white/50 text-white'
                                          : pMeta.cls
                                      }`}
                                    >
                                      <PIcon className="w-2.5 h-2.5" />
                                      {pMeta.label}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${deliveryMeta.cls}`}
                            >
                              <DeliveryIcon className="w-3 h-3 shrink-0" />
                              Entrega: {deliveryMeta.label}
                            </span>
                            <span className="text-[10px] text-zinc-500 shrink-0">
                              {formatSuperWinTimeWindow(group.earliestAt, group.latestAt)}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    {filteredSuperWinGroups.length > 10 && (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          onClick={() => setShowAllSuperWinsModal(true)}
                          className="px-4 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-gothic-gold/45 text-[11px] font-bold text-gothic-gold"
                        >
                          Ver todos os {filteredSuperWinGroups.length} registros
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Feedbacks de Prêmios Recebidos (Roleta & Loja) */}
        {shop.show_feedbacks !== false && (data.feedbacks?.length ?? 0) > 0 && (() => {
          const allFeedbacks = data.feedbacks || [];
          const scrollCarousel = (dir: 'prev' | 'next') => {
            const el = feedbackCarouselRef.current;
            if (!el) return;
            const amount = Math.max(260, Math.round(el.clientWidth * 0.85));
            el.scrollBy({
              left: dir === 'next' ? amount : -amount,
              behavior: 'smooth',
            });
          };

          return (
            <section className="rounded-3xl bg-zinc-950/90 border border-gothic-gold/30 p-5 sm:p-7 space-y-4 backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
                    <MessageSquareHeart className="w-5 h-5 text-gothic-gold" />
                    Feedbacks de Prêmios Recebidos
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Arraste para o lado ou toque em uma foto para abrir em tela cheia.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-zinc-900/90 border border-gothic-gold/35 text-[11px] font-mono text-gothic-gold font-bold">
                    {allFeedbacks.length}{' '}
                    {allFeedbacks.length === 1 ? 'registro' : 'registros'}
                  </span>
                  {allFeedbacks.length > 1 && (
                    <div className="hidden sm:flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Feedbacks anteriores"
                        onClick={() => scrollCarousel('prev')}
                        className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-gothic-gold/50 text-zinc-200 transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Próximos feedbacks"
                        onClick={() => scrollCarousel('next')}
                        className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-gothic-gold/50 text-zinc-200 transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAllFeedbacksModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-amber-950/70 hover:bg-amber-900/70 border border-gothic-gold/45 text-[11px] font-bold text-gothic-gold transition-colors"
                  >
                    Ver todos
                  </button>
                </div>
              </div>

              <div
                ref={feedbackCarouselRef}
                className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1"
              >
                {allFeedbacks.map((fb) => {
                  const fbBadge =
                    fb.prize_tier === 'legendary'
                      ? {
                          label: 'Legendary',
                          cls: 'lycoris-legendary-badge border-white/60 text-white',
                          Icon: Crown,
                        }
                      : fb.prize_tier === 'diamond'
                      ? {
                          label: 'Diamond',
                          cls: 'bg-cyan-950/90 border-cyan-400/70 text-cyan-200',
                          Icon: Gem,
                        }
                      : fb.prize_tier === 'gold'
                      ? {
                          label: 'Ouro',
                          cls: 'bg-amber-950/90 border-gothic-gold/80 text-gothic-gold',
                          Icon: Trophy,
                        }
                      : fb.prize_tier === 'bronze'
                      ? {
                          label: 'Bronze',
                          cls: 'bg-orange-950/90 border-amber-600/80 text-amber-300',
                          Icon: Award,
                        }
                      : fb.prize_tier === 'shop'
                      ? {
                          label: 'Loja',
                          cls: 'bg-lycoris-950/90 border-lycoris-500/70 text-lycoris-200',
                          Icon: ShoppingBag,
                        }
                      : null;
                  const FbIcon = fbBadge?.Icon;

                  return (
                    <div
                      key={fb.id}
                      className="group snap-start shrink-0 w-[82%] sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.65rem)] rounded-2xl bg-zinc-900/70 border border-zinc-800/90 hover:border-gothic-gold/55 overflow-hidden flex flex-col justify-between transition-all hover:shadow-[0_0_26px_-10px_rgba(218,175,55,0.45)]"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => setLightboxFeedback(fb)}
                          className="relative w-full h-48 bg-black/75 overflow-hidden block text-left focus:outline-none"
                        >
                          <img
                            src={fb.image_url}
                            alt={`${fb.winner_nick} - ${fb.prize_name}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 opacity-80 group-hover:opacity-60 transition-opacity" />
                          {fbBadge && FbIcon && (
                            <span
                              className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold backdrop-blur-sm ${fbBadge.cls}`}
                            >
                              <FbIcon className="w-3 h-3" />
                              {fbBadge.label}
                            </span>
                          )}
                          <span className="absolute bottom-2.5 right-2.5 p-1.5 rounded-lg bg-black/70 border border-white/15 text-zinc-200 opacity-85 group-hover:opacity-100 transition-opacity">
                            <ZoomIn className="w-3.5 h-3.5" />
                          </span>
                        </button>

                        <div className="p-4 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-bold text-white">{fb.winner_nick}</span>
                            <span className="text-zinc-500">→</span>
                            <span className="font-semibold text-gothic-gold">{fb.prize_name}</span>
                          </div>
                          {fb.comment && (
                            <p className="text-xs text-zinc-300 leading-relaxed italic line-clamp-3">
                              “{fb.comment}”
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="px-4 pb-3 pt-1 flex items-center justify-between text-[10px] text-zinc-500">
                        <span className="inline-flex items-center gap-1 text-emerald-400/90 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Prêmio entregue
                        </span>
                        <span>
                          {new Date(fb.created_at).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Catálogo da Loja */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-2xl font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-lycoris-400" />
                Catálogo de Prêmios
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Confira os prêmios disponíveis e quantos {currency.currency_name} cada item custa.
              </p>
            </div>
            {shop.is_active && items.length > 0 && (
              <span className="text-xs font-mono text-zinc-400">
                Mostrando <strong className="text-white">{filteredItems.length}</strong> de{' '}
                {items.length}
              </span>
            )}
          </div>

          {/* Aviso discreto quando há Selo do Mercador ativo */}
          {shop.is_active && items.length > 0 && activeDiscountPct > 0 && (
            <div className="rounded-2xl bg-amber-950/30 border border-gothic-gold/45 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 text-amber-100">
                <GrimoireRelicIcon relicKey="merchant_seal" className="w-5 h-5 shrink-0" />
                <span>
                  <strong className="text-gothic-gold">
                    Selo do Mercador ativo (-{activeDiscountPct}% OFF)
                  </strong>{' '}
                  — válido em 1 unidade de qualquer item elegível da loja, pacote da roleta ou grimório.
                </span>
              </div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-gothic-gold/80">
                Uso único
              </span>
            </div>
          )}

          {/* Barra de Busca, Categorias e Ordenação */}
          {shop.is_active && items.length > 0 && (
            <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800/90 p-4 space-y-3 backdrop-blur-md">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Buscar prêmio por nome, descrição ou categoria..."
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                  />
                  {catalogSearch && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearch('')}
                      title="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 shrink-0">
                  <ArrowUpDown className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
                  <select
                    value={catalogSort}
                    onChange={(e) => setCatalogSort(e.target.value as typeof catalogSort)}
                    className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer"
                  >
                    <option value="default" className="bg-zinc-950">Ordem padrão</option>
                    <option value="price_asc" className="bg-zinc-950">Menor preço</option>
                    <option value="price_desc" className="bg-zinc-950">Maior preço</option>
                    <option value="name" className="bg-zinc-950">Nome (A–Z)</option>
                  </select>
                </div>
              </div>

              {(categories.length > 0 || activeLookupUser) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 mr-1">
                    <Tag className="w-3 h-3" /> Categorias:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors ${
                      selectedCategory === 'all'
                        ? 'bg-lycoris-600 border-lycoris-500 text-white shadow-sm'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-white'
                    }`}
                  >
                    Todos ({items.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setSelectedCategory(cat.key)}
                      className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors ${
                        selectedCategory === cat.key
                          ? 'bg-lycoris-600 border-lycoris-500 text-white shadow-sm'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-white'
                      }`}
                    >
                      {cat.label} ({cat.count})
                    </button>
                  ))}

                  {activeLookupUser && (
                    <button
                      type="button"
                      onClick={() => setOnlyAffordable((v) => !v)}
                      className={`ml-auto px-3 py-1 rounded-full border text-xs font-bold inline-flex items-center gap-1 transition-colors ${
                        onlyAffordable
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-emerald-950/60 border-emerald-500/45 text-emerald-300 hover:bg-emerald-900/60'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Posso resgatar ({affordableCount})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!shop.is_active ? (
            <div className="rounded-3xl bg-zinc-950/90 border border-zinc-800 p-10 text-center space-y-2">
              <Package className="w-9 h-9 text-zinc-600 mx-auto" />
              <p className="text-sm font-semibold text-zinc-300">
                A loja está temporariamente pausada para novos resgates.
              </p>
              <p className="text-xs text-zinc-500">
                Você ainda pode consultar seus pontos, o ranking e os superprêmios abaixo!
              </p>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-3xl bg-zinc-950/90 border border-dashed border-zinc-800 p-10 text-center space-y-2">
              <ShoppingBag className="w-9 h-9 text-zinc-600 mx-auto" />
              <p className="text-sm text-zinc-400">
                Em breve novos prêmios estarão disponíveis neste catálogo!
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-3xl bg-zinc-950/90 border border-dashed border-zinc-800 p-10 text-center space-y-3">
              <Search className="w-8 h-8 text-zinc-600 mx-auto" />
              <p className="text-sm text-zinc-300 font-semibold">
                Nenhum prêmio encontrado com esses filtros.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCatalogSearch('');
                  setSelectedCategory('all');
                  setOnlyAffordable(false);
                }}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {paginatedItems.map((item) => {
                const isWheelSpin = item.reward_type === 'wheel_spin';
                const variants =
                  !isWheelSpin && Array.isArray(item.variants) ? item.variants : [];
                const hasVariants = variants.length > 0;
                const chosenVariantId = selectedVariants[item.id];
                const activeVariant = hasVariants
                  ? variants.find((v) => v.id === chosenVariantId) ||
                    variants.find((v) => v.stock === null || v.stock === undefined || v.stock > 0) ||
                    variants[0]
                  : null;

                const displayPrice = activeVariant
                  ? Number(activeVariant.price_points || 0)
                  : Number(item.price_points || 0);
                const sealAppliesToCard =
                  activeDiscountPct > 0 && item.allow_merchant_seal !== false && displayPrice > 0;
                const effectivePrice = sealAppliesToCard
                  ? applyShopMerchantDiscount(displayPrice, activeDiscountPct)
                  : displayPrice;
                const effectiveStock = activeVariant
                  ? activeVariant.stock !== undefined
                    ? activeVariant.stock
                    : null
                  : item.stock !== undefined
                  ? item.stock
                  : null;

                const allVariantsSoldOut =
                  hasVariants &&
                  variants.every(
                    (v) => v.stock !== null && v.stock !== undefined && v.stock <= 0
                  );
                const isSoldOut = hasVariants
                  ? allVariantsSoldOut || (effectiveStock !== null && effectiveStock <= 0)
                  : effectiveStock !== null && effectiveStock <= 0;

                const dailyLimit =
                  item.daily_limit !== null && item.daily_limit !== undefined
                    ? Number(item.daily_limit)
                    : null;
                const dailyRemaining =
                  dailyLimit !== null
                    ? Math.max(
                        0,
                        item.daily_remaining_today !== null &&
                          item.daily_remaining_today !== undefined
                          ? Number(item.daily_remaining_today)
                          : dailyLimit
                      )
                    : null;
                const dailyDepleted = isItemDailyDepleted(item);
                const isUnavailable = isSoldOut || dailyDepleted;

                const canAfford =
                  activeLookupUser && !isUnavailable && activeLookupUser.balance >= effectivePrice;

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border overflow-hidden flex flex-col justify-between bg-zinc-950/90 backdrop-blur-md transition-all ${
                      canAfford
                        ? 'border-emerald-500/60 shadow-[0_0_25px_-10px_rgba(16,185,129,0.45)]'
                        : isUnavailable
                        ? 'border-zinc-800/70 opacity-65'
                        : 'border-zinc-800 hover:border-lycoris-500/50'
                    }`}
                  >
                    <div>
                      <div className="relative h-44 bg-zinc-900 overflow-hidden">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-950">
                            {isWheelSpin ? (
                              <LycorisWheelIcon className="w-16 h-16 rounded-2xl shadow-lg" />
                            ) : (
                              <Sparkles className="w-10 h-10 text-gothic-gold/40" />
                            )}
                          </div>
                        )}

                        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                          {isWheelSpin && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-400/70 text-[10px] font-bold text-lycoris-100 backdrop-blur-sm shadow">
                              <LycorisWheelIcon className="w-3.5 h-3.5 rounded-full" />
                              ×{Math.max(1, Number(item.spin_count || 1))}{' '}
                              {Number(item.spin_count || 1) > 1 ? 'Giros' : 'Giro'}
                              {item.wheel_title ? ` · ${item.wheel_title}` : ''}
                            </span>
                          )}
                          {item.badge_label && (
                            <span className="px-2.5 py-0.5 rounded-full bg-black/75 border border-lycoris-500/50 text-[10px] font-bold text-lycoris-200 backdrop-blur-sm">
                              {item.badge_label}
                            </span>
                          )}
                          {isSoldOut && (
                            <span className="px-2.5 py-0.5 rounded-full bg-red-950/90 border border-red-500/60 text-[10px] font-bold text-red-200">
                              Esgotado
                            </span>
                          )}
                          {!isSoldOut && dailyDepleted && (
                            <span className="px-2.5 py-0.5 rounded-full bg-red-950/90 border border-red-500/60 text-[10px] font-bold text-red-200">
                              Limite diário atingido
                            </span>
                          )}
                        </div>

                        <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
                          {!isSoldOut && effectiveStock !== null && (
                            <span className="px-2 py-0.5 rounded-full bg-black/75 border border-zinc-700 text-[10px] font-mono text-zinc-200">
                              Restam {effectiveStock}
                            </span>
                          )}
                          {dailyLimit !== null && dailyRemaining !== null && !dailyDepleted && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-950/85 border border-gothic-gold/50 text-[10px] font-mono font-bold text-gothic-gold backdrop-blur-sm">
                              {dailyRemaining}/{dailyLimit}{' '}
                              {isWheelSpin ? 'giros hoje' : 'hoje'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-2">
                        <h3 className="font-serif text-base font-bold text-white">{item.name}</h3>
                        {item.description && (
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            {item.description}
                          </p>
                        )}

                        {/* Seletor de Variações no próprio card */}
                        {hasVariants && (
                          <div className="pt-1.5 space-y-1.5">
                            <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              Escolha a opção:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {variants.map((v) => {
                                const vSoldOut =
                                  v.stock !== null && v.stock !== undefined && v.stock <= 0;
                                const isSelected = activeVariant?.id === v.id;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() =>
                                      setSelectedVariants((prev) => ({
                                        ...prev,
                                        [item.id]: v.id,
                                      }))
                                    }
                                    title={
                                      vSoldOut
                                        ? `${v.label} — Esgotado`
                                        : `${v.label} · ${Number(v.price_points || 0).toLocaleString('pt-BR')} ${currency.currency_name}`
                                    }
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all ${
                                      vSoldOut
                                        ? isSelected
                                          ? 'bg-red-950/50 border-red-500/50 text-red-300/80 line-through'
                                          : 'bg-zinc-900/60 border-zinc-800 text-zinc-600 line-through'
                                        : isSelected
                                        ? 'bg-lycoris-600/25 border-gothic-gold text-white shadow-[0_0_12px_-3px_rgba(218,175,55,0.55)]'
                                        : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white'
                                    }`}
                                  >
                                    {v.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        {sealAppliesToCard && (
                          <div className="flex items-center gap-1.5 text-[10px] font-mono leading-none mb-0.5">
                            <span className="text-zinc-500 line-through">
                              {displayPrice.toLocaleString('pt-BR')}
                            </span>
                            <span className="px-1 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/40 text-[9px] font-bold text-emerald-300">
                              -{activeDiscountPct}%
                            </span>
                          </div>
                        )}
                        <div className="inline-flex items-center gap-1.5 text-lg font-mono font-black text-gothic-gold leading-tight">
                          {renderCurrencyIcon('w-5 h-5')}
                          <span>{effectivePrice.toLocaleString('pt-BR')}</span>
                        </div>
                      </div>

                      {isSoldOut ? (
                        <span className="px-2.5 py-1 rounded-full bg-red-950/70 border border-red-500/40 text-[10px] font-bold text-red-300">
                          Esgotado
                        </span>
                      ) : dailyDepleted ? (
                        <span className="px-2.5 py-1 rounded-full bg-red-950/70 border border-red-500/40 text-[10px] font-bold text-red-300">
                          Esgotado hoje
                        </span>
                      ) : shop.self_redeem_enabled !== false ? (
                        linkedWallet ? (
                          linkedWallet.balance >= effectivePrice ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRedeemTarget(item);
                                setRedeemTargetVariantId(activeVariant?.id || null);
                              }}
                              style={{ backgroundColor: accent }}
                              className="px-3 py-1.5 rounded-xl hover:brightness-110 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-md transition-all"
                            >
                              {isWheelSpin ? (
                                <>
                                  <Disc3 className="w-3.5 h-3.5" />
                                  Girar agora
                                </>
                              ) : (
                                <>
                                  <ShoppingBag className="w-3.5 h-3.5" />
                                  Resgatar agora
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-[10px] font-mono text-zinc-400">
                              Faltam{' '}
                              {(effectivePrice - linkedWallet.balance).toLocaleString('pt-BR')}
                            </span>
                          )
                        ) : walletMe?.authenticated ? (
                          <button
                            type="button"
                            onClick={() => {
                              setWalletModalTab('transfer');
                              setWalletModalOpen(true);
                            }}
                            className="px-2.5 py-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/40 text-[10px] font-semibold text-amber-300"
                          >
                            Vincular para {isWheelSpin ? 'girar' : 'resgatar'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setWalletModalTab('transfer');
                              setWalletModalOpen(true);
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-lycoris-500/50 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 transition-colors"
                          >
                            <Wallet className="w-3 h-3 text-gothic-gold" />
                            Entrar para {isWheelSpin ? 'girar' : 'resgatar'}
                          </button>
                        )
                      ) : canAfford ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-[10px] font-bold text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" /> Você pode resgatar!
                        </span>
                      ) : (
                        <span className="text-[10px] text-zinc-500 font-semibold">
                          Resgate com o streamer
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {catalogTotalPages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-3">
                <button
                  type="button"
                  disabled={safeCatalogPage <= 1}
                  onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                  className="px-3 h-9 rounded-xl text-xs font-semibold border bg-zinc-950/90 border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-35 transition-colors"
                >
                  Anterior
                </button>
                {Array.from({ length: catalogTotalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCatalogPage(p)}
                    className={`min-w-[36px] h-9 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                      safeCatalogPage === p
                        ? 'bg-lycoris-600 border-lycoris-500 text-white shadow-sm'
                        : 'bg-zinc-950/90 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safeCatalogPage >= catalogTotalPages}
                  onClick={() => setCatalogPage((p) => Math.min(catalogTotalPages, p + 1))}
                  className="px-3 h-9 rounded-xl text-xs font-semibold border bg-zinc-950/90 border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-35 transition-colors"
                >
                  Próxima
                </button>
              </div>
            )}
            </>
          )}
        </section>
      </div>

      {/* Modal Minha Carteira (Login / Cadastro / Vínculo / Enviar Pontos / Resgates / Extrato) */}
      <PointsShopWalletModal
        open={walletModalOpen}
        initialTab={walletModalTab}
        onClose={() => setWalletModalOpen(false)}
        shopKey={shopKey}
        currency={currency}
        rules={{
          transfers_enabled: shop.transfers_enabled !== false,
          self_redeem_enabled: shop.self_redeem_enabled !== false,
          allow_self_create_wallet: shop.allow_self_create_wallet !== false,
          self_create_wallet_requires_approval: Boolean(shop.self_create_wallet_requires_approval),
          transfer_min_amount: Number(shop.transfer_min_amount ?? 10),
          transfer_daily_limit: Number(shop.transfer_daily_limit ?? 5000),
          transfer_fee_percent: Number(shop.transfer_fee_percent ?? 0),
        }}
        walletMe={walletMe}
        walletDirectory={data.walletDirectory || []}
        onRefreshAll={async () => {
          await Promise.all([
            fetchWalletMe(),
            fetchGrimoire(),
            fetchShop(lookupQueryRef.current || undefined),
          ]);
        }}
      />

      {/* Modal Confirmação de Auto-Resgate */}
      <RedeemConfirmModal
        item={redeemTarget}
        initialVariantId={redeemTargetVariantId}
        onClose={() => {
          setRedeemTarget(null);
          setRedeemTargetVariantId(null);
        }}
        shopKey={shopKey}
        currency={currency}
        balance={linkedWallet?.balance ?? 0}
        activeDiscountPct={activeDiscountPct}
        discountTickets={discountTickets}
        onRedeemed={async (msg, isWheelSpin) => {
          showToast('success', msg);
          await Promise.all([
            fetchWalletMe(),
            fetchGrimoire(),
            fetchShop(lookupQueryRef.current || undefined),
          ]);
          if (isWheelSpin && typeof document !== 'undefined') {
            window.setTimeout(() => {
              const target = document.getElementById('shop-wheel-showcase');
              if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }, 150);
          }
        }}
      />

      {/* Modal Tela Cheia: Todos os Feedbacks (quando houver mais de 6) */}
      {showAllFeedbacksModal &&
        (data?.feedbacks?.length ?? 0) > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Todos os feedbacks de prêmios recebidos"
            className="fixed inset-0 z-[110] bg-black/92 backdrop-blur-xl flex flex-col overscroll-none touch-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowAllFeedbacksModal(false);
            }}
          >
            {/* Header fixo */}
            <div className="shrink-0 border-b border-gothic-gold/25 bg-[#09090d]/95 px-4 sm:px-8 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-serif text-lg sm:text-2xl font-bold text-white flex items-center gap-2">
                  <MessageSquareHeart className="w-5 h-5 text-gothic-gold shrink-0" />
                  <span className="truncate">Feedbacks de Prêmios Recebidos</span>
                  <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-gothic-gold/35 text-xs font-mono text-gothic-gold shrink-0">
                    {data.feedbacks!.length}
                  </span>
                </h3>
                <p className="text-[11px] sm:text-xs text-zinc-400">
                  Toque em qualquer foto para ampliar em tela cheia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllFeedbacksModal(false)}
                aria-label="Fechar galeria de feedbacks"
                className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <X className="w-4 h-4" />
                Fechar
              </button>
            </div>

            {/* Corpo rolável interno com itens sempre centralizados */}
            <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-8 py-6">
              <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-4">
                {data.feedbacks!.map((fb) => {
                  const fbBadge =
                    fb.prize_tier === 'legendary'
                      ? {
                          label: 'Legendary',
                          cls: 'lycoris-legendary-badge border-white/60',
                          Icon: Crown,
                        }
                      : fb.prize_tier === 'diamond'
                      ? {
                          label: 'Diamond',
                          cls: 'bg-cyan-950/90 border-cyan-400/70 text-cyan-200',
                          Icon: Gem,
                        }
                      : fb.prize_tier === 'gold'
                      ? {
                          label: 'Ouro',
                          cls: 'bg-amber-950/90 border-gothic-gold/80 text-gothic-gold',
                          Icon: Trophy,
                        }
                      : fb.prize_tier === 'bronze'
                      ? {
                          label: 'Bronze',
                          cls: 'bg-orange-950/90 border-amber-600/80 text-amber-300',
                          Icon: Award,
                        }
                      : fb.prize_tier === 'shop'
                      ? {
                          label: 'Loja',
                          cls: 'bg-lycoris-950/90 border-lycoris-500/70 text-lycoris-200',
                          Icon: ShoppingBag,
                        }
                      : null;
                  const FbIcon = fbBadge?.Icon;

                  return (
                    <div
                      key={`modal-${fb.id}`}
                      className="group w-full sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.7rem)] rounded-2xl bg-zinc-900/80 border border-zinc-800/90 hover:border-gothic-gold/55 overflow-hidden flex flex-col justify-between transition-all hover:shadow-[0_0_26px_-10px_rgba(218,175,55,0.45)]"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => setLightboxFeedback(fb)}
                          className="relative w-full h-48 bg-black/75 overflow-hidden block text-left focus:outline-none"
                        >
                          <img
                            src={fb.image_url}
                            alt={`${fb.winner_nick} - ${fb.prize_name}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 opacity-80 group-hover:opacity-60 transition-opacity" />
                          {fbBadge && FbIcon && (
                            <span
                              className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold backdrop-blur-sm ${fbBadge.cls}`}
                            >
                              <FbIcon className="w-3 h-3" />
                              {fbBadge.label}
                            </span>
                          )}
                          <span className="absolute bottom-2.5 right-2.5 p-1.5 rounded-lg bg-black/70 border border-white/15 text-zinc-200 opacity-85 group-hover:opacity-100 transition-opacity">
                            <ZoomIn className="w-3.5 h-3.5" />
                          </span>
                        </button>

                        <div className="p-4 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-bold text-white">{fb.winner_nick}</span>
                            <span className="text-zinc-500">→</span>
                            <span className="font-semibold text-gothic-gold">{fb.prize_name}</span>
                          </div>
                          {fb.comment && (
                            <p className="text-xs text-zinc-300 leading-relaxed italic">
                              “{fb.comment}”
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="px-4 pb-3 pt-1 flex items-center justify-between text-[10px] text-zinc-500">
                        <span className="inline-flex items-center gap-1 text-emerald-400/90 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Prêmio entregue
                        </span>
                        <span>
                          {new Date(fb.created_at).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Lightbox para ampliar foto/print de Feedback (navegável com setas e teclado) */}
      {lightboxFeedback &&
        typeof document !== 'undefined' &&
        (() => {
          const allFb = data.feedbacks || [];
          const fbIdx = allFb.findIndex((f) => f.id === lightboxFeedback.id);
          const canNav = allFb.length > 1 && fbIdx !== -1;
          const goPrev = () => {
            if (!canNav) return;
            setLightboxFeedback(allFb[(fbIdx - 1 + allFb.length) % allFb.length]);
          };
          const goNext = () => {
            if (!canNav) return;
            setLightboxFeedback(allFb[(fbIdx + 1) % allFb.length]);
          };

          return createPortal(
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overscroll-none touch-none"
              onClick={(e) => {
                if (e.target === e.currentTarget) setLightboxFeedback(null);
              }}
            >
              <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto overscroll-contain touch-pan-y rounded-3xl bg-[#0b0b12] border border-gothic-gold/45 shadow-[0_0_55px_rgba(218,175,55,0.28)] p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm min-w-0">
                    <MessageSquareHeart className="w-4 h-4 text-gothic-gold shrink-0" />
                    <span className="font-bold text-white truncate">
                      {lightboxFeedback.winner_nick}
                    </span>
                    <span className="text-zinc-500">→</span>
                    <span className="font-semibold text-gothic-gold truncate">
                      {lightboxFeedback.prize_name}
                    </span>
                    {canNav && (
                      <span className="text-[11px] font-mono text-zinc-400 ml-1">
                        ({fbIdx + 1}/{allFb.length})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Fechar feedback"
                    onClick={() => setLightboxFeedback(null)}
                    className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="relative rounded-2xl overflow-hidden bg-black/75 border border-zinc-800 flex items-center justify-center max-h-[68vh]">
                  {canNav && (
                    <button
                      type="button"
                      aria-label="Feedback anterior"
                      onClick={goPrev}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/75 hover:bg-zinc-900 border border-white/20 text-white shadow-lg transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                  )}
                  <img
                    src={lightboxFeedback.image_url}
                    alt={`${lightboxFeedback.winner_nick} - ${lightboxFeedback.prize_name}`}
                    className="max-h-[68vh] w-auto max-w-full object-contain"
                  />
                  {canNav && (
                    <button
                      type="button"
                      aria-label="Próximo feedback"
                      onClick={goNext}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/75 hover:bg-zinc-900 border border-white/20 text-white shadow-lg transition-colors"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  )}
                </div>

                {lightboxFeedback.comment && (
                  <p className="text-sm text-zinc-200 italic text-center px-2">
                    “{lightboxFeedback.comment}”
                  </p>
                )}

                {canNav && (
                  <div className="flex items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={goPrev}
                      className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Anterior
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1"
                    >
                      Próximo
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Lightbox para ampliar foto do Prêmio em Últimos Superprêmios */}
      {superWinLightbox &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overscroll-none touch-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSuperWinLightbox(null);
            }}
          >
            <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain touch-pan-y rounded-3xl bg-[#0b0b12] border border-gothic-gold/45 shadow-[0_0_55px_rgba(218,175,55,0.28)] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {superWinLightbox.count > 1 ? `${superWinLightbox.count}× ` : ''}
                    {superWinLightbox.label}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    Ganhador: <strong className="text-gothic-gold">{superWinLightbox.donorName}</strong>
                    {superWinLightbox.wheelTitle ? ` • ${superWinLightbox.wheelTitle}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Fechar foto do prêmio"
                  onClick={() => setSuperWinLightbox(null)}
                  className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-2xl overflow-hidden bg-black/75 border border-zinc-800 flex items-center justify-center max-h-[65vh]">
                <img
                  src={superWinLightbox.imageUrl}
                  alt={superWinLightbox.label}
                  className="max-h-[65vh] w-auto max-w-full object-contain"
                />
              </div>
              {superWinLightbox.timeLabel && (
                <p className="text-[11px] font-mono text-zinc-500 text-center">
                  {superWinLightbox.timeLabel}
                </p>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Modal Fullscreen: Todos os Superprêmios */}
      {showAllSuperWinsModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[115] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md overscroll-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowAllSuperWinsModal(false);
            }}
          >
            <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl bg-[#0b0b12] border border-gothic-gold/45 shadow-[0_0_60px_rgba(218,175,55,0.22)] overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <LycorisTrophyIcon className="w-6 h-6 shrink-0" />
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-white">
                    Todos os Superprêmios ({filteredSuperWinGroups.length})
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'legendary', label: 'Legendary' },
                      { id: 'diamond', label: 'Diamond' },
                      { id: 'gold', label: 'Ouro' },
                      { id: 'bronze', label: 'Bronze' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTierFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                        tierFilter === f.id
                          ? 'bg-lycoris-600 border-lycoris-500 text-white'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Fechar todos os superprêmios"
                    onClick={() => setShowAllSuperWinsModal(false)}
                    className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white ml-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto overscroll-contain grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredSuperWinGroups.length === 0 ? (
                  <p className="col-span-full text-center text-xs text-zinc-400 py-10">
                    Nenhum superprêmio encontrado nesta raridade.
                  </p>
                ) : (
                  filteredSuperWinGroups.map((group) => {
                    const meta = tierMeta[group.highestTier] || tierMeta.gold;
                    const TierIcon = meta.Icon;
                    const timeWindow = formatSuperWinTimeWindow(group.earliestAt, group.latestAt);
                    return (
                      <div
                        key={group.id}
                        className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-3.5 space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white truncate">{group.donor_name}</span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                              group.highestTier === 'legendary'
                                ? 'lycoris-legendary-badge border-white/60 text-white'
                                : meta.cls
                            }`}
                          >
                            <TierIcon className="w-3 h-3" />
                            {meta.label}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {group.prizes.map((p) => {
                            const pMeta = tierMeta[p.tier] || tierMeta.gold;
                            const PIcon = pMeta.Icon;
                            return (
                              <div
                                key={p.key}
                                className="flex items-center gap-2 rounded-xl bg-black/50 border border-zinc-800/80 p-1.5"
                              >
                                {p.image_url ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSuperWinLightbox({
                                        label: p.label,
                                        imageUrl: p.image_url!,
                                        tier: p.tier,
                                        donorName: group.donor_name,
                                        count: p.count,
                                        wheelTitle: group.wheel_titles.join(', '),
                                        timeLabel: timeWindow,
                                      })
                                    }
                                    className="w-10 h-10 rounded-lg overflow-hidden bg-black border border-white/15 shrink-0"
                                  >
                                    <img
                                      src={p.image_url}
                                      alt={p.label}
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                ) : (
                                  <div
                                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                                      p.tier === 'legendary'
                                        ? 'lycoris-legendary-badge border-white/50 text-white'
                                        : pMeta.cls
                                    }`}
                                  >
                                    <PIcon className="w-5 h-5" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="font-bold text-white text-[11px] truncate">
                                    {p.count > 1 ? `${p.count}× ` : ''}
                                    {p.label}
                                  </p>
                                  <p className="text-[10px] text-zinc-500 truncate">
                                    {group.wheel_titles.join(', ')}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <p className="text-[10px] font-mono text-zinc-500">{timeWindow}</p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Botão flutuante no cantinho inferior direito para baixar o App da Loja (volta ao recarregar, com X para ignorar) */}
      <PwaInstallPrompt
        appKey={`shop:${shop.shop_key}`}
        appTitle={shop.shop_title}
        description={`Acesse seu saldo de ${currency.currency_name}, check-in diário, envio de prêmios e resgates direto da tela inicial!`}
        iconUrl={currency.currency_icon_url || '/icons/icon-192.png'}
        accentColor={accent}
        variant="corner-button"
        forceOpen={pwaPopupOpen}
        onForceOpenClose={() => setPwaPopupOpen(false)}
      />
      {/* Modal: Depositar Moeda via LivePix */}
      {depositModalOpen &&
        walletMe?.wallet &&
        shop.livepix_url &&
        typeof document !== 'undefined' &&
        (() => {
          const baseRate = Number(currency.points_per_brl || 0);
          const globalMult = Number(currency.bonus_multiplier || 1);
          const pixBoostActive = Boolean(
            grimoire?.state?.pix_boost_until &&
              Date.parse(grimoire.state.pix_boost_until) > Date.now()
          );
          const indivMult = pixBoostActive
            ? Number(grimoire?.state?.pix_boost_multiplier || 1)
            : 1;
          const activeMult = Math.max(globalMult, indivMult, 1);
          const effectiveRate = Math.round(baseRate * activeMult * 100) / 100;
          const activeLivepixWheels = (wheels || []).filter(
            (w) => w.livepix_enabled && Number(w.livepix_min_amount || 0) > 0
          );

          return createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Depositar ${currency.currency_name}`}
              onClick={() => setDepositModalOpen(false)}
              className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-3xl bg-[#0d0a10] border border-emerald-500/55 shadow-[0_0_60px_-15px_rgba(16,185,129,0.5)] overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-950 border border-emerald-500/50 flex items-center justify-center text-emerald-300 shrink-0">
                      <Coins className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-serif text-base font-bold text-white truncate">
                        Depositar {currency.currency_name}
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Envie via LivePix para creditar automaticamente
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDepositModalOpen(false)}
                    className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
                  {/* Cotação R$ -> Moeda */}
                  <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/40 p-3.5 space-y-1">
                    <p className="text-[10px] uppercase tracking-wider font-bold text-emerald-300">
                      Cotação Atual
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-white">
                        R$ 1,00 ={' '}
                        <span className="text-gothic-gold font-mono">
                          {effectiveRate.toLocaleString('pt-BR')} {currency.currency_name}
                        </span>
                      </span>
                      {activeMult > 1 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-950/90 border border-rose-400/60 text-rose-200 text-[10px] font-extrabold inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          {pixBoostActive && indivMult >= globalMult
                            ? `Bênção ${indivMult}x Ativa!`
                            : `Bônus ${globalMult}x Ativo!`}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Valores das Roletas Ativas */}
                  {activeLivepixWheels.length > 0 && (
                    <div className="rounded-2xl bg-zinc-900/75 border border-zinc-800 p-3.5 space-y-2">
                      <p className="text-[10px] uppercase tracking-wider font-bold text-gothic-gold flex items-center gap-1.5">
                        <Disc3 className="w-3.5 h-3.5" />
                        Valores para Girar a Roleta
                      </p>
                      <div className="space-y-1.5">
                        {activeLivepixWheels.map((w) => (
                          <div
                            key={w.id}
                            className="flex items-center justify-between gap-2 text-xs bg-black/50 rounded-xl px-3 py-2 border border-zinc-800/80"
                          >
                            <span className="font-semibold text-zinc-200 truncate">{w.title}</span>
                            <span className="font-mono font-extrabold text-emerald-300 shrink-0">
                              R$ {Number(w.livepix_min_amount).toFixed(2).replace('.', ',')} / giro
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nick exato da carteira + botão copiar */}
                  <div className="rounded-2xl bg-amber-950/35 border border-gothic-gold/45 p-3.5 space-y-2">
                    <p className="text-xs text-amber-100 leading-snug flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-gothic-gold shrink-0 mt-0.5" />
                      <span>
                        <strong>Importante:</strong> no LivePix, coloque exatamente o nick da sua
                        carteira para os {currency.currency_name} caírem na sua conta:
                      </span>
                    </p>
                    <div className="flex items-center justify-between gap-2 bg-black/70 border border-gothic-gold/40 rounded-xl px-3 py-2">
                      <span className="font-mono text-sm font-black text-gothic-gold truncate">
                        {walletMe.wallet.display_nick}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard
                              .writeText(walletMe.wallet!.display_nick)
                              .then(() => {
                                setCopiedNick(true);
                                window.setTimeout(() => setCopiedNick(false), 2200);
                              })
                              .catch(() => {});
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                        {copiedNick ? 'Copiado!' : 'Copiar Nick'}
                      </button>
                    </div>
                  </div>

                  {shop.livepix_instructions && (
                    <p className="text-xs text-zinc-300 bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 leading-relaxed">
                      {shop.livepix_instructions}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setDepositModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold"
                    >
                      Fechar
                    </button>
                    <a
                      href={shop.livepix_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-lg"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Ir para o LivePix
                    </a>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Pop-up agrupado de Bonificações, Ajustes e Presentes do Administrador */}
      <AdminBonusNotificationModal
        open={Boolean(
          walletMe?.authenticated &&
            walletMe.wallet &&
            unreadAdminNotifications.length > 0 &&
            !encounterModalOpen &&
            !jarModalOpen
        )}
        notifications={unreadAdminNotifications}
        currencyName={currency.currency_name}
        currentBalance={walletMe?.wallet ? walletMe.wallet.balance : null}
        dismissing={dismissingNotifs}
        onDismiss={handleDismissAdminNotifications}
      />

      {/* Botão flutuante discreto do Jarro de Lycoris (lado esquerdo, sem sobrepor PWA à direita) */}
      {data?.jar?.enabled && (
        <button
          type="button"
          onClick={() => {
            void requestJarMotionPermission();
            setJarBreakCelebration(null);
            setJarModalOpen(true);
            if ((data.jar?.current_points || 0) > 0) {
              setJarAnimPhase('filling');
              if (jarAnimTimerRef.current) window.clearTimeout(jarAnimTimerRef.current);
              jarAnimTimerRef.current = window.setTimeout(() => {
                setJarAnimPhase('idle');
                jarAnimTimerRef.current = null;
              }, 2200);
            }
          }}
          aria-label={`Abrir ${data.jar.jar_name}`}
          title={`${data.jar.jar_name} — ${Math.round(data.jar.fill_percent)}%`}
          className={`fixed bottom-20 sm:bottom-4 left-3 sm:left-4 z-[85] group flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-2xl border backdrop-blur-xl shadow-2xl transition-all hover:scale-105 ${
            data.jar.fill_percent >= 85
              ? 'bg-rose-950/90 border-gothic-gold/75 shadow-[0_0_24px_-4px_rgba(244,63,94,0.65)] animate-pulse'
              : 'bg-zinc-950/90 border-rose-500/45 hover:border-lycoris-400/80 shadow-[0_10px_30px_rgba(0,0,0,0.65)]'
          }`}
        >
          <LycorisJarMiniIcon fillPercent={data.jar.fill_percent} />
          <div className="text-left leading-tight">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-rose-300/90">
              Jarro
            </span>
            <span className="block text-xs font-mono font-extrabold text-gothic-gold">
              {Math.round(data.jar.fill_percent)}%
            </span>
          </div>
        </button>
      )}

      {/* Pop-up interativo do Jarro de Lycoris */}
      {data?.jar && (
        <LycorisJarModal
          open={jarModalOpen && (data.jar.enabled || Boolean(jarBreakCelebration))}
          jar={data.jar}
          currencyName={currency.currency_name}
          currencyIconUrl={currency.currency_icon_url}
          animationPhase={jarAnimPhase}
          breakCelebration={jarBreakCelebration}
          onTriggerFillPreview={() => {
            setJarAnimPhase('filling');
            if (jarAnimTimerRef.current) window.clearTimeout(jarAnimTimerRef.current);
            jarAnimTimerRef.current = window.setTimeout(() => {
              setJarAnimPhase('idle');
              jarAnimTimerRef.current = null;
            }, 2200);
          }}
          onClose={() => {
            setJarModalOpen(false);
            setJarBreakCelebration(null);
            setJarAnimPhase('idle');
          }}
        />
      )}

      {/* Pop-up flutuante global para feedbacks de ações (aparece após animações do Grimório) */}
      <ShopActionToast
        toast={actionToast}
        currencyName={currency.currency_name}
        onClose={() => setActionToast(null)}
      />

      {/* Animação contextual em tela cheia dos feitiços & relíquias do Grimório */}
      <GrimoireSpellFxOverlay fx={spellFx} onDone={handleSpellFxDone} />
    </div>
  );
}
