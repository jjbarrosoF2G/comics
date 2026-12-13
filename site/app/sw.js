// Pulp Reader web beta: keeps the app itself on the device so it opens with no connection.
// Comics are not here: they live in IndexedDB. A new build changes VERSION, which installs a fresh copy and drops the old one.
const VERSION = '2430bbf8a0';
const CACHE = 'pulp-app-' + VERSION;
const FILES = ['./', 'manifest.webmanifest', 'pdf.min.js', 'pdf.worker.min.js', 'unrar-worker.js', 'unrar.wasm', 'icon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'favicon.png', 'comic-neue-700.woff2', 'comic-neue-700i.woff2', 'anton-latin.woff2', 'alfa-slab-latin.woff2', 'rubik-dirt-latin.woff2', 'permanent-marker-latin.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pulp-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  // the page: try the network briefly so updates arrive, fall back to the saved copy offline
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const net = await Promise.race([fetch(r), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))]);
        if (net && net.ok) { c.put('./', net.clone()); return net; }
        return (await c.match('./')) || net;
      } catch (err) { return (await c.match('./')) || Response.error(); }
    })());
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r)));
});
