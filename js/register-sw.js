import { isPreview } from './preview.js';

if (!isPreview && 'serviceWorker' in navigator) {
  const serviceWorkerUrl = new URL('../sw.js', import.meta.url).href;
  let reloading = false;
  // اگر نسخهٔ تازهٔ سرویس‌ورکر کنترل صفحه را بگیرد، یک‌بار صفحه تازه می‌شود
  // تا نسخهٔ قدیمی کش‌شده روی دستگاه نماند.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register(serviceWorkerUrl)
    .then((registration) => registration.update())
    .catch((error) => {
      console.warn('Service worker registration failed', error);
    });
}
