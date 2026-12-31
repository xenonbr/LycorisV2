import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export const TCG_PRIVATE_BUCKET = 'tcg-cards-private';
export const TCG_PRIVATE_PREFIX = 'tcg-private://';
export const TCG_PUBLIC_MEDIA_BUCKET = 'lycoris-media';

const SIGNED_PATH_REGEX = /\/storage\/v1\/object\/sign\/tcg-cards-private\/([^?#]+)/i;
const PUBLIC_MEDIA_REGEX = /\/storage\/v1\/object\/public\/lycoris-media\/([^?#]+)/i;

export function isPrivateTcgImageUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.startsWith(TCG_PRIVATE_PREFIX);
}

export function extractPrivateTcgPath(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (trimmed.startsWith(TCG_PRIVATE_PREFIX)) {
    const rawPath = trimmed.slice(TCG_PRIVATE_PREFIX.length).replace(/^\/+/, '');
    return rawPath || null;
  }
  const match = trimmed.match(SIGNED_PATH_REGEX);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).replace(/^\/+/, '') || null;
    } catch {
      return match[1].replace(/^\/+/, '') || null;
    }
  }
  return null;
}

export function normalizeStoredTcgImageUrl(url: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(TCG_PRIVATE_PREFIX)) return trimmed;
  const signedPath = extractPrivateTcgPath(trimmed);
  if (signedPath) {
    return `${TCG_PRIVATE_PREFIX}${signedPath}`;
  }
  return trimmed;
}

export function extractPublicLycorisMediaPath(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.trim().match(PUBLIC_MEDIA_REGEX);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]).replace(/^\/+/, '') || null;
  } catch {
    return match[1].replace(/^\/+/, '') || null;
  }
}

export function sanitizeStorageSegment(raw: string): string {
  return String(raw || 'master')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64) || 'master';
}

export async function ensurePrivateTcgBucket(): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin) return;
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  const exists = buckets?.some((b) => b.id === TCG_PRIVATE_BUCKET || b.name === TCG_PRIVATE_BUCKET);
  if (!exists) {
    await supabaseAdmin.storage.createBucket(TCG_PRIVATE_BUCKET, {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png', 'image/gif'],
    });
  }
}

export async function signTcgImageUrlMap(
  urls: Array<string | null | undefined>,
  ttlSeconds = 600
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!isSupabaseConfigured || !supabaseAdmin) return result;

  const pathToRawUrls = new Map<string, string[]>();
  for (const raw of urls) {
    if (!raw || typeof raw !== 'string' || !raw.startsWith(TCG_PRIVATE_PREFIX)) continue;
    const p = extractPrivateTcgPath(raw);
    if (!p) continue;
    const existing = pathToRawUrls.get(p) || [];
    if (!existing.includes(raw)) existing.push(raw);
    pathToRawUrls.set(p, existing);
  }

  const uniquePaths = Array.from(pathToRawUrls.keys());
  if (uniquePaths.length === 0) return result;

  const BATCH_SIZE = 100;
  for (let i = 0; i < uniquePaths.length; i += BATCH_SIZE) {
    const batch = uniquePaths.slice(i, i + BATCH_SIZE);
    const { data, error } = await supabaseAdmin.storage
      .from(TCG_PRIVATE_BUCKET)
      .createSignedUrls(batch, ttlSeconds);

    if (error || !Array.isArray(data)) {
      console.error('Erro ao assinar URLs privadas do Lycoris TCG:', error?.message);
      continue;
    }

    for (const item of data) {
      if (!item?.path || !item?.signedUrl || item?.error) continue;
      const raws = pathToRawUrls.get(item.path) || [];
      for (const raw of raws) {
        result.set(raw, item.signedUrl);
      }
    }
  }

  return result;
}

export function resolveSignedTcgImageUrl(
  rawUrl: string | null | undefined,
  signedMap: Map<string, string>
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (rawUrl.startsWith(TCG_PRIVATE_PREFIX)) {
    return signedMap.get(rawUrl) || null;
  }
  return rawUrl;
}
