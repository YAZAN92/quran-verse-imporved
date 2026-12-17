// QuranVerse service worker
// Pages: network first, so people always get the newest version when online
// and the cached copy when offline. (The old worker served cached pages first,
// so returning visitors could be stuck on an old version indefinitely.)
// Static files (icons, fonts): served from cache, refreshed in the background.
const CACHE = 'qvotd-v3';
const ICONS = [
  'play', 'pause', 'repeat', 'repeat-on', 'timer', 'rewind', 'forward',
  'bookmarks', 'mic', 'progress', 'share', 'link', 'download',
  'facebook', 'x', 'whatsapp', 'telegram', 'github', 'instagram'
].map((n) => './icons/' + n + '.svg');
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  ...ICONS
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Add one by one so a single missing file can't stop the rest
    await Promise.all(ASSETS.map((url) => cache.add(url).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => (k !== CACHE) && caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // APIs, CDNs, audio: let the browser handle them

  const isPage = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html');

  if (isPage) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        // Store under the bare path so ?verse=… links don't each add a copy
        if (res.ok) cache.put(url.origin + url.pathname, res.clone());
        return res;
      } catch (_) {
        return (await cache.match(req, { ignoreSearch: true })) ||
               (await cache.match('./index.html')) ||
               Response.error();
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req);
    const refresh = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    if (cached) {
      refresh.catch(() => {});               // update quietly for next time
      return cached;
    }
    try { return await refresh; } catch (_) { return Response.error(); }
  })());
});
