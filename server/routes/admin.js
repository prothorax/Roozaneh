/* مدیریت: کاربران و تنظیمات عمومی برنامه */
import express from 'express';
import { readFile } from 'node:fs/promises';
import { pool } from '../db.js';
import { asyncRoute, fail, requireAdmin, serializeUser, activeSubscription } from '../http.js';
import { hashPassword, passwordProblem, normalizeIdentifier, newId } from '../security.js';
import { readAppConfig, writeAppConfig, DEFAULT_APP_CONFIG } from '../db.js';

const router = express.Router();
const DAY_MS = 24 * 60 * 60 * 1000;

const TEXT_LIMITS = {
  appName: 40, tagline: 80, brandText: 4, announcement: 300,
  paymentBankName: 40, paymentCardHolder: 60, paymentIban: 34, paymentNote: 300,
};
const THEMES = ['dark', 'light', 'system'];
const ACCENTS = ['mint', 'iris', 'amber', 'rose', 'sky'];
const FONTS = ['vazirmatn', 'system'];
const SCALES = [0.9, 1, 1.1, 1.2];
const SPACINGS = ['compact', 'normal', 'relaxed'];
const WEEK_STARTS = ['sat', 'sun'];
const IMAGE_PATTERN = /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 700 * 1024;

function cleanConfig(input, current) {
  const next = { ...current };
  Object.entries(TEXT_LIMITS).forEach(([key, limit]) => {
    if (input[key] !== undefined) next[key] = String(input[key] || '').trim().slice(0, limit);
  });
  ['appName', 'tagline', 'brandText'].forEach((key) => {
    if (!next[key]) next[key] = DEFAULT_APP_CONFIG[key];
  });
  ['logoImage', 'iconImage'].forEach((key) => {
    if (input[key] === undefined) return;
    const value = String(input[key] || '');
    next[key] = value && value.length <= MAX_IMAGE_CHARS && IMAGE_PATTERN.test(value) ? value : '';
  });
  if (input.registrationEnabled !== undefined) next.registrationEnabled = input.registrationEnabled !== false;
  if (input.subscriptionRequired !== undefined) next.subscriptionRequired = input.subscriptionRequired !== false;
  if (input.defaultTheme !== undefined && THEMES.includes(input.defaultTheme)) next.defaultTheme = input.defaultTheme;
  if (input.defaultAccent !== undefined && ACCENTS.includes(input.defaultAccent)) next.defaultAccent = input.defaultAccent;
  if (input.defaultFontFamily !== undefined && FONTS.includes(input.defaultFontFamily)) next.defaultFontFamily = input.defaultFontFamily;
  if (input.defaultFontScale !== undefined && SCALES.includes(Number(input.defaultFontScale))) next.defaultFontScale = Number(input.defaultFontScale);
  if (input.defaultLineSpacing !== undefined && SPACINGS.includes(input.defaultLineSpacing)) next.defaultLineSpacing = input.defaultLineSpacing;
  if (input.defaultWeekStart !== undefined && WEEK_STARTS.includes(input.defaultWeekStart)) next.defaultWeekStart = input.defaultWeekStart;
  ['pomodoroWork', 'pomodoroBreak', 'pomodoroLong', 'trialDays'].forEach((key) => {
    if (input[key] === undefined) return;
    const value = Number(input[key]);
    if (!Number.isFinite(value)) return;
    next[key] = Math.max(0, Math.min(key === 'trialDays' ? 365 : 180, Math.round(value)));
  });
  if (input.paymentCardNumber !== undefined) {
    next.paymentCardNumber = String(input.paymentCardNumber || '').replace(/\D/g, '').slice(0, 19);
  }
  return next;
}

router.get('/admin/users', requireAdmin, asyncRoute(async (req, res) => {
  const result = await pool.query('select * from users order by created_at asc limit 2000');
  res.json({ users: result.rows.map(serializeUser) });
}));

router.post('/admin/users', requireAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const fullName = String(body.fullName || '').trim().slice(0, 80);
  if (!fullName) return fail(res, 400, 'نام باید بین ۱ تا ۸۰ نویسه باشد.');
  const password = String(body.password || '');
  const problem = passwordProblem(password);
  if (problem) return fail(res, 400, problem);
  const identifier = normalizeIdentifier(body.identifier);
  if (identifier.error) return fail(res, 400, identifier.error);
  const config = await readAppConfig();
  const days = Number(config.trialDays) || 0;
  const now = Date.now();
  const subscription = days > 0 ? {
    planId: 'trial', planName: 'اشتراک آزمایشی', source: 'trial',
    startedAt: now, expiresAt: now + days * DAY_MS, grantedAt: now,
  } : null;
  try {
    const result = await pool.query(
      `insert into users (id, full_name, identifier, kind, role, active, password_hash, subscription)
       values ($1,$2,$3,$4,$5,true,$6,$7) returning *`,
      [
        newId('usr'), fullName, identifier.value, identifier.kind,
        body.role === 'admin' ? 'admin' : 'user', hashPassword(password), subscription,
      ],
    );
    res.status(201).json({ user: serializeUser(result.rows[0]) });
  } catch (error) {
    if (String(error.code) === '23505') return fail(res, 409, 'با این ایمیل یا شماره قبلاً حساب ساخته شده است.');
    throw error;
  }
}));

