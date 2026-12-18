import crypto from 'crypto';
import type { NextResponse } from 'next/server';
import { getClientIp } from '@/lib/auth';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export const DEVICE_COOKIE_NAME = 'lycoris_dev_id';
const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 ano

function getDeviceSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'lycoris-device-fallback-secret'
  );
}

export function hmacHash(scope: string, value: string): string {
  return crypto
    .createHmac('sha256', getDeviceSecret())
    .update(`${scope}:${value}`)
    .digest('hex');
}

export function computeClientIpHash(request: Request): string {
  const ip = getClientIp(request);
  if (!ip || ip === 'unknown') return '';
  return hmacHash('shop-ip', ip);
}

export function formatIpTag(ipHash?: string | null): string | null {
  if (!ipHash || typeof ipHash !== 'string' || ipHash.length < 6) return null;
  return `#${ipHash.slice(0, 6).toUpperCase()}`;
}

function readCookieValue(request: Request, name: string): string | null {
  const raw = request.headers.get('cookie') || '';
  if (!raw) return null;
  const parts = raw.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function signDeviceToken(rawId: string): string {
  const sig = hmacHash('dev-cookie-sig', rawId).slice(0, 24);
  return `${rawId}.${sig}`;
}

function verifyDeviceToken(cookieVal: string | null): string | null {
  if (!cookieVal) return null;
  const dot = cookieVal.indexOf('.');
  if (dot <= 0) return null;
  const rawId = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  if (!/^[a-f0-9]{32}$/i.test(rawId)) return null;
  const expected = hmacHash('dev-cookie-sig', rawId).slice(0, 24);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return rawId;
  } catch {
    return null;
  }
}

export interface RequestBanIdentifiers {
  ipHash: string | null;
  deviceTokenSigned: string;
  deviceTokenHash: string;
  deviceFpHash: string | null;
  isNewDeviceCookie: boolean;
}

export function extractRequestBanIdentifiers(
  request: Request,
  rawClientFp?: unknown
): RequestBanIdentifiers {
  const ipHash = computeClientIpHash(request) || null;

  const existingRaw = verifyDeviceToken(readCookieValue(request, DEVICE_COOKIE_NAME));
  const rawId = existingRaw || crypto.randomBytes(16).toString('hex');
  const deviceTokenSigned = signDeviceToken(rawId);
  const deviceTokenHash = hmacHash('shop-dev-token', rawId);

  let deviceFpHash: string | null = null;
  if (typeof rawClientFp === 'string') {
    const clean = rawClientFp.trim().slice(0, 128);
    if (clean.length >= 16) {
      deviceFpHash = hmacHash('shop-dev-fp', clean);
    }
  }

  return {
    ipHash,
    deviceTokenSigned,
    deviceTokenHash,
    deviceFpHash,
    isNewDeviceCookie: !existingRaw,
  };
}

export function setDeviceTokenCookie(res: NextResponse, signedToken: string) {
  res.cookies.set(DEVICE_COOKIE_NAME, signedToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
}

export async function checkActiveShopBan(
  ownerId: string,
  ids: Pick<RequestBanIdentifiers, 'ipHash' | 'deviceTokenHash' | 'deviceFpHash'>
): Promise<{ banned: boolean; reason?: string; matchedBy?: string }> {
  if (!isSupabaseConfigured || !supabaseAdmin) return { banned: false };

  // Verifica em paralelo IP, cookie HttpOnly de dispositivo e fingerprint do aparelho
  const checks: Promise<{ matchedBy: string; reason: string } | null>[] = [];

  if (ids.ipHash) {
    checks.push(
      Promise.resolve(
        supabaseAdmin
          .from('shop_bans')
          .select('reason')
          .eq('owner_id', ownerId)
          .eq('is_active', true)
          .contains('ip_hashes', [ids.ipHash])
          .limit(1)
          .maybeSingle()
      ).then(({ data }) => (data ? { matchedBy: 'ip', reason: data.reason } : null))
    );
  }

  if (ids.deviceTokenHash) {
    checks.push(
      Promise.resolve(
        supabaseAdmin
          .from('shop_bans')
          .select('reason')
          .eq('owner_id', ownerId)
          .eq('is_active', true)
          .eq('device_token_hash', ids.deviceTokenHash)
          .limit(1)
          .maybeSingle()
      ).then(({ data }) => (data ? { matchedBy: 'device_cookie', reason: data.reason } : null))
    );
  }

  if (ids.deviceFpHash) {
    checks.push(
      Promise.resolve(
        supabaseAdmin
          .from('shop_bans')
          .select('reason')
          .eq('owner_id', ownerId)
          .eq('is_active', true)
          .eq('device_fp_hash', ids.deviceFpHash)
          .limit(1)
          .maybeSingle()
      ).then(({ data }) => (data ? { matchedBy: 'fingerprint', reason: data.reason } : null))
    );
  }

  if (checks.length === 0) return { banned: false };

  const results = await Promise.all(checks);
  const hit = results.find(Boolean);
  if (hit) {
    return { banned: true, reason: hit.reason, matchedBy: hit.matchedBy };
  }
  return { banned: false };
}
