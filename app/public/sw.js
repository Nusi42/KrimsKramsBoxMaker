// Keeps the last page for visits without a network. With one, the newest is used.
const CACHE = "KrimsKramsBoxMaker";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(["./", "./manifest.webmanifest", "./icon.svg"])),
  );
  void self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(async (answer) => {
        if (answer.ok) await (await caches.open(CACHE)).put(e.request, answer.clone());
        return answer;
      })
      .catch(
        async () => (await caches.match(e.request, { ignoreSearch: true })) ?? Response.error(),
      ),
  );
});
