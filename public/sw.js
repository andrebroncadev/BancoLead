/* BancoLead service worker (offline de verdade).
 *
 * Causa do offline quebrado (relato 2026-12-18): o login navega sem
 * recarregar a página (router.replace), então o HTML da tela de leads
 * nunca passava pelo SW e nunca entrava no cache; o precache era só
 * offline.html/manifest/favicon, sem JS/CSS; e cada versão nova do SW
 * apagava os caches anteriores. Offline, sobrava a página de fallback
 * — quando sobrava.
 *
 * Correção:
 * - Caches com nome ESTÁVEL (sem versão): atualizar o SW nunca apaga
 *   páginas/assets já baixados; caches antigos versionados são
 *   migrados para os estáveis na ativação. Dado salvo (IndexedDB:
 *   snapshot + fila) o SW nem toca.
 * - Precache real: na instalação, baixa as telas principais ("/" se
 *   logado, "/login") e todos os JS/CSS que elas referenciam. Depois
 *   do login, o app (offline-shell) baixa e VERIFICA o pacote inteiro:
 *   leads, finalizados, treino, login + assets + capas.
 * - Navegação: rede primeiro com teto de espera — online rápido vem
 *   fresco do servidor; sem rede (ou rede travada), abre a tela salva
 *   na hora, sem esperar auth/servidor. Internet só para sincronizar.
 * - Assets (/_next/static, ícones, fontes, capas): cache-first.
 * - API, Supabase, RSC e qualquer POST (server actions): NUNCA
 *   cacheados, sempre rede. HTML salvo tem dado da conta e é limpo no
 *   logout/troca de conta (mensagem CLEAR_PAGES, só páginas).
 */
const PAGES = "bancolead-pages";
const ASSETS = "bancolead-assets";
const PRECACHE = ["/offline.html", "/manifest.webmanifest", "/favicon.svg", "/icon-192.png", "/icon-512.png"];
const SHELLS = ["/", "/login"];
const NAV_TIMEOUT_MS = 3500;

function assetUrlsFromHtml(html) {
  const urls = new Set();
  const patterns = [
    /(?:src|href)="(\/_next\/static\/[^"]+)"/g,
    /\/_next\/static\/[A-Za-z0-9_\/.\-]+\.(?:js|css|woff2?)/g,
    /"(static\/chunks\/[A-Za-z0-9_\/.\-]+\.(?:js|css))"/g,
    /(?:src|href)="(\/(?:favicon[^"]*|icon-[^"]*|apple-touch-icon\.png|manifest\.webmanifest))"/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const raw = match[1] || match[0];
      urls.add(raw.startsWith("/") ? raw : "/_next/" + raw);
    }
  }
  return [...urls];
}

async function cacheAssets(urls) {
  const cache = await caches.open(ASSETS);
  await Promise.all(urls.map(async (url) => {
    try {
      if (await cache.match(url)) return;
      const response = await fetch(url, { credentials: "same-origin" });
      if (response.ok) await cache.put(url, response.clone());
    } catch { /* asset que falhou entra no runtime depois */ }
  }));
}

/* Baixa uma tela e os JS/CSS dela. Só guarda HTML 200 da própria rota:
 * redirect para /login nunca vira cache de "/" (e vice-versa). */
