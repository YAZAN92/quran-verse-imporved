// QuranVerse service worker
//
// Pages: network first, so people always get the newest version when online
// and the cached copy when offline.
// Own files (icons, manifest): served from cache, refreshed in the background.
// Libraries and fonts from CDNs (axios, html2canvas, Google Fonts, the icon
// font): same, so the page still starts with no connection.
// Quran data (verse text, translations, tajweed, recitation addresses): network
// first with a short wait, falling back to the copy saved the last time that
// verse was shown. The page uses those saved verses when offline.
// Wallpapers: the last few you've seen are kept so the background still shows.
// Recitation audio is saved by the page itself (see qvOffline in index.html),
// because Safari won't play audio that a service worker hands back for a
// range request.
const VERSION = 'v4';
const CACHE = 'qvotd-' + VERSION;          // the app itself
const CDN_CACHE = 'qv-cdn-' + VERSION;     // libraries and fonts
const DATA_CACHE = 'qv-data-v1';           // Quran API answers (kept across versions)
const IMG_CACHE = 'qv-img-v1';             // wallpapers
const KEEP = new Set([CACHE, CDN_CACHE, DATA_CACHE, IMG_CACHE, 'qv-audio-v1']);

const DATA_LIMIT = 1200;   // about text + translation + audio address for 400 verses
const IMG_LIMIT = 6;
const NETWORK_WAIT_MS = 4000;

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

const CDN_HOSTS = new Set([
  'cdn.jsdelivr.net', 'cdnjs.cloudflare.com',
  'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn-uicons.flaticon.com'
]);
const DATA_HOSTS = new Set(['api.alquran.cloud', 'api.quran.com']);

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
    await Promise.all(keys.map((k) => !KEEP.has(k) && caches.delete(k)));
    await self.clients.claim();
  })());
});

// Drop the oldest entries (Cache keys come back in the order they were added)
async function trim(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

// Serve the saved copy if there is one, and refresh it quietly for next time
async function cacheFirstRefresh(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const refresh = fetch(req).then((res) => {
    // "opaque" is what a plain <script>, <link> or <img> from another site gives back
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
    return res;
  });
  if (cached) {
    refresh.catch(() => {});
    return cached;
  }
  try { return await refresh; } catch (_) { return Response.error(); }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Quran data: network first, saved copy when offline or very slow
  if (DATA_HOSTS.has(url.hostname)) {
    // search results change with every query; not worth keeping
    if (url.pathname.includes('/search')) return;
    e.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const network = fetch(req);
      try {
        const res = await Promise.race([network, timeout(NETWORK_WAIT_MS)]);
        if (res.ok) {
          await cache.delete(req);          // re-add so it counts as newest
          await cache.put(req, res.clone());
          e.waitUntil(trim(DATA_CACHE, DATA_LIMIT));
        }
        return res;
      } catch (err) {
        const cached = await cache.match(req);
        if (cached) return cached;
        // slow but still on its way: wait for it rather than fail
        if (err && err.message === 'timeout') {
          try { return await network; } catch (_) {}
        }
        return Response.error();
      }
    })());
    return;
  }

  if (CDN_HOSTS.has(url.hostname)) {
    e.respondWith(cacheFirstRefresh(req, CDN_CACHE));
    return;
  }

  // Wallpapers and other pictures from other sites
  if (url.origin !== self.location.origin) {
    if (req.destination === 'image') {
      e.respondWith((async () => {
        const res = await cacheFirstRefresh(req, IMG_CACHE);
        e.waitUntil(trim(IMG_CACHE, IMG_LIMIT));
        return res;
      })());
    }
    return; // audio and everything else: let the browser handle them
  }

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
               (await cache.match('./')) ||
               Response.error();
      }
    })());
    return;
  }

  e.respondWith(cacheFirstRefresh(req, CACHE));
});
