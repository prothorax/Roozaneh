/* ابزارهای عمومی */

export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);

export const clamp = (n, a, b) => Math.max(a, Math.min(b, Number(n) || 0));
export const toFa = (v) => String(v ?? '').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
export const sum = (arr) => arr.reduce((a, b) => a + (Number(b) || 0), 0);
export const pct = (a, b) => (b ? clamp(Math.round((a / b) * 100), 0, 100) : 0);
export const nl2br = (s) => esc(s).replace(/\r?\n/g, '<br>');
export const groupBy = (arr, fn) => arr.reduce((acc, x) => {
  const k = fn(x);
  (acc[k] = acc[k] || []).push(x);
  return acc;
}, {});
export const uniq = (arr) => [...new Set(arr)];
export const sortBy = (arr, fn) => [...arr].sort(fn);
export const debounce = (fn, ms = 200) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};
export const truncate = (s, n = 160) => {
  const str = String(s ?? '').trim();
  return str.length > n ? `${str.slice(0, n)}…` : str;
};
export const clampNum = (n, a, b) => Math.max(a, Math.min(b, Number(n) || 0));
