if ('serviceWorker' in navigator) {
  const serviceWorkerUrl = new URL('../sw.js', import.meta.url).href;
  navigator.serviceWorker.register(serviceWorkerUrl).catch((error) => {
    console.warn('Service worker registration failed', error);
  });
}
