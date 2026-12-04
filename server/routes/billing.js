/* اشتراک‌ها: پلن‌ها، فیش‌های کارت به کارت و فعال‌سازی */
import express from 'express';
import { pool } from '../db.js';
import { asyncRoute, fail, requireAuth, requireAdmin, activeSubscription, serializeUser } from '../http.js';
import { newId } from '../security.js';
import { createNotification } from '../inbox.js';

const router = express.Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RECEIPT_CHARS = 900 * 1024;

const planOf = (row) => (row ? {
  id: row.id,
  name: row.name,
  price: Number(row.price) || 0,
  durationDays: Number(row.duration_days) || 30,
  description: row.description || '',
  active: row.active !== false,
  createdAt: row.created_at ? new Date(row.created_at).getTime() : 0,
} : null);

const receiptOf = (row) => (row ? {
  id: row.id,
  accountId: row.user_id,
  planId: row.plan_id,
  planName: row.plan_name,
  price: Number(row.price) || 0,
  durationDays: Number(row.duration_days) || 30,
  image: row.image || '',
  trackingCode: row.tracking_code || '',
  status: ['pending', 'approved', 'rejected'].includes(row.status) ? row.status : 'pending',
  createdAt: row.created_at ? new Date(row.created_at).getTime() : 0,
  reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).getTime() : 0,
  rejectReason: row.reject_reason || '',
} : null);

/* مدت پلن به اشتراک فعلی اضافه می‌شود (تمدید پشت سر هم) */
export async function grantSubscription(userId, { planId, planName, durationDays, source }) {
  const result = await pool.query('select subscription from users where id = $1', [userId]);
  if (!result.rows.length) throw new Error('حساب کاربر پیدا نشد.');
  const current = activeSubscription(result.rows[0].subscription) ? result.rows[0].subscription : null;
  const now = Date.now();
  const subscription = {
    planId,
    planName,
    source,
    startedAt: current ? current.startedAt : now,
    expiresAt: (current ? Number(current.expiresAt) : now) + (Number(durationDays) || 30) * DAY_MS,
    grantedAt: now,
  };
  await pool.query('update users set subscription = $1 where id = $2', [subscription, userId]);
  return subscription;
}

router.get('/billing/plans', requireAuth, asyncRoute(async (req, res) => {
  const admin = req.user.role === 'admin';
  const result = await pool.query(
    `select * from plans ${admin ? '' : 'where active = true'} order by price asc, created_at asc`,
  );
  res.json({ plans: result.rows.map(planOf) });
}));

router.post('/billing/plans', requireAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim().slice(0, 60);
  if (!name) return fail(res, 400, 'نام پلن را وارد کنید.');
  const price = Math.max(0, Math.round(Number(body.price) || 0));
  const durationDays = Math.min(3650, Math.max(1, Math.round(Number(body.durationDays) || 30)));
  const id = newId('pln');
  const result = await pool.query(
    `insert into plans (id, name, price, duration_days, description, active)
     values ($1,$2,$3,$4,$5,$6) returning *`,
    [id, name, price, durationDays, String(body.description || '').slice(0, 200), body.active !== false],
  );
  res.status(201).json({ plan: planOf(result.rows[0]) });
}));

router.patch('/billing/plans/:id', requireAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const fields = [];
  const values = [];
  const set = (column, value) => {
    values.push(value);
    fields.push(`${column} = $${values.length}`);
  };
  if (body.name !== undefined) {
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return fail(res, 400, 'نام پلن را وارد کنید.');
    set('name', name);
  }
  if (body.price !== undefined) set('price', Math.max(0, Math.round(Number(body.price) || 0)));
  if (body.durationDays !== undefined) set('duration_days', Math.min(3650, Math.max(1, Math.round(Number(body.durationDays) || 30))));
  if (body.description !== undefined) set('description', String(body.description || '').slice(0, 200));
  if (body.active !== undefined) set('active', body.active !== false);
  if (!fields.length) return fail(res, 400, 'تغییری برای ذخیره نیست.');
  values.push(req.params.id);
  const result = await pool.query(`update plans set ${fields.join(', ')} where id = $${values.length} returning *`, values);
  if (!result.rows.length) return fail(res, 404, 'پلن پیدا نشد.');
  res.json({ plan: planOf(result.rows[0]) });
}));

router.delete('/billing/plans/:id', requireAdmin, asyncRoute(async (req, res) => {
  await pool.query('delete from plans where id = $1', [req.params.id]);
  res.json({ ok: true });
}));

router.get('/billing/receipts', requireAuth, asyncRoute(async (req, res) => {
  const admin = req.user.role === 'admin' && req.query.all === '1';
  const result = await pool.query(
    `select * from receipts ${admin ? '' : 'where user_id = $1'}
     order by case when status = 'pending' then 0 else 1 end, created_at desc limit 200`,
    admin ? [] : [req.user.id],
  );
  res.json({ receipts: result.rows.map(receiptOf) });
}));

