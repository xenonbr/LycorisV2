import type { Metadata, Viewport } from 'next';
import { redirect } from 'next/navigation';
import PointsShopPublicClient from '@/components/PointsShopPublicClient';
import { resolveShopConfigByKey } from '@/lib/supporterAuth';
import { getOrCreatePointsConfig } from '@/lib/points';

export const dynamic = 'force-dynamic';

export async function generateViewport({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Viewport> {
  const { key } = await params;
  const shop = await resolveShopConfigByKey(key).catch(() => null);
  const accent =
    typeof shop?.accent_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(shop.accent_color.trim())
      ? shop.accent_color.trim()
      : '#09090D';
  return {
    width: 'device-width',
    initialScale: 1,
    themeColor: accent,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const { key } = await params;
  const shop = await resolveShopConfigByKey(key).catch(() => null);
  const resolvedKey = shop?.shop_key || key;
  const pointsCfg = shop
    ? await getOrCreatePointsConfig(shop.owner_id).catch(() => null)
    : null;

  const title = shop?.shop_title
    ? pointsCfg?.currency_name
      ? `${shop.shop_title} • ${pointsCfg.currency_name}`
      : shop.shop_title
    : 'Loja de Pontos • Lycoris Garden VR';

  const shortTitle = (shop?.shop_title || 'Loja de Pontos').slice(0, 24);
  const description =
    shop?.shop_subtitle ||
    'Acumule pontos nas lives, faça check-in diário e troque por prêmios exclusivos!';

  return {
    title,
    description,
    manifest: `/loja-pontos/${encodeURIComponent(resolvedKey)}/manifest.webmanifest`,
    appleWebApp: {
      capable: true,
      title: shortTitle,
      statusBarStyle: 'black-translucent',
    },
    icons: {
      icon: [
        { url: '/favicon.png', type: 'image/png', sizes: '256x256' },
        { url: '/icon.png', type: 'image/png', sizes: '256x256' },
      ],
      shortcut: '/favicon.png',
      apple: [{ url: '/icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png' }],
    },
  };
}

export default async function PublicPointsShopPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  let decodedKey = key;
  try {
    decodedKey = decodeURIComponent(key);
  } catch {
    decodedKey = key;
  }
  const shop = await resolveShopConfigByKey(key).catch(() => null);
  if (shop?.shop_key && decodedKey !== shop.shop_key) {
    redirect(`/loja-pontos/${encodeURIComponent(shop.shop_key)}`);
  }
  return <PointsShopPublicClient shopKey={shop?.shop_key || key} />;
}
