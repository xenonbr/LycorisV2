"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { BeforeInstallPromptEvent } from './PwaServiceWorkerRegister';

interface PwaInstallPromptProps {
  /** Chave única do app para persistência de dispensa (ex: 'main', 'admin', 'shop:lycoris') */
  appKey: string;
  /** Nome exibido no pop-up (ex: 'Loja de Lycoris', 'Lycoris Admin', 'Lycoris Garden VR') */
  appTitle: string;
  /** Descrição curta do benefício de instalar o app */
  description: string;
  /** URL do ícone exibido no card (fallback: /icons/icon-192.png) */
  iconUrl?: string | null;
  /** Emoji/símbolo fallback caso não haja iconUrl */
  iconFallback?: string | null;
  /** Cor de destaque em HEX */
  accentColor?: string;
  /** 'popup' = card destacado; 'subtle' = banner discreto; 'corner-button' = botão fixo no cantinho inferior com X que volta ao recarregar */
  variant?: 'popup' | 'subtle' | 'corner-button';
  /** Atraso (ms) antes de exibir o pop-up automaticamente */
  delayMs?: number;
  /** Exibe também um botão compacto flutuante/manual se controlado externamente */
  forceOpen?: boolean;
  onForceOpenClose?: () => void;
}

const DISMISS_DAYS = 7;

function safeGetStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // modo privado / iOS restrito
  }
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const navStandalone = Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  return Boolean(mq || navStandalone);
}

function detectIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

function detectIosAny(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function usePwaInstallStatus() {
  const [standalone, setStandalone] = useState(true);
  const [canNativeInstall, setCanNativeInstall] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setStandalone(isRunningStandalone());
    setIsIos(detectIosAny());
    setCanNativeInstall(Boolean(window.__lycorisDeferredPwaPrompt));

    const onInstallable = () => setCanNativeInstall(true);
    const onInstalled = () => {
      setStandalone(true);
      setCanNativeInstall(false);
    };
    window.addEventListener('lycoris-pwa-installable', onInstallable);
    window.addEventListener('lycoris-pwa-installed', onInstalled);
    return () => {
      window.removeEventListener('lycoris-pwa-installable', onInstallable);
      window.removeEventListener('lycoris-pwa-installed', onInstalled);
    };
  }, []);

  return { standalone, canNativeInstall, isIos, showInstallAction: !standalone && (canNativeInstall || isIos) };
}

