const CACHE_NAME = 'biblia-pwa-v15';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './data/beginner-content.json',
  './data/book-intros.json',
  './data/teachings.json',
  './data/cross-references.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './js/books.js',
  './js/hebrew.js',
  './js/greek.js',
  './js/starter-data.js',
  './js/starter-strongs.js',
  './js/strongs-es.js',
  './js/strongs.js',
  './js/db.js',
  './js/api.js',
  './js/supabase.js',
  './js/devotional.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // External Bible API requests: network-only (IndexedDB handles Bible & Strong's data offline)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Same-origin app shell: network-first with cache fallback so updates arrive cleanly
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
  );
});
