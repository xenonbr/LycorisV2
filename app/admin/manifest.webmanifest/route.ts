import { buildAdminManifest, buildManifestResponse } from '@/lib/pwaManifest';

export const dynamic = 'force-dynamic';

export async function GET() {
  return buildManifestResponse(buildAdminManifest(), 300);
}
