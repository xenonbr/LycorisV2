import {
  buildAdminManifest,
  buildMainManifest,
  buildManifestResponse,
  buildShopManifest,
} from '@/lib/pwaManifest';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const app = (url.searchParams.get('app') || 'main').trim().toLowerCase();
  const shopKey = (url.searchParams.get('key') || '').trim();

  if (app === 'admin') {
    return buildManifestResponse(buildAdminManifest(), 300);
  }

  if (app === 'shop' && shopKey) {
    const manifest = await buildShopManifest(shopKey);
    return buildManifestResponse(manifest, 180);
  }

  return buildManifestResponse(buildMainManifest(), 300);
}
