const CACHE_NAME = 'roozaneh-shell-v26';
const APP_SHELL = [
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './icon.svg',
  './assets/css/style.css',
  './assets/fonts/Vazirmatn-Variable.woff2',
  './js/app.js',
  './js/api.js',
  './js/auth.js',
  './js/brand.js',
  './js/register-sw.js',
  './js/forms.js',
  './js/inbox.js',
  './js/jalali.js',
  './js/merge.js',
  './js/notifications.js',
  './js/parts.js',
  './js/password.js',
  './js/preview.js',
  './js/store.js',
  './js/subscriptions.js',
  './js/sync.js',
  './js/ics.js',
  './js/quickadd.js',
  './js/search.js',
  './js/ui.js',
  './js/util.js',
  './js/views/admin.js',
  './js/views/admin-notifications.js',
  './js/views/admin-subscriptions.js',
  './js/views/subscription.js',
  './js/views/board.js',
  './js/views/calendar.js',
  './js/views/dashboard.js',
  './js/views/focus.js',
  './js/views/goals.js',
  './js/views/habits.js',
  './js/views/notes.js',
  './js/views/notifications.js',
  './js/views/projects.js',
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
// یا خطای بارگذاری، نسخهٔ ذخیره‌شده پاسخ می‌دهد. پاسخ‌های API هرگز کش نمی‌شوند.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (requestUrl.origin !== scopeUrl.origin || !requestUrl.pathname.startsWith(scopeUrl.pathname)) return;
  if (requestUrl.pathname.includes('/api/')) return;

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

/* ---------------- اعلان‌ها ---------------- */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = { title: 'روزانه', body: event.data ? event.data.text() : '' };
  }
  const title = payload.title || 'روزانه';
  event.waitUntil(self.registration.showNotification(title, {
    body: payload.body || '',
    icon: './favicon.png',
    badge: './favicon.png',
    dir: 'rtl',
    lang: 'fa',
    tag: payload.tag || undefined,
    data: { url: payload.url || './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        await client.focus();
        if ('navigate' in client && client.url !== target) {
          try { await client.navigate(target); } catch (error) { /* مرورگر اجازه نداد */ }
        }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
