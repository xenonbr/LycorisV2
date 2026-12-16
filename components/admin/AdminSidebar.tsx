"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  ExternalLink,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface SidebarNavItem {
  id: string;
  label: string;
  count?: number | string | null;
  icon: LucideIcon;
  goldIcon?: boolean;
  alertBadge?: boolean;
  isActive: boolean;
  onSelect: () => void;
}

export interface SidebarNavGroup {
  category: string;
  accentClass: string;
  dotClass: string;
  items: SidebarNavItem[];
}

interface AdminSidebarProps {
  topItem?: SidebarNavItem;
  groups: SidebarNavGroup[];
  loading?: boolean;
  passwordAction?: {
    needsPasswordChange: boolean;
    onClick: () => void;
  } | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
  activeLabel: string;
  onRefresh: () => void;
  onLogout: () => void;
}

const ACCORDION_STORAGE_KEY = 'lycoris_admin_sidebar_sections';

export default function AdminSidebar({
  topItem,
  groups,
  loading = false,
  passwordAction = null,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
  activeLabel,
  onRefresh,
  onLogout,
}: AdminSidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    Funcionalidades: true,
    Galeria: true,
    Lojas: true,
    ADM: true,
    Configurações: true,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [miniTooltip, setMiniTooltip] = useState<{
    label: string;
    count?: number | string | null;
    alertBadge?: boolean;
    top: number;
  } | null>(null);

  // Restaura preferências de acordeão salvas
  useEffect(() => {
    try {
      const saved = localStorage.getItem(ACCORDION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setOpenGroups((prev) => ({ ...prev, ...parsed }));
        }
      }
    } catch {
      // ignora
    }
  }, []);

  // Garante que a seção do item ativo fique aberta
  useEffect(() => {
    const activeGroup = groups.find((g) => g.items.some((i) => i.isActive));
    if (activeGroup) {
      setOpenGroups((prev) =>
        prev[activeGroup.category] ? prev : { ...prev, [activeGroup.category]: true }
      );
    }
  }, [groups]);

  // Trava scroll e permite fechar drawer mobile com ESC
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileOpen, onCloseMobile]);

  const toggleGroup = (category: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [category]: !prev[category] };
      try {
        localStorage.setItem(ACCORDION_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignora
      }
      return next;
    });
  };

  const handleRefreshClick = () => {
    setRefreshing(true);
    onRefresh();
    setTimeout(() => setRefreshing(false), 650);
  };

  const renderSidebarBody = (isMini: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-zinc-950/95 backdrop-blur-xl border-r border-zinc-800/90 shadow-2xl relative">
      {/* Brilho carmesim sutil no topo */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-lycoris-950/35 to-transparent" />

      {/* Topo da Sidebar: somente texto LYCORIS ADMIN centralizado */}
      <div
        className={`relative z-10 border-b border-zinc-800/80 flex items-center ${
          isMini ? 'justify-center px-2 py-4' : 'justify-center px-4 py-4'
        }`}
      >
        {isMini ? (
          <span
            title="LYCORIS ADMIN"
            className="font-serif text-base font-bold tracking-wider select-none"
          >
            <span className="text-white">L</span>
            <span className="text-lycoris-500">A</span>
          </span>
        ) : (
          <span className="font-serif text-xl font-bold text-white tracking-wide text-center truncate">
            LYCORIS <span className="text-lycoris-500">ADMIN</span>
          </span>
        )}

        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu"
            className="absolute right-3 p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navegação Principal (Acordeão expandido ou Mini ícones com tooltips) */}
      <nav
        aria-label="Navegação do painel administrativo"
        className={`relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-visible py-3 ${
          isMini ? 'px-2 space-y-2.5' : 'px-3 space-y-2'
        }`}
      >
        {topItem && (() => {
          const TopIcon = topItem.icon;
          if (isMini) {
            return (
              <div className="pb-2.5 border-b border-zinc-800/75 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setMiniTooltip(null);
                    topItem.onSelect();
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setMiniTooltip({
                      label: topItem.label,
                      top: rect.top + rect.height / 2,
                    });
                  }}
                  onMouseLeave={() => setMiniTooltip(null)}
                  title={topItem.label}
                  aria-label={topItem.label}
                  className={`relative w-11 h-11 rounded-xl flex items-center justify-center border transition-all ${
                    topItem.isActive
                      ? 'bg-lycoris-600/20 border-lycoris-500/75 text-lycoris-200 shadow-lycoris-glow'
                      : 'bg-zinc-900/50 hover:bg-zinc-900 border-zinc-800/80 hover:border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >
                  {topItem.isActive && (
                    <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-lycoris-500" />
                  )}
                  <TopIcon className="w-4 h-4" />
                </button>
              </div>
            );
          }
          return (
            <button
              type="button"
              onClick={() => {
                topItem.onSelect();
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`relative w-full px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2.5 transition-all ${
                topItem.isActive
                  ? 'bg-gradient-to-r from-lycoris-600/25 via-lycoris-950/70 to-zinc-950 border-lycoris-500/70 text-white shadow-lycoris-glow'
                  : 'bg-zinc-950/60 hover:bg-zinc-900/90 border-zinc-800/80 text-zinc-300 hover:text-white'
              }`}
            >
              {topItem.isActive && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-lycoris-500" />
              )}
              <TopIcon
                className={`w-4 h-4 shrink-0 ${
                  topItem.isActive ? 'text-lycoris-400' : 'text-gothic-gold'
                }`}
              />
              <span className="truncate">{topItem.label}</span>
            </button>
          );
        })()}
        {loading && groups.length === 0 && (
          <div className={isMini ? 'space-y-2 pt-2 flex flex-col items-center' : 'space-y-2.5 pt-1'}>
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className={
                  isMini
                    ? 'w-11 h-11 rounded-xl bg-zinc-900/70 border border-zinc-800/70 animate-pulse'
                    : 'h-10 rounded-xl bg-zinc-900/65 border border-zinc-800/70 animate-pulse'
                }
              />
            ))}
          </div>
        )}
        {groups.map((group, groupIdx) => {
          const isOpen = openGroups[group.category] !== false;

          if (isMini) {
            return (
              <div
                key={group.category}
                className={groupIdx > 0 ? 'pt-2.5 border-t border-zinc-800/75 space-y-1' : 'space-y-1'}
              >
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const miniTitle =
                    item.count !== null && item.count !== undefined
                      ? `${item.label} (${item.count})`
                      : item.label;
                  return (
                    <div key={item.id} className="relative flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          setMiniTooltip(null);
                          item.onSelect();
                          if (isMobileDrawer) onCloseMobile();
                        }}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setMiniTooltip({
                            label: item.label,
                            count: item.count,
                            alertBadge: item.alertBadge,
                            top: rect.top + rect.height / 2,
                          });
                        }}
                        onMouseLeave={() => setMiniTooltip(null)}
                        title={miniTitle}
                        aria-label={miniTitle}
                        className={`relative w-11 h-11 rounded-xl flex items-center justify-center border transition-all ${
                          item.isActive
                            ? 'bg-lycoris-600/20 border-lycoris-500/75 text-lycoris-200 shadow-lycoris-glow'
                            : 'bg-zinc-900/40 hover:bg-zinc-900 border-transparent hover:border-zinc-700/80 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {item.isActive && (
                          <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-lycoris-500" />
                        )}
                        <Icon
                          className={`w-4 h-4 ${
                            item.goldIcon
                              ? 'text-gothic-gold'
                              : item.isActive
                              ? 'text-lycoris-400'
                              : 'text-zinc-400'
                          }`}
                        />
                        {item.alertBadge && (
                          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-lycoris-500 ring-2 ring-zinc-950 animate-pulse" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          }

          return (
            <div
              key={group.category}
              className="rounded-xl bg-zinc-900/35 border border-zinc-800/70 overflow-hidden"
            >
              {/* Cabeçalho do Acordeão */}
              <button
                type="button"
                onClick={() => toggleGroup(group.category)}
                aria-expanded={isOpen}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-zinc-900/70 transition-colors select-none"
              >
                <span
                  className={`text-[11px] font-bold uppercase tracking-widest truncate ${group.accentClass}`}
                >
                  {group.category}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-500 transition-transform duration-200 shrink-0 ${
                    isOpen ? 'rotate-180 text-zinc-300' : ''
                  }`}
                />
              </button>

              {/* Subitens indentados com transição suave */}
              <div
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="pl-3 pr-2 pb-2 pt-0.5">
                    <div className="pl-2 border-l border-zinc-800/80 space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              item.onSelect();
                              if (isMobileDrawer) onCloseMobile();
                            }}
                            className={`relative w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border transition-all text-left group/item ${
                              item.isActive
                                ? 'bg-lycoris-600/20 border-lycoris-500/70 text-lycoris-100 shadow-lycoris-glow'
                                : 'bg-transparent hover:bg-zinc-900/90 border-transparent hover:border-zinc-800 text-zinc-400 hover:text-zinc-100'
                            }`}
                          >
                            {item.isActive && (
                              <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-lycoris-500" />
                            )}
                            <span className="flex items-center gap-2 min-w-0">
                              <Icon
                                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                                  item.goldIcon
                                    ? 'text-gothic-gold'
                                    : item.isActive
                                    ? 'text-lycoris-400'
                                    : 'text-zinc-500 group-hover/item:text-zinc-200'
                                }`}
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.count !== null && item.count !== undefined && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none shrink-0 ${
                                  item.alertBadge
                                    ? 'bg-lycoris-600 text-white animate-pulse'
                                    : item.isActive
                                    ? 'bg-lycoris-950/90 text-lycoris-300 border border-lycoris-700/60'
                                    : 'bg-zinc-800/90 text-zinc-400 group-hover/item:text-zinc-200'
                                }`}
                              >
                                {item.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Rodapé da Sidebar */}
      <div
        className={`relative z-10 border-t border-zinc-800/80 bg-zinc-950/80 ${
          isMini ? 'p-2 space-y-1.5' : 'p-3 space-y-1.5'
        }`}
      >
        <Link
          href="/"
          title="Ver Site Público"
          aria-label="Ver Site Público"
          onMouseEnter={(e) => {
            if (!isMini) return;
            const rect = e.currentTarget.getBoundingClientRect();
            setMiniTooltip({ label: 'Ver Site Público', top: rect.top + rect.height / 2 });
          }}
          onMouseLeave={() => setMiniTooltip(null)}
          className={`w-full rounded-xl bg-zinc-900/80 hover:bg-zinc-800/90 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center transition-colors ${
            isMini ? 'justify-center h-10 px-0' : 'justify-between px-3 py-2'
          }`}
        >
          {isMini ? (
            <ExternalLink className="w-4 h-4 text-gothic-gold" />
          ) : (
            <>
              <span className="flex items-center gap-2">
                <ExternalLink className="w-3.5 h-3.5 text-gothic-gold" />
                <span>Ver Site Público</span>
              </span>
            </>
          )}
        </Link>

        <div className={isMini ? 'space-y-1.5' : 'grid grid-cols-2 gap-1.5'}>
          <button
            type="button"
            onClick={handleRefreshClick}
            title="Atualizar dados do painel"
            aria-label="Atualizar dados do painel"
            onMouseEnter={(e) => {
              if (!isMini) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setMiniTooltip({ label: 'Atualizar', top: rect.top + rect.height / 2 });
            }}
            onMouseLeave={() => setMiniTooltip(null)}
            className={`w-full rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              isMini ? 'h-10' : 'py-2 px-2.5'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-lycoris-400' : ''}`} />
            {!isMini && <span>Atualizar</span>}
          </button>

          <button
            type="button"
            onClick={onLogout}
            title="Sair do painel"
            aria-label="Sair do painel"
            onMouseEnter={(e) => {
              if (!isMini) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setMiniTooltip({ label: 'Sair', top: rect.top + rect.height / 2 });
            }}
            onMouseLeave={() => setMiniTooltip(null)}
            className={`w-full rounded-xl bg-red-950/40 hover:bg-red-950/80 border border-red-900/60 hover:border-red-700 text-red-400 hover:text-red-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              isMini ? 'h-10' : 'py-2 px-2.5'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
            {!isMini && <span>Sair</span>}
          </button>
        </div>

        {/* Botão Recolher / Expandir (apenas Desktop) */}
        {!isMobileDrawer && (
          <button
            type="button"
            onClick={() => {
              setMiniTooltip(null);
              onToggleCollapse();
            }}
            title={isMini ? 'Expandir barra lateral' : 'Recolher para modo ícones'}
            aria-label={isMini ? 'Expandir barra lateral' : 'Recolher menu lateral'}
            onMouseEnter={(e) => {
              if (!isMini) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setMiniTooltip({ label: 'Expandir menu', top: rect.top + rect.height / 2 });
            }}
            onMouseLeave={() => setMiniTooltip(null)}
            className={`w-full rounded-xl bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800/80 hover:border-zinc-700 text-zinc-400 hover:text-zinc-200 text-[11px] font-semibold flex items-center justify-center gap-2 transition-colors ${
              isMini ? 'h-9' : 'py-1.5 px-3'
            }`}
          >
            {isMini ? (
              <PanelLeftOpen className="w-4 h-4 text-lycoris-400" />
            ) : (
              <>
                <PanelLeftClose className="w-3.5 h-3.5 text-zinc-400" />
                <span>Recolher menu</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Barra Superior Mobile (visível apenas abaixo de lg) */}
      <header className="lg:hidden sticky top-0 z-30 bg-zinc-950/92 backdrop-blur-xl border-b border-zinc-800/90 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobile}
            aria-label="Abrir menu lateral"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="font-serif text-base font-bold text-white leading-tight truncate">
              LYCORIS <span className="text-lycoris-500">ADMIN</span>
            </div>
            <div className="text-[11px] text-zinc-400 truncate">{activeLabel}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {passwordAction && (
            <button
              type="button"
              onClick={passwordAction.onClick}
              title={
                passwordAction.needsPasswordChange
                  ? 'Alerta: troque sua primeira senha padrão'
                  : 'Alterar sua senha de acesso'
              }
              aria-label={
                passwordAction.needsPasswordChange
                  ? 'Trocar primeira senha padrão'
                  : 'Alterar sua senha de acesso'
              }
              className={`relative p-2 rounded-xl border transition-colors shrink-0 ${
                passwordAction.needsPasswordChange
                  ? 'bg-amber-950/80 border-gothic-gold/75 text-gothic-gold shadow-[0_0_14px_rgba(218,175,55,0.3)]'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 hover:text-gothic-gold'
              }`}
            >
              <Lock className="w-4 h-4" />
              {passwordAction.needsPasswordChange && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-lycoris-500 ring-2 ring-zinc-950 animate-pulse" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleRefreshClick}
            title="Atualizar dados"
            aria-label="Atualizar dados do painel"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-lycoris-400' : ''}`} />
          </button>
        </div>
      </header>

      {/* Sidebar Desktop Fixa à Esquerda */}
      <aside
        className={`hidden lg:block fixed inset-y-0 left-0 z-30 transition-[width] duration-300 ease-out ${
          collapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {renderSidebarBody(collapsed, false)}
      </aside>

      {/* Tooltip Flutuante Alinhado no Modo Mini Sidebar */}
      {collapsed && miniTooltip && (
        <div
          style={{ top: `${miniTooltip.top}px` }}
          className="pointer-events-none fixed left-[84px] -translate-y-1/2 z-[90] px-3 py-1.5 rounded-lg bg-zinc-900/95 border border-zinc-700 text-xs font-semibold text-white shadow-2xl whitespace-nowrap hidden lg:flex items-center gap-2 backdrop-blur-md"
        >
          <span>{miniTooltip.label}</span>
          {miniTooltip.count !== null && miniTooltip.count !== undefined && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold leading-none ${
                miniTooltip.alertBadge
                  ? 'bg-lycoris-600 text-white'
                  : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              {miniTooltip.count}
            </span>
          )}
        </div>
      )}

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="lycoris-modal-backdrop fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full animate-[lycoris-modal-in_220ms_cubic-bezier(0.16,1,0.3,1)_both]">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
