import { isPreview } from './preview.js';

if (!isPreview && 'serviceWorker' in navigator) {
  const serviceWorkerUrl = new URL('../sw.js', import.meta.url).href;
  // فقط اگر همین صفحه از پیش زیر کنترل سرویس‌ورکر بود، نسخهٔ تازه صفحه را تازه می‌کند.
  // در نخستین بازدید هنوز کنترلی نیست؛ سرویس‌ورکر تازه بی‌صدا کنترل را می‌گیرد
  // و نباید صفحه را وسط کار کاربر (مثلاً فرم نیمه‌پرشده) دوباره بارگذاری کند.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register(serviceWorkerUrl)
    .then((registration) => registration.update())
    .catch((error) => {
      console.warn('Service worker registration failed', error);
    });
}
