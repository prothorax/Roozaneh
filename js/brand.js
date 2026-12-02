/* نشان برنامه: عنوان، آیکون و نشانهٔ متنی یا لوگو */
import { esc } from './util.js';

const ICON_FILES = { icon: 'favicon.png', 'apple-touch-icon': 'apple-touch-icon.png' };

export function appTitle(settings = {}) {
  const name = settings.appName || 'روزانه';
  const tagline = settings.tagline || '';
  return tagline ? `${name} — ${tagline}` : name;
}

export function applyBrand(settings = {}) {
  if (typeof document === 'undefined') return;
  document.title = appTitle(settings);
  Object.keys(ICON_FILES).forEach((rel) => {
    const link = document.querySelector(`link[rel="${rel}"]`);
    if (link) link.href = settings.iconImage || ICON_FILES[rel];
  });
}

export function brandMark(settings = {}) {
  if (settings.logoImage) return `<img class="brand-image" src="${esc(settings.logoImage)}" alt="">`;
  return esc(settings.brandText || 'روز');
}
