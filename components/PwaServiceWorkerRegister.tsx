"use client";

import { useEffect } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __lycorisDeferredPwaPrompt?: BeforeInstallPromptEvent | null;
  }
}

export default function PwaServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname.startsWith('/overlay/')) return;

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__lycorisDeferredPwaPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new CustomEvent('lycoris-pwa-installable'));
    };

    const handleAppInstalled = () => {
      window.__lycorisDeferredPwaPrompt = null;
      window.dispatchEvent(new CustomEvent('lycoris-pwa-installed'));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    if ('serviceWorker' in navigator) {
      const register = () => {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .catch(() => {
            // Falha silenciosa em ambientes sem suporte (ex: webviews restritas)
          });
      };

      if (document.readyState === 'complete') {
        register();
      } else {
        window.addEventListener('load', register, { once: true });
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  return null;
}
