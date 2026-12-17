// Offline support: cache the app itself (your books live in IndexedDB, not here).
const VERSION = 'hearth-v15';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/db.js', 'js/state.js', 'js/formats.js', 'js/covers.js', 'js/flow.js', 'js/pdfview.js',
  'js/turn.js', 'js/ambient.js', 'js/reader.js', 'js/library.js', 'js/voice.js', 'js/snippet.js', 'js/exporter.js', 'js/welcome.js', 'js/rating.js', 'js/mood.js', 'js/cloud.js', 'js/account.js', 'js/spaces.js', 'js/help.js', 'js/mobi.js', 'js/kindle.js', 'js/config.js', 'lib/supabase.js',
  'lib/jszip.min.js', 'lib/pdf.min.mjs', 'lib/pdf.worker.min.mjs', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// network first (so updates arrive), cache as fallback when offline
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // always ask the server for the newest version first (cache: 'no-cache' revalidates instead of reusing old copies)
  e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
