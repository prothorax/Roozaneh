/* ادغام داده‌های دو دستگاه بر پایهٔ «آخرین تغییر برنده» — هم در مرورگر و هم در سرور استفاده می‌شود */

export const MERGE_COLLECTIONS = ['projects', 'tasks', 'habits', 'notes', 'goals', 'sessions', 'templates'];
const TOMBSTONE_TTL = 120 * 24 * 60 * 60 * 1000;
const MAX_TOMBSTONES = 4000;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const stampOf = (item) => {
  const value = isRecord(item) ? Number(item.updatedAt) : 0;
  return Number.isFinite(value) && value > 0 ? value : 0;
};

function mergeTombstones(a, b) {
  const out = {};
  const cutoff = Date.now() - TOMBSTONE_TTL;
  const push = (source) => {
    if (!isRecord(source)) return;
    Object.keys(source).forEach((key) => {
      if (!MERGE_COLLECTIONS.includes(key) || !isRecord(source[key])) return;
      Object.entries(source[key]).forEach(([id, ts]) => {
        const value = Number(ts);
        if (!Number.isFinite(value) || value <= 0 || value < cutoff) return;
        out[key] = out[key] || {};
        if (!out[key][id] || out[key][id] < value) out[key][id] = value;
      });
    });
  };
  push(a);
  push(b);
  // سقف نگه‌داری: قدیمی‌ترین‌ها حذف می‌شوند تا سند بی‌رویه بزرگ نشود
  MERGE_COLLECTIONS.forEach((key) => {
    const entries = Object.entries(out[key] || {});
    if (entries.length <= MAX_TOMBSTONES) return;
    entries.sort((x, y) => y[1] - x[1]);
    out[key] = Object.fromEntries(entries.slice(0, MAX_TOMBSTONES));
  });
  return out;
}

function mergeList(a, b, tombstones = {}) {
  const byId = new Map();
  const push = (list) => {
    if (!Array.isArray(list)) return;
    list.forEach((item) => {
      if (!isRecord(item) || typeof item.id !== 'string' || !item.id) return;
      const previous = byId.get(item.id);
      if (!previous || stampOf(item) >= stampOf(previous)) byId.set(item.id, item);
    });
  };
  push(a);
  push(b);
  const out = [];
  byId.forEach((item, id) => {
    const dead = Number(tombstones[id]) || 0;
    if (dead && dead >= stampOf(item)) return;
    out.push(item);
  });
  return out;
}

/* دو سند (وضعیت یک حساب) را در یک سند تازه ادغام می‌کند. ورودی‌ها تغییر نمی‌کنند. */
export function mergeDoc(base, incoming) {
  const left = isRecord(base) ? base : {};
  const right = isRecord(incoming) ? incoming : {};
  const tombstones = mergeTombstones(left.tombstones, right.tombstones);
  const out = { ...left };
  MERGE_COLLECTIONS.forEach((key) => {
    out[key] = mergeList(left[key], right[key], tombstones[key] || {});
  });
  const leftSettingsAt = Number(left.settingsUpdatedAt) || Number(left.updatedAt) || 0;
  const rightSettingsAt = Number(right.settingsUpdatedAt) || Number(right.updatedAt) || 0;
  out.settings = isRecord(right.settings) && rightSettingsAt >= leftSettingsAt ? right.settings : left.settings;
  out.settingsUpdatedAt = Math.max(leftSettingsAt, rightSettingsAt);
  out.updatedAt = Math.max(Number(left.updatedAt) || 0, Number(right.updatedAt) || 0, Date.now());
  out.version = 1;
  out.tombstones = tombstones;
  return out;
}

/* آیا سند سمت راست چیزی دارد که در سمت چپ نیست؟ برای جلوگیری از ارسال بی‌مورد */
export function hasLocalChanges(base, next) {
  return JSON.stringify(base) !== JSON.stringify(next);
}
