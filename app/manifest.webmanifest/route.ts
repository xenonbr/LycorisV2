import { buildMainManifest, buildManifestResponse } from '@/lib/pwaManifest';

export const dynamic = 'force-dynamic';

export async function GET() {
  return buildManifestResponse(buildMainManifest(), 300);
}
