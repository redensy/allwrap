/* Çevrimdışı çalışma: uygulama dosyaları ağ-öncelikli (güncel kalsın), kapak görselleri önbellek-öncelikli */
const APP = 'ytstats-app-v59', IMG = 'ytstats-img-v2', IMG_MAX = 1500;
const SHELL = ['./', 'index.html', 'style.css', 'data.js', 'manifest.webmanifest', 'img/icon.svg',
  ...['i18n', 'stats', 'ui', 'charts', 'views', 'details', 'story', 'share', 'video', 'fixes', 'setup', 'webapi', 'app', 'engine/util', 'engine/zip', 'engine/sources', 'engine/model', 'engine/lookup', 'engine/drive'].map(f => `js/${f}.js`)];

self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![APP, IMG].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim() {
  const c = await caches.open(IMG); const ks = await c.keys();
  for (let i = 0; i < ks.length - IMG_MAX; i++) await c.delete(ks[i]);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/') || u.pathname.endsWith('/now')) return;
  // /img: allwrap sunucusunun görsel önbelleği (adres = içerik, değişmez) → önbellek-öncelikli
  if (u.origin === location.origin && u.pathname.endsWith('/img')) {
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) { c.put(e.request, res.clone()); trim(); }
      return res;
    }));
    return;
  }
  if (/ytimg\.com|googleusercontent\.com|ggpht\.com|scdn\.co|fonts\.(googleapis|gstatic)\.com/.test(u.hostname)) {
    // Sadece CORS istekleri: CSS arka planlarının CORS'suz (opak) yanıtı, aynı URL'yi
    // crossorigin ile isteyen <img>'ye verilirse görsel yüklenmez.
    if (e.request.mode !== 'cors') return;
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) { c.put(e.request, res.clone()); trim(); }
      return res;
    }));
  } else if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(res => {
      const cl = res.clone(); caches.open(APP).then(c => c.put(e.request, cl)); return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
