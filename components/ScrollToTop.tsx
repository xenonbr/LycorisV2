"use client";

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

export default function ScrollToTop() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Se houver âncora específica (ex.: #enquete-...), deixa a própria seção rolar até lá
    if (window.location.hash && window.location.hash.length > 1) return;

    try {
      window.scrollTo(0, 0);
    } catch {
      // ignora em WebViews restritos
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }, [pathname]);

  return null;
}
