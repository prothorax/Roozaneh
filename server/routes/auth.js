/* حساب‌ها: ثبت‌نام، ورود، نشست و پروفایل */
import express from 'express';
import { pool } from '../db.js';
import {
  hashPassword, verifyPassword, passwordProblem, newId, createToken, hashToken,
  normalizeIdentifier, tooManyAttempts, clearAttempts, PASSWORD_MIN_LENGTH,
} from '../security.js';
import {
  asyncRoute, fail, serializeUser, activeSubscription, requireAuth, countUsers,
} from '../http.js';

const router = express.Router();
/* نخستین حساب همیشه مدیر است؛ نشانی این متغیر هم به‌طور خودکار مدیر می‌شود. */
const INITIAL_ADMIN_IDENTIFIER = String(process.env.INITIAL_ADMIN_EMAIL || 'mbahadorfar@gmail.com')
  .trim()
  .toLowerCase();
const SESSION_COOKIE = 'rz_session';
const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/* برای ورود به حساب ناموجود هم رمز بررسی می‌شود تا زمان پاسخ، وجود حساب را لو ندهد */
const DUMMY_HASH = hashPassword(createToken());

function cookieOptions(req) {
  const secure = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const parts = [`Path=/`, 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

async function startSession(req, res, userId) {
  const token = createToken();
  const expires = new Date(Date.now() + SESSION_DAYS * DAY_MS);
  await pool.query(
    'insert into sessions (token_hash, user_id, expires_at, user_agent) values ($1,$2,$3,$4)',
    [hashToken(token), userId, expires, String(req.headers['user-agent'] || '').slice(0, 300)],
  );
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieOptions(req)}`);
  await pool.query('update users set last_login_at = now() where id = $1', [userId]);
}

function trialSubscription(config) {
  const days = Number(config.trialDays) || 0;
  if (days <= 0) return null;
  const now = Date.now();
  return {
    planId: 'trial',
    planName: 'اشتراک آزمایشی',
    source: 'trial',
    startedAt: now,
    expiresAt: now + days * DAY_MS,
    grantedAt: now,
  };
}

export function billingSummary(user, config) {
  const subscription = activeSubscription(user.subscription) ? user.subscription : null;
  return {
    required: config.subscriptionRequired !== false,
    subscription,
    isAdmin: user.role === 'admin',
    allowed: user.role === 'admin' || config.subscriptionRequired === false || Boolean(subscription),
  };
}

router.get('/config', (req, res) => {
  res.json({ config: req.app.locals.config || {}, ok: true });
});

router.get('/auth/me', asyncRoute(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  if (req.user.active === false) return res.json({ user: null });
  res.json({ user: serializeUser(req.user), billing: billingSummary(req.user, req.app.locals.config || {}) });
}));

router.post('/auth/register', asyncRoute(async (req, res) => {
  const config = req.app.locals.config || {};
  const total = await countUsers();
  if (config.registrationEnabled === false && total > 0) {
    return fail(res, 403, 'ثبت‌نام کاربران جدید بسته است؛ از مدیر برنامه بخواهید حساب بسازد.');
  }
  if (await tooManyAttempts(pool, `register:${req.ip}`, 10)) {
    return fail(res, 429, 'تلاش‌های ثبت‌نام بیش از حد بود؛ چند دقیقه بعد دوباره تلاش کنید.');
  }
  const body = req.body || {};
  const fullName = String(body.fullName || body.full_name || '').trim().slice(0, 80);
  if (!fullName) return fail(res, 400, 'نام باید بین ۱ تا ۸۰ نویسه باشد.');
  const password = String(body.password || '');
  const problem = passwordProblem(password);
  if (problem) return fail(res, 400, problem);
  const identifier = normalizeIdentifier(body.identifier);
  if (identifier.error) return fail(res, 400, identifier.error);

  const duplicate = await pool.query('select 1 from users where identifier = $1', [identifier.value]);
  if (duplicate.rows.length) return fail(res, 409, 'با این ایمیل یا شماره قبلاً حساب ساخته شده است.');

  const role = total === 0 || identifier.value === INITIAL_ADMIN_IDENTIFIER ? 'admin' : 'user';
  const id = newId('usr');
  const subscription = trialSubscription(config);
  try {
    await pool.query(
      `insert into users (id, full_name, identifier, kind, role, active, password_hash, subscription)
       values ($1,$2,$3,$4,$5,true,$6,$7)`,
      [id, fullName, identifier.value, identifier.kind, role, hashPassword(password), subscription],
    );
  } catch (error) {
    if (String(error.code) === '23505') return fail(res, 409, 'با این ایمیل یا شماره قبلاً حساب ساخته شده است.');
    throw error;
  }
  await clearAttempts(pool, `login:${req.ip}`);
  await startSession(req, res, id);
  const created = await pool.query('select * from users where id = $1', [id]);
  res.status(201).json({ user: serializeUser(created.rows[0]), billing: billingSummary(created.rows[0], config) });
}));

router.post('/auth/login', asyncRoute(async (req, res) => {
  const config = req.app.locals.config || {};
  if (await tooManyAttempts(pool, `login:${req.ip}`)) {
    return fail(res, 429, 'تلاش‌های ورود بیش از حد بود؛ چند دقیقه بعد دوباره تلاش کنید.');
  }
  const identifier = normalizeIdentifier((req.body || {}).identifier);
  if (identifier.error) return fail(res, 400, identifier.error);
  const password = String((req.body || {}).password || '');
  if (!password) return fail(res, 400, 'رمز عبور را وارد کنید.');

  const result = await pool.query('select * from users where identifier = $1', [identifier.value]);
  const user = result.rows[0];
  // برای حساب ناموجود هم رمز بررسی می‌شود تا زمان پاسخ، وجود حساب را لو ندهد
  const valid = user ? verifyPassword(password, user.password_hash) : (verifyPassword(password, DUMMY_HASH), false);
  if (!valid) {
    return fail(res, 401, 'ایمیل یا شماره یا رمز عبور نادرست است.');
  }
  if (user.active === false) return fail(res, 403, 'این حساب غیرفعال شده است؛ با مدیر برنامه تماس بگیرید.');
  await clearAttempts(pool, `login:${req.ip}`);
  await startSession(req, res, user.id);
  res.json({ user: serializeUser(user), billing: billingSummary(user, config) });
}));

router.post('/auth/logout', asyncRoute(async (req, res) => {
  if (req.sessionHash) {
    await pool.query('delete from sessions where token_hash = $1', [req.sessionHash]);
  }
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
}));

router.patch('/auth/profile', requireAuth, asyncRoute(async (req, res) => {
  const fullName = String((req.body || {}).fullName || '').trim().slice(0, 80);
  if (!fullName) return fail(res, 400, 'نام باید بین ۱ تا ۸۰ نویسه باشد.');
  const result = await pool.query(
    'update users set full_name = $1 where id = $2 returning *',
    [fullName, req.user.id],
  );
  res.json({ user: serializeUser(result.rows[0]) });
}));

router.post('/auth/password', requireAuth, asyncRoute(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const result = await pool.query('select * from users where id = $1', [req.user.id]);
  const user = result.rows[0];
  if (!verifyPassword(String(currentPassword || ''), user.password_hash)) {
    return fail(res, 400, 'رمز عبور فعلی نادرست است.');
  }
  const problem = passwordProblem(String(newPassword || ''));
  if (problem) return fail(res, 400, problem);
  await pool.query('update users set password_hash = $1 where id = $2', [hashPassword(String(newPassword)), user.id]);
  if (req.sessionHash) {
    await pool.query('delete from sessions where user_id = $1 and token_hash <> $2', [user.id, req.sessionHash]);
  }
  res.json({ ok: true });
}));

/* خروج از همهٔ دستگاه‌های دیگر؛ نشست همین دستگاه باقی می‌ماند */
router.post('/auth/sessions/others', requireAuth, asyncRoute(async (req, res) => {
  const result = await pool.query(
    'delete from sessions where user_id = $1 and token_hash <> $2',
    [req.user.id, req.sessionHash || ''],
  );
  res.json({ ok: true, signedOut: result.rowCount || 0 });
}));

/* حذف حساب و همهٔ داده‌های آن. برای جلوگیری از حذف با نشست سرقت‌شده، رمز فعلی لازم است. */
router.post('/auth/delete', requireAuth, asyncRoute(async (req, res) => {
  const password = String((req.body || {}).password || '');
  const result = await pool.query('select * from users where id = $1', [req.user.id]);
  const user = result.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    return fail(res, 400, 'رمز عبور نادرست است؛ حساب حذف نشد.');
  }
  if (user.role === 'admin') {
    const admins = await pool.query("select count(*)::int as total from users where role = 'admin' and active = true");
    if (admins.rows[0].total <= 1) {
      return fail(res, 400, 'تنها مدیر فعال نمی‌تواند حساب خود را حذف کند؛ ابتدا مدیر دیگری تعیین کنید.');
    }
  }
  await pool.query('delete from users where id = $1', [user.id]);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
}));

/* سرور در خواندن نشست به نام کوکی نیاز دارد؛ بدون این خروجی، import در server/index.js شکست می‌خورد
   و کل برنامه بالا نمی‌آید. */
export { SESSION_COOKIE, SESSION_DAYS, cookieOptions };

export default router;
