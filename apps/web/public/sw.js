// The service worker: keeps what the visitor has seen so it opens offline
// (P1OfflineCached, P1OfflineMissing) and holds a new version back until the
// page of that version asks for it (P1Update). It is registered as
// `/sw.js?v={app version}&api={API origin}`, so a new deployment is a new
// worker; a page of that version takes it once loaded, so a plain reload
// lands on the latest version.
const params = new URL(self.location.href).searchParams;
const version = params.get('v') || 'dev';
const apiOrigin = originOf(params.get('api'));
const assetsOrigin = originOf(params.get('assets'));

/** The page without server rendering, which draws any address from cached data. */
const shell = '/app-shell';
/** The shell, the build's files and the pages seen: all belong to one build. */
const buildCache = `hd-build-${version}`;
const apiCache = 'hd-api';
const staticCache = 'hd-static';
const fontHosts = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const assetCache = 'hd-assets';
/** Stored game images, in bytes; the least recently used go first. */
const assetLimit = 200 * 1024 * 1024;
const pageLimit = 60;
const apiLimit = 300;

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Stores a response that may be kept: a success, or an opaque stylesheet. */
async function keep(cacheName, key, response) {
  if (!response.ok && response.type !== 'opaque') return;
  const cache = await caches.open(cacheName);
  await cache.put(key, response.clone());
}

/** Drops the oldest entries above a limit; entries are listed oldest first. */
async function trim(cacheName, limit, matches) {
  const cache = await caches.open(cacheName);
  const keys = (await cache.keys()).filter(matches);
  await Promise.all(
    keys
      .slice(0, Math.max(0, keys.length - limit))
      .map((key) => cache.delete(key)),
  );
}

async function networkFirst(cacheName, request) {
  try {
    const response = await fetch(request);
    await keep(cacheName, request.url, response);
    return response;
  } catch (error) {
    const cached = await caches.match(request.url, { cacheName });
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(cacheName, request) {
  const cached = await caches.match(request.url, { cacheName });
  if (cached) return cached;
  const response = await fetch(request);
  await keep(cacheName, request.url, response);
  return response;
}

/**
 * A build file: named by its content, so any build's copy will do. A page
 * still open on an older build asks for its own files after a newer worker
 * took over, and finds them in the older build's cache until that is
 * dropped.
 */
async function buildFile(request) {
  const cached =
    (await caches.match(request.url, { cacheName: buildCache })) ??
    (await caches.match(request.url));
  if (cached) return cached;
  const response = await fetch(request);
  await keep(buildCache, request.url, response);
  return response;
}

/**
 * Drops the caches of older builds once no other window may still use
 * them: when one window at most is open. With more, it is tried again on
 * the next page load.
 */
async function dropOldBuilds() {
  const windows = await self.clients.matchAll({
    includeUncontrolled: true,
    type: 'window',
  });
  if (windows.length > 1) return;
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith('hd-build-') && name !== buildCache)
      .map((name) => caches.delete(name)),
  );
}

const isPage = (url) =>
  url.origin === self.location.origin &&
  !url.pathname.startsWith('/_nuxt/') &&
  url.pathname !== shell;

/** A page: from the network, else as it was last seen, else the shell. */
async function page(request) {
  try {
    const response = await fetch(request);
    const html = response.headers.get('Content-Type')?.includes('text/html');
    if (response.ok && html) {
      await keep(buildCache, request.url, response);
      await trim(buildCache, pageLimit, (key) => isPage(new URL(key.url)));
      void dropOldBuilds().catch(() => {});
    }
    return response;
  } catch (error) {
    const seen =
      (await caches.match(request.url, { cacheName: buildCache })) ??
      (await caches.match(shell, { cacheName: buildCache }));
    if (seen) return seen;
    throw error;
  }
}

async function api(request) {
  const versioned = new URL(request.url).searchParams.has('mv');
  const response = await (versioned ? cacheFirst : networkFirst)(
    apiCache,
    request,
  );
  await trim(apiCache, apiLimit, () => true);
  return response;
}

// --- Game images ---
// Each stored image carries its size in a header of its own, and the cache
// lists entries in the order they were stored; an image used again is stored
// anew, once per worker start, so the list runs from least to most recently
// used.
const sizeHeader = 'X-Hd-Size';
const touched = new Set();
let trimTimer;

