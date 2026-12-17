"use client";

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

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

function resolveExpectedManifestHref(pathname: string): string | null {
  if (!pathname || pathname.startsWith('/overlay/')) return null;
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return '/admin/manifest.webmanifest';
  }
  const shopMatch = pathname.match(/^\/loja-pontos\/([^/?#]+)/);
  if (shopMatch && shopMatch[1]) {
    return `/loja-pontos/${shopMatch[1]}/manifest.webmanifest`;
  }
  return '/manifest.webmanifest';
}

export default function PwaServiceWorkerRegister() {
  const pathname = usePathname() || '/';

  // Garante que <link rel="manifest"> esteja sempre em <head> (inclusive após navegações SPA)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const expectedHref = resolveExpectedManifestHref(pathname);
    if (!expectedHref) return;

    // Remove qualquer link de manifest fora do <head> (proteção extra contra streaming)
    const bodyManifests = Array.from(document.body.querySelectorAll('link[rel="manifest"]'));
    for (const el of bodyManifests) {
      el.remove();
    }

    const headManifests = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]'));
    if (headManifests.length === 1 && headManifests[0].getAttribute('href') === expectedHref) {
      return;
    }

    for (const el of headManifests) {
      el.remove();
    }

    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = expectedHref;
    document.head.appendChild(link);
  }, [pathname]);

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
