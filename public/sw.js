// Offline support: the app opens instantly from cache, even with no signal.
// - App shell (HTML/JS/CSS, routes, Leaflet): served from cache, refreshed in the background.
// - /api/data and /api/status: network first, but fall back to the last copy after a short wait
//   (marked with an x-offline header so the app can say it's showing saved data).
// - Map tiles, venue map images: cache first.
// Writes (POST/PUT/DELETE) and sign-in always go to the network.
const VERSION = 'v1';
const SHELL = `planner-shell-${VERSION}`, DATA = `planner-data-${VERSION}`, TILES = 'planner-tiles', MAPS = 'planner-maps';
const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
const SHELL_FILES = ['./', 'app.js', 'styles.css', 'routes.json', 'manifest.webmanifest', 'apple-touch-icon.png',
  `${LEAFLET}leaflet.min.css`, `${LEAFLET}leaflet.min.js`];
const API_TIMEOUT_MS = 2500;
const MAX_TILES = 800;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => Promise.allSettled(SHELL_FILES.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![SHELL, DATA, TILES, MAPS].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Don't cache sign-in redirects or errors (a redirected response means the session expired).
const cacheable = (r) => r && !r.redirected && (r.ok || r.type === 'opaque');

async function staleWhileRevalidate(event, cacheName, key) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key);
  const net = fetch(event.request).then((r) => { if (cacheable(r)) cache.put(key, r.clone()); return r; }).catch(() => null);
  if (hit) { event.waitUntil(net); return hit; }
  return (await net) || new Response('Offline', { status: 503 });
}

async function networkFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const net = fetch(event.request).then((r) => { if (r.ok) cache.put(event.request, r.clone()); return r; });
  event.waitUntil(net.catch(() => {}));
  try {
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), API_TIMEOUT_MS))]);
  } catch {
    const hit = await cache.match(event.request);
    if (hit) {
      const headers = new Headers(hit.headers); headers.set('x-offline', '1');
      return new Response(hit.body, { status: hit.status, headers });
    }
    return net.catch(() => new Response(JSON.stringify({ message: 'Offline, and nothing saved on this device yet' }), { status: 503, headers: { 'content-type': 'application/json' } }));
  }
}

async function cacheFirst(event, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const r = await fetch(event.request);
  if (cacheable(r)) {
    await cache.put(event.request, r.clone());
    if (max) event.waitUntil(cache.keys().then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)))));
  }
  return r;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname.endsWith('tile.openstreetmap.org')) return event.respondWith(cacheFirst(event, TILES, MAX_TILES));
  if (url.href.startsWith(LEAFLET)) return event.respondWith(cacheFirst(event, SHELL));
  if (url.origin !== location.origin) return;

  const p = url.pathname;
  if (p === '/signin' || p === '/login' || p === '/callback' || p === '/sw.js') return;
  if (req.mode === 'navigate' && (p === '/' || p === '/index.html')) return event.respondWith(staleWhileRevalidate(event, SHELL, './'));
  if (p === '/api/data' || p === '/api/status') return event.respondWith(networkFirst(event, DATA));
  if (p.startsWith('/api/')) return;
  if (p.startsWith('/maps/')) return event.respondWith(cacheFirst(event, MAPS));
  if (/^\/(app\.js|styles\.css|routes\.json|manifest\.webmanifest|apple-touch-icon\.png|icon-512\.png)$/.test(p)) {
    return event.respondWith(staleWhileRevalidate(event, SHELL, req));
  }
});
