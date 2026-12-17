import { buildManifestResponse, buildShopManifest } from '@/lib/pwaManifest';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string }> }
) {
  const { key } = await context.params;
  const manifest = await buildShopManifest(key);
  return buildManifestResponse(manifest, 180);
}
