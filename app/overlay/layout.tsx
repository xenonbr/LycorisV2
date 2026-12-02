import React from 'react';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'OBS Overlay | Lycoris Garden',
  robots: { index: false, follow: false },
};

export default function OverlayLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <style>{`
        html, body, #root, #__next {
          background: transparent !important;
          background-color: transparent !important;
          overflow: hidden !important;
          margin: 0 !important;
          padding: 0 !important;
          min-height: 100vh !important;
        }
      `}</style>
      <div className="w-screen h-screen bg-transparent overflow-hidden select-none">
        {children}
      </div>
    </>
  );
}
