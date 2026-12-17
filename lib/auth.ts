import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { AdminAccessConfig, AdminAccount, AdminModuleKey } from '@/lib/types';

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 horas
// IMPORTANTE: Configuracoes sensiveis (senhas e permissoes) ficam em bucket PRIVADO (public: false),
// nunca no bucket publico 'lycoris-media'.
const PRIVATE_BUCKET_NAME = 'lycoris-private';
const LEGACY_PUBLIC_BUCKET = 'lycoris-media';
const ACCESS_CONFIG_PATH = 'settings/admin-access.json';
const CONFIG_CACHE_TTL_MS = 3000;

export const ALL_MODULE_KEYS: AdminModuleKey[] = [
  'events',
  'gallery',
  'registrations',
  'polls',
  'giveaways',
  'wheels',
  'pix_messages',
  'points',
  'overlays',
  'chat_commands',
  'supporters',
  'stats',
  'homepage',
  'sawvr',
  'submissions',
  'comments',
  'users',
];

export function buildModules(
  source?: Partial<Record<string, unknown>> | null,
  fallback = false
): Record<AdminModuleKey, boolean> {
  const out = {} as Record<AdminModuleKey, boolean>;
  for (const key of ALL_MODULE_KEYS) {
    const v = source ? source[key] : undefined;
    out[key] = v === undefined ? fallback : Boolean(v);
  }
  let hasExplicitStoreKey = false;
  if (source && typeof source === 'object') {
    for (const [k, v] of Object.entries(source)) {
      if (k.startsWith('store:') && k.length > 6 && k.length < 80) {
        hasExplicitStoreKey = true;
        out[k as AdminModuleKey] = Boolean(v);
      }
    }
  }
  if (fallback) {
    out['store:sawvr'] = true;
  } else if (!hasExplicitStoreKey && out.sawvr) {
    // Migração automática: contas antigas com 'sawvr' liberado ganham acesso individual à loja 'store:sawvr'
    out['store:sawvr'] = true;
  }
  return out;
}

export const DEFAULT_ACCOUNT_MODULES: Record<AdminModuleKey, boolean> = {
  ...buildModules(null, false),
  events: true,
  gallery: true,
  registrations: true,
};

function getEnvMasterPassword(): string {
  return String(process.env.MASTER_ADMIN_PASSWORD || '').trim();
}

// Em desenvolvimento sem env vars configuradas, gera um segredo aleatório efêmero (nunca usa segredo hardcoded no código)
const EPHEMERAL_FALLBACK_SECRET = randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const secretBase =
    process.env.ADMIN_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.MASTER_ADMIN_PASSWORD ||
    EPHEMERAL_FALLBACK_SECRET;
  return `${secretBase}::lycoris-hmac-v4`;
}

let cachedAccessConfig: AdminAccessConfig = {
  level2Password: getEnvMasterPassword(),
  level2PasswordVersion: 1,
  accounts: [],
};
let cacheLoadedAt = 0;
let privateBucketReady = false;

async function ensurePrivateBucket(): Promise<void> {
  if (privateBucketReady || !isSupabaseConfigured || !supabaseAdmin) return;
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    const exists = buckets?.some((b) => b.name === PRIVATE_BUCKET_NAME);
    const opts = {
      public: false,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ['application/json'],
    };
    if (!exists) {
      await supabaseAdmin.storage.createBucket(PRIVATE_BUCKET_NAME, opts);
    } else {
      await supabaseAdmin.storage.updateBucket(PRIVATE_BUCKET_NAME, opts);
    }
    privateBucketReady = true;
  } catch {
    // Ignora erro se ja existir
  }
}

function normalizeAccount(raw: any): AdminAccount | null {
  const password = String(raw?.password || '').trim();
  if (password.length < 3) return null;
  const pv = Math.max(1, Math.trunc(Number(raw?.password_version || 1) || 1));
  return {
    id: String(raw?.id || crypto.randomUUID()),
    label: String(raw?.label || 'Acesso').trim().slice(0, 60) || 'Acesso',
    password,
    modules: buildModules(raw?.modules, false),
    password_changed_by_user: Boolean(raw?.password_changed_by_user),
    password_version: pv,
    created_at: raw?.created_at || new Date().toISOString(),
  };
}

// Converte o formato antigo (senha nível 1 global + extras) para contas individuais
function migrateLegacyConfig(parsed: any): AdminAccount[] {
  const legacyModules = buildModules(parsed?.level1Modules, false);
  const extras: any[] = Array.isArray(parsed?.extraPasswords) ? parsed.extraPasswords : [];
  const accounts: AdminAccount[] = [];
  for (const extra of extras) {
    const acc = normalizeAccount({
      id: extra?.id,
      label: extra?.label,
      password: extra?.password,
      created_at: extra?.created_at,
      modules: Number(extra?.level) === 2 ? buildModules(null, true) : legacyModules,
    });
    if (acc) accounts.push(acc);
  }
  return accounts;
}

