/* Lycoris Garden VR — Production-Safe Service Worker (PWA) */
const CACHE_NAME = 'lycoris-pwa-v3';
const STATIC_PRECACHE = [
  '/offline.html',
  '/icons/icon-192.png?v=2',
  '/icons/icon-512.png?v=2',
  '/icons/admin-192.png?v=2',
  '/icons/admin-512.png?v=2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // NUNCA intercepta APIs (autenticação, check-in, saldos, PIX), manifestos PWA nem Overlays OBS
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/overlay/') ||
    url.pathname.endsWith('.webmanifest') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  // Navegações de página: Network-First com fallback elegante para offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match('/offline.html');
        return (
          cached ||
          new Response('Sem conexão com a internet.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
    return;
  }

  // Ativos estáticos locais (ícones e imagens): Stale-While-Revalidate
  const isStaticAsset =
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname === '/favicon.png' ||
    url.pathname === '/icon.png' ||
    url.pathname === '/apple-icon.png';

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((resp) => {
            if (resp && resp.ok && resp.type === 'basic') {
              const clone = resp.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, clone)).catch(() => {});
            }
            return resp;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
