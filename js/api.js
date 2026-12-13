/* ارتباط با سرور برنامه */
import { isPreview } from './preview.js';

const BASE = '/api';

function defaultMessage(status) {
  if (status === 401) return 'نشست ورود پیدا نشد؛ دوباره وارد شوید.';
  if (status === 403) return 'دسترسی به این بخش مجاز نیست.';
  if (status === 404) return 'موردی پیدا نشد.';
  if (status === 413) return 'حجم درخواست بیش از حد مجاز است.';
  if (status === 429) return 'درخواست‌ها بیش از حد بود؛ کمی بعد دوباره تلاش کنید.';
  if (status >= 500) return 'خطای سرور؛ کمی بعد دوباره تلاش کنید.';
  return 'درخواست انجام نشد.';
}

export async function api(path, { method = 'GET', body, timeout = 25000 } = {}) {
  if (isPreview) throw new Error('این قابلیت به سرور نیاز دارد و در پیش‌نمایش فعال نیست.');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller ? controller.signal : undefined,
    });
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('پاسخ سرور دیر آمد؛ اتصال اینترنت را بررسی کنید.');
    throw new Error('ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کنید.');
  } finally {
    if (timer) clearTimeout(timer);
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!response.ok) {
    const error = new Error((data && data.error) || defaultMessage(response.status));
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data || {};
}

export const isNetworkError = (error) => /ارتباط با سرور|دیر آمد/.test(String((error && error.message) || ''));