export async function getAdminAccessConfig(): Promise<AdminAccessConfig> {
  if (isSupabaseConfigured && supabaseAdmin) {
    if (Date.now() - cacheLoadedAt < CONFIG_CACHE_TTL_MS) return cachedAccessConfig;
    try {
      await ensurePrivateBucket();
      let { data, error } = await supabaseAdmin.storage
        .from(PRIVATE_BUCKET_NAME)
        .download(ACCESS_CONFIG_PATH);

      // Migracao transparente caso ainda exista no bucket publico antigo
      if (error || !data) {
        const legacy = await supabaseAdmin.storage
          .from(LEGACY_PUBLIC_BUCKET)
          .download(ACCESS_CONFIG_PATH);
        if (!legacy.error && legacy.data) {
          const rawText = await legacy.data.text();
          await supabaseAdmin.storage
            .from(PRIVATE_BUCKET_NAME)
            .upload(ACCESS_CONFIG_PATH, Buffer.from(rawText, 'utf-8'), {
              contentType: 'application/json',
              cacheControl: '0',
              upsert: true,
            });
          await supabaseAdmin.storage.from(LEGACY_PUBLIC_BUCKET).remove([ACCESS_CONFIG_PATH]);
          data = new Blob([rawText], { type: 'application/json' }) as any;
        }
      }

      if (data) {
        const parsed = JSON.parse(await data.text());
        if (parsed && typeof parsed === 'object') {
          const accounts: AdminAccount[] = Array.isArray(parsed.accounts)
            ? (parsed.accounts.map(normalizeAccount).filter(Boolean) as AdminAccount[])
            : migrateLegacyConfig(parsed);

          cachedAccessConfig = {
            level2Password:
              String(parsed.level2Password || '').trim() || getEnvMasterPassword(),
            level2PasswordVersion: Math.max(
              1,
              Math.trunc(Number(parsed.level2PasswordVersion || 1) || 1)
            ),
            accounts,
          };
          cacheLoadedAt = Date.now();
          return cachedAccessConfig;
        }
      }
    } catch {
      // Usa configuracao padrao se o arquivo ainda nao existir
    }
  }
  return cachedAccessConfig;
}

export async function saveAdminAccessConfig(
  next: AdminAccessConfig
): Promise<AdminAccessConfig> {
  const sanitized: AdminAccessConfig = {
    level2Password: String(next.level2Password || '').trim() || getEnvMasterPassword(),
    level2PasswordVersion: Math.max(
      1,
      Math.trunc(Number(next.level2PasswordVersion || 1) || 1)
    ),
    accounts: (Array.isArray(next.accounts) ? next.accounts : [])
      .map(normalizeAccount)
      .filter(Boolean) as AdminAccount[],
  };

  cachedAccessConfig = sanitized;
  cacheLoadedAt = Date.now();

  if (isSupabaseConfigured && supabaseAdmin) {
    await ensurePrivateBucket();
    const buffer = Buffer.from(JSON.stringify(sanitized, null, 2), 'utf-8');
    await supabaseAdmin.storage
      .from(PRIVATE_BUCKET_NAME)
      .upload(ACCESS_CONFIG_PATH, buffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true,
      });
    await supabaseAdmin.storage
      .from(LEGACY_PUBLIC_BUCKET)
      .remove([ACCESS_CONFIG_PATH])
      .catch(() => {});
  }

  return sanitized;
}

function sign(payload: string, secret = getSigningSecret()): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// ============================================================================
// RATE LIMIT EM MEMÓRIA (por IP + rota) contra brute-force, flood e DoS
// ============================================================================
interface RateLimitEntry {
  count: number;
  resetAt: number;
}
const rateLimitStore = new Map<string, RateLimitEntry>();

// Prioriza headers definidos pela borda confiável (Vercel / Cloudflare) para evitar spoofing de X-Forwarded-For
export function getClientIp(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) return vercelIp.split(',')[0].trim();

  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();

  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();

  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();

  return 'unknown-ip';
}

export function checkRateLimit(
  request: Request,
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const ip = getClientIp(request);
  const key = `${bucketKey}:${ip}`;

  if (rateLimitStore.size > 5000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (v.resetAt <= now) rateLimitStore.delete(k);
    }
  }

  const current = rateLimitStore.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (current.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function tooManyRequests(retryAfterSec = 60) {
  return new Response(
    JSON.stringify({
      error: `Muitas tentativas consecutivas. Aguarde ${retryAfterSec}s antes de tentar novamente.`,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfterSec),
      },
    }
  );
}

