"use client";

import React from 'react';
import { usePathname } from 'next/navigation';

export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/overlay')) {
    return <>{children}</>;
  }
  return (
    <div key={pathname} className="lycoris-page-transition">
      {children}
    </div>
  );
}
