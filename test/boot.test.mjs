/* آزمون راه‌اندازی سرور بدون پایگاه‌داده.
   این آزمون همان خطایی را می‌گیرد که باعث شده بود سرور اصلاً بالا نیاید:
   واردکردن نامی از ماژول که آن را صادر نمی‌کند، پیش از هر درخواستی کل سرور را می‌خواباند.
   بدون پایگاه‌داده هم سرور باید بالا بیاید و صفحه و فایل‌های رابط را سرو کند. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.BOOT_TEST_PORT || 8197);
const BASE = `http://127.0.0.1:${PORT}`;

/* هر متغیری که ممکن است سرور را به یک پایگاه‌دادهٔ واقعی وصل کند */
const DB_KEYS = [
  'DATABASE_URL', 'POSTGRES_URL', 'POSTGRES_PRISMA_URL', 'NEON_DATABASE_URL',
  'DATABASE_URL_UNPOOLED', 'POSTGRES_URL_NON_POOLING', 'PGURL', 'PG_CONNECTION_STRING',
  'PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'NEON_HOST',
];

let child = null;
const logs = [];

async function startServer() {
  const env = { ...process.env, PORT: String(PORT), NODE_ENV: 'test', ROOZANEH_SKIP_DOTENV: '1' };
  DB_KEYS.forEach((key) => { delete env[key]; });
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => logs.push(String(chunk)));

  const started = Date.now();
  while (Date.now() - started < 25000) {
    if (child.exitCode !== null) {
      assert.fail(`سرور پیش از آماده‌شدن بسته شد (کد ${child.exitCode}):\n${logs.join('')}`);
    }
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return response.json();
    } catch { /* هنوز بالا نیامده */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail(`سرور در زمان مقرر پاسخ نداد:\n${logs.join('')}`);
}

before(async () => { await startServer(); });
after(() => { if (child && child.exitCode === null) child.kill('SIGKILL'); });

test('سرور بدون پایگاه‌داده بالا می‌آید و پاسخ می‌دهد', async () => {
  const response = await fetch(`${BASE}/api/health`);
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.equal(health.ok, true);
  assert.equal(health.dbConfigured, false, 'در این آزمون نباید پایگاه‌داده‌ای تنظیم باشد');
  assert.equal(health.db, false, 'بدون پایگاه‌داده، db باید false باشد');
  assert.equal(child.exitCode, null, 'سرور باید در حال اجرا بماند');
  // سرصفحه‌های امنیتی باید سر جایشان باشند
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('صفحهٔ اصلی و همهٔ فایل‌های رابط سرو می‌شوند', async () => {
  const page = await fetch(`${BASE}/`);
  assert.equal(page.status, 200);
  assert.match(String(page.headers.get('content-type')), /text\/html/);
  const html = await page.text();
  assert.match(html, /js\/app\.js/);

  // فایل ناموجود، صفحه را بی‌صدا خراب می‌کند؛ پس همهٔ ماژول‌های رابط بررسی می‌شوند
  const files = [
    'js/app.js', 'js/api.js', 'js/preview.js', 'js/store.js', 'js/ui.js', 'js/merge.js',
    'js/views/board.js', 'js/views/notes.js', 'js/views/dashboard.js', 'js/views/calendar.js',
    'assets/css/style.css', 'manifest.webmanifest', 'favicon.png',
  ];
  for (const file of files) {
    const response = await fetch(`${BASE}/${file}`);
    assert.equal(response.status, 200, `${file} سرو نشد (${response.status})`);
  }
});

test('منابع سرور از بیرون خوانده نمی‌شوند', async () => {
  for (const url of ['/server/index.js', '/server/db.js', '/%73erver/index.js', '/.env.example', '/package.json']) {
    const response = await fetch(`${BASE}${url}`);
    assert.equal(response.status, 404, `${url} نباید سرو شود (${response.status})`);
  }
});

test('مسیرهای محافظت‌شده بدون نشست ۴۰۱ می‌دهند', async () => {
  // بدون پایگاه‌داده، میدان‌دار باید ۵۰۳ یا ۴۰۱ بدهد — هرگز ۲۰۰ با داده
  for (const url of ['/api/sync', '/api/admin/users', '/api/notifications']) {
    const response = await fetch(`${BASE}${url}`);
    assert.ok([401, 503].includes(response.status), `${url}: پاسخ غیرمنتظره ${response.status}`);
  }
});
