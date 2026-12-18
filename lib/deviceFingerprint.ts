"use client";

const LS_CLIENT_TOKEN_KEY = 'lycoris_giveaway_client_id_v1';
const IDB_NAME = 'lycoris_guard_db';
const IDB_STORE = 'kv';

function openGuardDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openGuardDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, val: string): Promise<void> {
  const db = await openGuardDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// Mantém o mesmo client_token sincronizado entre localStorage e IndexedDB:
// se o usuário apagar apenas cookies ou apenas localStorage, o outro restaura o token.
export async function getOrCreatePersistentClientToken(): Promise<string> {
  if (typeof window === 'undefined') return '';
  let fromLs: string | null = null;
  try {
    fromLs = window.localStorage.getItem(LS_CLIENT_TOKEN_KEY);
  } catch {
    fromLs = null;
  }
  const fromIdb = await idbGet(LS_CLIENT_TOKEN_KEY);

  const token =
    (fromLs && fromLs.length >= 16 ? fromLs : null) ||
    (fromIdb && fromIdb.length >= 16 ? fromIdb : null) ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `ct_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`);

  try {
    if (fromLs !== token) window.localStorage.setItem(LS_CLIENT_TOKEN_KEY, token);
  } catch {
    // ignora modo privado restrito
  }
  if (fromIdb !== token) {
    await idbSet(LS_CLIENT_TOKEN_KEY, token);
  }
  return token;
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#E11D48';
    ctx.fillRect(8, 6, 90, 22);
    ctx.fillStyle = '#DAAF37';
    ctx.fillText('LycorisGarden🌸2026!', 12, 10);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.beginPath();
    ctx.arc(190, 24, 16, 0, Math.PI * 1.5);
    ctx.stroke();
    return canvas.toDataURL().slice(-96);
  } catch {
    return 'canvas-err';
  }
}

function getWebGlSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
      const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      return `${vendor}|${renderer}`;
    }
    return String(gl.getParameter(gl.RENDERER) || 'webgl');
  } catch {
    return 'webgl-err';
  }
}

function fnv1aHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// Gera assinatura determinística do hardware/navegador (funciona até em aba anônima + 4G)
export async function computeDeviceFingerprint(): Promise<string> {
  if (typeof window === 'undefined') return '';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const signals = [
    getCanvasSignature(),
    getWebGlSignature(),
    `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
    String(Math.round((window.devicePixelRatio || 1) * 100)),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    nav.language || '',
    String(nav.hardwareConcurrency || 0),
    String(nav.deviceMemory || 0),
    String(nav.maxTouchPoints || 0),
    nav.platform || '',
  ].join('||');

  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = new TextEncoder().encode(signals);
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback abaixo
  }
  return `fp_${fnv1aHash(signals)}_${fnv1aHash(signals.split('').reverse().join(''))}`;
}

export const collectDeviceFingerprint = computeDeviceFingerprint;
