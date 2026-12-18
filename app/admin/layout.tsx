import type { Metadata, Viewport } from 'next';
import PwaInstallPrompt from '@/components/PwaInstallPrompt';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#09090D',
};

export const metadata: Metadata = {
  title: 'Lycoris Garden • Painel Admin',
  description:
    'Painel administrativo do Lycoris Garden VR: gerencie pontos, lojas, roletas, sorteios e overlays OBS.',
  manifest: '/admin/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Lycoris Admin',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/favicon.png', type: 'image/png', sizes: '256x256' },
      { url: '/icon.png', type: 'image/png', sizes: '256x256' },
    ],
    shortcut: '/favicon.png',
    apple: [{ url: '/icons/admin-192.png?v=2', sizes: '192x192', type: 'image/png' }],
  },
};

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      {children}
      <PwaInstallPrompt
        appKey="admin"
        appTitle="Lycoris Admin"
        description="Instale o painel como app para gerenciar sua loja, roletas, pontos e entregas com acesso rápido."
        iconUrl="/icons/admin-192.png"
        accentColor="#DAAF37"
        variant="subtle"
        delayMs={3200}
      />
    </>
  );
}
