import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

const DEFAULT_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 100;

interface CacheEntry {
  exists: boolean;
  data: unknown;
  expiresAt: number;
}

const jsonCache = new Map<string, CacheEntry>();

function makeKey(bucket: string, path: string): string {
  return `${bucket}:${path}`;
}

function setEntry(key: string, entry: CacheEntry): void {
  if (jsonCache.size >= MAX_CACHE_ENTRIES) {
    jsonCache.clear();
  }
  jsonCache.set(key, entry);
}

/**
 * Lê um arquivo JSON opcional do Supabase Storage com cache em memória (TTL padrão 60s),
 * incluindo cache negativo quando o arquivo ainda não existe no bucket — evitando erros
 * HTTP 400 repetidos em `edge_logs` / `storage_logs`.
 */
export async function readStorageJsonCached<T>(
  bucket: string,
  path: string,
  ttlMs = DEFAULT_TTL_MS
): Promise<T | null> {
  const key = makeKey(bucket, path);
  const now = Date.now();
  const cached = jsonCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.exists ? (cached.data as T) : null;
  }

  if (!isSupabaseConfigured || !supabaseAdmin) {
    return cached?.exists ? (cached.data as T) : null;
  }

  try {
    const { data, error } = await supabaseAdmin.storage.from(bucket).download(path);
    if (!error && data) {
      const parsed = JSON.parse(await data.text()) as T;
      setEntry(key, { exists: true, data: parsed, expiresAt: now + ttlMs });
      return parsed;
    }

    // Cacheia ausência (arquivo opcional ainda não salvo) para não repetir GET 400 a cada request
    setEntry(key, { exists: false, data: null, expiresAt: now + ttlMs });
    return null;
  } catch {
    setEntry(key, { exists: false, data: null, expiresAt: now + Math.min(ttlMs, 15_000) });
    return null;
  }
}

export function primeStorageJsonCache<T>(
  bucket: string,
  path: string,
  value: T,
  ttlMs = DEFAULT_TTL_MS
): void {
  setEntry(makeKey(bucket, path), {
    exists: true,
    data: value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function invalidateStorageJsonCache(bucket: string, path: string): void {
  jsonCache.delete(makeKey(bucket, path));
}
