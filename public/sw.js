/* BancoLead service worker (offline).
 * - HTML: network-first (nunca prende versão velha); sem rede, cai para a
 *   última página salva e, por último, para /offline.html (snapshot local).
 * - Assets estáticos (/_next/static, ícones, fontes): cache-first.
 * - API, Supabase, RSC e qualquer POST (server actions): NUNCA cacheados,
 *   sempre rede. Dado de lead só fica no cache de página/snapshot do
 *   aparelho, limpo no logout/troca de conta (mensagem CLEAR_PAGES).
 */
const VERSION = "bl-sw-v1";
const PAGES = VERSION + "-pages";
const ASSETS = VERSION + "-assets";
const PRECACHE = ["/offline.html", "/manifest.webmanifest", "/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(ASSETS)
      .then((cache) => cache.addAll(PRECACHE).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_PAGES") {
    event.waitUntil(caches.delete(PAGES));
  }
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

function isAsset(url) {
  return url.pathname.startsWith("/_next/static/")
    || /\.(?:js|css|woff2?|ttf|png|jpg|jpeg|gif|webp|svg|ico)$/.test(url.pathname);
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    const type = response.headers.get("content-type") || "";
    const finalPath = new URL(response.url).pathname;
    // Só guarda HTML 200 da própria rota (redirect p/ login não vira "/").
    if (response.ok && type.includes("text/html") && finalPath === new URL(request.url).pathname) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (err) {
    const exact = await cache.match(request, { ignoreSearch: false });
    if (exact) return exact;
    const home = await cache.match("/", { ignoreSearch: true });
    if (home && new URL(request.url).pathname === "/") return home;
    const offline = await caches.match("/offline.html");
    if (offline) return offline;
    throw err;
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone()).catch(() => undefined);
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // server actions/POST: rede, sem cache
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase/externos: rede
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;
  // Payload RSC do Next (dado de lead): rede, nunca cache.
  if (url.searchParams.has("_rsc") || request.headers.get("RSC") || request.headers.get("Next-Router-State-Tree")) return;

  const accept = request.headers.get("accept") || "";
  if (request.mode === "navigate" || accept.includes("text/html")) {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (isAsset(url)) {
    event.respondWith(cacheFirstAsset(request));
    return;
  }
  // Resto same-origin (manifest etc.): cache-first com atualização atrás.
  event.respondWith(
    caches.open(ASSETS).then(async (cache) => {
      const hit = await cache.match(request);
      const network = fetch(request).then((response) => {
        if (response.ok) cache.put(request, response.clone()).catch(() => undefined);
        return response;
      }).catch(() => hit);
      return hit || network;
    }),
  );
});
