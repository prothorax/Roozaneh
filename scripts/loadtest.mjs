/* تست بار: حساب‌های فراوان با همگام‌سازی همزمان روی یک سرور واقعی و PostgreSQL.
   اجرا: DATABASE_URL=... npm run loadtest   (با LOAD_USERS، LOAD_CONCURRENCY، LOAD_TASKS و LOAD_P95_MS تنظیم می‌شود) */
import { spawn } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { hashPassword, createToken, hashToken } from '../server/security.js';

const { Pool } = pg;
const ROOT = path.resolve(import.meta.dirname, '..');
const DATABASE_URL = process.env.DATABASE_URL || '';
const USERS = Number(process.env.LOAD_USERS || 1000);
const CONCURRENCY = Number(process.env.LOAD_CONCURRENCY || 25);
const TASKS = Number(process.env.LOAD_TASKS || 40);
const PORT = Number(process.env.LOAD_PORT || 8299);
const P95_LIMIT_MS = Number(process.env.LOAD_P95_MS || 1500);
const BASE = `http://127.0.0.1:${PORT}`;
const MARK = '@loadtest.invalid';
const OPS = ['GET_FULL', 'PUT', 'GET_CHECK'];

const percentile = (sorted, p) => (sorted.length
  ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
  : 0);

function startServer() {
  const logs = [];
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => logs.push(String(chunk)));
  return { child, logs };
}

async function waitForDatabase({ child, logs }) {
  const started = Date.now();
  while (Date.now() - started < 60000) {
    if (child.exitCode !== null) throw new Error(`سرور بسته شد:\n${logs.join('')}`);
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok && (await response.json()).db) return;
    } catch { /* هنوز بالا نیامده */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`سرور آماده نشد:\n${logs.join('')}`);
}

/* حساب‌ها و نشست‌ها مستقیم در پایگاه‌داده ساخته می‌شوند؛ ساخت هر حساب با ورود، scrypt را هزار بار اجرا می‌کرد */
async function seed(pool) {
  const passwordHash = hashPassword('LoadTest!2345');
  const subscription = JSON.stringify({
    planId: 'load', planName: 'بار', source: 'manual',
    startedAt: Date.now(), grantedAt: Date.now(), expiresAt: Date.now() + 30 * 86400000,
  });
  const tokens = [];
  const expiresAt = new Date(Date.now() + 30 * 86400000);
  for (let start = 0; start < USERS; start += 200) {
    const ids = []; const names = []; const idents = []; const tokenHashes = [];
    for (let i = start; i < Math.min(USERS, start + 200); i += 1) {
      const token = createToken();
      tokens[i] = token;
      ids.push(`load_${i}`);
      names.push(`کاربر بار ${i}`);
      idents.push(`load-${i}${MARK}`);
      tokenHashes.push(hashToken(token));
    }
    await pool.query(
      `insert into users (id, full_name, identifier, kind, role, active, password_hash, subscription)
       select x.id, x.name, x.ident, 'email', 'user', true, $4, $5::jsonb
       from unnest($1::text[], $2::text[], $3::text[]) as x(id, name, ident)`,
      [ids, names, idents, passwordHash, subscription],
    );
    await pool.query(
      `insert into sessions (token_hash, user_id, expires_at, user_agent)
       select x.h, x.u, $3, 'loadtest' from unnest($1::text[], $2::text[]) as x(h, u)`,
      [tokenHashes, ids, expiresAt],
    );
  }
  return tokens;
}

function docFor(index, now) {
  const tasks = Array.from({ length: TASKS }, (_, j) => ({
    id: `t_${index}_${j}`,
    title: `کار ${j} کاربر ${index}`,
    note: '',
    status: j % 5 === 0 ? 'done' : 'todo',
    priority: 'med',
    projectId: '',
    tags: ['بار'],
    subtasks: [],
    repeat: 'none',
    due: '',
    time: '',
    remindOffset: -1,
    remindAt: 0,
    blockedBy: [],
    estimate: 0,
    createdAt: now,
    doneAt: null,
    order: j,
    updatedAt: now,
  }));
  return {
    version: 1,
    settings: { theme: 'dark' },
    settingsUpdatedAt: now,
    projects: [], habits: [], notes: [], goals: [], sessions: [],
    tasks,
    tombstones: {},
    updatedAt: now,
  };
}

