const CACHE_NAME = 'roozaneh-shell-v1';
const APP_SHELL = [
  './index.html',
  './manifest.webmanifest',
  './assets/css/style.css',
  './js/app.js',
  './js/forms.js',
  './js/jalali.js',
  './js/parts.js',
  './js/store.js',
  './js/ui.js',
  './js/util.js',
  './js/views/board.js',
  './js/views/calendar.js',
  './js/views/dashboard.js',
  './js/views/focus.js',
  './js/views/goals.js',
  './js/views/habits.js',
  './js/views/notes.js',
  './js/views/settings.js',
  './js/views/stats.js',
  './js/views/tasks.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('roozaneh-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (requestUrl.origin !== scopeUrl.origin || !requestUrl.pathname.startsWith(scopeUrl.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        return (await cache.match(new URL('./index.html', scopeUrl).href)) || Response.error();
      }
      return Response.error();
    }
  })());
});
