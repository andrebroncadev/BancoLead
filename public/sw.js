/* BancoLead service worker (offline).
 * - HTML: network-first (nunca prende versão velha); sem rede, cai para a
 *   última página salva e, por último, para /offline.html (snapshot local).
 * - Assets estáticos (/_next/static, ícones, fontes): cache-first.
 * - API, Supabase, RSC e qualquer POST (server actions): NUNCA cacheados,
 *   sempre rede. Dado de lead só fica no cache de página/snapshot do
 *   aparelho, limpo no logout/troca de conta (mensagem CLEAR_PAGES).
 */
const VERSION = "bl-sw-v2";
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

/* Web Push (notificações): payload JSON {title, body, url, tag} vindo
 * do servidor do BancoLead (VAPID próprio). Toque abre o lead/tela. */
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (err) { data = {}; }
  const title = data.title || "BancoLead";
  const options = {
    body: data.body || "Você tem uma novidade no BancoLead.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || "bancolead",
    renotify: true,
    data: { url: data.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          if ("navigate" in client) client.navigate(target).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

/* Assinatura renovada pelo navegador: reassina com a mesma chave
 * pública e regrava no servidor (a sessão logada reassina na abertura
 * do app também, via chavinha Notificações). */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    fetch("/api/push/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((config) => {
        if (!config.publicKey) return undefined;
        const padding = "=".repeat((4 - (config.publicKey.length % 4)) % 4);
        const raw = atob((config.publicKey + padding).replace(/-/g, "+").replace(/_/g, "/"));
        const key = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) key[i] = raw.charCodeAt(i);
        return self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      })
      .then((sub) => {
        if (!sub) return undefined;
        const json = sub.toJSON();
        return fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
        });
      })
      .catch(() => undefined),
  );
});