async function withSize(response) {
  const body = await response.blob();
  const headers = new Headers(response.headers);
  headers.set(sizeHeader, String(body.size));
  return new Response(body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

// A page of cards can ask for a couple of hundred images the CDN has not
// stored yet all at once. The worker sends a bounded number at a time, so a
// burst never floods the asset origin, and when the origin is busy (a 429, a
// 5xx, or a failure such as a CDN error page without the CORS header) it holds
// every request back for a while and asks again.
const assetFetchLimit = 16;
const assetRetryDelays = [1000, 3000, 8000];
let assetFetching = 0;
const assetQueue = [];
/** Until when no request goes out, after the host was busy. */
let assetHeldUntil = 0;

/** Runs a fetch once fewer than `assetFetchLimit` are under way. */
async function paced(task) {
  if (assetFetching >= assetFetchLimit)
    await new Promise((resolve) => assetQueue.push(resolve));
  assetFetching++;
  const held = assetHeldUntil - Date.now();
  if (held > 0) await pause(held);
  try {
    return await task();
  } finally {
    assetFetching--;
    assetQueue.shift()?.();
  }
}

/** Movies and sounds on the asset host, by their file type. */
const mediaFile = /\.(?:flac|m4a|webm)$/;
const busy = (status) => status === 429 || status >= 500;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** An image from the asset host, asked again while the host is busy. */
async function fetchAsset(url) {
  for (let attempt = 0; ; attempt++) {
    let response;
    let failure;
    try {
      response = await paced(() =>
        fetch(url, {
          // The browser's own copy may be one fetched without CORS, which the
          // host answers without its CORS header and which cannot serve this
          // request.
          cache: 'reload',
          credentials: 'omit',
          mode: 'cors',
        }),
      );
    } catch (error) {
      // A busy answer without the CORS header fails as a network error.
      failure = error;
    }
    if (response && !busy(response.status)) return response;
    if (attempt >= assetRetryDelays.length) {
      if (response) return response;
      throw failure;
    }
    const delay = assetRetryDelays[attempt];
    assetHeldUntil = Math.max(assetHeldUntil, Date.now() + delay);
    await pause(delay);
  }
}

/** Drops the least recently used images until the rest fit the limit. */
async function trimAssets() {
  const cache = await caches.open(assetCache);
  const keys = await cache.keys();
  const sizes = await Promise.all(
    keys.map(async (key) =>
      Number((await cache.match(key))?.headers.get(sizeHeader) ?? 0),
    ),
  );
  let total = sizes.reduce((sum, size) => sum + size, 0);
  for (const [index, key] of keys.entries()) {
    if (total <= assetLimit) break;
    total -= sizes[index];
    await cache.delete(key);
  }
}
function scheduleTrim() {
  clearTimeout(trimTimer);
  trimTimer = setTimeout(() => void trimAssets(), 5000);
}

/**
 * A game image: stored on first use. The page asks without CORS, which would
 * give an opaque response that browsers charge to storage at megabytes each,
 * so the worker asks with CORS, which the asset host allows.
 */
async function asset(request) {
  const cache = await caches.open(assetCache);
  const cached = await cache.match(request.url);
  if (cached) {
    if (!touched.has(request.url)) {
      touched.add(request.url);
      const copy = cached.clone();
      void cache.delete(request.url).then(() => cache.put(request.url, copy));
    }
    return cached;
  }
  const response = await fetchAsset(request.url);
  if (!response.ok) return response;
  const stored = await withSize(response);
  touched.add(request.url);
  await cache.put(request.url, stored.clone());
  scheduleTrim();
  return stored;
}

/** The answer to a request, or undefined to leave it to the browser. */
function answer(request) {
  if (request.method !== 'GET') return undefined;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (url.pathname === '/sw.js') return undefined;
    // Link preview images are for other sites, and a download from the
    // share menu is drawn for that one request: neither is kept.
    if (url.pathname.startsWith('/og/')) return undefined;
    if (request.mode === 'navigate') return page(request);
    // Which build is the latest is asked anew each time.
    if (url.pathname.startsWith('/_nuxt/builds/'))
      return networkFirst(buildCache, request);
    // The other build files are named by their content and never change.
    if (url.pathname.startsWith('/_nuxt/')) return buildFile(request);
    return networkFirst(staticCache, request);
  }
  if (url.origin === apiOrigin) return api(request);
  if (fontHosts.includes(url.host)) {
    return url.host === 'fonts.gstatic.com'
      ? cacheFirst(staticCache, request)
      : networkFirst(staticCache, request);
  }
  // Movies and sounds stay with the browser: it asks for them in ranges,
  // which the worker would answer with the whole file, and Safari stalls a
  // movie answered that way.
  if (
    url.origin === assetsOrigin &&
    url.pathname.startsWith('/objects/') &&
    !mediaFile.test(url.pathname)
  )
    return asset(request);
  return undefined;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(buildCache);
      const response = await fetch(shell, { cache: 'no-store' });
      if (!response.ok) throw new Error(`shell: ${response.status}`);
      await cache.put(shell, response);
      // Every file of the build, so any page starts offline, seen or not.
      const listed = await fetch('/build-files.json', { cache: 'no-store' });
      if (!listed.ok) throw new Error(`build files: ${listed.status}`);
      await cache.addAll(await listed.json());
      // The first worker takes the page at once. A later one waits for a
      // page of its own version, which asks for it once loaded.
      if (!self.registration.active) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await dropOldBuilds();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const message = event.data;
  if (message?.type === 'activate') {
    void self.skipWaiting();
  } else if (message?.type === 'seen' && Array.isArray(message.urls)) {
    // What a page loaded before this worker controlled it.
    event.waitUntil(
      Promise.all(
        message.urls
          .filter((url) => typeof url === 'string')
          .map(async (url) => {
            try {
              await (url === message.page
                ? page(new Request(url))
                : answer(new Request(url, { cache: 'force-cache' })));
            } catch {
              // It is fetched again when it is next needed.
            }
          }),
      ),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const response = answer(event.request);
  if (response) event.respondWith(response);
});
