/* SHAKA SURVIVAL v2.0 — service worker
 * Strategy:
 *  - Navigations:      network-first, fall back to cached shell (offline support)
 *  - Same-origin static: cache-first, then network (icons, manifest, media)
 *  - Google Fonts:     stale-while-revalidate (fast text with eventual freshness)
 * Old cache versions are purged on activate.
 */
const VERSION = "shaka-survival-v2.0.0";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/monochrome.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      // Cache each core asset individually so one failure never breaks install.
      await Promise.allSettled(SHELL.map((url) => cache.add(url)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // App navigations — network first so updates land, cache fallback for offline.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            const cache = await caches.open(VERSION);
            cache.put("./index.html", fresh.clone());
          }
          return fresh;
        } catch {
          const cache = await caches.open(VERSION);
          return (await cache.match(req)) || (await cache.match("./index.html")) || Response.error();
        }
      })()
    );
    return;
  }

  // Web fonts — stale-while-revalidate.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSION);
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })()
    );
    return;
  }

  // Same-origin assets (icons, manifest, media) — cache-first.
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSION);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          return cached || Response.error();
        }
      })()
    );
  }
});
