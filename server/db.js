/* پایگاه‌داده: اتصال، ساخت جدول‌ها و تنظیمات مشترک سرور */
import './env.js';
import pg from 'pg';

const { Pool } = pg;

/* نام‌هایی که Neon و ابزارهای مشابه برای رشتهٔ اتصال می‌نویسند؛ نخستین مقدار موجود برنده است. */
const CONNECTION_KEYS = [
  'DATABASE_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'NEON_DATABASE_URL',
  'DATABASE_URL_UNPOOLED',
  'POSTGRES_URL_NON_POOLING',
  'PGURL',
  'PG_CONNECTION_STRING',
];

const picked = CONNECTION_KEYS
  .map((key) => ({ key, value: String(process.env[key] || '').trim() }))
  .find((item) => item.value);
const connectionString = picked ? picked.value : '';

/* اگر فقط متغیرهای جدا (PGHOST/PGUSER/…) نوشته شده باشند، خود pg آن‌ها را می‌خواند. */
const discreteHost = String(process.env.PGHOST || process.env.NEON_HOST || '').trim();
const useDiscrete = !connectionString && Boolean(discreteHost);
const hostHint = connectionString || discreteHost;

const forceSsl = String(process.env.DATABASE_SSL || '').toLowerCase();
const needsSsl = forceSsl === 'disable'
  ? false
  : forceSsl === 'require'
    || /sslmode=require|neon\.tech|supabase\.co|render\.com|railway|azure/.test(hostHint || '');

export const dbConfigured = Boolean(connectionString || useDiscrete);

/* فقط نام متغیری که استفاده شد؛ هرگز مقدار رشتهٔ اتصال بیرون داده نمی‌شود. */
export const dbSource = picked ? picked.key : (useDiscrete ? 'PGHOST' : '');

export const pool = dbConfigured
  ? new Pool({
    ...(connectionString ? { connectionString } : {}),
    max: Number(process.env.DATABASE_POOL || 6),
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 12000,
  })
  : null;

pool?.on('error', (error) => {
  console.error('خطای اتصال پایگاه‌داده:', error.message);
});

export const DEFAULT_APP_CONFIG = {
  appName: 'روزانه',
  tagline: 'برنامه‌ریزی روزمره، کنار دست شما',
  brandText: 'روز',
  logoImage: '',
  iconImage: '',
  registrationEnabled: true,
  announcement: '',
  defaultTheme: 'dark',
  defaultAccent: 'mint',
  defaultFontFamily: 'vazirmatn',
  defaultFontScale: 1,
  defaultLineSpacing: 'normal',
  defaultWeekStart: 'sat',
  pomodoroWork: 25,
  pomodoroBreak: 5,
  pomodoroLong: 15,
  subscriptionRequired: true,
  trialDays: 7,
  paymentBankName: '',
  paymentCardHolder: '',
  paymentCardNumber: '',
  paymentIban: '',
  paymentNote: '',
};

let ready = false;
let lastError = null;

export function isReady() {
  return ready;
}

export function lastDbError() {
  return lastError;
}

const SCHEMA = `
create table if not exists users (
  id text primary key,
  full_name text not null default '',
  identifier text not null unique,
  kind text not null default 'email',
  role text not null default 'user',
  active boolean not null default true,
  password_hash text not null,
  subscription jsonb,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists sessions (
  token_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  user_agent text
);
create index if not exists sessions_user_idx on sessions(user_id);
create index if not exists sessions_expires_idx on sessions(expires_at);

create table if not exists user_data (
  user_id text primary key references users(id) on delete cascade,
  doc jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create index if not exists user_data_updated_idx on user_data(updated_at desc);

create table if not exists app_config (
  id integer primary key,
  data jsonb not null
);

create table if not exists server_settings (
  key text primary key,
  value jsonb not null
);

create table if not exists plans (
  id text primary key,
  name text not null,
  price bigint not null default 0,
  duration_days integer not null default 30,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists receipts (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  plan_id text not null default '',
  plan_name text not null default '',
  price bigint not null default 0,
  duration_days integer not null default 30,
  image text not null default '',
  tracking_code text not null default '',
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reject_reason text not null default ''
);
create index if not exists receipts_user_idx on receipts(user_id);
create index if not exists receipts_status_idx on receipts(status);

create table if not exists push_subscriptions (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists push_user_idx on push_subscriptions(user_id);

create table if not exists reminder_log (
  user_id text not null references users(id) on delete cascade,
  task_id text not null,
  remind_at bigint not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, task_id, remind_at)
);

create table if not exists user_tasks (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at_ms bigint not null default 0,
  primary key (user_id, id)
);

create table if not exists task_reminders (
  user_id text not null references users(id) on delete cascade,
  task_id text not null,
  remind_at bigint not null,
  title text not null default '',
  primary key (user_id, task_id, remind_at)
);
create index if not exists task_reminders_at_idx on task_reminders(remind_at);

create table if not exists auth_attempts (
  key text primary key,
  count integer not null default 0,
  window_start_ms bigint not null default 0
);
create index if not exists auth_attempts_window_idx on auth_attempts(window_start_ms);

create table if not exists notifications (
  id text primary key,
  user_id text references users(id) on delete cascade,
  audience text not null default 'user',
  kind text not null default 'system',
  title text not null,
  body text not null default '',
  url text not null default '',
  level text not null default 'info',
  created_by text references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create index if not exists notifications_created_idx on notifications(created_at desc);
create index if not exists notifications_user_idx on notifications(user_id);
create index if not exists notifications_audience_idx on notifications(audience, created_at desc);

create table if not exists notification_reads (
  user_id text not null references users(id) on delete cascade,
  notification_id text not null references notifications(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, notification_id)
);
create index if not exists notification_reads_notification_idx on notification_reads(notification_id);
`;

