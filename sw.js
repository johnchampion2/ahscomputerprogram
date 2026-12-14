// Simple offline shell cache. Network first, so updated files always win; the cache is only a fallback.
const V = "ahs-v11";
const SHELL = ["./", "index.html", "css/style.css", "js/config.js", "js/app.js", "manifest.json",
  "assets/images/school-logo.png", "assets/images/computer-system.png",
  "assets/images/ahs-background-1.png", "assets/images/ahs-background-2.png", "assets/images/ahs-background-3.png",
  "assets/images/ahs-background-4.png", "assets/images/ahs-background-5.png", "assets/images/ahs-background-6.png",
  "assets/images/ahs-background-7.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;   // never touch the Apps Script API or CDN files
  e.respondWith(fetch(r).then(res => {
    const copy = res.clone(); caches.open(V).then(c => c.put(r, copy)).catch(() => {}); return res;
  }).catch(() => caches.match(r).then(m => m || caches.match("index.html"))));
});