async function precacheShell(path) {
  const response = await fetch(path, { credentials: "same-origin", cache: "no-store", headers: { accept: "text/html" } });
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !type.includes("text/html")) return;
  if (new URL(response.url).pathname !== new URL(path, self.location.origin).pathname) return;
  const html = await response.text();
  const pages = await caches.open(PAGES);
  await pages.put(path, new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }));
  await cacheAssets(assetUrlsFromHtml(html));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const assets = await caches.open(ASSETS);
      await Promise.all(PRECACHE.map((url) => assets.add(url).catch(() => undefined)));
      // Telas principais + JS/CSS de verdade (best effort: sem login,
      // "/" redireciona e é descartado pelo guard de rota).
      for (const shell of SHELLS) {
        try { await precacheShell(shell); } catch { /* offline na instalação: o app baixa depois */ }
      }
    })().then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Migra caches antigos versionados (bl-sw-v*-pages/assets) para os
      // estáveis SEM apagar o que já estava baixado; só remove o cache
      // antigo depois de copiar. Cache desconhecido fica intocado.
      const keys = await caches.keys();
      for (const key of keys) {
        if (key === PAGES || key === ASSETS) continue;
        const target = key.endsWith("-pages") ? PAGES : key.endsWith("-assets") ? ASSETS : null;
        if (!target) continue;
        try {
          const [from, to] = await Promise.all([caches.open(key), caches.open(target)]);
          for (const request of await from.keys()) {
            if (!(await to.match(request))) {
              const response = await from.match(request);
              if (response) await to.put(request, response);
            }
          }
          await caches.delete(key);
        } catch { /* migração falhou: cache antigo fica, nada se perde */ }
      }
    })().then(() => self.clients.claim()),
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

async function cachedPage(request) {
  const cache = await caches.open(PAGES);
  const exact = await cache.match(request, { ignoreSearch: false });
  if (exact) return exact;
  const url = new URL(request.url);
  // /?lead=<id> (toque na notificação) e variações de busca abrem a
  // tela de leads salva; o app lê o parâmetro da URL ao montar.
  if (url.pathname === "/") {
    const home = await cache.match("/", { ignoreSearch: true });
    if (home) return home;
  }
  if (url.pathname === "/login") {
    const login = await cache.match("/login", { ignoreSearch: true });
    if (login) return login;
  }
  return null;
}

async function fetchAndCachePage(request) {
  const response = await fetch(request);
  const type = response.headers.get("content-type") || "";
  const finalPath = new URL(response.url).pathname;
  const wantedPath = new URL(request.url).pathname;
  if (response.ok && type.includes("text/html") && finalPath === wantedPath) {
    const cache = await caches.open(PAGES);
    // Guarda pela URL pedida (com ?view=...) para o offline abrir a
    // mesma tela; clone porque o corpo ainda vai para a página.
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

/* Rede primeiro com teto: se a rede não responder rápido e houver tela
 * salva, abre a salva (local-first) e atualiza o cache por trás. Sem
 * rede, o fetch rejeita na hora e a tela salva abre sem espera. */
async function networkFirstPage(request, event) {
  const cached = await cachedPage(request).catch(() => null);
  const network = fetchAndCachePage(request);
  if (!cached) {
    try {
      return await network;
    } catch {
      const offline = await caches.match("/offline.html");
      if (offline) return offline;
      throw err;
    }
  }
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(() => resolve("slow"), NAV_TIMEOUT_MS); });
  const outcome = await Promise.race([
    network.then((response) => ({ response })).catch(() => ({ failed: true })),
    slow,
  ]);
  clearTimeout(timer);
  if (outcome && outcome.response) return outcome.response;
  // Rede lenta ou morta: tela salva agora; a rede, se voltar, só
  // atualiza o cache para a próxima abertura.
  if (event) event.waitUntil(network.catch(() => undefined));
  return cached;
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request, { ignoreSearch: false });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // server actions/POST: rede, sem cache
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    // Capas de imóvel/foto de perfil: imagem externa entra no cache de
    // assets para a recomendação abrir offline com capa.
    if (request.destination === "image") event.respondWith(cacheFirstAsset(request));
    return; // Supabase/externos: rede
  }
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;
  // Payload RSC do Next (dado de lead): rede, nunca cache. Navegação
  // offline entre telas é por documento (offline-shell), servida do
  // cache de páginas.
  if (url.searchParams.has("_rsc") || request.headers.get("RSC") || request.headers.get("Next-Router-State-Tree")) return;

  const accept = request.headers.get("accept") || "";
  if (request.mode === "navigate" || accept.includes("text/html")) {
    event.respondWith(networkFirstPage(request, event));
    return;
  }
  if (isAsset(url) || request.destination === "image" || request.destination === "font") {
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
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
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
