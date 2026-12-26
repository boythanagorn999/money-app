/* Offline cache. build.js fills in VERSION and FILES and writes sw.js. */
const VERSION = '9947828ce48c';
const FILES = ["./","manifest.webmanifest","css/base.css","css/excel.css","css/fonts.css","css/home.css","js/app.js","js/excel-io.js","js/excel.js","js/home.js","js/install.js","js/store.js","vendor/xlsx.bundle.js","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png"];
const PREFIX = 'money-app-';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(PREFIX + VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== PREFIX + VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(PREFIX + VERSION)
    .then((c) => c.match(key, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
