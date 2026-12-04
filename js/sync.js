/* همگام‌سازی با سرور: بارگذاری سند حساب و فرستادن تغییرها */
import { api } from './api.js';

export function createSyncAdapter() {
  return {
    async load() {
      const res = await api('/sync');
      // نسخهٔ صفر یعنی این حساب هنوز داده‌ای روی سرور ندارد؛ دستگاه دادهٔ آغازین می‌سازد.
      const version = Number(res.version) || 0;
      return { state: version > 0 ? res.doc || null : null, version };
    },
    async save(doc) {
      const res = await api('/sync', { method: 'PUT', body: { doc } });
      return { doc: res.doc, version: Number(res.version) || 0 };
    },
  };
}

export async function fetchServerDoc() {
  const res = await api('/sync');
  return { doc: res.doc || null, version: Number(res.version) || 0 };
}
