// App-shell cache only. Map tiles and API data are never pre-cached (OSM tile policy).
const PREFIX = 'lt-shell-', SHELL = PREFIX + 'v18';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/geo.js', 'js/texts.hu.js',
  'js/data.js', 'js/indicators.js', 'js/now.js', 'js/compare.js', 'js/snapshot.js', 'js/advice.js', 'js/strip.js', 'js/proxy.js', 'js/config.js', 'js/help.js',
  'js/sources/openmeteo.js', 'js/sources/sensorcommunity.js', 'js/sources/official.js', 'js/sources/extra.js',
  'rules/thresholds.json', 'rules/advice.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
// Remove only our own older shells; other caches on this origin are not ours to delete.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return; // external: straight to network
  // network first, so updates arrive at once; only good responses replace the cached copy
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(m => m ||
    // the page itself falls back to the shell; a missing script or JSON must fail, not receive HTML
    (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
