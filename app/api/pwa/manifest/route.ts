import { NextResponse } from 'next/server';
import { resolveShopConfigByKey } from '@/lib/supporterAuth';
import { getOrCreatePointsConfig } from '@/lib/points';

export const dynamic = 'force-dynamic';

function sanitizeHexColor(raw?: string | null, fallback = '#09090D'): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const app = (url.searchParams.get('app') || 'main').trim().toLowerCase();
  const shopKey = (url.searchParams.get('key') || '').trim();

  // 1) PWA do Painel Administrativo (/admin)
  if (app === 'admin') {
    const manifest = {
      id: '/admin',
      name: 'Lycoris Garden • Admin',
      short_name: 'Lycoris Admin',
      description:
        'Painel administrativo do Lycoris Garden VR: gerencie pontos, lojas, roletas, sorteios e overlays OBS.',
      start_url: '/admin',
      scope: '/admin',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#09090D',
      theme_color: '#09090D',
      lang: 'pt-BR',
      categories: ['utilities', 'productivity'],
      icons: [
        {
          src: '/icons/admin-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/icons/admin-512.png',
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

    return new NextResponse(JSON.stringify(manifest), {
      status: 200,
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  // 2) PWA dinâmico por Loja de Pontos de cada Streamer (/loja-pontos/[key])
  if (app === 'shop' && shopKey) {
    const shop = await resolveShopConfigByKey(shopKey).catch(() => null);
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

    const manifest = {
      id: `/loja-pontos/${encodedKey}`,
      name: shopTitle,
      short_name: shortName,
      description:
        (shop?.shop_subtitle || '').trim() ||
        'Acumule pontos nas lives, faça check-in diário e troque por prêmios exclusivos!',
      start_url: `/loja-pontos/${encodedKey}`,
      scope: `/loja-pontos/${encodedKey}`,
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#09090D',
      theme_color: sanitizeHexColor(shop?.accent_color, '#E11D48'),
      lang: 'pt-BR',
      categories: ['shopping', 'entertainment'],
      icons: [
        {
          src: '/icons/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/icons/icon-512.png',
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

    return new NextResponse(JSON.stringify(manifest), {
      status: 200,
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'public, max-age=180',
      },
    });
  }

  // 3) PWA da Landing Page Oficial (/)
  const mainManifest = {
    id: '/',
    name: 'Lycoris Garden VR',
    short_name: 'Lycoris VR',
    description:
      'Refúgio noturno e místico para encontros no VRChat sob o luar carmesim. Eventos, galeria, lojas parceiras e comunidade.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#09090D',
    theme_color: '#09090D',
    lang: 'pt-BR',
    categories: ['social', 'entertainment'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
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

  return new NextResponse(JSON.stringify(mainManifest), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
