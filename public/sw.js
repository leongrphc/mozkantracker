// mozkantracker service worker: bağlantı yokken de açılsın.
//
// - Sayfalar (gezinme): önce ağ. Başarılı yanıt saklanır; ağ yoksa aynı
//   sayfanın son hali, o da yoksa ana sayfa, o da yoksa /offline.html.
//   Liste tarayıcıda saklandığı için Listem çevrimdışı da çalışır.
// - /_next/static/*: içerik adıyla sürümlü, değişmez: önce önbellek.
// - API, başka siteler (TMDB görselleri, oynatıcılar) ve POST: hiç dokunulmaz.
//
// Sürüm değişince eski önbellekler silinir. Mantık değişirse VERSION artırılır.

const VERSION = "v1";
const SHELL = `mozkan-shell-${VERSION}`;
const PAGES = `mozkan-pages-${VERSION}`;
const STATIC = `mozkan-static-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icon.svg"];
const MAX_PAGES = 30;
const MAX_STATIC = 300;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL, PAGES, STATIC]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("mozkan-") && !keep.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Önbellekte en fazla `max` kayıt kalsın; en eskiler silinir. */
async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

/** Sayfa adresinden sorgu ve parçayı atar: /listem?x=1 ile /listem aynı kayıttır. */
function pageKey(url) {
  const u = new URL(url);
  return `${u.origin}${u.pathname}`;
}

async function handlePage(request) {
  const key = pageKey(request.url);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      const copy = response.clone();
      const cache = await caches.open(PAGES);
      await cache.put(key, copy);
      await trim(PAGES, MAX_PAGES);
    }
    return response;
  } catch (error) {
    const pages = await caches.open(PAGES);
    const cached = (await pages.match(key)) || (await pages.match(pageKey(new URL("/", request.url))));
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    throw error;
  }
}

async function handleStatic(request) {
  const cache = await caches.open(STATIC);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    await trim(STATIC, MAX_STATIC);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(handlePage(request));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleStatic(request));
  }
});
