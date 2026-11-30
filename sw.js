/* PiMate Daily — service worker: funzionamento offline e notifiche push.
   Ad ogni pubblicazione incrementa CACHE_VERSION per distribuire l'aggiornamento. */
const CACHE_VERSION = 'v1.1.0';
const CORE = `pimate-core-${CACHE_VERSION}`;
const RUNTIME = `pimate-runtime-${CACHE_VERSION}`;

const KATEX_FONTS = [
  'AMS-Regular', 'Caligraphic-Bold', 'Caligraphic-Regular', 'Fraktur-Bold', 'Fraktur-Regular',
  'Main-Bold', 'Main-BoldItalic', 'Main-Italic', 'Main-Regular', 'Math-BoldItalic', 'Math-Italic',
  'SansSerif-Bold', 'SansSerif-Italic', 'SansSerif-Regular', 'Script-Regular',
  'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'Typewriter-Regular'
].map((f) => `vendor/katex/fonts/KaTeX_${f}.woff2`);

const CORE_ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/style.css',
  'js/app.js',
  'js/config.js',
  'js/daily.js',
  'js/icons.js',
  'js/notifications.js',
  'js/plot.js',
  'js/render.js',
  'js/search.js',
  'js/statistics.js',
  'js/storage.js',
  'js/ui.js',
  'data/pills.json',
  'data/glossary.json',
  'widget/pimate-widget.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'vendor/katex/katex.min.css',
  'vendor/katex/katex.min.js',
  ...KATEX_FONTS
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE);
    await cache.addAll(CORE_ASSETS.map((u) => new Request(u, { cache: 'reload' })));
    // Al primo avvio attiva subito; negli aggiornamenti attende la conferma dall'app
    // (pulsante "Aggiorna"), oppure la chiusura di tutte le finestre.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('pimate-') && k !== CORE && k !== RUNTIME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function networkFirst(request, timeoutMs = 4000) {
  const cache = await caches.open(CORE);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs))
    ]);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(RUNTIME);
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request).catch(async () => (await caches.match('index.html')) || Response.error()));
    return;
  }
  // I contenuti si aggiornano dalla rete quando possibile, altrimenti dalla cache.
  if (url.pathname.endsWith('/data/pills.json') || url.pathname.endsWith('/data/glossary.json')) {
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

// ---------- Web Push ----------
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'PiMate Daily';
  const options = {
    body: data.body || 'La pillola di oggi è pronta.',
    icon: 'icons/icon-192.png',
    tag: 'pimate-daily',
    renotify: false,
    data: { url: data.url || './#/oggi' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './#/oggi', self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (client.url.startsWith(self.registration.scope)) {
        await client.focus();
        if ('navigate' in client) await client.navigate(target).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