const REMINDER_BACKFILL = 'task_reminders_v1';

/* یک‌بار، یادآوری‌های حساب‌های موجود از سندها به جدول task_reminders منتقل می‌شوند */
async function backfillTaskReminders() {
  if (await readServerSetting(REMINDER_BACKFILL, false)) return;
  await pool.query(`
    insert into task_reminders (user_id, task_id, remind_at, title)
    select user_id, task_id, remind_at, title from (
      select d.user_id,
             t->>'id' as task_id,
             case when (t->>'remindAt') ~ '^[0-9]{12,16}$' then (t->>'remindAt')::bigint end as remind_at,
             left(coalesce(t->>'title', ''), 500) as title,
             coalesce(t->>'status', '') as status
      from user_data d
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(d.doc->'tasks') = 'array' then d.doc->'tasks' else '[]'::jsonb end
      ) as t
    ) x
    where remind_at is not null and status <> 'done' and coalesce(task_id, '') <> ''
    on conflict do nothing
  `);
  await writeServerSetting(REMINDER_BACKFILL, true);
}

/* کارها از سند JSON حساب به جدول user_tasks منتقل می‌شوند. اجرای دوباره امن است.
   سند فقط وقتی پاک‌سازی می‌شود که هر کار دارای شناسه در جدول باشد؛ کاری که شناسه ندارد دست‌نخورده می‌ماند. */
async function moveTasksToTable() {
  await pool.query(`
    insert into user_tasks (user_id, id, data, updated_at_ms)
    select d.user_id, t->>'id', t,
           case when (t->>'updatedAt') ~ '^[0-9]{1,16}$' then (t->>'updatedAt')::bigint else 0 end
    from user_data d
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(d.doc->'tasks') = 'array' then d.doc->'tasks' else '[]'::jsonb end
    ) as t
    where coalesce(t->>'id', '') <> ''
    on conflict (user_id, id) do nothing
  `);
  // حذف از سند فقط وقتی که هر کار در جدول همان محتوای سند را دارد؛ هر اختلافی دست‌نخورده می‌ماند
  await pool.query(`
    update user_data d set doc = d.doc - 'tasks'
    where jsonb_typeof(d.doc->'tasks') = 'array'
      and not exists (
        select 1 from jsonb_array_elements(d.doc->'tasks') t
        where coalesce(t->>'id', '') = ''
           or not exists (
             select 1 from user_tasks ut
             where ut.user_id = d.user_id and ut.id = t->>'id' and ut.data = t
           )
      )
  `);
}

export async function ensureSchema() {
  if (!pool) {
    lastError = 'DATABASE_URL تنظیم نشده است.';
    return false;
  }
  try {
    await pool.query(SCHEMA);
    // یادآوری‌ها باید پیش از انتقال کارها خوانده شوند، چون هر دو از سند قدیمی می‌خوانند
    await backfillTaskReminders();
    await moveTasksToTable();
    await pool.query(
      'insert into app_config (id, data) values (1, $1) on conflict (id) do nothing',
      [JSON.stringify(DEFAULT_APP_CONFIG)],
    );
    ready = true;
    lastError = null;
    return true;
  } catch (error) {
    ready = false;
    lastError = error.message;
    console.error('ساخت جدول‌های پایگاه‌داده ممکن نشد:', error.message);
    return false;
  }
}

export async function readAppConfig() {
  const result = await pool.query('select data from app_config where id = 1');
  if (!result.rows.length) return { ...DEFAULT_APP_CONFIG };
  return { ...DEFAULT_APP_CONFIG, ...(result.rows[0].data || {}) };
}

export async function writeAppConfig(patch) {
  const current = await readAppConfig();
  const next = { ...current, ...(patch || {}) };
  await pool.query('update app_config set data = $1 where id = 1', [JSON.stringify(next)]);
  return next;
}

export async function readServerSetting(key, fallback = null) {
  const result = await pool.query('select value from server_settings where key = $1', [key]);
  return result.rows.length ? result.rows[0].value : fallback;
}

export async function writeServerSetting(key, value) {
  await pool.query(
    `insert into server_settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    [key, JSON.stringify(value)],
  );
}
