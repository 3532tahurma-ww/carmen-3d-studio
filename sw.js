/*
 * Carmen 3D Studio - Service worker: ana uygulamadan ayrı, kendi önbelleği var, çevrimdışı çalışır.
 * 3d/ içinde bir dosya değişince VERSION'ı artır; yeni dosyayı FILES'a ekle.
 */
const PREFIX = 'carmen3d-', VERSION = PREFIX + 'v1', LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const STORY = '../js/data/story.js';
const FILES = [
  './', './manifest.json', './viewer.js', './studio.js', './spec.js', './person.js', './soft.js', './glb.js', './hair.js', './clothes.js', './builder.js',
  './engine/math.js', './engine/sculpt.js', './engine/body.js', './engine/face.js', './engine/wardrobe.js', './engine/actor.js', './engine/moves.js', './engine/gl.js', './engine/shaders.js',
  './icons/icon-192.png', './icons/icon-512.png', STORY,
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Yalnız kendi eski önbelleklerini siler; ana uygulamanınkine dokunmaz
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const key = req.mode === 'navigate' ? './' : req;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(key, { ignoreSearch: true });
    const fresh = () => fetch(req).then(res => { if (res.ok && hit) e.waitUntil(cache.put(key, res.clone())); return res; });
    // Yerel sunucu açıksa dosyalar hep diskten gelir, kapalıysa önbellekten
    if (LOCAL) return fresh().catch(() => hit || Response.error());
    // Hikaye verisi ana uygulamayla değişir: arka planda tazelenir
    if (hit && url.pathname.endsWith('/js/data/story.js')) e.waitUntil(fresh().catch(() => {}));
    return hit || fetch(req);
  }));
});
