// tools/build.mjs rellena estos valores al publicar. Sin publicar, no se guarda nada en caché.
const VERSION = '__VERSION__';
const VENDOR_VERSION = '__VENDOR_VERSION__';
const APP_FILES = [/*__APP_FILES__*/];
const VENDOR_FILES = [/*__VENDOR_FILES__*/];

const APP = 'apuntes-app-' + VERSION;
const VENDOR = 'apuntes-vendor-' + VENDOR_VERSION;
const built = APP_FILES.length > 0;

const fresh = (files) => files.map((f) => new Request(f, { cache: 'reload' }));

self.addEventListener('install', (e) => {
  if (!built) return self.skipWaiting();
  e.waitUntil((async () => {
    await (await caches.open(APP)).addAll(fresh(APP_FILES));
    // Las librerías pesadas solo se vuelven a descargar si cambian.
    const vendor = await caches.open(VENDOR);
    const missing = [];
    for (const f of VENDOR_FILES) if (!await vendor.match(f)) missing.push(f);
    await vendor.addAll(fresh(missing));
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'activar') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('apuntes-') && k !== APP && k !== VENDOR).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Primero la copia del dispositivo, sin esperar a la red.
self.addEventListener('fetch', (e) => {
  if (!built || e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    for (const name of [APP, VENDOR]) {
      const hit = await (await caches.open(name)).match(e.request, { ignoreSearch: true });
      if (hit) return hit;
    }
    return fetch(e.request);
  })());
});