router.post('/billing/receipts', requireAuth, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const image = String(body.image || '');
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > MAX_RECEIPT_CHARS) {
    return fail(res, 400, 'تصویر فیش معتبر نیست یا بیش از حد بزرگ است.');
  }
  const planId = String(body.planId || '');
  const planResult = await pool.query('select * from plans where id = $1 and active = true', [planId]);
  if (!planResult.rows.length) return fail(res, 400, 'این پلن دیگر در دسترس نیست.');
  const plan = planResult.rows[0];
  const pending = await pool.query(
    "select 1 from receipts where user_id = $1 and plan_id = $2 and status = 'pending'",
    [req.user.id, plan.id],
  );
  if (pending.rows.length) return fail(res, 409, 'برای این پلن یک فیش در انتظار بررسی دارید؛ منتظر نتیجهٔ مدیر بمانید.');

  const result = await pool.query(
    `insert into receipts (id, user_id, plan_id, plan_name, price, duration_days, image, tracking_code)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
    [
      newId('rcp'), req.user.id, plan.id, plan.name, Number(plan.price) || 0,
      Number(plan.duration_days) || 30, image, String(body.trackingCode || '').slice(0, 40),
    ],
  );
  res.status(201).json({ receipt: receiptOf(result.rows[0]) });
}));

router.post('/billing/receipts/:id/approve', requireAdmin, asyncRoute(async (req, res) => {
  const result = await pool.query("select * from receipts where id = $1 and status = 'pending'", [req.params.id]);
  if (!result.rows.length) return fail(res, 404, 'فیش در انتظار بررسی پیدا نشد.');
  const receipt = result.rows[0];
  await grantSubscription(receipt.user_id, {
    planId: receipt.plan_id,
    planName: receipt.plan_name,
    durationDays: Number(receipt.duration_days) || 30,
    source: 'receipt',
  });
  await pool.query("update receipts set status = 'approved', reviewed_at = now() where id = $1", [receipt.id]);
  createNotification({
    userId: receipt.user_id,
    kind: 'billing',
    level: 'success',
    title: 'اشتراک شما فعال شد',
    body: `فیش پلن «${receipt.plan_name}» تأیید شد.`,
    url: '/#/subscription',
  }).catch(() => {});
  res.json({ ok: true });
}));

router.post('/billing/receipts/:id/reject', requireAdmin, asyncRoute(async (req, res) => {
  const reason = String((req.body || {}).reason || '').slice(0, 200);
  const result = await pool.query(
    "update receipts set status = 'rejected', reviewed_at = now(), reject_reason = $1 where id = $2 and status = 'pending' returning *",
    [reason, req.params.id],
  );
  if (!result.rows.length) return fail(res, 404, 'فیش در انتظار بررسی پیدا نشد.');
  createNotification({
    userId: result.rows[0].user_id,
    kind: 'billing',
    level: 'danger',
    title: 'فیش شما رد شد',
    body: reason ? `دلیل: ${reason}` : 'برای اطلاعات بیشتر با پشتیبانی تماس بگیرید.',
    url: '/#/subscription',
  }).catch(() => {});
  res.json({ ok: true });
}));

router.delete('/billing/receipts/:id', requireAdmin, asyncRoute(async (req, res) => {
  await pool.query('delete from receipts where id = $1', [req.params.id]);
  res.json({ ok: true });
}));

router.post('/billing/grant', requireAdmin, asyncRoute(async (req, res) => {
  const { userId, planId } = req.body || {};
  const planResult = await pool.query('select * from plans where id = $1', [String(planId || '')]);
  if (!planResult.rows.length) return fail(res, 404, 'پلن پیدا نشد.');
  const plan = planResult.rows[0];
  await grantSubscription(String(userId || ''), {
    planId: plan.id,
    planName: plan.name,
    durationDays: Number(plan.duration_days) || 30,
    source: 'manual',
  });
  const user = await pool.query('select * from users where id = $1', [userId]);
  if (!user.rows.length) return fail(res, 404, 'حساب پیدا نشد.');
  createNotification({
    userId: user.rows[0].id,
    kind: 'billing',
    level: 'success',
    title: 'اشتراک جدید فعال شد',
    body: `پلن «${plan.name}» برای حساب شما فعال شد.`,
    url: '/#/subscription',
  }).catch(() => {});
  res.json({ user: serializeUser(user.rows[0]) });
}));

router.post('/billing/revoke', requireAdmin, asyncRoute(async (req, res) => {
  const userId = String((req.body || {}).userId || '');
  await pool.query('update users set subscription = null where id = $1', [userId]);
  const user = await pool.query('select * from users where id = $1', [userId]);
  if (!user.rows.length) return fail(res, 404, 'حساب پیدا نشد.');
  res.json({ user: serializeUser(user.rows[0]) });
}));

export default router;
