/* اعلان‌های درون‌برنامه: ساخت، ذخیره و ارسال به دستگاه‌ها */
import { pool } from './db.js';
import { notifyUser } from './notify.js';
import { newId } from './security.js';

export const NOTIFICATION_LEVELS = ['info', 'success', 'warn', 'danger'];
export const NOTIFICATION_KINDS = ['system', 'admin', 'billing', 'reminder'];

/* لینک اعلان فقط مسیر داخلی برنامه یا نشانی http(s) است؛ javascript: و طرح‌های دیگر پذیرفته نمی‌شوند */
export function safeUrl(raw) {
  const value = String(raw || '').trim().slice(0, 300);
  if (/^\/(?![\/\\])/.test(value) || /^https?:\/\//i.test(value)) return value;
  return '';
}

export function cleanNotification(input = {}) {
  const title = String(input.title || '').trim().slice(0, 120);
  if (!title) return null;
  return {
    title,
    body: String(input.body || '').trim().slice(0, 2000),
    url: safeUrl(input.url),
    level: NOTIFICATION_LEVELS.includes(input.level) ? input.level : 'info',
    kind: NOTIFICATION_KINDS.includes(input.kind) ? input.kind : 'system',
  };
}

/* یک اعلان می‌سازد و (در صورت خواستن) به دستگاه‌های کاربر می‌فرستد. */
const PUSH_BATCH = 20;

/* اعلان همگانی را دسته‌دسته می‌فرستد تا با هزاران حساب، همهٔ درخواست‌ها هم‌زمان باز نشوند */
async function pushInBatches(userIds, payload) {
  for (let i = 0; i < userIds.length; i += PUSH_BATCH) {
    await Promise.all(userIds.slice(i, i + PUSH_BATCH).map((id) => notifyUser(id, payload).catch(() => 0)));
  }
}

export async function createNotification({
  userId = null,
  audience = 'user',
  kind = 'system',
  title,
  body = '',
  url = '',
  level = 'info',
  createdBy = null,
  expiresAt = null,
  push = true,
} = {}) {
  const clean = cleanNotification({ title, body, url, level, kind });
  if (!clean) return null;
  const isBroadcast = audience === 'all';
  const target = isBroadcast ? null : userId;
  if (!isBroadcast && !target) return null;

  const id = newId('ntf');
  await pool.query(
    `insert into notifications (id, user_id, audience, kind, title, body, url, level, created_by, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id, target, isBroadcast ? 'all' : 'user', clean.kind, clean.title, clean.body,
      clean.url, clean.level, createdBy, expiresAt,
    ],
  );

  if (push) {
    const payload = {
      title: clean.title,
      body: clean.body.slice(0, 160),
      url: clean.url || '/#/notifications',
      tag: `ntf-${id}`,
    };
    try {
      if (isBroadcast) {
        const users = await pool.query('select id from users where active = true limit 5000');
        pushInBatches(users.rows.map((row) => row.id), payload).catch(() => {});
      } else {
        notifyUser(target, payload).catch(() => {});
      }
    } catch (error) {
      console.warn('ارسال اعلان به دستگاه‌ها ناموفق بود:', error.message);
    }
  }

  return id;
}
