#!/usr/bin/env node
/**
 * Lycoris Garden VR — Automated QA, Security & Multi-Tenant Audit Script
 * Read-only audit: inspects API routes, CSP/WebKit safety, and live production endpoints.
 * Usage: node scripts/qa-audit.mjs [--base-url=https://lycorisgardenvr.vercel.app]
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const baseUrlArg = args.find((a) => a.startsWith('--base-url='));
const BASE_URL = (
  baseUrlArg?.split('=')[1] ||
  process.env.QA_BASE_URL ||
  'https://lycorisgardenvr.vercel.app'
).replace(/\/+$/, '');
const SKIP_LIVE = args.includes('--skip-live');

const findings = {
  critical: [],
  warning: [],
  pass: [],
};

function addFinding(level, area, message, detail = '') {
  findings[level].push({ area, message, detail });
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
      walkFiles(full, predicate, out);
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Static API Multi-Tenant & Sensitive Field Audit
// ---------------------------------------------------------------------------
function auditApiRoutes() {
  const apiDir = path.join(ROOT, 'app', 'api');
  const routes = walkFiles(apiDir, (f) => f.endsWith('route.ts'));

  const TENANT_TABLES = [
    'points_shop_items',
    'points_shop_redemptions',
    'points_shop_config',
    'points_shop_feedbacks',
    'supporter_points',
    'supporter_accounts',
    'points_transfers',
    'points_ledger',
    'pix_messages',
    'wheel_configs',
    'wheel_spins',
  ];

  const PUBLIC_SENSITIVE_COLUMNS = [
    'password_hash',
    'session_token',
    'delivery_code',
    'reset_code',
    'link_code',
  ];

  // Routes intentionally public (or authenticated via unique token/webhook/key)
  const PUBLIC_OR_WEBHOOK_ROUTES = new Set([
    'app/api/auth/route.ts',
    'app/api/comments/route.ts',
    'app/api/events/route.ts',
    'app/api/gallery/route.ts',
    'app/api/gallery/submissions/route.ts',
    'app/api/giveaways/entries/route.ts',
    'app/api/giveaways/route.ts',
    'app/api/giveaways/spin/route.ts',
    'app/api/homepage/route.ts',
    'app/api/overlays/alerts/route.ts',
    'app/api/overlays/goals/route.ts',
    'app/api/overlays/points-rank/route.ts',
    'app/api/overlays/supporters/route.ts',
    'app/api/overlays/timers/route.ts',
    'app/api/pix-messages/webhook/route.ts',
    'app/api/points/shop/public/route.ts',
    'app/api/points/wallet/login/route.ts',
    'app/api/points/wallet/logout/route.ts',
    'app/api/points/wallet/register/route.ts',
    'app/api/points/wallet/reset-password/route.ts',
    'app/api/polls/route.ts',
    'app/api/polls/vote/route.ts',
    'app/api/registrations/route.ts',
    'app/api/sawvr/route.ts',
    'app/api/stats/route.ts',
    'app/api/stores/route.ts',
    'app/api/supporters/applications/route.ts',
    'app/api/supporters/applications/upload/route.ts',
    'app/api/supporters/route.ts',
    'app/api/tiktok/webhook/route.ts',
    'app/api/wheels/webhook/[id]/route.ts',
  ]);

  let tenantRoutesChecked = 0;
  let unguardedTenantRoutes = 0;
  let publicLeakIssues = 0;

  for (const file of routes) {
    const rel = path.relative(ROOT, file);
    const src = fs.readFileSync(file, 'utf8');

    const touchesTenantTable = TENANT_TABLES.some((t) => src.includes(`'${t}'`) || src.includes(`"${t}"`));
    const hasOwnerScope = /\b(owner_id|created_by_id|ownerId)\b/.test(src);
    const hasAuthCheck =
      /\b(requireAdmin|getAdminSession|verifyAdmin|isMaster|canManage|resolveAuthenticatedSupporter|verifyWebhook|x-webhook|webhook_secret)\b/.test(
        src
      );

    if (touchesTenantTable) {
      tenantRoutesChecked++;
      if (!hasOwnerScope) {
        unguardedTenantRoutes++;
        addFinding(
          'warning',
          'Multi-Tenant API',
          `Rota toca tabela multi-tenant sem referência explícita a owner_id/created_by_id`,
          rel
        );
      }
      if (!PUBLIC_OR_WEBHOOK_ROUTES.has(rel) && !hasAuthCheck) {
        addFinding(
          'critical',
          'Auth API',
          `Rota não-pública toca tabela multi-tenant sem guarda de autenticação detectada`,
          rel
        );
      }
    }

    // Check public shop / overlay routes do not query sensitive columns
    if (rel.includes('/public/') || rel.includes('/overlays/')) {
      for (const col of PUBLIC_SENSITIVE_COLUMNS) {
        if (src.includes(col)) {
          publicLeakIssues++;
          addFinding(
            'critical',
            'Exposição Pública',
            `Rota pública referencia coluna sensível "${col}"`,
            rel
          );
        }
      }
    }
  }

  addFinding(
    'pass',
    'Auditoria Estática de APIs',
    `${routes.length} rotas analisadas (${tenantRoutesChecked} rotas multi-tenant verificadas; ${unguardedTenantRoutes} alerta(s), ${publicLeakIssues} vazamento(s)).`
  );
}

// ---------------------------------------------------------------------------
// 2. CSP, Headers & iOS WebKit Safety Audit
// ---------------------------------------------------------------------------
function auditCspAndWebKit() {
  const nextConfigPath = path.join(ROOT, 'next.config.mjs');
  if (fs.existsSync(nextConfigPath)) {
    const cfg = fs.readFileSync(nextConfigPath, 'utf8');
    if (cfg.includes('wss://*.supabase.co')) {
      addFinding('pass', 'CSP / iOS Safari', 'next.config.mjs permite wss://*.supabase.co em connect-src.');
    } else {
      addFinding(
        'critical',
        'CSP / iOS Safari',
        'next.config.mjs não libera wss://*.supabase.co em connect-src (causa crash no iOS WebKit).',
        'next.config.mjs'
      );
    }
  }

  const supabaseLibPath = path.join(ROOT, 'lib', 'supabase.ts');
  if (fs.existsSync(supabaseLibPath)) {
    const supa = fs.readFileSync(supabaseLibPath, 'utf8');
    if (supa.includes('persistSession: false')) {
      addFinding('pass', 'Supabase Client', 'lib/supabase.ts desativa persistSession no browser (seguro para modo privado/iOS).');
    } else {
      addFinding('warning', 'Supabase Client', 'lib/supabase.ts não define persistSession: false no cliente público.', 'lib/supabase.ts');
    }
  }

  // Check for behavior: 'instant' (breaks older Safari/iOS WebKit)
  const uiFiles = [
    ...walkFiles(path.join(ROOT, 'app'), (f) => f.endsWith('.ts') || f.endsWith('.tsx')),
    ...walkFiles(path.join(ROOT, 'components'), (f) => f.endsWith('.ts') || f.endsWith('.tsx')),
  ];
  const instantScrollHits = [];
  for (const f of uiFiles) {
    const src = fs.readFileSync(f, 'utf8');
    if (/behavior\s*:\s*['"]instant['"]/.test(src)) {
      instantScrollHits.push(path.relative(ROOT, f));
    }
  }
  if (instantScrollHits.length > 0) {
    addFinding(
      'warning',
      'Compatibilidade iOS Safari',
      `Uso de scrollTo({ behavior: 'instant' }) encontrado em ${instantScrollHits.length} arquivo(s)`,
      instantScrollHits.join(', ')
    );
  } else {
    addFinding('pass', 'Compatibilidade iOS Safari', 'Nenhum uso incompatível de behavior: "instant" encontrado.');
  }
}

// ---------------------------------------------------------------------------
// 3. Live Production Endpoint, Auth Gate & Data Leakage Checks
// ---------------------------------------------------------------------------
async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetch(url, {
      ...options,
      redirect: 'follow',
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      ms: Date.now() - start,
      headers: res.headers,
      text,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function auditLiveProduction() {
  if (SKIP_LIVE) {
    addFinding('warning', 'Testes ao Vivo', 'Testes HTTP em produção ignorados via --skip-live.');
    return;
  }

  const publicPages = [
    '/',
    '/lojas',
    '/apoiadores',
    '/galeria',
    '/admin',
    '/loja-pontos/lycoris',
  ];

  for (const route of publicPages) {
    const url = `${BASE_URL}${route}`;
    try {
      const res = await fetchWithTimeout(url);
      if (res.status !== 200) {
        addFinding('critical', 'Páginas Públicas', `${route} retornou HTTP ${res.status}`, `${res.ms}ms`);
        continue;
      }
      if (res.text.includes('Application error: a client-side exception') || res.text.includes('NEXT_HTTP_ERROR_FALLBACK')) {
        addFinding('critical', 'Páginas Públicas', `${route} renderizou página de erro do Next.js`, `${res.ms}ms`);
        continue;
      }
      if (route === '/loja-pontos/lycoris') {
        const csp = res.headers.get('content-security-policy') || '';
        if (!csp.includes('wss://*.supabase.co')) {
          addFinding(
            'critical',
            'CSP em Produção',
            'Header Content-Security-Policy de /loja-pontos/lycoris não contém wss://*.supabase.co',
            csp.slice(0, 180)
          );
        } else {
          addFinding('pass', 'CSP em Produção', 'Header CSP em /loja-pontos/lycoris libera wss://*.supabase.co.');
        }
      }
      if (res.ms > 4000) {
        addFinding('warning', 'Performance', `${route} demorou ${res.ms}ms para responder`, url);
      } else {
        addFinding('pass', 'Páginas Públicas', `${route} OK (HTTP 200, ${res.ms}ms).`);
      }
    } catch (err) {
      addFinding('critical', 'Páginas Públicas', `Falha ao acessar ${route}: ${err?.message || err}`, url);
    }
  }

  // Public Shop JSON + Sensitive Data Leak Check
  try {
    const shopRes = await fetchWithTimeout(`${BASE_URL}/api/points/shop/public?key=lycoris`);
    if (shopRes.status !== 200) {
      addFinding('critical', 'API Loja Pública', `/api/points/shop/public?key=lycoris retornou HTTP ${shopRes.status}`);
    } else {
      const forbiddenKeys = ['delivery_code', 'password_hash', 'session_token', 'reset_code', 'link_code', 'webhook_secret'];
      const leaked = forbiddenKeys.filter((k) => shopRes.text.includes(`"${k}"`));
      if (leaked.length > 0) {
        addFinding(
          'critical',
          'Vazamento de Dados',
          `API pública da loja expôs campos sensíveis: ${leaked.join(', ')}`,
          '/api/points/shop/public?key=lycoris'
        );
      } else {
        const parsed = JSON.parse(shopRes.text);
        addFinding(
          'pass',
          'API Loja Pública',
          `/api/points/shop/public OK (${parsed?.items?.length ?? 0} itens, ${parsed?.ranking?.length ?? 0} no ranking, 0 campos sensíveis expostos).`
        );
      }
    }
  } catch (err) {
    addFinding('critical', 'API Loja Pública', `Erro ao validar /api/points/shop/public: ${err?.message || err}`);
  }

  // Unauthenticated Wallet Me MUST NOT leak redemptions/ledger
  try {
    const meRes = await fetchWithTimeout(`${BASE_URL}/api/points/wallet/me?key=lycoris`);
    const json = JSON.parse(meRes.text || '{}');
    if (meRes.status === 200 && json.authenticated === false && Array.isArray(json.redemptions) && json.redemptions.length === 0) {
      addFinding('pass', 'Auth Carteira', '/api/points/wallet/me bloqueia dados sem sessão (authenticated: false, 0 resgates).');
    } else {
      addFinding(
        'critical',
        'Auth Carteira',
        `Resposta inesperada sem autenticação em /api/points/wallet/me (HTTP ${meRes.status})`,
        meRes.text.slice(0, 200)
      );
    }
  } catch (err) {
    addFinding('critical', 'Auth Carteira', `Erro ao testar /api/points/wallet/me: ${err?.message || err}`);
  }

  // Protected Admin & Wallet Mutation Endpoints MUST reject unauthenticated requests (401/403)
  const protectedChecks = [
    { method: 'GET', path: '/api/points/shop' },
    { method: 'GET', path: '/api/points' },
    { method: 'GET', path: '/api/points/accounts' },
    { method: 'GET', path: '/api/pix-messages' },
    { method: 'GET', path: '/api/access' },
    { method: 'GET', path: '/api/moderation' },
    { method: 'POST', path: '/api/points/shop', body: { action: 'reorder_items', ordered_ids: ['test'] } },
    { method: 'POST', path: '/api/points/wallet/redeem', body: { shop_key: 'lycoris', item_id: 'test' } },
    { method: 'POST', path: '/api/points/wallet/transfer', body: { shop_key: 'lycoris', to_supporter_id: 'test', amount: 1 } },
    { method: 'POST', path: '/api/points/wallet/checkin', body: { shop_key: 'lycoris' } },
  ];

  let authPassed = 0;
  for (const chk of protectedChecks) {
    try {
      const res = await fetchWithTimeout(`${BASE_URL}${chk.path}`, {
        method: chk.method,
        headers: chk.body ? { 'Content-Type': 'application/json' } : undefined,
        body: chk.body ? JSON.stringify(chk.body) : undefined,
      });
      if (res.status === 401 || res.status === 403) {
        authPassed++;
      } else {
        addFinding(
          'critical',
          'Bloqueio de Autenticação',
          `${chk.method} ${chk.path} aceitou requisição sem login (HTTP ${res.status}, esperado 401/403)!`,
          res.text.slice(0, 160)
        );
      }
    } catch (err) {
      addFinding('warning', 'Bloqueio de Autenticação', `Falha de rede ao testar ${chk.method} ${chk.path}: ${err?.message || err}`);
    }
  }
  addFinding(
    'pass',
    'Bloqueio de Autenticação',
    `${authPassed}/${protectedChecks.length} rotas protegidas (admin + carteira) rejeitaram corretamente acessos sem sessão.`
  );
}

// ---------------------------------------------------------------------------
// 4. Authenticated Live Multi-Tenant Isolation & Internal Admin API Audit
//    (Activated when QA_ADMIN_PASSWORD env var is provided — never hardcoded!)
// ---------------------------------------------------------------------------
function collectOwnerViolations(payload, expectedOwnerId, pathPrefix = '') {
  const violations = [];
  const visit = (node, p) => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => visit(item, `${p}[${i}]`));
      return;
    }
    if (node && typeof node === 'object') {
      if (typeof node.owner_id === 'string' && node.owner_id !== expectedOwnerId) {
        violations.push(`${p}.owner_id=${node.owner_id} (esperado ${expectedOwnerId})`);
      }
      if (
        typeof node.created_by_id === 'string' &&
        node.created_by_id.trim() !== '' &&
        node.created_by_id !== expectedOwnerId
      ) {
        violations.push(`${p}.created_by_id=${node.created_by_id} (esperado ${expectedOwnerId})`);
      }
      for (const [k, v] of Object.entries(node)) {
        if (v && typeof v === 'object') visit(v, p ? `${p}.${k}` : k);
      }
    }
  };
  visit(payload, pathPrefix);
  return violations;
}

async function auditAuthenticatedAdminIsolation() {
  const adminPassword = (process.env.QA_ADMIN_PASSWORD || '').trim();
  if (!adminPassword || SKIP_LIVE) {
    return;
  }

  let token = '';
  let accountId = '';
  let isMaster = false;
  let label = '';

  try {
    const loginRes = await fetchWithTimeout(`${BASE_URL}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminPassword }),
    });
    const loginJson = JSON.parse(loginRes.text || '{}');
    if (loginRes.status !== 200 || !loginJson?.authenticated || !loginJson?.token) {
      addFinding(
        'critical',
        'Login Admin QA',
        `Falha ao autenticar conta de testes em POST /api/auth (HTTP ${loginRes.status})`,
        loginJson?.message || loginRes.text.slice(0, 140)
      );
      return;
    }
    token = String(loginJson.token);
    accountId = String(loginJson.accountId || 'master');
    isMaster = Boolean(loginJson.isMaster);
    label = String(loginJson.label || accountId);
    addFinding(
      'pass',
      'Login Admin QA',
      `Conta de testes autenticada (${label}, accountId=${accountId}, isMaster=${isMaster}).`
    );
  } catch (err) {
    addFinding('critical', 'Login Admin QA', `Erro ao autenticar conta QA: ${err?.message || err}`);
    return;
  }

  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'x-admin-token': token,
  };

  // Master-only access checks:
  // 1) GET /api/access for non-master MUST NOT expose level2Password or other accounts
  // 2) PUT /api/access MUST reject non-master tokens (401/403)
  if (!isMaster) {
    try {
      const getAcc = await fetchWithTimeout(`${BASE_URL}/api/access`, { headers: authHeaders });
      const getAccJson = JSON.parse(getAcc.text || '{}');
      const leakedMaster =
        'level2Password' in getAccJson || 'accounts' in getAccJson || getAccJson.isMaster === true;
      if (getAcc.status === 200 && !leakedMaster) {
        addFinding(
          'pass',
          'Isolamento de Privilégio',
          'GET /api/access retorna apenas myModules da própria conta (sem expor level2Password ou outras contas).'
        );
      } else {
        addFinding(
          'critical',
          'Isolamento de Privilégio',
          `GET /api/access expôs dados restritos do Admin Principal para conta não-master (${accountId})!`,
          getAcc.text.slice(0, 180)
        );
      }
    } catch (err) {
      addFinding('warning', 'Isolamento de Privilégio', `Erro ao testar GET /api/access: ${err?.message || err}`);
    }

    try {
      const putAcc = await fetchWithTimeout(`${BASE_URL}/api/access`, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (putAcc.status === 401 || putAcc.status === 403) {
        addFinding(
          'pass',
          'Isolamento de Privilégio',
          `PUT /api/access rejeitou corretamente conta não-master (HTTP ${putAcc.status}).`
        );
      } else {
        addFinding(
          'critical',
          'Isolamento de Privilégio',
          `Conta não-master (${accountId}) conseguiu chamar PUT /api/access (HTTP ${putAcc.status})!`,
          putAcc.text.slice(0, 160)
        );
      }
    } catch (err) {
      addFinding('warning', 'Isolamento de Privilégio', `Erro ao testar PUT /api/access: ${err?.message || err}`);
    }
  }

  // Tenant-scoped internal admin APIs: verify 200 (or 403 if module disabled) AND ZERO cross-tenant records!
  const tenantEndpoints = [
    '/api/points',
    '/api/points/shop',
    '/api/points/accounts',
    '/api/pix-messages',
    '/api/wheels?admin=1',
    '/api/overlays/goals?admin=1&nosync=1',
    '/api/overlays/alerts?admin=1',
    '/api/overlays/timers?admin=1',
    '/api/overlays/supporters?admin=1',
    '/api/overlays/points-rank?admin=1',
    '/api/giveaways?admin=1',
    '/api/polls?admin=1',
    '/api/tiktok',
  ];

  let okCount = 0;
  let restrictedCount = 0;
  let crossTenantHits = 0;

  for (const ep of tenantEndpoints) {
    try {
      const res = await fetchWithTimeout(`${BASE_URL}${ep}`, { headers: authHeaders });
      if (res.status === 403) {
        restrictedCount++;
        continue;
      }
      if (res.status !== 200) {
        addFinding(
          'warning',
          'APIs Internas Admin',
          `GET ${ep} retornou HTTP ${res.status} para conta QA (${accountId})`,
          res.text.slice(0, 140)
        );
        continue;
      }
      okCount++;
      let parsed = null;
      try {
        parsed = JSON.parse(res.text);
      } catch {
        continue;
      }
      if (!isMaster) {
        const violations = collectOwnerViolations(parsed, accountId, ep);
        if (violations.length > 0) {
          crossTenantHits += violations.length;
          addFinding(
            'critical',
            'Vazamento Multi-Tenant AO VIVO',
            `GET ${ep} retornou ${violations.length} registro(s) de OUTRO dono para a conta ${accountId}!`,
            violations.slice(0, 5).join(' | ')
          );
        }
      }
    } catch (err) {
      addFinding('warning', 'APIs Internas Admin', `Falha ao consultar ${ep}: ${err?.message || err}`);
    }
  }

  if (crossTenantHits === 0) {
    addFinding(
      'pass',
      'Isolamento Multi-Tenant AO VIVO',
      `${okCount} APIs internas acessadas (${restrictedCount} bloqueadas por permissão de módulo) — ZERO registros vazados de outras contas para "${label}".`
    );
  }
}

// ---------------------------------------------------------------------------
// Main Runner
// ---------------------------------------------------------------------------
async function main() {
  auditApiRoutes();
  auditCspAndWebKit();
  await auditLiveProduction();
  await auditAuthenticatedAdminIsolation();

  console.log('\n=== LYCORIS GARDEN VR — QA & SECURITY AUDIT ===');
  console.log(`Target: ${BASE_URL}`);
  console.log(
    `Summary: ${findings.critical.length} critical | ${findings.warning.length} warning | ${findings.pass.length} pass\n`
  );

  if (findings.critical.length > 0) {
    console.log('--- CRITICAL ---');
    for (const f of findings.critical) {
      console.log(`[CRITICAL] (${f.area}) ${f.message}${f.detail ? ` :: ${f.detail}` : ''}`);
    }
    console.log('');
  }
  if (findings.warning.length > 0) {
    console.log('--- WARNING ---');
    for (const f of findings.warning) {
      console.log(`[WARNING] (${f.area}) ${f.message}${f.detail ? ` :: ${f.detail}` : ''}`);
    }
    console.log('');
  }
  console.log('--- PASS ---');
  for (const f of findings.pass) {
    console.log(`[PASS] (${f.area}) ${f.message}`);
  }

  process.exit(findings.critical.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('QA audit crashed:', err);
  process.exit(2);
});
