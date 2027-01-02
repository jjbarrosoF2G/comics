// Pulp Reader web beta: keeps the app itself on the device so it opens with no connection.
// Comics are not here: they live in IndexedDB. A new build changes VERSION, which installs a fresh copy and drops the old one.
const VERSION = '6e7352f3fb';
const LABEL = '145|2027-01-02';   // PR number|build date, shown in Tu cuenta > Versión
const CACHE = 'pulp-app-' + VERSION;
const FILES = ['./', 'manifest.webmanifest', 'pdf.min.js', 'pdf.worker.min.js', 'unrar-worker.js', 'unrar.wasm', 'icon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'favicon.png', 'comic-neue-700.woff2', 'comic-neue-700i.woff2', 'anton-latin.woff2', 'alfa-slab-latin.woff2', 'rubik-dirt-latin.woff2', 'permanent-marker-latin.woff2', 'hanken-grotesk-latin.woff2'];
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
  // the embed reader for other sites (/embed) is its own small page: never answer it with the app
  if (/\/embed(\.html|\.js|-demo(\.html)?)?$|\/embed-sample\//.test(u.pathname)) return;
  // the page: open the saved copy at once (no waiting on the network at launch), then check for a newer one in the background.
  // If the page changed, it is saved for next time and the open app is told, so it can swap in quietly or offer an update.
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match('./');
      const old = hit && hit.clone();
      const net = fetch(r).then(async res => {
        if (!res || !res.ok || res.type !== 'basic') return res;
        if (!old) { await c.put('./', res.clone()); return res; }
        const id = t => { const m = /<meta name="pulp-build" content="([^"]+)"/.exec(t); return m ? m[1] : ''; };
        const [a, b] = await Promise.all([old.text(), res.clone().text()]);
        if (id(b) && id(a) !== id(b)) {
          await c.put('./', res.clone());
          const cs = await self.clients.matchAll({ type: 'window' });
          cs.forEach(x => x.postMessage({ pulp: 'new' }));
        }
        return res;
      });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      try { return await net; } catch (err) { return Response.error(); }
    })());
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r)));
});
