const CACHE = "martinto-v21";
const SHELL = [
  "/",
  "/logo.jpg",
  "/login",
  "/offline",
  "/app/podcast/offline",
  "/app/speak/offline",
  "/app/lesson/offline",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
];

async function precacheShellAndAssets(cache) {
  const assetUrls = new Set();
  await Promise.allSettled(
    SHELL.map(async (path) => {
      try {
        const res = await fetch(path, { credentials: "same-origin" });
        if (!res.ok) return;
        await cache.put(path, res.clone());
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("text/html")) {
          const html = await res.text();
          const matches = html.match(/\/_next\/static\/[^"'\s<>\\)]+/g) || [];
          for (const asset of matches) assetUrls.add(asset);
        }
      } catch {
        // Ignore transient fetch failures for optional routes
      }
    }),
  );

  await Promise.allSettled(
    [...assetUrls].map(async (assetPath) => {
      try {
        const existing = await cache.match(assetPath);
        if (existing) return;
        const res = await fetch(assetPath, { credentials: "same-origin" });
        if (res.ok) await cache.put(assetPath, res);
      } catch {
        // Ignore individual asset failure
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => precacheShellAndAssets(cache))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;

  // Immutable Next.js static bundles & media assets: cache-first
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(event.request, res.clone()));
          return res;
        });
      }),
    );
    return;
  }

  // API endpoints: network-first with cached fallback for lessons/plan/practice/vocab
  if (url.pathname.startsWith("/api/")) {
    if (
      url.pathname.startsWith("/api/lessons") ||
      url.pathname === "/api/plan" ||
      url.pathname === "/api/practice" ||
      url.pathname === "/api/vocabulary" ||
      url.pathname === "/api/review" ||
      url.pathname === "/api/speak"
    ) {
      event.respondWith(
        fetch(event.request)
          .then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(event.request, res.clone()));
            return res;
          })
          .catch(() =>
            caches.match(event.request).then(
              (r) =>
                r ||
                new Response(JSON.stringify({ offline: true }), {
                  status: 503,
                  headers: { "Content-Type": "application/json" },
                }),
            ),
          ),
      );
    }
    return;
  }

  // Next.js RSC client navigation requests: network-first, cached exact match, else error so router falls back to hard navigate
  if (url.searchParams.has("_rsc")) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(event.request, res.clone()));
          return res;
        })
        .catch(async () => (await caches.match(event.request)) || Response.error()),
    );
    return;
  }

  // Page navigations and remaining static files
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(event.request, res.clone()));
        return res;
      })
      .catch(async () => {
        const exact = await caches.match(event.request);
        if (exact) return exact;
        if (event.request.mode === "navigate") {
          const pathMatch = await caches.match(url.pathname);
          if (pathMatch) return pathMatch;
          if (url.pathname.startsWith("/app/lesson/")) {
            const lessonShell = await caches.match("/app/lesson/offline");
            if (lessonShell) return lessonShell;
          }
          if (url.pathname.startsWith("/app/speak/")) {
            const speakShell = await caches.match("/app/speak/offline");
            if (speakShell) return speakShell;
          }
          if (url.pathname.startsWith("/app/podcast/")) {
            const podcastShell = await caches.match("/app/podcast/offline");
            if (podcastShell) return podcastShell;
          }
          if (url.pathname.startsWith("/app")) {
            const segments = url.pathname.split("/").filter(Boolean);
            while (segments.length > 1) {
              segments.pop();
              const parent = await caches.match(`/${segments.join("/")}`);
              if (parent) return parent;
            }
            const appShell = await caches.match("/app");
            if (appShell) return appShell;
          }
          return (await caches.match("/")) || Response.error();
        }
        return Response.error();
      }),
  );
});
