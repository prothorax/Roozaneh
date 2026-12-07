/* مسیرهای اعلان درون‌برنامه‌ای: فهرست کاربر، خواندن و ارسال مدیر */
import express from 'express';
import { pool } from '../db.js';
import { asyncRoute, fail, requireAuth, requireAdmin } from '../http.js';
import { createNotification, cleanNotification, safeUrl } from '../inbox.js';

const router = express.Router();

const VISIBLE = `(n.user_id = $1 or n.audience = 'all')
  and (n.expires_at is null or n.expires_at > now())`;

const shape = (row) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  body: row.body,
  url: safeUrl(row.url),
  level: row.level,
  read: row.read === true,
  createdAt: row.created_at ? new Date(row.created_at).getTime() : 0,
});

router.get('/notifications', requireAuth, asyncRoute(async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 60));
  const rows = await pool.query(
    `select n.id, n.kind, n.title, n.body, n.url, n.level, n.created_at,
            (r.read_at is not null) as read
     from notifications n
     left join notification_reads r on r.notification_id = n.id and r.user_id = $1
     where ${VISIBLE}
     order by n.created_at desc
     limit $2`,
    [req.user.id, limit],
  );
  const unread = await pool.query(
    `select count(*)::int as total
     from notifications n
     left join notification_reads r on r.notification_id = n.id and r.user_id = $1
     where ${VISIBLE} and r.read_at is null`,
    [req.user.id],
  );
  res.json({ notifications: rows.rows.map(shape), unread: unread.rows[0].total });
}));

router.post('/notifications/read', requireAuth, asyncRoute(async (req, res) => {
  const ids = Array.isArray((req.body || {}).ids)
    ? [...new Set(req.body.ids.map((id) => String(id)).filter(Boolean))].slice(0, 300)
    : [];
  if (!ids.length) return fail(res, 400, 'اعلانی برای علامت‌زدن انتخاب نشده است.');
  await pool.query(
    `insert into notification_reads (user_id, notification_id)
     select $1, n.id from notifications n
     where n.id = any($2::text[]) and (n.user_id = $1 or n.audience = 'all')
     on conflict do nothing`,
    [req.user.id, ids],
  );
  res.json({ ok: true });
}));

router.post('/notifications/read-all', requireAuth, asyncRoute(async (req, res) => {
  await pool.query(
    `insert into notification_reads (user_id, notification_id)
     select $1, n.id from notifications n
     where (n.user_id = $1 or n.audience = 'all')
       and (n.expires_at is null or n.expires_at > now())
     on conflict do nothing`,
    [req.user.id],
  );
  res.json({ ok: true });
}));

router.get('/notifications/sent', requireAdmin, asyncRoute(async (req, res) => {
  const rows = await pool.query(
    `select n.id, n.kind, n.title, n.body, n.url, n.level, n.audience, n.created_at,
            u.full_name as target_name, u.identifier as target_identifier,
            (select count(*)::int from notification_reads r where r.notification_id = n.id) as read_count
     from notifications n
     left join users u on u.id = n.user_id
     order by n.created_at desc
     limit 100`,
  );
  res.json({
    notifications: rows.rows.map((row) => ({
      ...shape({ ...row, read: true }),
      audience: row.audience,
      target: row.target_name || row.target_identifier || '',
      readCount: Number(row.read_count) || 0,
    })),
  });
}));

router.post('/notifications', requireAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const clean = cleanNotification(body);
  if (!clean) return fail(res, 400, 'عنوان اعلان را وارد کنید.');
  const audience = body.audience === 'all' ? 'all' : 'user';
  let userId = null;
  if (audience === 'user') {
    userId = String(body.userId || '');
    if (!userId) return fail(res, 400, 'کاربر مقصد را انتخاب کنید.');
    const target = await pool.query('select id, active from users where id = $1', [userId]);
    if (!target.rows.length) return fail(res, 404, 'کاربر پیدا نشد.');
    if (target.rows[0].active === false) return fail(res, 400, 'این حساب غیرفعال است.');
  }

  const id = await createNotification({
    userId,
    audience,
    kind: 'admin',
    title: clean.title,
    body: clean.body,
    url: clean.url,
    level: clean.level,
    createdBy: req.user.id,
  });
  if (!id) return fail(res, 500, 'ثبت اعلان ممکن نشد.');

  const created = await pool.query('select * from notifications where id = $1', [id]);
  res.status(201).json({ notification: shape({ ...created.rows[0], read: true }) });
}));

router.delete('/notifications/:id', requireAdmin, asyncRoute(async (req, res) => {
  await pool.query('delete from notifications where id = $1', [req.params.id]);
  res.json({ ok: true });
}));

export default router;
