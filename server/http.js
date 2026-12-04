/* ابزارهای مشترک مسیرها: احراز هویت، دسترسی و پاسخ‌ها */
import { pool } from './db.js';

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next))
    .catch((error) => {
      console.error('خطای مسیر', req.method, req.originalUrl, error.message);
      if (!res.headersSent) res.status(500).json({ error: 'خطای سرور؛ کمی بعد دوباره تلاش کنید.' });
    });
}

export function fail(res, status, message) {
  return res.status(status).json({ error: message });
}

export function serializeUser(row) {
  if (!row) return null;
  const kind = row.kind === 'phone' ? 'phone' : 'email';
  return {
    id: row.id,
    full_name: row.full_name || '',
    identifier: row.identifier || '',
    kind,
    role: row.role === 'admin' ? 'admin' : 'user',
    active: row.active !== false,
    email: kind === 'email' ? row.identifier : '',
    phone: kind === 'phone' ? row.identifier : '',
    subscription: row.subscription || null,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : 0,
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).getTime() : 0,
  };
}

export const activeSubscription = (subscription) => Boolean(subscription)
  && Number(subscription.expiresAt) > Date.now();

export function requireAuth(req, res, next) {
  if (!req.user) return fail(res, 401, 'نشست ورود پیدا نشد؛ دوباره وارد شوید.');
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return fail(res, 401, 'نشست ورود پیدا نشد؛ دوباره وارد شوید.');
  if (req.user.role !== 'admin') return fail(res, 403, 'این بخش فقط برای مدیر برنامه است.');
  return next();
}

export async function readConfig(req) {
  if (req.app.locals.config) return req.app.locals.config;
  return req.app.locals.config || {};
}

/* کاربر عادی بدون اشتراک فعال به داده‌ها دسترسی ندارد (اگر مدیر اشتراک را الزامی کرده باشد) */
export function requireAccess(req, res, next) {
  const config = req.app.locals.config || {};
  if (req.user && req.user.role === 'admin') return next();
  if (config.subscriptionRequired === false) return next();
  if (activeSubscription(req.user.subscription)) return next();
  return fail(res, 403, 'برای استفاده از برنامه یک اشتراک فعال لازم است. از بخش «اشتراک» پلن بخرید.');
}

export async function findUserById(id) {
  const result = await pool.query('select * from users where id = $1', [id]);
  return result.rows[0] || null;
}

export async function countUsers() {
  const result = await pool.query('select count(*)::int as total from users');
  return result.rows[0].total;
}

export function outsideArrayGuard(value, limit = 5000) {
  const list = Array.isArray(value) ? value.slice(0, limit) : [];
  return list.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
}
