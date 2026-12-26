// Kesh Fitness service worker: offline pages + announcement push notifications.
// Bump VERSION when this file's caching rules change; old caches are deleted on activate.
const VERSION = "v1";
const PAGES = `kesh-pages-${VERSION}`;
const ASSETS = `kesh-assets-${VERSION}`;
const IMAGES = `kesh-images-${VERSION}`;
const OFFLINE_URL = "/offline";
const MAX_PAGES = 40;
const MAX_IMAGES = 80;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [PAGES, ASSETS, IMAGES];
      for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

function putLater(event, cacheName, request, response, max) {
  if (!response || !response.ok || response.type === "opaque") return;
  const copy = response.clone();
  event.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.put(request, copy))
      .then(() => trim(cacheName, max))
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Uploaded photos on Supabase storage: show the saved copy, refresh in the background.
  const isSupabaseImage = url.pathname.includes("/storage/v1/object/public/");
  if (url.origin !== self.location.origin && !isSupabaseImage) return; // live data, fonts etc. go straight to the network

  // Never cache the admin panel, API routes or Next's in-app page data.
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api") || url.pathname.startsWith("/auth")) return;
    if (request.headers.get("RSC") || url.searchParams.has("_rsc")) {
      // Offline in-app navigation: fail so Next falls back to a full page load (served from cache below).
      if (!self.navigator.onLine) event.respondWith(Response.error());
      return;
    }
  }

  // Pages: newest from the network, saved copy when offline, else the offline notice.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preload = await event.preloadResponse;
          const response = preload || (await fetch(request));
          putLater(event, PAGES, request, response, MAX_PAGES);
          return response;
        } catch {
          const cache = await caches.open(PAGES);
          return (
            (await cache.match(request, { ignoreSearch: true })) ||
            (await cache.match(OFFLINE_URL)) ||
            new Response("You're offline.", { status: 503, headers: { "Content-Type": "text/plain" } })
          );
        }
      })()
    );
    return;
  }

  // Build files have a unique name per version, so the saved copy is always right.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            putLater(event, ASSETS, request, response, 300);
            return response;
          })
      )
    );
    return;
  }

  // Photos: saved copy at once, updated in the background.
  const isImage =
    isSupabaseImage ||
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/_next/image") ||
    request.destination === "image";
  if (isImage) {
    event.respondWith(
      (async () => {
        const hit = await caches.match(request);
        const network = fetch(request)
          .then((response) => {
            putLater(event, IMAGES, request, response, MAX_IMAGES);
            return response;
          })
          .catch(() => hit || Response.error());
        if (hit) {
          event.waitUntil(network.catch(() => {}));
          return hit;
        }
        return network;
      })()
    );
  }
});

// ── Announcements ──────────────────────────────────────────────────────────
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Kesh Fitness";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag || "kesh-announcement",
      renotify: true,
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client && client.url !== target) await client.navigate(target).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});

// The browser renewed this phone's push subscription: save the new one.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((list) => list.forEach((c) => c.postMessage({ type: "push-refresh" })))
  );
});
