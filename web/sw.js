/*
 * anchoochak web — service worker: after the first visit the page, the engine and the
 * model are served from Cache Storage, so the app opens and works with no network.
 * Part of anchoochak — GPL-3.0-or-later.
 *
 * App shell (cache-first) · model files (cache-first; fetched with network progress by
 * the page, stored whole here) · everything else on this origin (stale-while-revalidate).
 */

const VERSION = "v25"; // bump when a shell file changes so installed apps pick it up
const SHELL = `${VERSION}-shell`;
const SHELL_FILES = [
  "./",
  "app.js",
  "docs.html",
  "style.css",
  "tokens.css",
  "sw-reg.js",
  "manifest.webmanifest",
  "assets/mascot.png",
  "assets/icon-512.png",
  "assets/fonts/Sahel-VF.woff2",
  "assets/fonts/IBMPlexSans-Variable.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await shell.addAll(SHELL_FILES);
      self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (/^v\d+-shell$/.test(key) && key !== SHELL) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

const ROOT = new URL("./", self.location.href).pathname; // ".../anchoochak/" on Pages, "/" locally
const SHELL_PATHS = new Set(SHELL_FILES.map((f) => new URL(f, self.location.href).pathname));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;
  event.respondWith(serve(req, url));
});

async function serve(req, url) {
  const hit = await caches.match(req);
  if (!hit || !SHELL_PATHS.has(url.pathname)) {
    // not a shell file (the page keeps the engine and model in its own cache, same URLs):
    // serve what is stored, otherwise pass the request through
    return hit || fetch(req);
  }
  // Shell file: answer from cache at once, so the app opens offline, then fetch the current
  // copy in the background. A new release is picked up on the next load.
  refresh(req);
  return hit;
}

function refresh(req) {
  fetch(req)
    .then((res) => (res.ok ? caches.open(SHELL).then((c) => c.put(req, res)) : null))
    .catch(() => {});
}
