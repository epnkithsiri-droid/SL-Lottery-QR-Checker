const CACHE_NAME = "lottery-checker-v38";
const ASSETS = [
  "./",
  "./index.html",
  "./results.json",
  "./manifest.json",
  "./legal.html"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isDataOrHtml =
    url.pathname.endsWith("/results.json") ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/");

  if (isDataOrHtml) {
    event.respondWith(
      fetch(new Request(event.request, { cache: "no-store" }))
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            const cacheKey = url.pathname.endsWith("/results.json")
              ? new Request("./results.json")
              : event.request;
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          if (url.pathname.endsWith("/results.json")) {
            return (await cache.match("./results.json")) || caches.match(event.request);
          }
          return (await cache.match(event.request)) || cache.match("./index.html");
        })
    );
  } else {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
  }
});