async function runUser(index, token, stats) {
  const cookie = `rz_session=${encodeURIComponent(token)}`;
  const call = async (op, method, url, body) => {
    const started = performance.now();
    try {
      const response = await fetch(BASE + url, {
        method,
        headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      stats.latency[op].push(performance.now() - started);
      if (!response.ok) {
        stats.errors.push(`${op} ${response.status}`);
        return null;
      }
      return await response.json();
    } catch (error) {
      stats.latency[op].push(performance.now() - started);
      stats.errors.push(`${op} ${error.message}`);
      return null;
    }
  };

  await call('GET_FULL', 'GET', '/api/sync');
  const saved = await call('PUT', 'PUT', '/api/sync', { doc: docFor(index, Date.now()) });
  await call('GET_CHECK', 'GET', `/api/sync?v=${saved ? saved.version : 0}`);
}

async function run(pool, tokens) {
  const stats = { latency: Object.fromEntries(OPS.map((op) => [op, []])), errors: [] };
  let next = 0;
  const worker = async () => {
    while (next < USERS) {
      const index = next;
      next += 1;
      await runUser(index, tokens[index], stats);
    }
  };
  const started = performance.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { stats, seconds: (performance.now() - started) / 1000 };
}

async function cleanup(pool) {
  await pool.query('delete from users where identifier like $1', [`%${MARK}`]);
}

async function main() {
  if (!DATABASE_URL) {
    console.error('DATABASE_URL لازم است.');
    process.exit(2);
  }
  const pool = new Pool({ connectionString: DATABASE_URL, ssl: false, max: 10 });
  const server = startServer();
  let failed = false;
  try {
    await waitForDatabase(server);
    await cleanup(pool);
    const tokens = await seed(pool);
    console.log(`حساب‌ها ساخته شدند: ${USERS} حساب، ${CONCURRENCY} همزمان، ${TASKS} کار برای هر حساب`);

    const { stats, seconds } = await run(pool, tokens);

    console.log(`\nزمان کل: ${seconds.toFixed(1)} ثانیه`);
    for (const op of OPS) {
      const sorted = [...stats.latency[op]].sort((a, b) => a - b);
      const p95 = percentile(sorted, 95);
      console.log(`${op.padEnd(10)} تعداد ${sorted.length}  میانه ${percentile(sorted, 50).toFixed(0)}ms  ۹۵٪ ${p95.toFixed(0)}ms  بیشینه ${(sorted.at(-1) || 0).toFixed(0)}ms`);
      if (p95 > P95_LIMIT_MS) {
        console.error(`× ${op}: ۹۵٪ از ${P95_LIMIT_MS}ms بیشتر است`);
        failed = true;
      }
    }

    if (stats.errors.length) {
      console.error(`× ${stats.errors.length} خطا؛ نمونه: ${stats.errors.slice(0, 5).join(' | ')}`);
      failed = true;
    }

    const { rows } = await pool.query(
      `select count(*)::int as total from user_tasks ut join users u on u.id = ut.user_id
       where u.identifier like $1`,
      [`%${MARK}`],
    );
    const expected = USERS * TASKS;
    console.log(`کارهای ذخیره‌شده در جدول: ${rows[0].total} از ${expected}`);
    if (rows[0].total !== expected) {
      console.error('× شمار کارهای ذخیره‌شده با انتظار نمی‌خواند');
      failed = true;
    }
  } finally {
    server.child.kill('SIGTERM');
    await cleanup(pool).catch(() => {});
    await pool.end().catch(() => {});
  }
  if (failed) {
    console.error('\nتست بار شکست خورد.');
    process.exit(1);
  }
  console.log('\nتست بار با موفقیت گذشت.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
