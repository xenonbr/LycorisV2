"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Shield,
  Eye,
  EyeOff,
  LayoutDashboard,
  Calendar,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Users,
  HeartHandshake,
  ShoppingBag,
  Clock,
  KeyRound,
  UserCheck,
  Home,
  BarChart3,
  Gift,
  Disc3,
  Zap,
  Settings,
  Layers,
  Coins,
  Terminal,
} from 'lucide-react';
import {
  VRChatEvent,
  GalleryImage,
  CommentItem,
  Supporter,
  SupporterApplication,
  EventRegistration,
  HeroStat,
  HomePageContent,
  PartnerStore,
  SawCatalogItem,
  PendingGalleryPost,
  AdminModuleKey,
  AdminAccount,
  CommentIdentityBinding,
  PixIntegrationConfig,
  PixMessageRecord,
  PointsConfig,
  PointsShopConfig,
  PointsShopFeedback,
  PointsShopItem,
  PointsShopRedemption,
  PointsTransferRecord,
  SupporterAccountAdminItem,
  SupporterPointsRecord,
} from '@/lib/types';
import {
  INITIAL_EVENTS,
  INITIAL_GALLERY,
  INITIAL_HERO_STATS,
  INITIAL_HOME_CONTENT,
  INITIAL_PARTNER_STORES,
} from '@/lib/mockData';
import {
  ACCESS_MODULE_DEFS,
  AdminTabKey,
  MASTER_TOKEN_KEY,
  TOKEN_KEY,
  api,
  isStoreEnabledInModules,
} from '@/components/admin/adminApi';
import EventsTab from '@/components/admin/EventsTab';
import RegistrationsTab from '@/components/admin/RegistrationsTab';
import GalleryTab from '@/components/admin/GalleryTab';
import SubmissionsTab from '@/components/admin/SubmissionsTab';
import ModerationTab from '@/components/admin/ModerationTab';
import SupportersTab from '@/components/admin/SupportersTab';
import HomePageTab from '@/components/admin/HomePageTab';
import HeroStatsTab from '@/components/admin/HeroStatsTab';
import PartnerStoresTab from '@/components/admin/PartnerStoresTab';
import UsersTab from '@/components/admin/UsersTab';
import AccessTab from '@/components/admin/AccessTab';
import PollsTab, { AdminPollItem } from '@/components/admin/PollsTab';
import GiveawaysTab, { AdminGiveawayItem } from '@/components/admin/GiveawaysTab';
import WheelTab, { AdminWheelItem } from '@/components/admin/WheelTab';
import PixMessagesTab from '@/components/admin/PixMessagesTab';
import PointsTab, { PointsTabInitialView } from '@/components/admin/PointsTab';
import { GrimoireAdminSubTab } from '@/components/admin/GrimoireAdminPanel';
import { PointsShopFocusSection } from '@/components/admin/PointsShopManager';
import OverlayGalleryTab from '@/components/admin/OverlayGalleryTab';
import ChatCommandsTab from '@/components/admin/ChatCommandsTab';
import SettingsTab from '@/components/admin/SettingsTab';
import DashboardTab from '@/components/admin/DashboardTab';
import AdminSidebar, { SidebarNavGroup } from '@/components/admin/AdminSidebar';
import ChangePasswordWidget from '@/components/admin/ChangePasswordWidget';

