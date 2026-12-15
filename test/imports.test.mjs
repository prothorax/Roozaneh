/* آزمون یکپارچگی صادرات ماژول‌ها.
   خطای واقعی: server/index.js نام SESSION_COOKIE را از routes/auth.js می‌خواست
   ولی آن فایل آن را صادر نمی‌کرد. Node پیش از پاسخ‌دادن به هر درخواستی شکست می‌خورد
   و هیچ آزمون رفتاری این را نمی‌گرفت، چون آزمون API خودش به پایگاه‌داده نیاز داشت.
   این آزمون بدون پایگاه‌داده و بدون مرورگر، نام‌های واردشده را با صادرات واقعی می‌سنجد. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { installDomShim } from './dom-shim.mjs';

installDomShim();

const ROOT = path.resolve(import.meta.dirname, '..');

/* ماژول‌هایی که با وارد‌شدن کار اجرایی انجام می‌دهند و بدون مرورگر/پورت واقعی معنی ندارند.
   boot.test.mjs همان‌ها را در محیط واقعی می‌آزماید. */
const RUNTIME_ENTRY_POINTS = new Set(['app.js', 'register-sw.js', 'index.js']);

async function walkJs(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await walkJs(full));
    else if (/\.m?js$/.test(entry.name)) found.push(full);
  }
  return found;
}

/* جمله‌های import را بیرون می‌کشد: خروجی پیش‌فرض، { نام‌ها }، و ترکیبشان */
function parseImports(source) {
  const out = [];
  const re = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source))) {
    const clause = m[1].trim();
    const specifier = m[2];
    if (!specifier.startsWith('.')) continue;
    let defaultName = null;
    let names = [];
    if (clause.startsWith('{')) {
      names = clause.slice(1, -1).split(',')
        .map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
    } else {
      const brace = clause.indexOf('{');
      if (brace >= 0) {
        defaultName = clause.slice(0, brace).replace(/,\s*$/, '').trim() || null;
        names = clause.slice(brace + 1, clause.lastIndexOf('}')).split(',')
          .map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
      } else {
        defaultName = clause.replace(/,\s*$/, '').trim() || null;
      }
    }
    out.push({ specifier, defaultName, names });
  }
  return out;
}

const sourceFiles = [
  ...(await walkJs(path.join(ROOT, 'server'))),
  ...(await walkJs(path.join(ROOT, 'js'))),
  path.join(ROOT, 'sw.js'),
];

test('هر نامی که از ماژول‌های پروژه وارد می‌شود واقعاً صادر شده است', async () => {
  const problems = [];

  for (const file of sourceFiles) {
    const source = await readFile(file, 'utf8');
    for (const { specifier, defaultName, names } of parseImports(source)) {
      if (!/\.m?js$/.test(specifier)) continue;
      const target = path.resolve(path.dirname(file), specifier);
      // ماژول مقصد فقط برای خواندن صادراتش وارد می‌شود؛ اگر خودش کار اجرایی دارد،
      // به‌جای واردکردن، متنش را می‌خوانیم.
      let mod;
      try {
        mod = await import(`file://${target}`);
      } catch (error) {
        problems.push(`${path.relative(ROOT, file)} → ${specifier}: واردکردن مقصد شکست خورد — ${error.message}`);
        continue;
      }
      if (defaultName && !('default' in mod)) {
        problems.push(`${path.relative(ROOT, file)} → ${specifier}: خروجی پیش‌فرض ندارد (${defaultName})`);
      }
      for (const name of names) {
        if (!(name in mod)) {
          problems.push(`${path.relative(ROOT, file)} → ${specifier}: «${name}» صادر نشده است`);
        }
      }
    }
  }

  assert.deepEqual(problems, [], `واردکردن نام‌های ناموجود:\n${problems.join('\n')}`);
});

test('ماژول مسیرهای حساب، نام کوکی نشست را صادر می‌کند', async () => {
  const auth = await import(`file://${path.join(ROOT, 'server/routes/auth.js')}`);
  // server/index.js برای خواندن نشست به این نام نیاز دارد؛ نبودنش سرور را از کار می‌انداخت
  assert.equal(typeof auth.SESSION_COOKIE, 'string', 'SESSION_COOKIE باید صادر شود');
  assert.ok(auth.SESSION_COOKIE.length > 0);
  assert.ok(auth.default, 'روتر پیش‌فرض باید صادر شود');
  assert.equal(typeof auth.SESSION_DAYS, 'number');
  assert.equal(typeof auth.cookieOptions, 'function');
});

test('همهٔ ماژول‌های سرور بدون پایگاه‌داده وارد می‌شوند', async () => {
  for (const file of await walkJs(path.join(ROOT, 'server'))) {
    // index.js با وارد‌شدن پورت را باز می‌کند؛ boot.test.mjs آن را واقعی می‌آزماید
    if (RUNTIME_ENTRY_POINTS.has(path.basename(file))) continue;
    await assert.doesNotReject(
      () => import(`file://${file}`),
      `${path.relative(ROOT, file)} وارد نشد`,
    );
  }
});

test('ماژول‌های خالص رابط بدون مرورگر وارد می‌شوند', async () => {
  const pure = ['util.js', 'jalali.js', 'merge.js', 'search.js', 'quickadd.js', 'ics.js', 'store.js', 'preview.js'];
  for (const name of pure) {
    await assert.doesNotReject(
      () => import(`file://${path.join(ROOT, 'js', name)}`),
      `js/${name} وارد نشد`,
    );
  }
});

test('هر فایلی که sw.js کش می‌کند واقعاً وجود دارد', async () => {
  /* نام فایل ناموجود در APP_SHELL باعث می‌شود نصب سرویس‌ورکر شکست بخورد
     و برنامه در حالت آفلاین از کار بیفتد. */
  const source = await readFile(path.join(ROOT, 'sw.js'), 'utf8');
  const shell = source.slice(source.indexOf('APP_SHELL'), source.indexOf('];'));
  const entries = [...shell.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  assert.ok(entries.length > 10, 'فهرست فایل‌های کش باید پر باشد');

  const missing = [];
  for (const entry of entries) {
    try {
      await readFile(path.join(ROOT, entry));
    } catch {
      missing.push(entry);
    }
  }
  assert.deepEqual(missing, [], `فایل‌های ناموجود در کش سرویس‌ورکر: ${missing.join('، ')}`);
});

test('صفحهٔ اصلی فقط فایل‌های موجود را بار می‌کند', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const refs = [
    ...html.matchAll(/(?:src|href)="(?!https?:|data:|#)([^"]+)"/g),
  ].map((m) => m[1].replace(/^\.\//, '')).filter((ref) => !ref.startsWith('mailto:'));

  const missing = [];
  for (const ref of refs) {
    try {
      await readFile(path.join(ROOT, ref));
    } catch {
      missing.push(ref);
    }
  }
  assert.deepEqual(missing, [], `فایل‌های ناموجود در index.html: ${missing.join('، ')}`);
});
