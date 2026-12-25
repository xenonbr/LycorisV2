import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { PointsShopConfig, SupporterLinkStatus } from '@/lib/types';

export const SUPPORTER_COOKIE_NAME = 'lycoris_supporter_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 dias
const EPHEMERAL_FALLBACK = randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const base =
    process.env.ADMIN_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.MASTER_ADMIN_PASSWORD ||
    EPHEMERAL_FALLBACK;
  return `${base}::lycoris-supporter-session-v1`;
}

export function normalizeSupporterUsername(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .slice(0, 32);
}

export function validateSupporterUsername(raw: string): {
  valid: boolean;
  username: string;
  normalized: string;
  error?: string;
} {
  const clean = String(raw || '').trim().replace(/^@+/, '').slice(0, 32);
  const normalized = normalizeSupporterUsername(clean);
  if (normalized.length < 3) {
    return {
      valid: false,
      username: clean,
      normalized,
      error: 'O nome de usuário deve ter pelo menos 3 caracteres (letras, números, ponto, _ ou -).',
    };
  }
  return { valid: true, username: clean, normalized };
}

export function validateSupporterPassword(raw: string): { valid: boolean; error?: string } {
  const pwd = String(raw || '');
  if (pwd.length < 6) {
    return { valid: false, error: 'A senha deve ter pelo menos 6 caracteres.' };
  }
  if (pwd.length > 100) {
    return { valid: false, error: 'A senha pode ter no máximo 100 caracteres.' };
  }
  return { valid: true };
}

export function hashSecret(plain: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifySecret(plain: string, storedHash?: string | null): boolean {
  if (!storedHash || !plain) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = scryptSync(plain, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateFriendlyCode(prefix = 'LYC', length = 4): string {
  const bytes = randomBytes(length);
  let suffix = '';
  for (let i = 0; i < length; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${suffix}`;
}

export interface SupporterSessionPayload {
  aid: string; // account id
  oid: string; // owner_id
  pv: number; // password_version
  exp: number; // unix epoch ms
}

export function signSupporterSession(payload: Omit<SupporterSessionPayload, 'exp'>): string {
  const full: SupporterSessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_SEC * 1000,
  };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySupporterSession(token?: string | null): SupporterSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const expectedSig = createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SupporterSessionPayload;
    if (!parsed?.aid || !parsed?.oid || !Number.isFinite(parsed?.exp)) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSupporterSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SUPPORTER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SEC,
  });
}

export function clearSupporterSessionCookie(res: NextResponse): void {
  res.cookies.set(SUPPORTER_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export function readCookieFromRequest(request: Request, cookieName: string): string | null {
  const raw = request.headers.get('cookie') || '';
  if (!raw) return null;
  const pairs = raw.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === cookieName) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

const SHOP_CONFIG_CACHE_TTL_MS = 15_000;
const shopConfigByKeyCache = new Map<string, { data: PointsShopConfig; expiresAt: number }>();

export function invalidateShopConfigCache(): void {
  shopConfigByKeyCache.clear();
}

export async function resolveShopConfigByKey(rawShopKey: string): Promise<PointsShopConfig | null> {
  if (!isSupabaseConfigured || !supabaseAdmin) return null;
  const trimmed = String(rawShopKey || '').trim();
  if (!trimmed) return null;

  let decodedKey = trimmed;
  try {
    decodedKey = decodeURIComponent(trimmed).trim();
  } catch {
    decodedKey = trimmed;
  }
  const lowerKey = decodedKey.toLowerCase();
  const slugKey = decodedKey
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const cacheKey = lowerKey || slugKey || decodedKey;
  const now = Date.now();
  const hit = shopConfigByKeyCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.data;
  }
  if (hit) shopConfigByKeyCache.delete(cacheKey);

  const candidates = Array.from(new Set([lowerKey, slugKey, decodedKey].filter(Boolean)));

  const remember = (cfg: PointsShopConfig) => {
    if (shopConfigByKeyCache.size > 200) shopConfigByKeyCache.clear();
    shopConfigByKeyCache.set(cacheKey, { data: cfg, expiresAt: Date.now() + SHOP_CONFIG_CACHE_TTL_MS });
    return cfg;
  };

  for (const cand of candidates) {
    const { data } = await supabaseAdmin
      .from('points_shop_config')
      .select('*')
      .eq('shop_key', cand)
      .maybeSingle();
    if (data) return remember(data as PointsShopConfig);
  }

  for (const cand of candidates) {
    const { data } = await supabaseAdmin
      .from('points_shop_config')
      .select('*')
      .eq('previous_shop_key', cand)
      .limit(1);
    if (data && data.length > 0) return remember(data[0] as PointsShopConfig);
  }

  return null;
}

export interface AuthenticatedSupporterAccount {
  id: string;
  owner_id: string;
  username: string;
  display_name: string;
  supporter_id: string | null;
  requested_supporter_id: string | null;
  requested_nick: string | null;
  link_status: SupporterLinkStatus;
  is_blocked: boolean;
  password_version: number;
  created_at: string;
}

export async function resolveAuthenticatedSupporter(
  request: Request,
  expectedOwnerId: string
): Promise<AuthenticatedSupporterAccount | null> {
  if (!isSupabaseConfigured || !supabaseAdmin) return null;
  const token = readCookieFromRequest(request, SUPPORTER_COOKIE_NAME);
  const payload = verifySupporterSession(token);
  if (!payload || payload.oid !== expectedOwnerId) return null;

  const { data } = await supabaseAdmin
    .from('supporter_accounts')
    .select(
      'id, owner_id, username, display_name, supporter_id, requested_supporter_id, requested_nick, link_status, is_blocked, password_version, created_at'
    )
    .eq('id', payload.aid)
    .eq('owner_id', expectedOwnerId)
    .maybeSingle();

  if (!data) return null;
  if (Number(data.password_version) !== Number(payload.pv)) return null;

  return data as AuthenticatedSupporterAccount;
}