// ============================================================================
// LOGIN: senha mestra (acesso total) OU senha de uma conta individual
// ============================================================================
export async function verifyAdminCredentials(password: string): Promise<{
  authenticated: boolean;
  isMaster: boolean;
  accountId: string;
  passwordVersion: number;
  label?: string;
  modules: Record<AdminModuleKey, boolean>;
}> {
  const config = await getAdminAccessConfig();
  const input = typeof password === 'string' ? password : '';
  const none = buildModules(null, false);

  if (!input) {
    return { authenticated: false, isMaster: false, accountId: '', passwordVersion: 1, modules: none };
  }

  if (config.level2Password && safeEqual(input, config.level2Password)) {
    return {
      authenticated: true,
      isMaster: true,
      accountId: 'master',
      passwordVersion: config.level2PasswordVersion || 1,
      label: 'Administrador Principal',
      modules: buildModules(null, true),
    };
  }

  for (const acc of config.accounts) {
    if (acc.password && safeEqual(input, acc.password)) {
      return {
        authenticated: true,
        isMaster: false,
        accountId: acc.id,
        passwordVersion: acc.password_version || 1,
        label: acc.label,
        modules: acc.modules,
      };
    }
  }

  return { authenticated: false, isMaster: false, accountId: '', passwordVersion: 1, modules: none };
}

// ============================================================================
// TOKENS: o token carrega o ID da conta e a versão da senha (exp.idBase64.pv.assinatura)
// ============================================================================
export function createAdminToken(accountId = 'master', passwordVersion = 1): string {
  const exp = String(Date.now() + TOKEN_TTL_MS);
  const id = Buffer.from(accountId, 'utf-8').toString('base64url');
  const pv = String(Math.max(1, Math.trunc(passwordVersion || 1)));
  const payload = `${exp}.${id}.${pv}`;
  return `${payload}.${sign(payload)}`;
}

export function createMasterToken(passwordVersion = 1): string {
  const exp = String(Date.now() + TOKEN_TTL_MS);
  const pv = String(Math.max(1, Math.trunc(passwordVersion || 1)));
  return `${exp}.${pv}.${sign(`master:${exp}:${pv}`)}`;
}

function parseAdminToken(request: Request): { accountId: string; passwordVersion: number } | null {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const parts = token.split('.');

  if (parts.length === 4) {
    const [exp, id, pvStr, sig] = parts;
    if (!exp || !id || !pvStr || !sig) return null;
    if (!safeEqual(sig, sign(`${exp}.${id}.${pvStr}`))) return null;
    if (!(Number(exp) > Date.now())) return null;
    try {
      return {
        accountId: Buffer.from(id, 'base64url').toString('utf-8'),
        passwordVersion: Math.max(1, Math.trunc(Number(pvStr) || 1)),
      };
    } catch {
      return null;
    }
  }

  // Compatibilidade transitória com tokens legados (3 partes = versão 1)
  if (parts.length === 3) {
    const [exp, id, sig] = parts;
    if (!exp || !id || !sig) return null;
    if (!safeEqual(sig, sign(`${exp}.${id}`))) return null;
    if (!(Number(exp) > Date.now())) return null;
    try {
      return {
        accountId: Buffer.from(id, 'base64url').toString('utf-8'),
        passwordVersion: 1,
      };
    } catch {
      return null;
    }
  }

  return null;
}

function parseMasterToken(request: Request): { passwordVersion: number } | null {
  if (!parseAdminToken(request)) return null;
  const masterToken = request.headers.get('x-master-token') || '';
  const parts = masterToken.split('.');

  if (parts.length === 3) {
    const [exp, pvStr, sig] = parts;
    if (!exp || !pvStr || !sig) return null;
    if (!safeEqual(sig, sign(`master:${exp}:${pvStr}`))) return null;
    if (!(Number(exp) > Date.now())) return null;
    return { passwordVersion: Math.max(1, Math.trunc(Number(pvStr) || 1)) };
  }

  if (parts.length === 2) {
    const [exp, sig] = parts;
    if (!exp || !sig) return null;
    if (!safeEqual(sig, sign(`master:${exp}`))) return null;
    if (!(Number(exp) > Date.now())) return null;
    return { passwordVersion: 1 };
  }

  return null;
}

export function isAdminRequest(request: Request): boolean {
  return parseAdminToken(request) !== null;
}

export function isMasterAdminRequest(request: Request): boolean {
  return parseMasterToken(request) !== null;
}