export default function PwaInstallPrompt({
  appKey,
  appTitle,
  description,
  iconUrl,
  accentColor = '#E11D48',
  variant = 'popup',
  delayMs = 2400,
  forceOpen = false,
  onForceOpenClose,
}: PwaInstallPromptProps) {
  const [mounted, setMounted] = useState(false);
  const [standalone, setStandalone] = useState(true);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [visible, setVisible] = useState(false);
  const [cornerDismissed, setCornerDismissed] = useState(false);
  const [cornerGuideOpen, setCornerGuideOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installedToast, setInstalledToast] = useState(false);

  const storageKey = `lycoris_pwa_dismissed_${appKey}`;

  useEffect(() => {
    setMounted(true);
    if (typeof window === 'undefined') return;

    const alreadyInstalled = isRunningStandalone();
    setStandalone(alreadyInstalled);
    const iosAny = detectIosAny();
    const iosSaf = detectIosSafari();
    setIsIos(iosAny);
    setIsIosSafari(iosSaf);

    if (alreadyInstalled) return;

    if (window.__lycorisDeferredPwaPrompt) {
      setDeferredPrompt(window.__lycorisDeferredPwaPrompt);
    }

    const onInstallable = () => {
      if (window.__lycorisDeferredPwaPrompt) {
        setDeferredPrompt(window.__lycorisDeferredPwaPrompt);
      }
    };
    const onInstalled = () => {
      setStandalone(true);
      setVisible(false);
      setCornerGuideOpen(false);
      setDeferredPrompt(null);
      setInstalledToast(true);
      window.setTimeout(() => setInstalledToast(false), 4500);
    };

    window.addEventListener('lycoris-pwa-installable', onInstallable);
    window.addEventListener('lycoris-pwa-installed', onInstalled);

    return () => {
      window.removeEventListener('lycoris-pwa-installable', onInstallable);
      window.removeEventListener('lycoris-pwa-installed', onInstalled);
    };
  }, []);

  // Controla abertura automática (respeitando dispensa de 7 dias) ou abertura manual via botão
  useEffect(() => {
    if (!mounted || standalone) return;

    // No modo corner-button, sempre exibe o botão no cantinho a cada recarregamento (até clicar no X)
    if (variant === 'corner-button') {
      if (forceOpen) {
        setCornerDismissed(false);
        setCornerGuideOpen(true);
      }
      return;
    }

    if (forceOpen) {
      setVisible(true);
      return;
    }

    const canOffer = Boolean(deferredPrompt || isIos);
    if (!canOffer) return;

    const dismissedAtRaw = safeGetStorage(storageKey);
    if (dismissedAtRaw) {
      const dismissedAt = Number(dismissedAtRaw);
      if (
        Number.isFinite(dismissedAt) &&
        Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000
      ) {
        return;
      }
    }

    const timer = window.setTimeout(() => {
      setVisible(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [mounted, standalone, deferredPrompt, isIos, storageKey, delayMs, forceOpen, variant]);

  const handleDismiss = useCallback(() => {
    setVisible(false);
    setCornerGuideOpen(false);
    if (variant !== 'corner-button') {
      safeSetStorage(storageKey, String(Date.now()));
    }
    onForceOpenClose?.();
  }, [storageKey, onForceOpenClose, variant]);

  const handleInstallClick = useCallback(async () => {
    const promptEv = deferredPrompt || window.__lycorisDeferredPwaPrompt;
    if (!promptEv) {
      if (variant === 'corner-button') {
        setCornerGuideOpen(true);
      }
      return;
    }
    setInstalling(true);
    try {
      await promptEv.prompt();
      const choice = await promptEv.userChoice;
      if (choice.outcome === 'accepted') {
        window.__lycorisDeferredPwaPrompt = null;
        setDeferredPrompt(null);
        setVisible(false);
        setCornerGuideOpen(false);
        onForceOpenClose?.();
      } else if (variant !== 'corner-button') {
        handleDismiss();
      }
    } catch {
      if (variant === 'corner-button') {
        setCornerGuideOpen(true);
      } else {
        handleDismiss();
      }
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt, handleDismiss, onForceOpenClose, variant]);

  if (!mounted) return null;

  const resolvedIcon = iconUrl || '/icons/icon-192.png';

  if (installedToast && typeof document !== 'undefined') {
    return createPortal(
      <div className="fixed bottom-4 right-4 z-[105] rounded-2xl bg-emerald-950/95 border border-emerald-500/55 px-4 py-3 text-xs text-emerald-200 shadow-2xl flex items-center gap-2 backdrop-blur-xl">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          <strong>{appTitle}</strong> instalado! Agora você pode abrir direto da sua tela inicial.
        </span>
      </div>,
      document.body
    );
  }

  if (standalone || typeof document === 'undefined') return null;

  // Botão fixo no cantinho inferior direito (sempre aparece ao recarregar a página, com X para ignorar)
  if (variant === 'corner-button') {
    if (cornerDismissed && !cornerGuideOpen) return null;

    if (!cornerGuideOpen) {
      return createPortal(
        <div
          role="region"
          aria-label={`Baixar aplicativo ${appTitle}`}
          className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-[95] flex items-center"
        >
          <div
            style={{
              borderColor: `${accentColor}75`,
              boxShadow: `0 10px 30px -8px rgba(0,0,0,0.85), 0 0 22px -8px ${accentColor}88`,
            }}
            className="inline-flex items-center rounded-full bg-[#0c0c12]/95 border backdrop-blur-xl overflow-hidden"
          >
            <button
              type="button"
              disabled={installing}
              onClick={handleInstallClick}
              className="pl-3 pr-2.5 py-2 inline-flex items-center gap-2 text-xs font-extrabold text-white hover:bg-white/5 disabled:opacity-60 transition-colors"
            >
              <span
                style={{ backgroundColor: `${accentColor}28`, borderColor: `${accentColor}66` }}
                className="w-6 h-6 rounded-full border flex items-center justify-center shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-gothic-gold" />
              </span>
              <span className="whitespace-nowrap">
                {installing ? 'Instalando...' : 'Baixar App'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCornerDismissed(true);
                onForceOpenClose?.();
              }}
              aria-label="Ignorar sugestão de download"
              title="Fechar"
              className="px-2.5 py-2 border-l border-zinc-800/90 text-zinc-400 hover:text-white hover:bg-white/5 transition-colors inline-flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>,
        document.body
      );
    }
  } else if (!visible) {
    return null;
  }

  // Pop-up destacado para Lojas de Pontos (aberto direto ou ao tocar em "Baixar App" no cantinho)
  if (variant === 'popup' || (variant === 'corner-button' && cornerGuideOpen)) {
    return createPortal(
      <div
        role="dialog"
        aria-label={`Instalar aplicativo ${appTitle}`}
        className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:right-5 sm:bottom-5 z-[100] sm:w-[390px] animate-in fade-in slide-in-from-bottom-4 duration-300"
      >
        <div
          style={{
            borderColor: `${accentColor}66`,
            boxShadow: `0 18px 50px -12px rgba(0,0,0,0.85), 0 0 36px -14px ${accentColor}88`,
          }}
          className="rounded-3xl bg-[#0c0c12]/96 border backdrop-blur-2xl p-4 sm:p-5 space-y-3.5 text-zinc-100"
        >
          <div className="flex items-start gap-3">
            <div
              style={{ borderColor: `${accentColor}55` }}
              className="w-12 h-12 rounded-2xl bg-zinc-950 border overflow-hidden shrink-0 flex items-center justify-center p-1"
            >
              <img
                src={resolvedIcon}
                alt={appTitle}
                className="w-full h-full object-contain rounded-xl"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-lycoris-950/90 border border-lycoris-500/45 text-[10px] font-bold text-lycoris-200 uppercase tracking-wider">
                  <Smartphone className="w-3 h-3 text-gothic-gold" />
                  App Instalável
                </span>
              </div>
              <h3 className="font-serif text-base font-bold text-white leading-tight truncate">
                Instalar {appTitle}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{description}</p>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Fechar sugestão de aplicativo"
              className="p-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {deferredPrompt ? (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={installing}
                onClick={handleInstallClick}
                style={{
                  background: `linear-gradient(90deg, ${accentColor}, #BE123C)`,
                }}
                className="flex-1 py-2.5 px-4 rounded-xl hover:brightness-110 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-all"
              >
                <Download className="w-4 h-4" />
                {installing ? 'Instalando...' : 'Instalar Aplicativo'}
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold transition-colors"
              >
                Agora não
              </button>
            </div>
          ) : isIos ? (
            <div className="rounded-2xl bg-black/60 border border-zinc-800/90 p-3 space-y-2 text-[11px] text-zinc-300">
              <p className="font-bold text-gothic-gold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                {isIosSafari
                  ? 'Como adicionar à Tela de Início no iPhone/iPad:'
                  : 'Abra esta loja no Safari para instalar no iPhone/iPad:'}
              </p>
              <ol className="space-y-1.5 text-zinc-300">
                <li className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-zinc-800 text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    Toque em <strong className="text-white">Compartilhar</strong>
                    <Share className="w-3.5 h-3.5 text-sky-400 inline" /> na barra do Safari
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-zinc-800 text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    Toque em <strong className="text-white">Adicionar à Tela de Início</strong>
                    <PlusSquare className="w-3.5 h-3.5 text-gothic-gold inline" />
                  </span>
                </li>
              </ol>
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold"
                >
                  Entendi
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-black/60 border border-zinc-800/90 p-3 text-[11px] text-zinc-300 space-y-1.5">
              <p>
                No menu do seu navegador (<strong className="text-white">⋮</strong>), toque em{' '}
                <strong className="text-gothic-gold">Instalar aplicativo</strong> ou{' '}
                <strong className="text-gothic-gold">Adicionar à tela inicial</strong>.
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>,
      document.body
    );
  }

  // Banner discreto para Landing Page e Painel Admin
  return createPortal(
    <div
      role="dialog"
      aria-label={`Instalar ${appTitle}`}
      className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:right-4 sm:bottom-4 z-[95] sm:w-[360px]"
    >
      <div
        style={{
          borderColor: `${accentColor}55`,
          boxShadow: `0 14px 40px -12px rgba(0,0,0,0.85)`,
        }}
        className="rounded-2xl bg-[#0b0b11]/95 border backdrop-blur-xl p-3.5 space-y-2.5 text-zinc-100"
      >
        <div className="flex items-center gap-3">
          <img
            src={resolvedIcon}
            alt={appTitle}
            className="w-10 h-10 rounded-xl border border-zinc-800 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-xs font-bold text-white truncate">{appTitle}</p>
            <p className="text-[11px] text-zinc-400 line-clamp-2">{description}</p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Fechar"
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {deferredPrompt ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={installing}
              onClick={handleInstallClick}
              className="flex-1 py-2 px-3 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {installing ? 'Instalando...' : 'Instalar App'}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 text-xs font-semibold"
            >
              Depois
            </button>
          </div>
        ) : (
          <div className="text-[11px] text-zinc-300 bg-black/50 border border-zinc-800/80 rounded-xl px-2.5 py-2 flex items-center gap-1.5">
            <Share className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              Toque em <strong>Compartilhar</strong> → <strong>Adicionar à Tela de Início</strong>
            </span>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
