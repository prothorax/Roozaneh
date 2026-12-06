/* همگام‌سازی با سرور: بارگذاری سند حساب و فرستادن تغییرها */
import { api } from './api.js';

export function createSyncAdapter() {
  // آخرین نسخه‌ای که این دستگاه از سرور دیده؛ با آن، سند فقط وقتی تغییر کرده باشد دریافت می‌شود
  let known = null;
  return {
    async load({ ifChanged = false } = {}) {
      const query = ifChanged && known !== null ? `?v=${known}` : '';
      const res = await api(`/sync${query}`);
      // نسخهٔ صفر یعنی این حساب هنوز داده‌ای روی سرور ندارد؛ دستگاه دادهٔ آغازین می‌سازد.
      const version = Number(res.version) || 0;
      known = version;
      if (res.unchanged) return { state: null, version, unchanged: true };
      return { state: version > 0 ? res.doc || null : null, version };
    },
    async save(doc) {
      const res = await api('/sync', { method: 'PUT', body: { doc } });
      const version = Number(res.version) || 0;
      known = version;
      return { doc: res.doc, version };
    },
  };
}

export async function fetchServerDoc() {
  const res = await api('/sync');
  return { doc: res.doc || null, version: Number(res.version) || 0 };
}