export async function isMasterAdminSessionValid(request: Request): Promise<boolean> {
  const parsedMaster = parseMasterToken(request);
  if (!parsedMaster) return false;
  const config = await getAdminAccessConfig();
  return parsedMaster.passwordVersion === (config.level2PasswordVersion || 1);
}

export interface AdminSession {
  isMaster: boolean;
  accountId: string;
  label: string;
  modules: Record<AdminModuleKey, boolean>;
}

// Resolve a sessão atual. Se a conta foi removida OU teve a senha alterada, a sessão deixa de valer imediatamente.
export async function resolveAdminSession(request: Request): Promise<AdminSession | null> {
  const parsed = parseAdminToken(request);
  if (!parsed) return null;

  const config = await getAdminAccessConfig();
  const parsedMaster = parseMasterToken(request);
  if (parsedMaster) {
    if (parsedMaster.passwordVersion !== (config.level2PasswordVersion || 1)) {
      return null;
    }
    return {
      isMaster: true,
      accountId: parsed.accountId,
      label: 'Administrador Principal',
      modules: buildModules(null, true),
    };
  }

  const acc = config.accounts.find((a) => a.id === parsed.accountId);
  if (!acc) return null;
  if (parsed.passwordVersion !== (acc.password_version || 1)) return null;

  return {
    isMaster: false,
    accountId: acc.id,
    label: acc.label,
    modules: acc.modules,
  };
}

export async function canAccessAdminModule(
  request: Request,
  moduleKey: AdminModuleKey
): Promise<boolean> {
  const session = await resolveAdminSession(request);
  if (!session) return false;
  return session.isMaster || Boolean(session.modules[moduleKey]);
}

export async function canAccessPartnerStore(
  request: Request,
  storeId: string
): Promise<boolean> {
  const session = await resolveAdminSession(request);
  if (!session) return false;
  if (session.isMaster) return true;
  const cleanId = String(storeId || 'sawvr').trim();
  const storeKey = `store:${cleanId}` as AdminModuleKey;
  if (session.modules[storeKey] !== undefined) {
    return Boolean(session.modules[storeKey]);
  }
  return cleanId === 'sawvr' && Boolean(session.modules.sawvr);
}

export async function canAccessAnyPartnerStore(request: Request): Promise<boolean> {
  const session = await resolveAdminSession(request);
  if (!session) return false;
  if (session.isMaster) return true;
  for (const [k, v] of Object.entries(session.modules)) {
    if (k.startsWith('store:') && v) return true;
  }
  return Boolean(session.modules.sawvr);
}

export function isWebhookRequest(request: Request): boolean {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) return false;
  return safeEqual(request.headers.get('x-webhook-secret') || '', secret);
}

export function unauthorized(msg = 'Não autorizado') {
  return new Response(JSON.stringify({ error: msg }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function forbiddenMaster() {
  return new Response(
    JSON.stringify({ error: 'Acesso restrito ou módulo desativado para a sua conta.' }),
    {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

// ============================================================================
// IDENTIDADE DE COMENTÁRIOS POR IP + COOKIE ASSINADO (PREVENÇÃO DE FALSIFICAÇÃO)
// ============================================================================

export function computeIpHash(ip: string): string {
  return createHmac('sha256', `${getSigningSecret()}::ip-identity`)
    .update(String(ip || 'unknown-ip').trim())
    .digest('hex')
    .slice(0, 24);
}

export function computeIpTag(ipHash: string): string {
  return `#${String(ipHash || '000000').slice(0, 6).toUpperCase()}`;
}

export function createSignedCookieValue(purpose: string, value: string): string {
  const clean = String(value || '').trim();
  const b64 = Buffer.from(clean, 'utf-8').toString('base64url');
  const sig = sign(`${purpose}:${b64}`);
  return `${b64}.${sig}`;
}

export function verifySignedCookieValue(purpose: string, cookieVal?: string | null): string | null {
  if (!cookieVal) return null;
  const [b64, sig] = String(cookieVal).split('.');
  if (!b64 || !sig) return null;
  if (!safeEqual(sig, sign(`${purpose}:${b64}`))) return null;
  try {
    const decoded = Buffer.from(b64, 'base64url').toString('utf-8').trim();
    return decoded || null;
  } catch {
    return null;
  }
}

export function createSignedNickCookieValue(authorName: string): string {
  return createSignedCookieValue('nick', authorName);
}

export function verifySignedNickCookieValue(cookieVal?: string | null): string | null {
  return verifySignedCookieValue('nick', cookieVal);
}

export function parseCookieHeader(request: Request, name: string): string | null {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}
