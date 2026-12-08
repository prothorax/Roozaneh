/* همگام‌سازی داده‌های هر حساب و عضویت اعلان‌ها */
import express from 'express';
import { pool } from '../db.js';
import { asyncRoute, fail, requireAuth, requireAccess } from '../http.js';
import { newId } from '../security.js';
import { mergeDoc, MERGE_COLLECTIONS } from '../../js/merge.js';
import { publicKey } from '../notify.js';

const router = express.Router();
export const MAX_DOC_BYTES = 4 * 1024 * 1024;

export function emptyDoc() {
  return {
    version: 1,
    settings: {},
    settingsUpdatedAt: 0,
    projects: [],
    tasks: [],
    habits: [],
    notes: [],
    goals: [],
    sessions: [],
    templates: [],
    tombstones: {},
    updatedAt: 0,
  };
}

/* سند ورودی را به شکل قابل اعتماد درمی‌آورد: نوع‌ها، اندازه و شمار آیتم‌ها */
export function sanitizeDoc(input) {
  const base = emptyDoc();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const doc = mergeDoc(base, input);
  MERGE_COLLECTIONS.forEach((key) => {
    doc[key] = (Array.isArray(doc[key]) ? doc[key] : []).slice(0, 20000);
  });
  return doc;
}

/* جدول یادآوری‌ها از روی کارهای باز و دارای remindAt ساخته می‌شود تا زمان‌بند فقط همین ردیف‌ها را بخواند */
async function syncTaskReminders(client, userId, tasks) {
  const byKey = new Map();
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task || typeof task.id !== 'string' || !task.id || task.status === 'done') return;
    const at = Math.floor(Number(task.remindAt));
    if (!Number.isSafeInteger(at) || at <= 0) return;
    byKey.set(`${task.id}|${at}`, { id: task.id, at, title: String(task.title || '').slice(0, 500) });
  });
  await client.query('delete from task_reminders where user_id = $1', [userId]);
  const rows = [...byKey.values()];
  if (!rows.length) return;
  await client.query(
    `insert into task_reminders (user_id, task_id, remind_at, title)
     select $1::text, x.id, x.at, x.title from unnest($2::text[], $3::bigint[], $4::text[]) as x(id, at, title)`,
    [userId, rows.map((r) => r.id), rows.map((r) => r.at), rows.map((r) => r.title)],
  );
}

/* کارها در جدول user_tasks نگه داری می‌شوند؛ سند JSON فقط بقیهٔ بخش‌ها را دارد */
async function loadTasks(client, userId) {
  const result = await client.query('select data from user_tasks where user_id = $1 order by updated_at_ms desc', [userId]);
  return result.rows.map((row) => row.data);
}

async function saveTasks(client, userId, tasks, tombstones) {
  const kept = (Array.isArray(tasks) ? tasks : []).filter((task) => task && typeof task.id === 'string' && task.id);
  const ids = kept.map((task) => task.id);
  await client.query(
    'delete from user_tasks where user_id = $1 and id <> all($2::text[])',
    [userId, ids],
  );
  if (!kept.length) return;
  await client.query(
    `insert into user_tasks (user_id, id, data, updated_at_ms)
     select $1::text, x.id, x.data, x.ms
     from unnest($2::text[], $3::jsonb[], $4::bigint[]) as x(id, data, ms)
     on conflict (user_id, id) do update set data = excluded.data, updated_at_ms = excluded.updated_at_ms`,
    [
      userId,
      ids,
      kept.map((task) => JSON.stringify(task)),
      kept.map((task) => Math.min(Math.max(0, Math.floor(Number(task.updatedAt) || 0)), 8640000000000000)),
    ],
  );
}

router.get('/sync', requireAuth, requireAccess, asyncRoute(async (req, res) => {
  const result = await pool.query('select doc, version from user_data where user_id = $1', [req.user.id]);
  if (!result.rows.length) return res.json({ doc: emptyDoc(), version: 0 });
  const { doc, version } = result.rows[0];
  // اگر دستگاه همان نسخه را دارد، سند دوباره فرستاده نمی‌شود (برای همگام‌سازی دوره‌ای)
  if (req.query.v !== undefined && Number(req.query.v) === version) return res.json({ version, unchanged: true });
  const tasks = await loadTasks(pool, req.user.id);
  res.json({ doc: { ...doc, tasks }, version });
}));

router.put('/sync', requireAuth, requireAccess, asyncRoute(async (req, res) => {
  const incoming = sanitizeDoc((req.body || {}).doc);
  const serialized = JSON.stringify(incoming);
  if (serialized.length > MAX_DOC_BYTES) {
    return fail(res, 413, 'حجم داده‌ها بیش از حد مجاز است؛ کارهای انجام‌شدهٔ قدیمی را پاک کنید.');
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    const existing = await client.query(
      'select doc, version from user_data where user_id = $1 for update',
      [req.user.id],
    );
    const currentTasks = await loadTasks(client, req.user.id);
    const base = existing.rows.length ? { ...existing.rows[0].doc, tasks: currentTasks } : null;
    const merged = base ? mergeDoc(base, incoming) : incoming;
    const version = existing.rows.length ? existing.rows[0].version + 1 : 1;
    const { tasks, ...docWithoutTasks } = merged;
    await client.query(
      `insert into user_data (user_id, doc, version, updated_at) values ($1,$2,$3, now())
       on conflict (user_id) do update set doc = excluded.doc, version = excluded.version, updated_at = now()`,
      [req.user.id, JSON.stringify(docWithoutTasks), version],
    );
    await saveTasks(client, req.user.id, tasks, merged.tombstones);
    await syncTaskReminders(client, req.user.id, tasks);
    await client.query('commit');
    res.json({ doc: { ...docWithoutTasks, tasks }, version });
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

router.get('/push/key', (req, res) => {
  res.json({ key: publicKey() || '' });
});

/* نشانی Push باید https و نام دامنه باشد؛ وگرنه سرور به هر نشانی دلخواه (مثلاً شبکهٔ داخلی) درخواست می‌فرستد */
function isPushEndpoint(value) {
  if (!value || value.length > 1000) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname;
  if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host) || host.endsWith('.local')) return false;
  return true;
}

router.post('/push/subscribe', requireAuth, asyncRoute(async (req, res) => {
  const subscription = (req.body || {}).subscription;
  const endpoint = subscription && typeof subscription.endpoint === 'string' ? subscription.endpoint.trim() : '';
  if (!isPushEndpoint(endpoint) || !subscription.keys) {
    return fail(res, 400, 'اطلاعات اعلان معتبر نیست.');
  }
  const id = newId('psh');
  await pool.query(
    `insert into push_subscriptions (id, user_id, endpoint, keys) values ($1,$2,$3,$4)
     on conflict (endpoint) do update set user_id = excluded.user_id, keys = excluded.keys`,
    [id, req.user.id, endpoint, subscription.keys],
  );
  res.status(201).json({ ok: true });
}));

router.post('/push/unsubscribe', requireAuth, asyncRoute(async (req, res) => {
  const endpoint = String((req.body || {}).endpoint || '');
  if (endpoint) {
    await pool.query('delete from push_subscriptions where endpoint = $1 and user_id = $2', [endpoint, req.user.id]);
  }
  res.json({ ok: true });
}));

export default router;
