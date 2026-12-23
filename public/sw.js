/**
 * Offline support.
 *
 * The goal is that a user who has opened the app once — in a library, an
 * archive, somewhere with poor or no connection — can keep recognising text
 * without a network. That needs three things cached, each with the strategy
 * that suits how it changes:
 *
 *   App shell (navigations)       network first, cached copy when offline;
 *                                 each page (/ and /ocr) keeps its own copy,
 *                                 and the app's JS/CSS is precached at install
 *                                 (from precache-manifest.json) so the
 *                                 installed app, which opens /ocr, starts
 *                                 offline even if only / was visited
 *   Hashed build assets, fonts,   cache first: a hashed file never changes,
 *     icons, OCR engine files       and the engine files are versioned by URL
 *   /lexicon/* word list          stale-while-revalidate: instant offline,
 *                                 refreshed when the list is rebuilt
 *   /api/*                        never cached: user content, and the answers
 *                                 must be live (availability, quota)
 *   POST /api/share-target        files shared from another app (Web Share
 *                                 Target) are parked in Cache Storage on the
 *                                 device; the OCR page picks them up from
 *                                 /ocr?shared=N
 *
 * The Uyghur reader keeps its own files (its models in /models/ and its WASM
 * runtime) in ENGINE_CACHE itself, see src/ocr/neural/files.js: they pass
 * through here untouched, so that they are not stored twice.
 *
 * Tesseract's language models are cached by tesseract.js itself in IndexedDB;
 * the worker script and WASM core it loads are cached here, whether they come
 * from this origin (`npm run vendor:tesseract`) or the public CDN.
 */

const VERSION = 'v8';
const SHELL_CACHE = `uyghur-ocr-shell-${VERSION}`;
const ASSET_CACHE = `uyghur-ocr-assets-${VERSION}`;
const ENGINE_CACHE = 'uyghur-ocr-engine-v1';
const SHARE_CACHE = 'uyghur-ocr-share';
const MAX_SHARED_FILES = 20;

/** Each page's HTML, by the paths it is reached at, and where it is cached. */
const PAGES = {
  '/': '/index.html',
  '/index.html': '/index.html',
  '/ocr': '/ocr/index.html',
  '/ocr/': '/ocr/index.html',
  '/ocr/index.html': '/ocr/index.html',
};

const SHELL_URLS = [
  '/index.html',
  '/ocr/index.html',
  '/manifest.json',
  '/fonts/ALKATIP Gezit.ttf',
  '/icons/favicon.ico',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
];

/** Cross-origin hosts that serve the OCR engine and are safe to cache. */
const ENGINE_HOSTS = [
  'cdn.jsdelivr.net',
  'unpkg.com',
  'tessdata.projectnaptha.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE)
        // One missing optional file must not abort the whole install.
        .then((cache) => Promise.allSettled(SHELL_URLS.map((url) => cache.add(url)))),
      precacheAppAssets(),
    ]).then(() => self.skipWaiting()),
  );
});

/**
 * Cache the built JS and CSS listed by the build, so both pages, the lazily
 * loaded OCR page included, open offline. Absent in development: skipped.
 */
async function precacheAppAssets() {
  try {
    const response = await fetch('/precache-manifest.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { files = [] } = await response.json();
    const cache = await caches.open(ASSET_CACHE);
    await Promise.allSettled(files.map(async (url) => {
      if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url);
    }));
  } catch {
    // Offline or no manifest: assets are still cached as they are used.
  }
}

self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE, ASSET_CACHE, ENGINE_CACHE, SHARE_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => !keep.has(name)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (request.method === 'POST' && sameOrigin && url.pathname === '/api/share-target') {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET') return;

  if (sameOrigin && url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // The word list is not content-hashed, so serve the cached copy at once but
  // refresh it in the background: a rebuilt list reaches users on next load.
  if (sameOrigin && url.pathname.startsWith('/lexicon/')) {
    event.respondWith(staleWhileRevalidate(request, ASSET_CACHE));
    return;
  }

  if (sameOrigin && isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
    return;
  }

  // pdf.js's image decoders and fonts: the path carries the pdf.js version,
  // so a cached file is never served to a different pdf.js.
  if (sameOrigin && (url.pathname.startsWith('/tesseract/') || url.pathname.startsWith('/pdfjs/'))) {
    event.respondWith(cacheFirst(request, ENGINE_CACHE));
    return;
  }

  if (!sameOrigin && ENGINE_HOSTS.includes(url.hostname) && /tesseract|tessdata/.test(url.pathname + url.hostname)) {
    event.respondWith(cacheFirst(request, ENGINE_CACHE));
  }
  // Everything else (the hero video, analytics, third-party pages) goes
  // straight to the network untouched.
});

function isStaticAsset(pathname) {
  return (pathname.startsWith('/assets/') && !pathname.endsWith('.wasm'))
    || pathname.startsWith('/fonts/')
    || pathname.startsWith('/icons/')
    || pathname === '/manifest.json';
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  // These files are versioned by name, so a copy fetched with other request
  // headers (the install-time precache sends no Origin; a crossorigin
  // <script> does) is still the right one, whatever Vary says.
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;

  const response = await fetch(request);
  // Opaque responses (status 0) are cached too: the CDN is fine to reuse, and
  // without them the engine could not load offline.
  if (response.ok || response.type === 'opaque') {
    cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached || Response.error());
  return cached || refresh;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const page = PAGES[new URL(request.url).pathname];
  try {
    const response = await fetch(request);
    // Only the app's own pages become offline copies — not, say, a
    // search-console verification page that happens to be navigated to.
    if (page && response.ok && !response.redirected) {
      cache.put(page, response.clone());
    }
    return response;
  } catch {
    // Any page's HTML runs the whole app, which shows the page the URL
    // names; so the landing page's copy can stand in for /ocr's and back.
    return (page && await cache.match(page))
      || (await cache.match(request))
      || (await cache.match('/ocr/index.html'))
      || (await cache.match('/index.html'))
      || Response.error();
  }
}

/**
 * Keep shared files on the device (never uploaded) and open the OCR page, which
 * reads them from SHARE_CACHE. Replaces any earlier share not yet picked up.
 */
async function receiveShare(request) {
  let count = 0;
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    for (const key of await cache.keys()) await cache.delete(key);
    const files = form.getAll('files').filter((f) => typeof f === 'object' && f && f.size > 0);
    for (const file of files.slice(0, MAX_SHARED_FILES)) {
      await cache.put(`/__shared/${count}`, new Response(file, {
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name || `shared-${count + 1}`),
        },
      }));
      count += 1;
    }
  } catch {
    count = 0;
  }
  return Response.redirect(`/ocr?shared=${count}`, 303);
}
