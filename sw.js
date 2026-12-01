const CACHE_NAME = 'roozaneh-shell-v6';
const APP_SHELL = [
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './icon.svg',
  './assets/css/style.css',
  './assets/fonts/Vazirmatn-Variable.woff2',
  './js/app.js',
  './js/auth.js',
  './js/register-sw.js',
  './js/forms.js',
  './js/jalali.js',
  './js/parts.js',
  './js/store.js',
  './js/ui.js',
  './js/util.js',
  './js/views/admin.js',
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
  const apiPrefix = new URL('./api/', scopeUrl).pathname;
  if (requestUrl.pathname.startsWith(apiPrefix)) return;

  const cacheKey = request.mode === 'navigate'
    ? new URL('./index.html', scopeUrl).href
    : request;
  const cachePromise = caches.open(CACHE_NAME);
  const networkPromise = cachePromise.then((cache) => fetch(request).then(async (response) => {
    if (response.status === 200) {
      try { await cache.put(cacheKey, response.clone()); } catch (error) { /* ذخیره‌سازی کش اختیاری است */ }
    }
    return response;
  }));

  event.waitUntil(networkPromise.then(() => undefined).catch(() => undefined));
  event.respondWith((async () => {
    const cache = await cachePromise;
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    try {
      return await networkPromise;
    } catch {
      if (request.mode === 'navigate') {
        return (await cache.match(new URL('./index.html', scopeUrl).href)) || Response.error();
      }
      return Response.error();
    }
  })());
});
