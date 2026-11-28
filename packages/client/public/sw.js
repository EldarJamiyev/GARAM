/* GARAM ZERO HOUR — Bounded Offline Asset & Code Cache Service Worker
 * Adapted from cs2go/scripts/service-worker.js with 32 MiB bounded fill queue,
 * 448 MiB asset / 64 MiB skin eviction caps, and graceful local dev passthrough.
 */
const SHELL_CACHE = 'garam-shell-v1';
const ASSET_CACHE = 'garam-assets-v1';
const CODE_CACHE = 'garam-code-v1';
const FILL_BUDGET_BYTES = 32 * 1024 * 1024;
const LARGE_FILL_BYTES = FILL_BUDGET_BYTES / 2;
const ASSET_BUDGET_BYTES = 448 * 1024 * 1024;
const SKIN_BUDGET_BYTES = 64 * 1024 * 1024;

const fillWaiters = [];
let activeFills = 0;
let activeWeight = 0;
let inventory = null;
let writes = Promise.resolve();

function pumpFills() {
  while (fillWaiters.length && activeFills < 6) {
    const next = fillWaiters[0];
    if (activeWeight + next.weight > FILL_BUDGET_BYTES) break;
    fillWaiters.shift();
    activeFills++;
    activeWeight += next.weight;
    let released = false;
    next.resolve(() => {
      if (released) return;
      released = true;
      activeFills = Math.max(0, activeFills - 1);
      activeWeight = Math.max(0, activeWeight - next.weight);
      pumpFills();
    });
  }
}

function acquireFill(sizeHint) {
  const weight = Math.min(LARGE_FILL_BYTES, Math.max(64 * 1024, sizeHint || LARGE_FILL_BYTES));
  return new Promise((resolve) => {
    fillWaiters.push({ weight, resolve });
    pumpFills();
  });
}

function isSkinAsset(pathname) {
  return pathname.startsWith('/skins/') || pathname.startsWith('/models/');
}

function isCacheableAsset(pathname) {
  return (
    pathname.startsWith('/audio/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/maps/') ||
    pathname.startsWith('/skins/') ||
    pathname.startsWith('/ui/') ||
    pathname.startsWith('/effects/') ||
    pathname.startsWith('/assets/')
  );
}

async function storeVerifiedAsset(cache, requestUrl, pathname, response) {
  if (!response.ok) return;
  const buf = await response.clone().arrayBuffer();
  const size = buf.byteLength;
  const skin = isSkinAsset(pathname);
  const budget = skin ? SKIN_BUDGET_BYTES : ASSET_BUDGET_BYTES;
  if (!size || size > budget) return;

  if (!inventory) {
    inventory = new Map();
    for (const req of await cache.keys()) {
      const u = new URL(req.url);
      const stored = await cache.match(req);
      const storedSize = Number(stored?.headers.get('x-garam-cache-size')) || 0;
      inventory.set(u.pathname, { key: req.url, size: storedSize });
    }
  }

  let used = 0;
  for (const [storedPath, meta] of inventory) {
    if (isSkinAsset(storedPath) === skin) used += meta.size;
  }

  if (!inventory.has(pathname)) {
    for (const [storedPath, meta] of inventory) {
      if (used + size <= budget) break;
      if (isSkinAsset(storedPath) !== skin) continue;
      await cache.delete(meta.key);
      inventory.delete(storedPath);
      used -= meta.size;
    }
  }

  const headers = new Headers(response.headers);
  headers.set('x-garam-cache-size', String(size));
  await cache.put(
    requestUrl,
    new Response(buf, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  );
  inventory.set(pathname, { key: requestUrl, size });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.add('/').catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith('garam-shell-') && n !== SHELL_CACHE)
            .map((n) => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/lobbies') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(async () => {
        const hit = await (await caches.open(SHELL_CACHE)).match('/');
        if (hit) return hit;
        throw new Error('App unavailable offline');
      })
    );
    return;
  }

  if (!isCacheableAsset(url.pathname)) return;

  event.respondWith(
    (async () => {
      const targetCacheName = url.pathname.startsWith('/assets/') ? CODE_CACHE : ASSET_CACHE;
      try {
        const hit = await (await caches.open(targetCacheName)).match(request);
        if (hit) return hit;
      } catch {
        // Cache storage may be restricted in private windows.
      }

      const releaseFill = await acquireFill();
      try {
        const live = await fetch(request);
        if (live.ok) {
          const clone = live.clone();
          writes = writes
            .then(async () => {
              const cache = await caches.open(targetCacheName);
              await storeVerifiedAsset(cache, request.url, url.pathname, clone);
            })
            .catch(() => {
              inventory = null;
            });
        }
        return live;
      } finally {
        releaseFill();
      }
    })()
  );
});
