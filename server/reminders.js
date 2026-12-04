/* زمان‌بند یادآوری کارها: هر دقیقه یادآوری‌های رسیده را به دستگاه کاربر می‌فرستد */
import { pool, isReady } from './db.js';
import { createNotification } from './inbox.js';

const WINDOW_MS = 15 * 60 * 1000;
let running = false;

const DUE_REMINDERS = `
  select d.user_id as user_id,
         t->>'id' as task_id,
         (t->>'remindAt')::bigint as remind_at,
         coalesce(t->>'title', 'یادآوری') as title
  from user_data d
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(d.doc->'tasks') = 'array' then d.doc->'tasks' else '[]'::jsonb end
  ) as t
  where (t->>'remindAt') ~ '^[0-9]{12,16}$'
    and (t->>'remindAt')::bigint between $1 and $2
    and coalesce(t->>'status', '') <> 'done'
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
        body: row.title,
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
