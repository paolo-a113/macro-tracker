// Offline shell. Pages are network-first (so a deploy shows up right away) with the last good copy as a fallback;
// built files are cache-first because their names change whenever their contents do. /api is never touched:
// food data always comes from the server.
const CACHE = "macros-shell-v2";
const EXTRAS = ["/manifest.webmanifest", "/icon.svg", "/apple-touch-icon.png"];

const isHtml = (res) => (res.headers.get("content-type") ?? "").includes("text/html");
const assetsIn = (text) => [...new Set(text.match(/\/assets\/[\w.-]+/g) ?? [])];

// For a moment after a deploy, a new file can still be missing, and a missing file comes back as the app's HTML page.
async function load(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok || isHtml(res)) throw new Error(`${url} is not ready`);
  return res;
}

/** Saves a complete, checked version, or changes nothing: the previous one stays until every new file has arrived. */
async function precache(res) {
  const html = await res.clone().text();
  const wanted = assetsIn(html);
  for (const css of wanted.filter((u) => u.endsWith(".css"))) {
    const text = await (await load(css)).text();
    // Only the basic Latin fonts; the browser fetches (and caches) other alphabets if a food name needs them.
    wanted.push(...assetsIn(text).filter((u) => /-latin-(?!ext).*woff2$/.test(u)));
  }
  const files = await Promise.all([...EXTRAS, ...wanted].map(async (url) => [url, await load(url)]));
  await caches.delete(CACHE);
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(([url, file]) => cache.put(url, file)));
  await cache.put("/", res);
}

self.addEventListener("install", (e) => {
  e.waitUntil(fetch("/", { cache: "no-store" }).then(precache).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function page(e) {
  try {
    const res = await fetch(e.request);
    if (res.ok && isHtml(res)) {
      const copy = res.clone();
      e.waitUntil(
        (async () => {
          const old = await caches.match("/", { ignoreVary: true });
          if (!old || (await old.text()) !== (await copy.clone().text())) {
            // A new version was deployed: start over so old files do not pile up.
            await precache(copy);
          }
        })().catch(() => {}),
      );
    }
    return res;
  } catch (err) {
    const cached = await caches.match("/", { ignoreVary: true });
    if (cached) return cached;
    throw err;
  }
}

async function asset(request) {
  // Scripts and fonts are requested with an Origin header that precaching does not send; same file either way.
  const hit = await caches.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  // A missing file comes back as the app's HTML page; never store that under an asset's name.
  if (res.ok && !isHtml(res)) (await caches.open(CACHE)).put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") e.respondWith(page(e));
  else if (url.pathname.startsWith("/assets/") || EXTRAS.includes(url.pathname)) e.respondWith(asset(e.request));
});
