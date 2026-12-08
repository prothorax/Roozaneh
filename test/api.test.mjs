/* تست یکپارچهٔ API روی یک سرور واقعی و PostgreSQL */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import pg from 'pg';

const { Pool } = pg;
const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.TEST_PORT || 8199);
const BASE = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = process.env.DATABASE_URL || '';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeClient() {
  let cookie = '';
  async function call(method, url, body) {
    const response = await fetch(BASE + url, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const cookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : []);
    if (cookies.length) cookie = cookies.map((item) => item.split(';')[0]).join('; ');
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { status: response.status, data, text, headers: response.headers };
  }
  return { call, clear: () => { cookie = ''; } };
}

async function startServer(logs) {
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => logs.push(String(chunk)));

  const started = Date.now();
  while (Date.now() - started < 45000) {
    if (child.exitCode !== null) throw new Error(`سرور بسته شد:\n${logs.join('')}`);
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) {
        const data = await response.json();
        if (data.db) return child;
      }
    } catch { /* سرور هنوز بالا نیامده */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`سرور در زمان مقرر آماده نشد:\n${logs.join('')}`);
}

test('جریان کامل API', { skip: DATABASE_URL ? false : 'DATABASE_URL لازم است' }, async (t) => {
  const logs = [];
  const pool = new Pool({ connectionString: DATABASE_URL, ssl: false });
  let child = null;

  t.after(async () => {
    if (child) child.kill('SIGKILL');
    await pool.end().catch(() => {});
  });

  // سرور اول بالا می‌آید تا جدول‌ها ساخته شوند، بعد پایگاه‌داده تمیز می‌شود
  child = await startServer(logs);
  await pool.query('truncate table users cascade');
  await pool.query('truncate table plans cascade');
  const admin = makeClient();
  const userA = makeClient();
  const userB = makeClient();
  const suffix = Date.now().toString(36);
  const state = {};

  try {
    await t.test('سلامت سرور و پایگاه‌داده', async () => {
      const response = await admin.call('GET', '/api/health');
      assert.equal(response.status, 200);
      assert.equal(response.data.db, true);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('cache-control'), 'no-store');
    });

    await t.test('تنظیمات عمومی بدون ورود خوانده می‌شود', async () => {
      const response = await admin.call('GET', '/api/config');
      assert.equal(response.status, 200);
      assert.ok(response.data.config.appName);
    });

    await t.test('دسترسی بی‌نشست رد می‌شود', async () => {
      const response = await admin.call('GET', '/api/sync');
      assert.equal(response.status, 401);
    });

    await t.test('رمز ضعیف پذیرفته نمی‌شود', async () => {
      const response = await admin.call('POST', '/api/auth/register', {
        fullName: 'مدیر', identifier: `admin-${suffix}@example.com`, password: 'short',
      });
      assert.equal(response.status, 400);
      assert.match(response.data.error, /رمز/);
    });

    await t.test('نخستین حساب مدیر می‌شود', async () => {
      const response = await admin.call('POST', '/api/auth/register', {
        fullName: 'مدیر برنامه', identifier: `admin-${suffix}@example.com`, password: 'StrongPass!234',
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.user.role, 'admin');
      state.adminId = response.data.user.id;
    });

    await t.test('پروفایل نشست جاری خوانده می‌شود', async () => {
      const response = await admin.call('GET', '/api/auth/me');
      assert.equal(response.status, 200);
      assert.equal(response.data.user.id, state.adminId);
      assert.equal(response.data.billing.isAdmin, true);
    });

    await t.test('شناسهٔ تکراری رد می‌شود', async () => {
      const response = await userA.call('POST', '/api/auth/register', {
        fullName: 'تکراری', identifier: `admin-${suffix}@example.com`, password: 'StrongPass!234',
      });
      assert.equal(response.status, 409);
    });

    await t.test('همگام‌سازی سند را ذخیره و برمی‌گرداند', async () => {
      const doc = {
        version: 1,
        settings: { theme: 'dark' },
        settingsUpdatedAt: 1,
        tasks: [{ id: 't1', title: 'کار نخست', status: 'todo', updatedAt: 100 }],
        projects: [], habits: [], notes: [], goals: [], sessions: [],
        tombstones: {},
        updatedAt: 100,
      };
      const put = await admin.call('PUT', '/api/sync', { doc });
      assert.equal(put.status, 200);
      assert.equal(put.data.version, 1);
      const get = await admin.call('GET', '/api/sync');
      assert.equal(get.status, 200);
      assert.equal(get.data.doc.tasks[0].title, 'کار نخست');
    });

    await t.test('با نسخهٔ فعلی، سند دوباره فرستاده نمی‌شود', async () => {
      const current = await admin.call('GET', '/api/sync');
      const same = await admin.call('GET', `/api/sync?v=${current.data.version}`);
      assert.equal(same.status, 200);
      assert.equal(same.data.unchanged, true);
      assert.equal(same.data.doc, undefined);
    });

    await t.test('ادغام سرور نسخهٔ قدیمی را جایگزین نمی‌کند', async () => {
      const stale = {
        version: 1,
        settings: { theme: 'dark' },
        settingsUpdatedAt: 1,
        tasks: [{ id: 't1', title: 'عنوان قدیمی', status: 'todo', updatedAt: 50 }],
        projects: [], habits: [], notes: [], goals: [], sessions: [],
        tombstones: {},
        updatedAt: 50,
      };
      const put = await admin.call('PUT', '/api/sync', { doc: stale });
      assert.equal(put.status, 200);
      const kept = put.data.doc.tasks.find((task) => task.id === 't1');
      assert.equal(kept.title, 'کار نخست');
    });

    await t.test('کاربر دوم با اشتراک آزمایشی ساخته می‌شود', async () => {
      const response = await userA.call('POST', '/api/auth/register', {
        fullName: 'کاربر الف', identifier: `user-a-${suffix}@example.com`, password: 'StrongPass!234',
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.user.role, 'user');
      assert.ok(response.data.billing.subscription, 'اشتراک آزمایشی باید فعال باشد');
      state.userAId = response.data.user.id;
    });

    await t.test('کاربر دوم می‌تواند همگام‌سازی کند', async () => {
      const empty = await userA.call('GET', '/api/sync');
      assert.equal(empty.status, 200);
      assert.equal(empty.data.version, 0);
      const put = await userA.call('PUT', '/api/sync', {
        doc: {
          version: 1, settings: { theme: 'light' }, settingsUpdatedAt: 1,
          tasks: [{ id: 'a1', title: 'کار الف', updatedAt: 5 }],
          projects: [], habits: [], notes: [], goals: [], sessions: [], tombstones: {}, updatedAt: 5,
        },
      });
      assert.equal(put.status, 200);
    });

    await t.test('مدیر اعلان همگانی می‌فرستد و کاربر می‌بیند', async () => {
      const sent = await admin.call('POST', '/api/notifications', {
        title: 'به‌روزرسانی برنامه', body: 'نسخهٔ تازه منتشر شد.', audience: 'all', level: 'info',
      });
      assert.equal(sent.status, 201);
      state.broadcastId = sent.data.notification.id;

      const list = await userA.call('GET', '/api/notifications');
      assert.equal(list.status, 200);
      assert.ok(list.data.notifications.some((item) => item.id === state.broadcastId));
      assert.ok(list.data.unread >= 1);
    });

    await t.test('اعلان یک کاربر فقط برای همان کاربر دیده می‌شود', async () => {
      const sent = await admin.call('POST', '/api/notifications', {
        title: 'پیام خصوصی', body: 'فقط برای شما', audience: 'user', userId: state.userAId, level: 'warn',
      });
      assert.equal(sent.status, 201);
      state.privateId = sent.data.notification.id;

      const mine = await userA.call('GET', '/api/notifications');
      assert.ok(mine.data.notifications.some((item) => item.id === state.privateId));

      const others = await admin.call('GET', '/api/notifications');
      assert.equal(others.data.notifications.some((item) => item.id === state.privateId), false);
    });

    await t.test('خواندن اعلان‌ها شمار ناخوانده را کم می‌کند', async () => {
      const before = await userA.call('GET', '/api/notifications');
      const read = await userA.call('POST', '/api/notifications/read', { ids: [state.privateId] });
      assert.equal(read.status, 200);
      const after = await userA.call('GET', '/api/notifications');
      assert.equal(after.data.unread, before.data.unread - 1);

      const all = await userA.call('POST', '/api/notifications/read-all');
      assert.equal(all.status, 200);
      const final = await userA.call('GET', '/api/notifications');
      assert.equal(final.data.unread, 0);
    });

    await t.test('کاربر عادی نمی‌تواند اعلان بفرستد', async () => {
      const response = await userA.call('POST', '/api/notifications', {
        title: 'تلاش', audience: 'all',
      });
      assert.equal(response.status, 403);
    });

    await t.test('پلن ساخته و برای کاربر دیده می‌شود', async () => {
      const created = await admin.call('POST', '/api/billing/plans', {
        name: 'ماهانه', price: 199000, durationDays: 30, description: 'دسترسی یک‌ماهه',
      });
      assert.equal(created.status, 201);
      state.planId = created.data.plan.id;

      const list = await userA.call('GET', '/api/billing/plans');
      assert.ok(list.data.plans.some((plan) => plan.id === state.planId));
    });

    await t.test('فیش ارسال و با تأیید مدیر اشتراک فعال می‌شود', async () => {
      const submitted = await userA.call('POST', '/api/billing/receipts', {
        planId: state.planId, image: PNG, trackingCode: '123456',
      });
      assert.equal(submitted.status, 201);
      assert.equal(submitted.data.receipt.status, 'pending');

      const duplicate = await userA.call('POST', '/api/billing/receipts', {
        planId: state.planId, image: PNG,
      });
      assert.equal(duplicate.status, 409);

      const receipts = await admin.call('GET', '/api/billing/receipts?all=1');
      assert.ok(receipts.data.receipts.some((receipt) => receipt.id === submitted.data.receipt.id));

      const approved = await admin.call('POST', `/api/billing/receipts/${submitted.data.receipt.id}/approve`);
      assert.equal(approved.status, 200);

      const me = await userA.call('GET', '/api/auth/me');
      assert.equal(me.data.billing.subscription.planName, 'ماهانه');

      const inbox = await userA.call('GET', '/api/notifications');
      assert.ok(inbox.data.notifications.some((item) => item.title.includes('اشتراک')));
    });

    await t.test('فیش تکراری برای پلن دیگر مجاز است', async () => {
      const created = await admin.call('POST', '/api/billing/plans', {
        name: 'سالانه', price: 1990000, durationDays: 365,
      });
      const submitted = await userA.call('POST', '/api/billing/receipts', {
        planId: created.data.plan.id, image: PNG,
      });
      assert.equal(submitted.status, 201);
    });

    await t.test('مدیر کاربران را می‌بیند و خودش را حذف نمی‌کند', async () => {
      const users = await admin.call('GET', '/api/admin/users');
      assert.equal(users.status, 200);
      assert.ok(users.data.users.length >= 2);

      const self = await admin.call('DELETE', `/api/admin/users/${state.adminId}`);
      assert.equal(self.status, 400);
    });

    await t.test('غیرفعال‌کردن کاربر نشست او را می‌بندد', async () => {
      const registered = await userB.call('POST', '/api/auth/register', {
        fullName: 'کاربر ب', identifier: `user-b-${suffix}@example.com`, password: 'StrongPass!234',
      });
      assert.equal(registered.status, 201);
      const id = registered.data.user.id;

      const patched = await admin.call('PATCH', `/api/admin/users/${id}`, { active: false });
      assert.equal(patched.status, 200);
      assert.equal(patched.data.user.active, false);

      const me = await userB.call('GET', '/api/auth/me');
      assert.equal(me.data.user, null);

      const sync = await userB.call('GET', '/api/sync');
      assert.equal(sync.status, 401);
    });

    await t.test('فایل‌های رابط کاربری سرو می‌شوند', async () => {
      const response = await admin.call('GET', '/');
      assert.equal(response.status, 200);
      assert.match(String(response.headers.get('content-type')), /text\/html/);
      assert.match(response.text.toLowerCase(), /<!doctype html>/);
      assert.match(response.text, /js\/app\.js/);
    });

    await t.test('فایل‌های سرور از بیرون خوانده نمی‌شوند', async () => {
      const response = await admin.call('GET', '/server/index.js');
      assert.equal(response.status, 404);
      const encoded = await admin.call('GET', '/%73erver/index.js');
      assert.equal(encoded.status, 404);
    });

    await t.test('خروج نشست را پاک می‌کند', async () => {
      const out = await userA.call('POST', '/api/auth/logout');
      assert.equal(out.status, 200);
      const me = await userA.call('GET', '/api/auth/me');
      assert.equal(me.data.user, null);
      const sync = await userA.call('GET', '/api/sync');
      assert.equal(sync.status, 401);
    });
  } catch (error) {
    console.error('--- log سرور ---');
    console.error(logs.join(''));
    throw error;
  }
});

/* محدودیت تلاش ورود باید پس از ری‌استارت سرور هم ادامه یابد؛ نسخهٔ حافظه‌ای این را تضمین نمی‌کرد */
test('محدودیت تلاش ورود با ری‌استارت ریست نمی‌شود', { skip: DATABASE_URL ? false : 'DATABASE_URL لازم است' }, async (t) => {
  const pool = new Pool({ connectionString: DATABASE_URL, ssl: false });
  const logs = [];
  let child = null;
  const probe = `login-probe-${Date.now().toString(36)}@example.com`;
  // محدودیت بر پایهٔ نشانی IP است؛ کلید همهٔ تست‌های محلی یکی است، پس پیش از شروع پاک می‌شود
  const key = 'login:127.0.0.1';
  await pool.query('delete from auth_attempts where key = $1', [key]);
  t.after(async () => {
    if (child) child.kill('SIGKILL');
    await pool.query('delete from auth_attempts where key = $1', [key]).catch(() => {});
    await pool.end().catch(() => {});
  });

  child = await startServer(logs);
  const client = makeClient();
  // حساب ساخته نمی‌شود: فقط تلاش‌های ناموفق شمرده می‌شوند
  for (let i = 0; i < 12; i += 1) {
    await client.call('POST', '/api/auth/login', { identifier: probe, password: 'WrongPass!234' });
  }
  const blocked = await client.call('POST', '/api/auth/login', { identifier: probe, password: 'WrongPass!234' });
  assert.equal(blocked.status, 429);

  child.kill('SIGTERM');
  await new Promise((resolve) => child.once('exit', resolve));
  child = await startServer(logs);

  const afterRestart = await client.call('POST', '/api/auth/login', { identifier: probe, password: 'WrongPass!234' });
  assert.equal(afterRestart.status, 429, 'شمارش تلاش‌ها باید پس از ری‌استارت باقی بماند');
});

