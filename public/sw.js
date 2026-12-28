const CACHE_NAME = "nyxvelo-static-v4";
const CORE_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/brand/icons/favicon.svg",
  "/brand/icons/app-icon.svg",
  "/brand/logo/nyxvelo-primary.svg",
  "/brand/logo/nyxvelo-wordmark.svg",
  "/brand/logo/nyxvelo-secondary.svg",
  "/brand/logo/nyxvelo-monochrome.svg",
  "/brand/logo/nyxvelo-white.svg",
  "/brand/logo/nyxvelo-black.svg",
  "/brand/logo/nyxvelo-symbol.svg",
  "/brand/logo/nyxvelo-stacked.svg",
  "/brand/backgrounds/brand-background.svg",
  "/brand/social/og-image.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) =>
        (key.startsWith("nightline-static-") || key.startsWith("nyxvelo-static-")) && key !== CACHE_NAME
      ).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(async () =>
          (await caches.match(request)) ||
          (await caches.match("/")) ||
          new Response("NYXVELO is offline. Reconnect once to load any game files not cached yet.", {
            status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
          })
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});