const CACHE_PREFIX = "palkka-pwa-v";
const CACHE = `${CACHE_PREFIX}19`;
const APP_SHELL = [
  "./", "./index.html", "./styles.css", "./app.js", "./parser.js",
  "./model.js", "./analytics.js", "./storage.js", "./learning.js", "./pdf-reader.js", "./payslip-layout.js", "./payslip-proof.js", "./payslip-verify.js", "./bank-ledger.js", "./manifest.webmanifest",
  "./vendor/pdfjs/pdf.min.mjs", "./vendor/pdfjs/pdf.worker.min.mjs",
  "./icon-192.png", "./icon-512.png"
];

self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then(response => {
        const copy = response.clone();
        if (response.ok) caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