router.patch('/admin/users/:id', requireAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const id = req.params.id;
  const result = await pool.query('select * from users where id = $1', [id]);
  if (!result.rows.length) return fail(res, 404, 'حساب پیدا نشد.');
  const target = result.rows[0];
  if (id === req.user.id && (body.role !== undefined || body.active !== undefined)) {
    return fail(res, 400, 'نقش و وضعیت حساب خودتان را از این راه تغییر ندهید.');
  }
  if (body.role !== undefined) {
    const role = body.role === 'admin' ? 'admin' : 'user';
    if (target.role === 'admin' && role === 'user') {
      const admins = await pool.query("select count(*)::int as total from users where role = 'admin' and active = true");
      if (admins.rows[0].total <= 1) return fail(res, 400, 'دست‌کم یک مدیر فعال باید بماند.');
    }
    await pool.query('update users set role = $1 where id = $2', [role, id]);
  }
  if (body.active !== undefined) {
    const active = body.active !== false;
    await pool.query('update users set active = $1 where id = $2', [active, id]);
    if (!active) await pool.query('delete from sessions where user_id = $1', [id]);
  }
  if (body.password !== undefined) {
    const problem = passwordProblem(String(body.password || ''));
    if (problem) return fail(res, 400, problem);
    await pool.query('update users set password_hash = $1 where id = $2', [hashPassword(String(body.password)), id]);
    await pool.query('delete from sessions where user_id = $1', [id]);
  }
  const updated = await pool.query('select * from users where id = $1', [id]);
  res.json({ user: serializeUser(updated.rows[0]), subscribed: activeSubscription(updated.rows[0].subscription) });
}));

router.delete('/admin/users/:id', requireAdmin, asyncRoute(async (req, res) => {
  if (req.params.id === req.user.id) return fail(res, 400, 'حساب خودتان را نمی‌توانید حذف کنید.');
  await pool.query('delete from users where id = $1', [req.params.id]);
  res.json({ ok: true });
}));

router.patch('/admin/settings', requireAdmin, asyncRoute(async (req, res) => {
  const current = await readAppConfig();
  const next = cleanConfig(req.body || {}, current);
  const saved = await writeAppConfig(next);
  req.app.locals.config = saved;
  res.json({ config: saved });
}));

/* فایل یادداشت تحویل در مخزن نگه داشته می‌شود؛ اگر در نسخهٔ منتشرشده نبود، پاسخ روشن می‌دهیم
   نه خطای ۵۰۰. */
router.get('/admin/handover', requireAdmin, asyncRoute(async (_req, res) => {
  let contents;
  try {
    contents = await readFile(new URL('../../HANDOVER.md', import.meta.url), 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return fail(res, 404, 'فایل یادداشت تحویل در این نسخهٔ سرور نیست.');
    }
    throw error;
  }
  res.setHeader('Content-Disposition', 'attachment; filename="HANDOVER.md"');
  res.type('text/markdown').send(contents);
}));

/* اعمال ظاهر پیش‌فرض روی داده‌های همهٔ حساب‌ها */
router.post('/admin/appearance', requireAdmin, asyncRoute(async (req, res) => {
  const input = (req.body || {}).appearance || {};
  const patch = {};
  if (['dark', 'light', 'system'].includes(input.defaultTheme)) patch.theme = input.defaultTheme;
  if (['mint', 'iris', 'amber', 'rose', 'sky'].includes(input.defaultAccent)) patch.accent = input.defaultAccent;
  if (['vazirmatn', 'system'].includes(input.defaultFontFamily)) patch.fontFamily = input.defaultFontFamily;
  if ([0.9, 1, 1.1, 1.2].includes(Number(input.defaultFontScale))) patch.fontScale = Number(input.defaultFontScale);
  if (['compact', 'normal', 'relaxed'].includes(input.defaultLineSpacing)) patch.lineSpacing = input.defaultLineSpacing;
  if (['sat', 'sun'].includes(input.defaultWeekStart)) patch.weekStart = input.defaultWeekStart;
  ['pomodoroWork', 'pomodoroBreak', 'pomodoroLong'].forEach((key) => {
    const value = Number(input[key]);
    if (Number.isFinite(value) && value > 0) patch[key] = Math.round(value);
  });
  if (!Object.keys(patch).length) return fail(res, 400, 'ظاهری برای اعمال تعیین نشده است.');
  const result = await pool.query(
    `update user_data
     set doc = jsonb_set(
       jsonb_set(doc, '{settings}', coalesce(doc->'settings', '{}'::jsonb) || $1::jsonb),
       '{settingsUpdatedAt}', to_jsonb($2::bigint)
     ), version = version + 1, updated_at = now()`,
    [patch, Date.now()],
  );
  res.json({ updated: result.rowCount || 0 });
}));

export default router;
