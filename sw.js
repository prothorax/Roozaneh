const CACHE_NAME = 'roozaneh-shell-v15';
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
  './js/brand.js',
  './js/register-sw.js',
  './js/forms.js',
  './js/jalali.js',
  './js/parts.js',
  './js/password.js',
  './js/store.js',
  './js/ui.js',
  './js/util.js',
  './js/views/admin.js',
  './js/views/admin-subscriptions.js',
  './js/views/subscription.js',
  './js/subscriptions.js',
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

// شبکه اول، کش دوم: نسخهٔ تازهٔ برنامه همیشه دیده می‌شود و فقط در نبود شبکه
// یا خطای بارگذاری، نسخهٔ ذخیره‌شده پاسخ می‌دهد.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (requestUrl.origin !== scopeUrl.origin || !requestUrl.pathname.startsWith(scopeUrl.pathname)) return;

  const indexUrl = new URL('./index.html', scopeUrl).href;
  const cacheKey = request.mode === 'navigate' ? indexUrl : request;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response && response.status === 200 && response.type === 'basic') {
        try { await cache.put(cacheKey, response.clone()); } catch (error) { /* ذخیره‌سازی کش اختیاری است */ }
      }
      return response;
    } catch (error) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      if (request.mode === 'navigate') return (await cache.match(indexUrl)) || Response.error();
      return Response.error();
    }
  })());
});
