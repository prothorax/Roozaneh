/* اعلان‌های مرورگر با Web Push */
import webpush from 'web-push';
import { pool, readServerSetting, writeServerSetting } from './db.js';

let keys = { publicKey: '', privateKey: '' };
let configured = false;

export const publicKey = () => (configured ? keys.publicKey : '');

export async function initPush() {
  try {
    const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    if (envPublic && envPrivate) {
      keys = { publicKey: envPublic, privateKey: envPrivate };
    } else {
      const saved = await readServerSetting('vapid');
      if (saved && saved.publicKey && saved.privateKey) {
        keys = { publicKey: saved.publicKey, privateKey: saved.privateKey };
      } else {
        keys = webpush.generateVAPIDKeys();
        await writeServerSetting('vapid', keys);
      }
    }
    const subject = process.env.VAPID_SUBJECT || `mailto:${process.env.CONTACT_EMAIL || 'admin@roozaneh.app'}`;
    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
    configured = true;
  } catch (error) {
    configured = false;
    console.warn('اعلان‌ها فعال نشد:', error.message);
  }
}

/* ارسال اعلان به همهٔ دستگاه‌های یک کاربر */
export async function notifyUser(userId, { title, body, url = '/', tag = '' } = {}) {
  if (!configured || !userId) return 0;
  let sent = 0;
  try {
    const result = await pool.query('select id, endpoint, keys from push_subscriptions where user_id = $1', [userId]);
    for (const row of result.rows) {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: row.keys },
          JSON.stringify({ title, body, url, tag }),
        );
        sent += 1;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await pool.query('delete from push_subscriptions where id = $1', [row.id]);
        } else {
          console.warn('ارسال اعلان ناموفق بود:', error.statusCode || error.message);
        }
      }
    }
  } catch (error) {
    console.warn('خواندن عضویت‌های اعلان ممکن نشد:', error.message);
  }
  return sent;
}