const EMPTY_MODULES: Record<AdminModuleKey, boolean> = {
  events: false,
  gallery: false,
  registrations: false,
  polls: false,
  giveaways: false,
  wheels: false,
  pix_messages: false,
  points: false,
  overlays: false,
  chat_commands: false,
  supporters: false,
  stats: false,
  homepage: false,
  sawvr: false,
  submissions: false,
  comments: false,
  users: false,
};

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isMasterUnlocked, setIsMasterUnlocked] = useState(false);
  const [currentAdmin, setCurrentAdmin] = useState<{
    id: string;
    label: string;
    isMaster: boolean;
  }>({ id: '', label: '', isMaster: false });
  const [activeTab, setActiveTab] = useState<AdminTabKey>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [needsPasswordChange, setNeedsPasswordChange] = useState(false);
  const mainContentRef = useRef<HTMLElement | null>(null);

  // Permissões de Módulos e Senhas (inicia tudo bloqueado até o servidor confirmar)
  const [level1Modules, setLevel1Modules] =
    useState<Record<AdminModuleKey, boolean>>(EMPTY_MODULES);
  const [level2PasswordEdit, setLevel2PasswordEdit] = useState('');
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);

  // Dados compartilhados entre abas e contadores da barra de navegação
  const [events, setEvents] = useState<VRChatEvent[]>([]);
  const [gallery, setGallery] = useState<GalleryImage[]>(INITIAL_GALLERY);
  const [pendingPosts, setPendingPosts] = useState<PendingGalleryPost[]>([]);
  const [allComments, setAllComments] = useState<CommentItem[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [supporters, setSupporters] = useState<Supporter[]>([]);
  const [supporterApplications, setSupporterApplications] = useState<SupporterApplication[]>([]);
  const [heroStats, setHeroStats] = useState<HeroStat[]>(INITIAL_HERO_STATS);
  const [homeContent, setHomeContent] = useState<HomePageContent>(INITIAL_HOME_CONTENT);
  const [sawCatalog, setSawCatalog] = useState<SawCatalogItem[]>([]);
  const [partnerStores, setPartnerStores] = useState<PartnerStore[]>(INITIAL_PARTNER_STORES);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('sawvr');
  const [isCreatingStore, setIsCreatingStore] = useState<boolean>(false);
  const [customBlockedWords, setCustomBlockedWords] = useState<string[]>([]);
  const [commentIdentities, setCommentIdentities] = useState<CommentIdentityBinding[]>([]);
  const [polls, setPolls] = useState<AdminPollItem[]>([]);
  const [giveaways, setGiveaways] = useState<AdminGiveawayItem[]>([]);
  const [wheels, setWheels] = useState<AdminWheelItem[]>([]);
  const [pixMessages, setPixMessages] = useState<PixMessageRecord[]>([]);
  const [pixIntegration, setPixIntegration] = useState<PixIntegrationConfig | null>(null);
  const [supporterPoints, setSupporterPoints] = useState<SupporterPointsRecord[]>([]);
  const [pointsConfig, setPointsConfig] = useState<PointsConfig | null>(null);
  const [shopConfig, setShopConfig] = useState<PointsShopConfig | null>(null);
  const [shopItems, setShopItems] = useState<PointsShopItem[]>([]);
  const [shopRedemptions, setShopRedemptions] = useState<PointsShopRedemption[]>([]);
  const [shopFeedbacks, setShopFeedbacks] = useState<PointsShopFeedback[]>([]);
  const [supporterAccounts, setSupporterAccounts] = useState<SupporterAccountAdminItem[]>([]);
  const [pointsTransfers, setPointsTransfers] = useState<PointsTransferRecord[]>([]);
  const [pointsInitialView, setPointsInitialView] = useState<PointsTabInitialView>('wallets');
  const [pointsGrimoireSubTab, setPointsGrimoireSubTab] = useState<GrimoireAdminSubTab | undefined>(
    undefined
  );
  const [pointsShopSection, setPointsShopSection] = useState<PointsShopFocusSection | null>(null);
  const [pointsJumpNonce, setPointsJumpNonce] = useState(0);
  const [wheelInitialSubTab, setWheelInitialSubTab] = useState<'wheels' | 'prizes' | 'history'>('wheels');
  const [wheelJumpNonce, setWheelJumpNonce] = useState(0);
  const [newlySeenCommentIds, setNewlySeenCommentIds] = useState<string[]>([]);
  const markingCommentsRef = useRef(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [permissionsHydrating, setPermissionsHydrating] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const canAccess = (mod: AdminModuleKey) =>
    isMasterUnlocked || Boolean(level1Modules[mod]);

  const canAccessStore = (storeId: string): boolean => {
    if (isMasterUnlocked) return true;
    return isStoreEnabledInModules(level1Modules, storeId);
  };

  useEffect(() => {
    if (sessionStorage.getItem(TOKEN_KEY)) {
      setIsAuthenticated(true);
      setPermissionsHydrating(true);
      if (sessionStorage.getItem(MASTER_TOKEN_KEY)) {
        setIsMasterUnlocked(true);
      }
      fetchDashboardData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab !== 'comments') {
      setNewlySeenCommentIds([]);
      return;
    }
    const unseenIds = allComments
      .filter((c) => !c.admin_seen_at)
      .map((c) => String(c.id))
      .filter(Boolean);
    if (unseenIds.length === 0 || markingCommentsRef.current) return;

    markingCommentsRef.current = true;
    const nowIso = new Date().toISOString();
    setNewlySeenCommentIds((prev) => Array.from(new Set([...prev, ...unseenIds])));
    setAllComments((prev) =>
      prev.map((c) => (!c.admin_seen_at ? { ...c, admin_seen_at: nowIso } : c))
    );

    api('/api/comments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_seen' }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (Array.isArray(data?.markedIds) && data.markedIds.length > 0) {
          const seenAt = String(data.seenAt || nowIso);
          const markedSet = new Set<string>(data.markedIds.map(String));
          setNewlySeenCommentIds((prev) => Array.from(new Set([...prev, ...Array.from(markedSet)])));
          setAllComments((prev) =>
            prev.map((c) => (markedSet.has(String(c.id)) ? { ...c, admin_seen_at: seenAt } : c))
          );
        }
      })
      .catch(() => {
        // próxima visita tenta marcar novamente caso tenha ocorrido erro de rede
      })
      .finally(() => {
        markingCommentsRef.current = false;
      });
  }, [activeTab, allComments]);

  // Reseta o scroll instantaneamente ao trocar de aba ou loja (ignorando scroll-smooth no <html>)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const resetScrollInstant = () => {
      const html = document.documentElement;
      const prevBehavior = html ? html.style.scrollBehavior : '';
      if (html) html.style.scrollBehavior = 'auto';
      try {
        window.scrollTo(0, 0);
      } catch {
        // ignora em WebViews restritos
      }
      if (html) html.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      if (mainContentRef.current) {
        mainContentRef.current.scrollTop = 0;
      }
      if (html) html.style.scrollBehavior = prevBehavior;
    };

    resetScrollInstant();
    const rafId = window.requestAnimationFrame(resetScrollInstant);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeTab, selectedStoreId, isCreatingStore]);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const navigatePointsSection = (
    view: PointsTabInitialView,
    section: PointsShopFocusSection | null = null,
    grimoireSubTab?: GrimoireAdminSubTab
  ) => {
    setPointsInitialView(view);
    setPointsShopSection(section);
    setPointsGrimoireSubTab(grimoireSubTab);
    setPointsJumpNonce((n) => n + 1);
    setActiveTab('points');
  };

  const navigateWheelSubTab = (subTab: 'wheels' | 'prizes' | 'history') => {
    setWheelInitialSubTab(subTab);
    setWheelJumpNonce((n) => n + 1);
    setActiveTab('wheels');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });

      if (res.ok) {
        const { token, masterToken, accountId, isMaster, label } = await res.json();
        sessionStorage.setItem(TOKEN_KEY, token);
        if (masterToken) {
          sessionStorage.setItem(MASTER_TOKEN_KEY, masterToken);
          setIsMasterUnlocked(true);
        } else {
          sessionStorage.removeItem(MASTER_TOKEN_KEY);
          setIsMasterUnlocked(false);
        }
        setLevel1Modules(EMPTY_MODULES);
        setAccounts([]);
        setLevel2PasswordEdit('');
        setSupporterApplications([]);
        setEvents([]);
        setPolls([]);
        setGiveaways([]);
        setWheels([]);
        setPixMessages([]);
        setPixIntegration(null);
        setSupporterPoints([]);
        setPointsConfig(null);
        setShopConfig(null);
        setShopItems([]);
        setShopRedemptions([]);
        setShopFeedbacks([]);
        setSupporterAccounts([]);
        setPointsTransfers([]);
        setIsCreatingStore(false);
        setShowLoginPassword(false);
        setPasswordModalOpen(false);
        setActiveTab('dashboard');
        setCurrentAdmin({
          id: accountId || (isMaster ? 'master' : ''),
          label: label || (isMaster ? 'Administrador Principal' : 'Administrador'),
          isMaster: Boolean(isMaster || masterToken),
        });
        setPermissionsHydrating(true);
        setIsAuthenticated(true);
        fetchDashboardData();
      } else {
        setAuthError('Senha incorreta.');
      }
    } catch {
      setAuthError('Erro ao comunicar com o servidor');
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(MASTER_TOKEN_KEY);
    setIsAuthenticated(false);
    setIsMasterUnlocked(false);
    setCurrentAdmin({ id: '', label: '', isMaster: false });
    setLevel1Modules(EMPTY_MODULES);
    setAccounts([]);
    setLevel2PasswordEdit('');
    setSupporterApplications([]);
    setEvents([]);
    setRegistrations([]);
    setPendingPosts([]);
    setCommentIdentities([]);
    setPolls([]);
    setGiveaways([]);
    setWheels([]);
    setPixMessages([]);
    setPixIntegration(null);
    setSupporterPoints([]);
    setPointsConfig(null);
    setShopConfig(null);
    setShopItems([]);
    setShopRedemptions([]);
    setShopFeedbacks([]);
    setSupporterAccounts([]);
    setPointsTransfers([]);
    setIsCreatingStore(false);
    setNeedsPasswordChange(false);
    setShowLoginPassword(false);
    setPermissionsHydrating(false);
    setPasswordModalOpen(false);
    setActiveTab('dashboard');
    setPasswordInput('');
  };

  const fetchDashboardData = async () => {
    const safeFetchJson = async <T,>(url: string, onData: (data: T) => void) => {
      try {
        const res = await api(url);
        if (res.ok) {
          onData(await res.json());
        }
      } catch {
        // ignora oscilação pontual sem travar o restante do painel
      }
    };

    try {
      const hasMaster = Boolean(sessionStorage.getItem(MASTER_TOKEN_KEY));

      // 1. Permissões + Lojas (prioridade máxima para validar sessão e liberar abas imediatamente)
      const accessPromise = Promise.all([
        api('/api/access'),
        api('/api/stores?includeDrafts=1'),
      ]).then(async ([resAcc, resStores]) => {
        if (resAcc.status === 401) {
          handleLogout();
          return false;
        }
        let loadedStores: PartnerStore[] = partnerStores;
        if (resStores.ok) {
          const st = await resStores.json();
          if (Array.isArray(st) && st.length > 0) {
            loadedStores = st;
            setPartnerStores(st);
            const currentActive = st.find((s: PartnerStore) => s.id === selectedStoreId) || st[0];
            setSelectedStoreId(currentActive.id);
          }
        }
        if (resAcc.ok) {
          const acc = await resAcc.json();
          setCurrentAdmin({
            id: acc.accountId || (acc.isMaster ? 'master' : ''),
            label: acc.label || (acc.isMaster ? 'Administrador Principal' : 'Administrador'),
            isMaster: Boolean(acc.isMaster),
          });
          setNeedsPasswordChange(!acc.isMaster && Boolean(acc.needsPasswordChange));
          if (acc.myModules) {
            const nextMods: Record<AdminModuleKey, boolean> = {
              ...EMPTY_MODULES,
              ...acc.myModules,
            };
            setLevel1Modules(nextMods);
            if (!sessionStorage.getItem(MASTER_TOKEN_KEY)) {
              const firstAllowedStore = loadedStores.find((st) =>
                isStoreEnabledInModules(nextMods, st.id)
              );
              const currentTabAllowed =
                activeTab === 'dashboard' || activeTab === 'settings'
                  ? true
                  : activeTab === 'sawvr'
                  ? Boolean(firstAllowedStore)
                  : Boolean(nextMods[activeTab as AdminModuleKey]);

              if (!currentTabAllowed) {
                const firstFixed = ACCESS_MODULE_DEFS.map((d) => d.key).find((k) =>
                  Boolean(nextMods[k])
                );
                if (firstFixed) {
                  setActiveTab(firstFixed as AdminTabKey);
                } else if (firstAllowedStore) {
                  setActiveTab('sawvr');
                  setSelectedStoreId(firstAllowedStore.id);
                  setIsCreatingStore(false);
                }
              } else if (
                activeTab === 'sawvr' &&
                firstAllowedStore &&
                !isStoreEnabledInModules(nextMods, selectedStoreId)
              ) {
                setSelectedStoreId(firstAllowedStore.id);
                setIsCreatingStore(false);
              }
            }
          }
          if (typeof acc.level2Password === 'string') setLevel2PasswordEdit(acc.level2Password);
          if (Array.isArray(acc.accounts)) setAccounts(acc.accounts);
        }
        return true;
      }).finally(() => {
        setPermissionsHydrating(false);
      });

      // 2. Carregamento progressivo em paralelo: cada card atualiza assim que sua própria API responde
      // (PIX e Pontos usam ?nosync=1 primeiro para ler direto do Supabase em ~150ms sem esperar LivePix externa)
      const progressiveTasks: Promise<unknown>[] = [
        accessPromise,
        safeFetchJson<VRChatEvent[]>('/api/events?includeDrafts=1', (d) => setEvents(d)),
        safeFetchJson<GalleryImage[]>('/api/gallery?includeHidden=true', (d) => setGallery(d)),
        safeFetchJson<CommentItem[]>('/api/comments', (d) => setAllComments(d)),
        safeFetchJson<EventRegistration[]>('/api/registrations', (d) => setRegistrations(d)),
        safeFetchJson<Supporter[]>('/api/supporters', (d) => setSupporters(d)),
        safeFetchJson<HeroStat[]>('/api/stats', (s) => {
          if (Array.isArray(s) && s.length > 0) setHeroStats(s);
        }),
        safeFetchJson<HomePageContent>('/api/homepage', (h) => {
          if (h && typeof h === 'object' && h.aboutBadge) {
            setHomeContent((prev) => ({ ...prev, ...h }));
          }
        }),
        safeFetchJson<{ words?: string[]; identities?: CommentIdentityBinding[] }>(
          '/api/moderation',
          (m) => {
            if (Array.isArray(m.words)) setCustomBlockedWords(m.words);
            if (Array.isArray(m.identities)) setCommentIdentities(m.identities);
          }
        ),
        safeFetchJson<SawCatalogItem[]>('/api/sawvr', (saw) => {
          if (Array.isArray(saw)) setSawCatalog(saw);
        }),
        safeFetchJson<PendingGalleryPost[]>('/api/gallery/submissions', (sub) => {
          if (Array.isArray(sub)) setPendingPosts(sub);
        }),
        safeFetchJson<{ polls?: AdminPollItem[] }>('/api/polls?admin=1', (pData) => {
          if (Array.isArray(pData?.polls)) setPolls(pData.polls);
        }),
        safeFetchJson<{ giveaways?: AdminGiveawayItem[] }>('/api/giveaways?admin=1', (gData) => {
          if (Array.isArray(gData?.giveaways)) setGiveaways(gData.giveaways);
        }),
        safeFetchJson<{ wheels?: AdminWheelItem[] }>('/api/wheels?admin=1', (wData) => {
          if (Array.isArray(wData?.wheels)) setWheels(wData.wheels);
        }),
        safeFetchJson<{ messages?: PixMessageRecord[]; integration?: PixIntegrationConfig }>(
          '/api/pix-messages?nosync=1',
          (pxData) => {
            if (Array.isArray(pxData?.messages)) setPixMessages(pxData.messages);
            if (pxData?.integration) setPixIntegration(pxData.integration);
          }
        ),
        safeFetchJson<{ supporters?: SupporterPointsRecord[]; config?: PointsConfig }>(
          '/api/points?nosync=1',
          (ptData) => {
            if (Array.isArray(ptData?.supporters)) setSupporterPoints(ptData.supporters);
            if (ptData?.config) setPointsConfig(ptData.config);
          }
        ),
        safeFetchJson<{
          shopConfig?: PointsShopConfig;
          items?: PointsShopItem[];
          redemptions?: PointsShopRedemption[];
          feedbacks?: PointsShopFeedback[];
        }>('/api/points/shop', (shData) => {
          if (shData?.shopConfig) setShopConfig(shData.shopConfig);
          if (Array.isArray(shData?.items)) setShopItems(shData.items);
          if (Array.isArray(shData?.redemptions)) setShopRedemptions(shData.redemptions);
          if (Array.isArray(shData?.feedbacks)) setShopFeedbacks(shData.feedbacks);
        }),
        safeFetchJson<{
          accounts?: SupporterAccountAdminItem[];
          transfers?: PointsTransferRecord[];
        }>('/api/points/accounts', (acData) => {
          if (Array.isArray(acData?.accounts)) setSupporterAccounts(acData.accounts);
          if (Array.isArray(acData?.transfers)) setPointsTransfers(acData.transfers);
        }),
      ];

      if (hasMaster) {
        progressiveTasks.push(
          safeFetchJson<SupporterApplication[]>('/api/supporters/applications', (apps) => {
            if (Array.isArray(apps)) setSupporterApplications(apps);
          })
        );
      }

      await Promise.allSettled(progressiveTasks);

      // 3. Sincronização LivePix em segundo plano (não bloqueia a pintura inicial da tela)
      const authed = await accessPromise;
      if (authed) {
        safeFetchJson<{ messages?: PixMessageRecord[]; integration?: PixIntegrationConfig }>(
          '/api/pix-messages',
          (pxData) => {
            if (Array.isArray(pxData?.messages)) setPixMessages(pxData.messages);
            if (pxData?.integration) setPixIntegration(pxData.integration);
            // Atualiza também saldos de pontos caso algum PIX novo tenha chegado no sync
            safeFetchJson<{ supporters?: SupporterPointsRecord[]; config?: PointsConfig }>(
              '/api/points?nosync=1',
              (ptData) => {
                if (Array.isArray(ptData?.supporters)) setSupporterPoints(ptData.supporters);
                if (ptData?.config) setPointsConfig(ptData.config);
              }
            );
          }
        );
      }
    } catch (err) {
      console.warn('Erro ao atualizar dados do painel:', err);
    }
  };

  // Tela de Login com flores de Lycoris ao fundo
  if (!isAuthenticated) {
    return (
      <main className="relative min-h-screen bg-transparent flex items-center justify-center p-4 overflow-hidden">
        <div className="relative z-10 max-w-md w-full rounded-2xl bg-zinc-950/90 border border-lycoris-900/60 p-8 shadow-lycoris-glow backdrop-blur-md space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-lycoris-950 border border-lycoris-700 mx-auto flex items-center justify-center text-lycoris-400">
              <Shield className="w-6 h-6" />
            </div>
            <h1 className="font-serif text-2xl font-bold text-white tracking-wide">
              Acesso <span className="text-lycoris-500">Administrativo</span>
            </h1>
            <p className="text-xs text-zinc-400">
              Painel de moderação e gerenciamento da comunidade Lycoris Garden
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-2">
                Senha Mestra
              </label>
              <div className="relative">
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  placeholder="Digite sua senha de administrador..."
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-4 pr-11 py-3 text-sm rounded-xl bg-zinc-900/90 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  aria-label={showLoginPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  title={showLoginPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-colors"
                >
                  {showLoginPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white font-semibold text-sm shadow-lycoris-glow transition-all"
            >
              Entrar no Painel
            </button>
          </form>

          <div className="text-center">
            <Link href="/" className="text-xs text-zinc-500 hover:text-lycoris-400 transition-colors">
              &larr; Voltar para a página pública
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // Monta as seções da sidebar lateral (apenas com itens permitidos à conta logada)
  const sidebarGroups: SidebarNavGroup[] = [
    {
      category: 'Funcionalidades',
      accentClass: 'text-lycoris-400',
      dotClass: 'bg-lycoris-500',
      items: [
        ...(canAccess('events')
          ? [
              {
                id: 'events',
                label: 'Eventos',
                count: events.length,
                icon: Calendar,
                isActive: activeTab === 'events',
                onSelect: () => setActiveTab('events'),
              },
            ]
          : []),
        ...(canAccess('registrations') || canAccess('events')
          ? [
              {
                id: 'registrations',
                label: 'Inscrições',
                count: registrations.length,
                icon: Users,
                isActive: activeTab === 'registrations',
                onSelect: () => setActiveTab('registrations'),
              },
            ]
          : []),
        ...(canAccess('polls')
          ? [
              {
                id: 'polls',
                label: 'Enquete / Votação',
                count: polls.filter((p) => p.effectivelyActive ?? p.active).length,
                icon: BarChart3,
                isActive: activeTab === 'polls',
                onSelect: () => setActiveTab('polls'),
              },
            ]
          : []),
        ...(canAccess('giveaways')
          ? [
              {
                id: 'giveaways',
                label: 'Sorteios',
                count: giveaways.filter((g) => g.status === 'open').length,
                icon: Gift,
                goldIcon: true,
                isActive: activeTab === 'giveaways',
                onSelect: () => setActiveTab('giveaways'),
              },
            ]
          : []),
        ...(canAccess('wheels')
          ? [
              {
                id: 'wheels',
                label: 'Wheel of Fortune',
                count: wheels.length,
                icon: Disc3,
                goldIcon: true,
                isActive: activeTab === 'wheels',
                onSelect: () => setActiveTab('wheels'),
              },
            ]
          : []),
        ...(canAccess('pix_messages')
          ? [
              {
                id: 'pix_messages',
                label: 'Mensagens PIX',
                count: pixMessages.length,
                icon: Zap,
                goldIcon: true,
                isActive: activeTab === 'pix_messages',
                onSelect: () => setActiveTab('pix_messages'),
              },
            ]
          : []),
        ...(canAccess('points')
          ? (() => {
              const pendingPointsAlerts =
                shopRedemptions.filter((r) => r.status === 'pending').length +
                supporterAccounts.filter((a) => a.link_status === 'pending').length;
              return [
                {
                  id: 'points',
                  label: 'Sistema de Pontos',
                  count:
                    pendingPointsAlerts > 0
                      ? `${supporterPoints.length} (+${pendingPointsAlerts})`
                      : supporterPoints.length,
                  icon: Coins,
                  goldIcon: true,
                  alertBadge: pendingPointsAlerts > 0,
                  isActive: activeTab === 'points',
                  onSelect: () => {
                    setPointsShopSection(null);
                    setActiveTab('points');
                  },
                },
              ];
            })()
          : []),
        ...(canAccess('overlays')
          ? [
              {
                id: 'overlays',
                label: 'Galeria de Overlays',
                count: null,
                icon: Layers,
                goldIcon: true,
                isActive: activeTab === 'overlays',
                onSelect: () => setActiveTab('overlays'),
              },
            ]
          : []),
        ...(canAccess('chat_commands')
          ? [
              {
                id: 'chat_commands',
                label: 'Comandos de Chat',
                count: null,
                icon: Terminal,
                goldIcon: true,
                isActive: activeTab === 'chat_commands',
                onSelect: () => setActiveTab('chat_commands'),
              },
            ]
          : []),
      ],
    },
    {
      category: 'Galeria',
      accentClass: 'text-rose-300',
      dotClass: 'bg-rose-400',
      items: [
        ...(canAccess('gallery')
          ? [
              {
                id: 'gallery',
                label: 'Galeria',
                count: gallery.length,
                icon: ImageIcon,
                isActive: activeTab === 'gallery',
                onSelect: () => setActiveTab('gallery'),
              },
            ]
          : []),
        ...(canAccess('submissions')
          ? [
              {
                id: 'submissions',
                label: 'Aprovar Fotos',
                count: pendingPosts.length,
                icon: Clock,
                alertBadge: pendingPosts.length > 0,
                isActive: activeTab === 'submissions',
                onSelect: () => setActiveTab('submissions'),
              },
            ]
          : []),
        ...(canAccess('comments')
          ? [
              {
                id: 'comments',
                label: 'Moderação',
                count: allComments.length,
                icon: MessageSquare,
                isActive: activeTab === 'comments',
                onSelect: () => setActiveTab('comments'),
              },
            ]
          : []),
      ],
    },
    {
      category: 'Lojas',
      accentClass: 'text-gothic-gold',
      dotClass: 'bg-gothic-gold',
      items: [
        ...partnerStores
          .filter((st) => canAccessStore(st.id))
          .map((st) => ({
            id: `store-tab:${st.id}`,
            label: st.name,
            count: sawCatalog.filter((i) => (i.store_id || 'sawvr') === st.id).length,
            icon: ShoppingBag,
            goldIcon: true,
            isActive: activeTab === 'sawvr' && !isCreatingStore && selectedStoreId === st.id,
            onSelect: () => {
              setActiveTab('sawvr');
              setSelectedStoreId(st.id);
              setIsCreatingStore(false);
            },
          })),
        ...(isMasterUnlocked
          ? [
              {
                id: 'store-tab:new',
                label: 'Nova Loja',
                count: null,
                icon: Plus,
                goldIcon: true,
                isActive: activeTab === 'sawvr' && isCreatingStore,
                onSelect: () => {
                  setActiveTab('sawvr');
                  setIsCreatingStore(true);
                },
              },
            ]
          : []),
      ],
    },
    {
      category: 'ADM',
      accentClass: 'text-zinc-300',
      dotClass: 'bg-zinc-400',
      items: [
        ...(canAccess('homepage')
          ? [
              {
                id: 'homepage',
                label: 'Página Inicial',
                count: 3,
                icon: Home,
                isActive: activeTab === 'homepage',
                onSelect: () => setActiveTab('homepage'),
              },
            ]
          : []),
        ...(canAccess('stats')
          ? [
              {
                id: 'stats',
                label: 'Destaques',
                count: heroStats.length,
                icon: Sparkles,
                isActive: activeTab === 'stats',
                onSelect: () => setActiveTab('stats'),
              },
            ]
          : []),
        ...(canAccess('supporters')
          ? [
              {
                id: 'supporters',
                label: 'Apoiadores',
                count:
                  isMasterUnlocked && supporterApplications.length > 0
                    ? `${supporters.length} (+${supporterApplications.length})`
                    : supporters.length,
                icon: HeartHandshake,
                alertBadge: isMasterUnlocked && supporterApplications.length > 0,
                isActive: activeTab === 'supporters',
                onSelect: () => setActiveTab('supporters'),
              },
            ]
          : []),
        ...(canAccess('users')
          ? [
              {
                id: 'users',
                label: 'Usuários & IPs',
                count: commentIdentities.length,
                icon: UserCheck,
                isActive: activeTab === 'users',
                onSelect: () => setActiveTab('users'),
              },
            ]
          : []),
        ...(isMasterUnlocked
          ? [
              {
                id: 'access',
                label: 'Acessos & Senhas',
                count: 1 + accounts.length,
                icon: KeyRound,
                goldIcon: true,
                isActive: activeTab === 'access',
                onSelect: () => setActiveTab('access'),
              },
            ]
          : []),
      ],
    },
    {
      category: 'Configurações',
      accentClass: 'text-emerald-400',
      dotClass: 'bg-emerald-400',
      items: [
        ...(isMasterUnlocked ||
        canAccess('wheels') ||
        canAccess('pix_messages') ||
        canAccess('points') ||
        canAccess('overlays') ||
        canAccess('chat_commands')
          ? [
              {
                id: 'settings',
                label: 'Conexões Externas',
                count:
                  pixIntegration?.livepix_client_id && pixIntegration?.livepix_has_secret
                    ? 'ON'
                    : null,
                icon: Settings,
                goldIcon: true,
                isActive: activeTab === 'settings',
                onSelect: () => setActiveTab('settings'),
              },
            ]
          : []),
      ],
    },
  ].filter((group) => group.items.length > 0);

  const activeNavItem = sidebarGroups
    .flatMap((g) => g.items.map((item) => ({ ...item, category: g.category })))
    .find((item) => item.isActive);

  // Painel Administrativo com Sidebar Lateral Colapsável e flores de Lycoris ao fundo
  return (
    <div className="relative min-h-screen bg-transparent text-zinc-100">
      {/* Toast de Notificação */}
      {notification && (
        <div className="fixed bottom-16 right-4 sm:bottom-6 sm:right-16 z-50 px-4 py-3 rounded-xl bg-lycoris-900 border border-lycoris-600 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      {/* Cadeadinho discreto no canto (Desktop) + modal controlado (Desktop e Mobile Topbar) */}
      {!isMasterUnlocked && currentAdmin.id && (
        <ChangePasswordWidget
          userLabel={currentAdmin.label}
          needsPasswordChange={needsPasswordChange}
          onPasswordChanged={() => setNeedsPasswordChange(false)}
          showToast={showToast}
          open={passwordModalOpen}
          onOpenChange={setPasswordModalOpen}
        />
      )}

      {/* Sidebar Lateral Fixa (Desktop) + Drawer (Mobile) */}
      <AdminSidebar
        topItem={{
          id: 'dashboard',
          label: 'Visão Geral',
          icon: LayoutDashboard,
          isActive: activeTab === 'dashboard',
          onSelect: () => setActiveTab('dashboard'),
        }}
        groups={sidebarGroups}
        loading={permissionsHydrating}
        passwordAction={
          !isMasterUnlocked && currentAdmin.id
            ? {
                needsPasswordChange,
                onClick: () => setPasswordModalOpen(true),
              }
            : null
        }
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeLabel={activeTab === 'dashboard' ? 'Visão Geral' : activeNavItem?.label || 'Painel'}
        onRefresh={fetchDashboardData}
        onLogout={handleLogout}
      />

      {/* Área Principal de Conteúdo à Direita */}
      <main
        ref={mainContentRef}
        className={`relative z-10 min-h-screen transition-[padding] duration-300 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[260px]'
        }`}
      >
        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Cabeçalho da Página (Boas-vindas + Seção Atual + Descrição) */}
          <div className="pb-5 border-b border-zinc-800/80 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              {activeNavItem && (
                <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-lycoris-400">
                  <span>{activeNavItem.category}</span>
                  <span className="text-zinc-600">/</span>
                  <span className="text-zinc-300">{activeNavItem.label}</span>
                </div>
              )}
              {currentAdmin.label ? (
                <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  Bem-vindo(a),{' '}
                  <span className="text-gothic-gold">{currentAdmin.label}</span>
                </h1>
              ) : (
                <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  Painel Administrativo
                </h1>
              )}
              <p className="text-xs text-zinc-400">
                Controle de eventos, fotos da galeria, lojas parceiras e moderação da comunidade Lycoris Garden.
              </p>
            </div>
          </div>

          <div
            key={`${activeTab}-${selectedStoreId}-${isCreatingStore ? 'new' : 'view'}`}
            className="lycoris-tab-panel"
          >
          {activeTab === 'dashboard' &&
            (permissionsHydrating && sidebarGroups.length === 0 ? (
              <div className="space-y-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-28 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 animate-pulse"
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="h-44 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 animate-pulse" />
                  <div className="h-44 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 animate-pulse" />
                </div>
              </div>
            ) : (
              <DashboardTab
                events={events}
                pendingPosts={pendingPosts}
                allComments={allComments}
                polls={polls}
                giveaways={giveaways}
                wheels={wheels}
                pixMessages={pixMessages}
                supporterPoints={supporterPoints}
                pointsConfig={pointsConfig}
                shopConfig={shopConfig}
                shopItems={shopItems}
                shopRedemptions={shopRedemptions}
                shopFeedbacks={shopFeedbacks}
                supporterAccounts={supporterAccounts}
                pointsTransfers={pointsTransfers}
                canAccess={canAccess}
                onNavigateTab={(tab) => setActiveTab(tab)}
                onNavigatePointsSection={navigatePointsSection}
                onNavigateWheelSubTab={navigateWheelSubTab}
                onReloadDashboard={fetchDashboardData}
                showToast={showToast}
              />
            ))}

          {activeTab === 'events' && canAccess('events') && (
            <EventsTab
              events={events}
              setEvents={setEvents}
              currentAdmin={currentAdmin}
              showToast={showToast}
            />
          )}

          {activeTab === 'gallery' && canAccess('gallery') && (
            <GalleryTab gallery={gallery} setGallery={setGallery} showToast={showToast} />
          )}

          {activeTab === 'registrations' &&
            (canAccess('registrations') || canAccess('events')) && (
              <RegistrationsTab
                registrations={registrations}
                setRegistrations={setRegistrations}
                events={events}
                currentAdmin={currentAdmin}
                showToast={showToast}
              />
            )}

          {activeTab === 'polls' && canAccess('polls') && (
            <PollsTab
              polls={polls}
              setPolls={setPolls}
              currentAdmin={currentAdmin}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'giveaways' && canAccess('giveaways') && (
            <GiveawaysTab
              giveaways={giveaways}
              setGiveaways={setGiveaways}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'wheels' && canAccess('wheels') && (
            <WheelTab
              wheels={wheels}
              setWheels={setWheels}
              pixIntegration={pixIntegration}
              initialSubTab={wheelInitialSubTab}
              focusNonce={wheelJumpNonce}
              onOpenSettings={() => setActiveTab('settings')}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'pix_messages' && canAccess('pix_messages') && (
            <PixMessagesTab
              messages={pixMessages}
              setMessages={setPixMessages}
              integration={pixIntegration}
              setIntegration={setPixIntegration}
              onOpenSettings={() => setActiveTab('settings')}
              showToast={showToast}
            />
          )}

          {activeTab === 'points' && canAccess('points') && (
            <PointsTab
              initialSupporters={supporterPoints}
              initialConfig={pointsConfig}
              initialView={pointsInitialView}
              initialGrimoireSubTab={pointsGrimoireSubTab}
              focusShopSection={pointsShopSection}
              focusNonce={pointsJumpNonce}
              onStatus={(_type, text) => showToast(text)}
              onDataChange={({ supporters: sup, config: cfg }) => {
                setSupporterPoints(sup);
                if (cfg) setPointsConfig(cfg);
              }}
            />
          )}

          {activeTab === 'overlays' && canAccess('overlays') && (
            <OverlayGalleryTab
              ownerId={currentAdmin.id || 'master'}
              polls={polls}
              giveaways={giveaways}
              wheels={wheels}
              onNavigateTab={(tab) => setActiveTab(tab)}
              showToast={showToast}
            />
          )}

          {activeTab === 'chat_commands' && canAccess('chat_commands') && (
            <ChatCommandsTab
              onOpenSettings={() => setActiveTab('settings')}
              showToast={showToast}
            />
          )}

          {activeTab === 'settings' &&
            (isMasterUnlocked ||
              canAccess('wheels') ||
              canAccess('pix_messages') ||
              canAccess('points') ||
              canAccess('overlays') ||
              canAccess('chat_commands')) && (
              <SettingsTab
                pixIntegration={pixIntegration}
                setPixIntegration={setPixIntegration}
                onReload={fetchDashboardData}
                onOpenChatCommands={
                  canAccess('chat_commands') ? () => setActiveTab('chat_commands') : undefined
                }
                showToast={showToast}
              />
            )}

          {activeTab === 'supporters' && canAccess('supporters') && (
            <SupportersTab
              supporters={supporters}
              setSupporters={setSupporters}
              isMasterUnlocked={isMasterUnlocked}
              applications={supporterApplications}
              setApplications={setSupporterApplications}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'homepage' && canAccess('homepage') && (
            <HomePageTab
              homeContent={homeContent}
              setHomeContent={setHomeContent}
              showToast={showToast}
            />
          )}

          {activeTab === 'stats' && canAccess('stats') && (
            <HeroStatsTab
              heroStats={heroStats}
              setHeroStats={setHeroStats}
              showToast={showToast}
            />
          )}

          {activeTab === 'sawvr' &&
            (isMasterUnlocked || partnerStores.some((st) => canAccessStore(st.id))) && (
              <PartnerStoresTab
                partnerStores={partnerStores}
                setPartnerStores={setPartnerStores}
                sawCatalog={sawCatalog}
                setSawCatalog={setSawCatalog}
                selectedStoreId={selectedStoreId}
                setSelectedStoreId={setSelectedStoreId}
                isCreatingStore={isCreatingStore}
                setIsCreatingStore={setIsCreatingStore}
                isMasterUnlocked={isMasterUnlocked}
                canAccessStore={canAccessStore}
                onReload={fetchDashboardData}
                showToast={showToast}
              />
            )}

          {activeTab === 'comments' && canAccess('comments') && (
            <ModerationTab
              allComments={allComments}
              setAllComments={setAllComments}
              gallery={gallery}
              customBlockedWords={customBlockedWords}
              setCustomBlockedWords={setCustomBlockedWords}
              commentIdentities={commentIdentities}
              setCommentIdentities={setCommentIdentities}
              newlySeenCommentIds={newlySeenCommentIds}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'submissions' && canAccess('submissions') && (
            <SubmissionsTab
              pendingPosts={pendingPosts}
              setPendingPosts={setPendingPosts}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'users' && canAccess('users') && (
            <UsersTab
              commentIdentities={commentIdentities}
              setCommentIdentities={setCommentIdentities}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}

          {activeTab === 'access' && isMasterUnlocked && (
            <AccessTab
              accounts={accounts}
              setAccounts={setAccounts}
              level2PasswordEdit={level2PasswordEdit}
              setLevel2PasswordEdit={setLevel2PasswordEdit}
              partnerStores={partnerStores}
              onReload={fetchDashboardData}
              showToast={showToast}
            />
          )}
          </div>
        </div>
      </main>
    </div>
  );
}
