// Generated FILES only contains the application bundle and the empty HTML shell.
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(
        FILES.map((url) => new Request(url, { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const k of await caches.keys())
        if (k.startsWith("edumate-shell-") && k !== CACHE)
          await caches.delete(k);
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const r = event.request,
    url = new URL(r.url);
  if (
    r.method !== "GET" ||
    url.origin !== self.location.origin ||
    !FILES.includes(url.pathname) ||
    url.search
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (url.pathname === "/") {
        try {
          return await fetch(r, { signal: AbortSignal.timeout(4000) });
        } catch {
          return (await cache.match("/")) || Response.error();
        }
      }
      return (await cache.match(r)) || fetch(r);
    })(),
  );
});
