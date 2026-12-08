/* سرور روزانه: API حساب‌ها، همگام‌سازی، اشتراک و اعلان‌ها + فایل‌های خود برنامه */
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureSchema, isReady, lastDbError, readAppConfig, pool, dbConfigured, dbSource,
} from './db.js';
import { dotenvFiles } from './env.js';
import { parseCookies, hashToken } from './security.js';
import authRoutes, { SESSION_COOKIE } from './routes/auth.js';
import dataRoutes from './routes/data.js';
import billingRoutes from './routes/billing.js';
import adminRoutes from './routes/admin.js';
import notificationRoutes from './routes/notifications.js';
import { initPush } from './notify.js';
import { startReminderLoop } from './reminders.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 8080;

const app = express();
app.disable('x-powered-by');
// پشت nginx یا پلتفرم میزبان: 1؛ اگر پورت مستقیم باز است، TRUST_PROXY=0 تا X-Forwarded-For جعلی محدودیت تلاش را دور نزند
app.set('trust proxy', Number(process.env.TRUST_PROXY || 1));
app.locals.config = {};
app.locals.dbReady = false;

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use(express.json({ limit: '10mb' }));

/* پاسخ‌های API هرگز نباید در مرورگر یا پروکسی کش شوند */
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

/* ---------------- نشست ---------------- */

app.use(async (req, res, next) => {
  req.user = null;
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token || !isReady()) return next();
    req.sessionHash = hashToken(token);
    const result = await pool.query(
      `select u.* from sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [req.sessionHash],
    );
    if (result.rows.length && result.rows[0].active !== false) req.user = result.rows[0];
  } catch (error) {
    console.warn('خواندن نشست ناموفق بود:', error.message);
  }
  next();
});

/* ---------------- تنظیمات عمومی ---------------- */

let configFetchedAt = 0;
async function refreshConfig(force = false) {
  if (!isReady()) return;
  if (!force && Date.now() - configFetchedAt < 30000) return;
  try {
    app.locals.config = await readAppConfig();
    configFetchedAt = Date.now();
  } catch (error) {
    console.warn('خواندن تنظیمات برنامه ناموفق بود:', error.message);
  }
}

app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  if (!isReady()) {
    const ready = await ensureSchema();
    if (!ready) {
      return res.status(503).json({
        error: 'پایگاه‌داده در دسترس نیست. مقدار DATABASE_URL را در تنظیمات سرور بررسی کنید.',
        db: false,
        reason: lastDbError(),
      });
    }
  }
  await refreshConfig();
  req.app.locals.config = app.locals.config;
  next();
});

app.get('/api/health', async (req, res) => {
  res.json({
    ok: true,
    db: isReady(),
    dbConfigured,
    // فقط نام متغیر و نام فایل‌ها؛ مقدار رشتهٔ اتصال هرگز برگردانده نمی‌شود.
    dbSource: dbSource || null,
    envFiles: dotenvFiles,
    reason: isReady() ? null : lastDbError(),
    time: new Date().toISOString(),
  });
});

app.use('/api', authRoutes);
app.use('/api', dataRoutes);
app.use('/api', billingRoutes);
app.use('/api', adminRoutes);
app.use('/api', notificationRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'مسیر پیدا نشد.' }));

/* ---------------- فایل‌های برنامه ---------------- */

/* فقط پوشه‌های رابط کاربری و چند فایل مشخص از بیرون خوانده می‌شوند. مسیر پیش از بررسی
   رمزگشایی می‌شود تا نشانی‌هایی مثل /%73erver/index.js هم گرفته شوند. */
const PUBLIC_DIRS = new Set(['js', 'assets']);
const PUBLIC_FILES = new Set(['index.html', 'sw.js', 'manifest.webmanifest', 'favicon.png', 'apple-touch-icon.png', 'icon.svg']);

function decodedPath(rawPath) {
  try { return decodeURIComponent(rawPath); } catch { return null; }
}

function isPublicPath(decoded) {
  if (decoded.split('/').includes('..')) return false;
  const parts = decoded.split('/').filter(Boolean);
  if (!parts.length) return true;
  if (parts.length === 1) return PUBLIC_FILES.has(parts[0]);
  return PUBLIC_DIRS.has(parts[0]);
}

const staticFiles = express.static(ROOT, {
  index: 'index.html',
  dotfiles: 'ignore',
  setHeaders(res, filePath) {
    if (/\.(js|css|webmanifest)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
    else if (/\.(woff2|png|svg)$/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
  },
});
app.use((req, res, next) => {
  const decoded = decodedPath(req.path);
  // نشانی بد، فایل‌های پنهان (نام با نقطه) و مسیرهای با بک‌اسلش یا بایت صفر همیشه ۴۰۴ می‌گیرند
  if (decoded === null || /(^|\/)\./.test(decoded) || /[\\\0]/.test(decoded)) return res.status(404).end();
  if (isPublicPath(decoded)) return staticFiles(req, res, next);
  // هر پروندهٔ دیگر (کد سرور، پیکربندی و …) هرگز سرو نمی‌شود
  if (path.posix.extname(decoded)) return res.status(404).end();
  return next();
});

app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.use((error, req, res, next) => {
  console.error('خطای سرور:', error.message);
  if (res.headersSent) return next(error);
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'حجم درخواست بیش از حد مجاز است؛ تصویر فیش را کوچک‌تر کنید.' });
  }
  res.status(500).json({ error: 'خطای سرور؛ کمی بعد دوباره تلاش کنید.' });
});

/* ---------------- راه‌اندازی ---------------- */

/* پاکسازی دوره‌ای: نشست‌های منقضی، اعلان‌های کهنه و گزارش یادآوری‌های قدیمی */
async function housekeeping() {
  if (!isReady()) return;
  try {
    await pool.query('delete from sessions where expires_at < now()');
    await pool.query("delete from notifications where created_at < now() - interval '180 days'");
    await pool.query("delete from reminder_log where sent_at < now() - interval '120 days'");
    await pool.query('delete from task_reminders where remind_at < $1', [Date.now() - 24 * 60 * 60 * 1000]);
    await pool.query('delete from auth_attempts where window_start_ms < $1', [Date.now() - 60 * 60 * 1000]);
  } catch (error) {
    console.warn('پاکسازی دوره‌ای ناموفق بود:', error.message);
  }
}

async function boot() {
  const ok = await ensureSchema();
  if (!ok) {
    console.error('سرور بدون پایگاه‌داده بالا آمد:', lastDbError());
  } else {
    await refreshConfig(true);
    await initPush();
    startReminderLoop();
    housekeeping();
    setInterval(housekeeping, 6 * 60 * 60 * 1000).unref?.();
    console.log('پایگاه‌داده آماده است.');
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`روزانه روی پورت ${PORT} اجرا شد.`);
  });

  // اگر پایگاه‌داده هنوز آماده نیست، هر ۳۰ ثانیه دوباره تلاش کن
  setInterval(async () => {
    if (isReady()) return;
    const ready = await ensureSchema();
    if (ready) {
      await refreshConfig(true);
      await initPush();
      startReminderLoop();
      console.log('اتصال پایگاه‌داده برقرار شد.');
    }
  }, 30000).unref?.();
}

boot();

process.on('SIGTERM', () => {
  console.log('خاموش‌شدن سرور…');
  pool?.end().catch(() => {});
  process.exit(0);
});
