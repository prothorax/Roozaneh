/* زمان‌بند یادآوری کارها: هر دقیقه یادآوری‌های رسیده را به دستگاه کاربر می‌فرستد */
import { pool, isReady } from './db.js';
import { createNotification } from './inbox.js';

const WINDOW_MS = 15 * 60 * 1000;
let running = false;

/* جدول task_reminders (با ایندکس روی remind_at) فقط کارهای باز را دارد؛ دیگر هیچ سندی اسکن نمی‌شود */
const DUE_REMINDERS = `
  select user_id, task_id, remind_at, title
  from task_reminders
  where remind_at between $1 and $2
  limit 300
`;

async function tick() {
  if (running || !isReady()) return;
  running = true;
  const now = Date.now();
  try {
    const result = await pool.query(DUE_REMINDERS, [now - WINDOW_MS, now]);
    for (const row of result.rows) {
      const claimed = await pool.query(
        `insert into reminder_log (user_id, task_id, remind_at) values ($1,$2,$3)
         on conflict do nothing returning task_id`,
        [row.user_id, row.task_id, row.remind_at],
      );
      if (!claimed.rows.length) continue;
      await createNotification({
        userId: row.user_id,
        kind: 'reminder',
        level: 'info',
        title: 'یادآوری کار',
        body: row.title || 'یادآوری',
        url: '/#/tasks',
      }).catch(() => {});
    }
    if (Math.floor(now / 60000) % 60 === 0) {
      await pool.query("delete from reminder_log where sent_at < now() - interval '60 days'");
    }
  } catch (error) {
    console.warn('بررسی یادآوری‌ها ناموفق بود:', error.message);
  } finally {
    running = false;
  }
}

export function startReminderLoop() {
  setTimeout(tick, 12000).unref?.();
  setInterval(tick, 60000).unref?.();
}
