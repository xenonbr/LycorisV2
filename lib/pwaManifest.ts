import { NextResponse } from 'next/server';
import { resolveShopConfigByKey } from '@/lib/supporterAuth';
import { getOrCreatePointsConfig } from '@/lib/points';

export function sanitizeHexColor(raw?: string | null, fallback = '#09090D'): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback;
}

export function buildManifestResponse(manifest: Record<string, unknown>, maxAgeSeconds = 300) {
  return new NextResponse(JSON.stringify(manifest), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': `public, max-age=${maxAgeSeconds}`,
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export function buildMainManifest() {
  return {
    id: '/',
    name: 'Lycoris Garden VR',
    short_name: 'Lycoris VR',
    description:
      'Refúgio noturno e místico para encontros no VRChat sob o luar carmesim. Eventos, galeria, lojas parceiras e comunidade.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    prefer_related_applications: false,
    background_color: '#09090D',
    theme_color: '#09090D',
    lang: 'pt-BR',
    categories: ['social', 'entertainment'],
    icons: [
      {
        src: '/icons/icon-192.png?v=2',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png?v=2',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export function buildAdminManifest() {
  return {
    id: '/admin',
    name: 'Lycoris Garden • Admin',
    short_name: 'Lycoris Admin',
    description:
      'Painel administrativo do Lycoris Garden VR: gerencie pontos, lojas, roletas, sorteios e overlays OBS.',
    start_url: '/admin',
    scope: '/admin',
    display: 'standalone',
    prefer_related_applications: false,
    background_color: '#09090D',
    theme_color: '#09090D',
    lang: 'pt-BR',
    categories: ['utilities', 'productivity'],
    icons: [
      {
        src: '/icons/admin-192.png?v=2',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/admin-512.png?v=2',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/admin-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export async function buildShopManifest(rawShopKey: string) {
  const shopKey = (rawShopKey || '').trim();
  const shop = shopKey ? await resolveShopConfigByKey(shopKey).catch(() => null) : null;
  const resolvedKey = shop?.shop_key || shopKey;
  const encodedKey = encodeURIComponent(resolvedKey);
  const pointsCfg = shop
    ? await getOrCreatePointsConfig(shop.owner_id).catch(() => null)
    : null;

  const shopTitle = (shop?.shop_title || 'Loja de Pontos').trim();
  const shortName =
    shopTitle.length <= 20
      ? shopTitle
      : (pointsCfg?.currency_name
          ? `Loja ${pointsCfg.currency_name}`.slice(0, 20)
          : shopTitle.slice(0, 20)
        ).trim();

  return {
    id: `/loja-pontos/${encodedKey}`,
    name: shopTitle,
    short_name: shortName,
    description:
      (shop?.shop_subtitle || '').trim() ||
      'Acumule pontos nas lives, faça check-in diário e troque por prêmios exclusivos!',
    start_url: `/loja-pontos/${encodedKey}`,
    scope: `/loja-pontos/${encodedKey}`,
    display: 'standalone',
    prefer_related_applications: false,
    background_color: '#09090D',
    theme_color: sanitizeHexColor(shop?.accent_color, '#E11D48'),
    lang: 'pt-BR',
    categories: ['shopping', 'entertainment'],
    icons: [
      {
        src: '/icons/icon-192.png?v=2',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png?v=2',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
