// Cache only the public shell and same-origin static files. No user data or Auth responses.
const CACHE = "ironix-shell-10"
const paths = [
  "/",
  "/account",
  "/brand/ironix-logo.svg",
  "/brand/ironix-white.svg",
  "/fitness/manifest.json",
  "/brand/ironix-logo-dark.svg",
  "/gear.webp",
  "/builds.webp",
  "/gear-machines.webp",
  "/movement-detail.webp",
  "/movements.webp",
  "/equipment-moves.webp",
  "/favicon.svg",
  "/manifest.webmanifest",
]
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (c) => {
        await c.addAll(paths)
        const manifest = await (await c.match("/fitness/manifest.json")).json()
        await c.addAll(manifest.map(({ id }) => "/fitness/exercises/" + id + ".svg"))
      })
      .then(() => self.skipWaiting()),
  ),
)
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      for (const key of await caches.keys()) {
        if (key.startsWith("ironix-shell-") && key !== CACHE) await caches.delete(key)
      }
    })(),
  ),
)
function asset(url) {
  const u = new URL(url)
  return (
    u.origin === self.location.origin &&
    (u.pathname.startsWith("/_next/static/") ||
      paths.slice(2).includes(u.pathname) ||
      u.pathname.startsWith("/fitness/exercises/") ||
      u.pathname.startsWith("/brand/"))
  )
}
self.addEventListener("message", (event) => {
  if (Array.isArray(event.data))
    event.waitUntil(
      caches.open(CACHE).then((c) => Promise.allSettled(event.data.filter(asset).map((u) => c.add(u)))),
    )
})
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url)
  if (req.method !== "GET" || url.origin !== self.location.origin) return
  if (req.mode === "navigate" && ["/", "/account"].includes(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const res = await fetch(req)
          if (res.ok && !url.search) await cache.put(url.pathname, res.clone())
          return res
        } catch {
          return (await cache.match(url.pathname)) || Response.error()
        }
      })(),
    )
  } else if (asset(req.url))
    event.respondWith(
      (async () => {
        const c = await caches.open(CACHE),
          cached = await c.match(req)
        if (cached) return cached
        const res = await fetch(req)
        if (res.ok) await c.put(req, res.clone())
        return res
      })(),
    )
})
