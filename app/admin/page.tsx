"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Shield,
  Lock,
  Calendar,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  LogOut,
  RefreshCw,
  Sparkles,
  Users,
  HeartHandshake,
  ShoppingBag,
  Clock,
  KeyRound,
  UserCheck,
  Home,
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

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isMasterUnlocked, setIsMasterUnlocked] = useState(false);
  const [currentAdmin, setCurrentAdmin] = useState<{
    id: string;
    label: string;
    isMaster: boolean;
  }>({ id: '', label: '', isMaster: false });
  const [activeTab, setActiveTab] = useState<AdminTabKey>('events');

  // Permissões de Módulos e Senhas
  const [level1Modules, setLevel1Modules] = useState<Record<AdminModuleKey, boolean>>({
    events: true,
    gallery: true,
    registrations: true,
    supporters: false,
    stats: false,
    homepage: false,
    sawvr: false,
    submissions: false,
    comments: false,
    users: false,
  });
  const [level2PasswordEdit, setLevel2PasswordEdit] = useState('');
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);

  // Dados compartilhados entre abas e contadores da barra de navegação
  const [events, setEvents] = useState<VRChatEvent[]>(INITIAL_EVENTS);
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
  const [notification, setNotification] = useState<string | null>(null);

  const canAccess = (mod: AdminModuleKey) =>
    isMasterUnlocked || Boolean(level1Modules[mod]);

  const canAccessStore = (storeId: string): boolean => {
    if (isMasterUnlocked) return true;
    return isStoreEnabledInModules(level1Modules, storeId);
  };

  useEffect(() => {
    if (sessionStorage.getItem(TOKEN_KEY)) {
      setIsAuthenticated(true);
      if (sessionStorage.getItem(MASTER_TOKEN_KEY)) {
        setIsMasterUnlocked(true);
      }
      fetchDashboardData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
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
        }
        setCurrentAdmin({
          id: accountId || (isMaster ? 'master' : ''),
          label: label || (isMaster ? 'Administrador Principal' : 'Administrador'),
          isMaster: Boolean(isMaster || masterToken),
        });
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
    setSupporterApplications([]);
    setPasswordInput('');
  };

  const fetchDashboardData = async () => {
    try {
      const hasMaster = Boolean(sessionStorage.getItem(MASTER_TOKEN_KEY));
      const [
        resEv,
        resGal,
        resComm,
        resReg,
        resSup,
        resStats,
        resHome,
        resMod,
        resSaw,
        resStores,
        resSub,
        resAcc,
        resApps,
      ] = await Promise.all([
        api('/api/events'),
        api('/api/gallery?includeHidden=true'),
        api('/api/comments'),
        api('/api/registrations'),
        api('/api/supporters'),
        api('/api/stats'),
        api('/api/homepage'),
        api('/api/moderation'),
        api('/api/sawvr'),
        api('/api/stores'),
        api('/api/gallery/submissions'),
        api('/api/access'),
        hasMaster ? api('/api/supporters/applications') : Promise.resolve(null),
      ]);

      if (resAcc.status === 401) {
        handleLogout();
        return;
      }
      if (resReg.ok) setRegistrations(await resReg.json());
      if (resSup.ok) setSupporters(await resSup.json());
      if (resApps && resApps.ok) {
        const apps = await resApps.json();
        if (Array.isArray(apps)) setSupporterApplications(apps);
      }
      if (resStats.ok) {
        const s = await resStats.json();
        if (Array.isArray(s) && s.length > 0) setHeroStats(s);
      }
      if (resHome.ok) {
        const h = await resHome.json();
        if (h && typeof h === 'object' && h.aboutBadge) {
          setHomeContent((prev) => ({ ...prev, ...h }));
        }
      }
      if (resMod.ok) {
        const m = await resMod.json();
        if (Array.isArray(m.words)) setCustomBlockedWords(m.words);
        if (Array.isArray(m.identities)) setCommentIdentities(m.identities);
      }
      if (resSaw.ok) {
        const saw = await resSaw.json();
        if (Array.isArray(saw)) setSawCatalog(saw);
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
      if (resSub.ok) {
        const sub = await resSub.json();
        if (Array.isArray(sub)) setPendingPosts(sub);
      }
      if (resAcc.ok) {
        const acc = await resAcc.json();
        setCurrentAdmin({
          id: acc.accountId || (acc.isMaster ? 'master' : ''),
          label: acc.label || (acc.isMaster ? 'Administrador Principal' : 'Administrador'),
          isMaster: Boolean(acc.isMaster),
        });
        if (acc.myModules) {
          const nextMods = { ...level1Modules, ...acc.myModules };
          setLevel1Modules(nextMods);
          if (!sessionStorage.getItem(MASTER_TOKEN_KEY)) {
            const firstAllowedStore = loadedStores.find((st) =>
              isStoreEnabledInModules(nextMods, st.id)
            );
            const currentTabAllowed =
              activeTab === 'sawvr'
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
      if (resEv.ok) setEvents(await resEv.json());
      if (resGal.ok) setGallery(await resGal.json());
      if (resComm.ok) setAllComments(await resComm.json());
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
                  type="password"
                  required
                  placeholder="Digite sua senha de administrador..."
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-4 py-3 text-sm rounded-xl bg-zinc-900/90 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
                <Lock className="w-4 h-4 text-zinc-500 absolute right-3.5 top-3.5" />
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

  // Painel Administrativo com flores de Lycoris ao fundo
  return (
    <main className="relative min-h-screen bg-transparent text-zinc-100 p-4 sm:p-8 overflow-hidden">
      <div className="relative z-10 max-w-7xl mx-auto space-y-8">
        {/* Toast de Notificação */}
        {notification && (
          <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-lycoris-900 border border-lycoris-600 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 animate-bounce">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{notification}</span>
          </div>
        )}

        {/* Topo do Painel */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-serif text-2xl font-bold text-white">
                LYCORIS <span className="text-lycoris-500">ADMIN</span>
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-lycoris-950 border border-lycoris-800 text-lycoris-300 uppercase">
                Gerenciamento Ativo
              </span>
            </div>
            {currentAdmin.label && (
              <p className="text-sm font-medium text-zinc-200 mt-1">
                Bem-vindo,{' '}
                <span className="text-gothic-gold font-semibold">{currentAdmin.label}</span>
              </p>
            )}
            <p className="text-xs text-zinc-400 mt-0.5">
              Controle de eventos, fotos da galeria e moderação de comentários da comunidade.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs text-zinc-300 hover:text-white px-3 py-2 rounded-lg bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 flex items-center gap-1.5 transition-colors backdrop-blur-sm"
            >
              <span>Ver Site Público</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>

            <button
              onClick={fetchDashboardData}
              title="Atualizar dados"
              className="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white transition-colors backdrop-blur-sm"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              onClick={handleLogout}
              className="text-xs text-red-400 hover:text-red-300 px-3 py-2 rounded-lg bg-red-950/40 border border-red-900/60 flex items-center gap-1.5 transition-colors backdrop-blur-sm"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>

        {/* Abas de Navegação Divididas por Categorias (Eventos, Galeria, Lojas, ADM) */}
        <div className="p-3 rounded-2xl bg-zinc-950/90 border border-zinc-800/90 backdrop-blur-md flex flex-wrap items-stretch gap-3">
          {[
            {
              category: 'Eventos',
              badgeColor: 'text-lycoris-400 border-lycoris-800/70 bg-lycoris-950/70',
              tabs: [
                {
                  id: 'events' as const,
                  label: 'Eventos',
                  count: events.length,
                  icon: Calendar,
                  visible: canAccess('events'),
                },
                {
                  id: 'registrations' as const,
                  label: 'Inscrições',
                  count: registrations.length,
                  icon: Users,
                  visible: canAccess('registrations') || canAccess('events'),
                },
              ],
            },
            {
              category: 'Galeria',
              badgeColor: 'text-rose-300 border-rose-800/60 bg-rose-950/50',
              tabs: [
                {
                  id: 'gallery' as const,
                  label: 'Galeria',
                  count: gallery.length,
                  icon: ImageIcon,
                  visible: canAccess('gallery'),
                },
                {
                  id: 'submissions' as const,
                  label: 'Aprovar Fotos',
                  count: pendingPosts.length,
                  icon: Clock,
                  alertBadge: pendingPosts.length > 0,
                  visible: canAccess('submissions'),
                },
                {
                  id: 'comments' as const,
                  label: 'Moderação',
                  count: allComments.length,
                  icon: MessageSquare,
                  visible: canAccess('comments'),
                },
              ],
            },
            {
              category: 'Lojas',
              badgeColor: 'text-gothic-gold border-gothic-gold/40 bg-amber-950/40',
              tabs: [
                ...partnerStores.map((st) => ({
                  id: `store-tab:${st.id}` as const,
                  label: st.name,
                  count: sawCatalog.filter((i) => (i.store_id || 'sawvr') === st.id).length,
                  icon: ShoppingBag,
                  goldIcon: true,
                  visible: canAccessStore(st.id),
                  storeObj: st,
                })),
                {
                  id: 'store-tab:new' as const,
                  label: '+ Nova Loja',
                  count: null as number | null,
                  icon: Plus,
                  goldIcon: true,
                  visible: isMasterUnlocked,
                  isNewStoreBtn: true,
                },
              ],
            },
            {
              category: 'ADM',
              badgeColor: 'text-zinc-300 border-zinc-700/80 bg-zinc-900/90',
              tabs: [
                {
                  id: 'homepage' as const,
                  label: 'Página Inicial',
                  count: 3,
                  icon: Home,
                  visible: canAccess('homepage'),
                },
                {
                  id: 'stats' as const,
                  label: 'Destaques',
                  count: heroStats.length,
                  icon: Sparkles,
                  visible: canAccess('stats'),
                },
                {
                  id: 'supporters' as const,
                  label: 'Apoiadores',
                  count:
                    isMasterUnlocked && supporterApplications.length > 0
                      ? `${supporters.length} (+${supporterApplications.length})`
                      : supporters.length,
                  icon: HeartHandshake,
                  alertBadge: isMasterUnlocked && supporterApplications.length > 0,
                  visible: canAccess('supporters'),
                },
                {
                  id: 'users' as const,
                  label: 'Usuários & IPs',
                  count: commentIdentities.length,
                  icon: UserCheck,
                  visible: canAccess('users'),
                },
                {
                  id: 'access' as const,
                  label: 'Acessos & Senhas',
                  count: 1 + accounts.length,
                  icon: KeyRound,
                  goldIcon: true,
                  visible: isMasterUnlocked,
                },
              ],
            },
          ]
            .map((group) => ({
              ...group,
              visibleTabs: group.tabs.filter((t) => t.visible),
            }))
            .filter((group) => group.visibleTabs.length > 0)
            .map((group) => (
              <div
                key={group.category}
                className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-zinc-900/45 border border-zinc-800/80"
              >
                <span
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-widest border select-none ${group.badgeColor}`}
                >
                  {group.category}
                </span>
                {group.visibleTabs.map((tab) => {
                  const Icon = tab.icon;
                  const storeObj = (tab as any).storeObj as PartnerStore | undefined;
                  const isNewStoreBtn = Boolean((tab as any).isNewStoreBtn);
                  const isActive = storeObj
                    ? activeTab === 'sawvr' && !isCreatingStore && selectedStoreId === storeObj.id
                    : isNewStoreBtn
                    ? activeTab === 'sawvr' && isCreatingStore
                    : activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        if (storeObj) {
                          setActiveTab('sawvr');
                          setSelectedStoreId(storeObj.id);
                          setIsCreatingStore(false);
                        } else if (isNewStoreBtn) {
                          setActiveTab('sawvr');
                          setIsCreatingStore(true);
                        } else {
                          setActiveTab(tab.id as AdminTabKey);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                        isActive
                          ? 'bg-lycoris-600/20 border border-lycoris-500/70 text-lycoris-200 shadow-lycoris-glow'
                          : 'bg-zinc-950/70 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          (tab as any).goldIcon
                            ? 'text-gothic-gold'
                            : isActive
                            ? 'text-lycoris-400'
                            : 'text-zinc-400'
                        }`}
                      />
                      <span>{tab.label}</span>
                      {tab.count !== null && tab.count !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none ${
                            (tab as any).alertBadge
                              ? 'bg-lycoris-600 text-white animate-pulse'
                              : isActive
                              ? 'bg-lycoris-950/90 text-lycoris-300 border border-lycoris-700/50'
                              : 'bg-zinc-800/80 text-zinc-400'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
        </div>

        <div
          key={`${activeTab}-${selectedStoreId}-${isCreatingStore ? 'new' : 'view'}`}
          className="lycoris-tab-panel"
        >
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
  );
}
