/* آزمون ایستای نصب‌کننده. شل روی این دستگاه نیست، پس چیزی اجرا نمی‌شود؛
   نحو اسکریپت با `bash -n` در CI سنجیده می‌شود و این فایل چیزهایی را می‌سنجد
   که `bash -n` نمی‌بیند: اینکه نصب‌کننده روی سرور واقعی چه کاری می‌کند.

   خطاهای واقعی که این آزمون جلویشان را می‌گیرد:
   - پاک‌شدن تنظیمات سایت دیگری که روی همان سرور اجرا می‌شود
   - قفل‌شدن نصب خودکار روی «خواندن از ترمینال»
   - ساخته‌نشدن حساب مدیر، که اولین ثبت‌نام را مدیر می‌کند
   - از دست رفتن گزینه‌ها پس از اجرای دوباره با sudo
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const script = await readFile(path.join(ROOT, 'deploy/install.sh'), 'utf8');

test('شبکهٔ ایمنی و توقف در خطا فعال است', () => {
  assert.match(script, /^set -Eeuo pipefail$/m, 'set -Eeuo pipefail لازم است');
  assert.match(script, /trap .* ERR/, 'تلهٔ ERR لازم است تا خطا بی‌صدا نماند');
});

test('به سایت‌های دیگر روی همان سرور دست نمی‌زند', () => {
  /* تنها حذفی که مجاز است، کنار گذاشتن صفحهٔ پیش‌فرض خوش‌آمدگویی nginx است. */
  const removals = script.match(/rm -f \/etc\/nginx\/sites-enabled\/default/g) || [];
  assert.equal(removals.length, 1, 'حذف تنظیم پیش‌فرض nginx باید تنها یک‌بار باشد');
  assert.match(script, /grep -qs 'Welcome to nginx'/, 'حذف default باید به صفحهٔ پیش‌فرض مشروط باشد');

  // هیچ‌جا نباید تنظیمات سایر سایت‌ها پاک یا بازنویسی شود
  assert.doesNotMatch(script, /sites-enabled\/\*/, 'تنظیمات سایر سایت‌ها نباید پاک شوند');
  assert.doesNotMatch(script, /rm -rf \/etc\/nginx/, 'پوشهٔ nginx نباید پاک شود');
  // فایل تنظیم باید مخصوص همین سرویس باشد
  assert.match(script, /NGINX_CONF="\/etc\/nginx\/sites-available\/\$\{SERVICE_NAME\}"/,
    'تنظیم nginx باید فایل جدا به نام سرویس داشته باشد');
});

test('گزینهٔ --yes هست و نصب خودکار روی ورودی ترمینال قفل نمی‌شود', () => {
  assert.match(script, /-y\|--yes\)/, 'گزینهٔ --yes لازم است');
  assert.match(script, /ASSUME_YES="1"/, '--yes باید ASSUME_YES را روشن کند');
  assert.match(script, /\[ "\$ASSUME_YES" = "1" \] \|\| \[ -z "\$TTY" \]/,
    'وقتی --yes یا ترمینالی نیست، پرسش نباید منتظر بماند');
  // با «curl | bash» ورودی استاندارد خود اسکریپت است، پس خواندن باید از /dev/tty باشد
  assert.match(script, /TTY=\/dev\/tty/, 'سؤال‌ها باید از /dev/tty خوانده شوند');
  assert.match(script, /read -r __answer <"\$TTY"/, 'خواندن پاسخ باید از ترمینال باشد');
});

test('حساب مدیر هنگام نصب ساخته می‌شود', () => {
  /* بدون این، اولین کسی که فرم ثبت‌نام را پر کند مدیر می‌شود؛ روی سرور عمومی خطر است. */
  assert.match(script, /ساخت حساب مدیر/, 'مرحلهٔ ساخت مدیر لازم است');
  assert.match(script, /insert into users/, 'حساب مدیر باید در پایگاه‌داده ساخته شود');
  assert.match(script, /'admin',/, 'نقش حساب باید admin باشد');
  assert.match(script, /hashPassword/, 'هش رمز باید با همان کد برنامه ساخته شود');
  // اگر مدیری از قبل هست، نباید دوباره ساخته شود و نباید رمزش عوض شود
  assert.match(script, /role = 'admin/, 'نصب‌کننده باید مدیر موجود را تشخیص دهد');
  assert.match(script, /ADMIN_CREATED=0/, 'در نصب تکراری نباید مدیر تازه ساخته شود');
});

test('اجرای دوباره مقدارهای قبلی را حفظ می‌کند', () => {
  assert.match(script, /read_env_key PORT/, 'پورت قبلی باید خوانده شود');
  assert.match(script, /read_env_key INITIAL_ADMIN_EMAIL/, 'ایمیل مدیر قبلی باید خوانده شود');
  assert.match(script, /server_name/, 'دامنهٔ قبلی باید از تنظیم nginx خوانده شود');
  assert.match(script, /existing_db_url/, 'رشتهٔ اتصال پایگاه‌دادهٔ قبلی باید حفظ شود');
  assert.match(script, /رمز پایگاه‌دادهٔ قبلی حفظ شد/, 'رمز پایگاه‌داده نباید در به‌روزرسانی عوض شود');
});

test('گزینه‌ها پس از اجرای دوباره با sudo از دست نمی‌روند', () => {
  /* حلقهٔ استدلال $@ را مصرف می‌کند؛ اگر exec دوباره "$@" بدهد، گزینه‌ها خالی‌اند. */
  assert.match(script, /ORIGINAL_ARGS=\("\$@"\)/, 'گزینه‌های اصلی باید نگه داشته شوند');
  assert.match(script, /exec sudo -E bash [^\n]*ORIGINAL_ARGS\[@\]/,
    'exec باید گزینه‌های اصلی را بدهد، نه $@ مصرف‌شده');
  // آرایهٔ خالی با set -u نباید باعث شکست شود
  assert.match(script, /\$\{ORIGINAL_ARGS\[@\]\+"\$\{ORIGINAL_ARGS\[@\]\}"\}/,
    'آرایهٔ خالی باید بی‌خطر باز شود');
});

test('شکست سلامت نصب را متوقف می‌کند و لاگ را نشان می‌دهد', () => {
  assert.match(script, /\/api\/health/, 'بررسی سلامت لازم است');
  assert.match(script, /journalctl -u "\$SERVICE_NAME"/, 'در خطا باید لاگ سرویس نشان داده شود');

  const block = script.slice(script.indexOf('بررسی اجرای برنامه'));
  assert.ok(block.length > 0, 'بخش بررسی سلامت پیدا نشد');
  const head = block.slice(0, 2000);
  assert.match(head, /die "برنامه سالم بالا نیامد/, 'شکست سلامت باید با die تمام شود، نه هشدار');
  // شرط موفقیت باید اتصال پایگاه‌داده را هم بسنجد
  assert.match(head, /"db":true/, 'سلامت باید اتصال پایگاه‌داده را بررسی کند');
});

test('پورت اشغال‌شده باعث توقف یا انتخاب پورت آزاد می‌شود', () => {
  assert.match(script, /port_taken\(\)/, 'بررسی پورت لازم است');
  assert.match(script, /while port_taken "\$PORT"; do PORT=\$\(\(PORT \+ 1\)\); done/,
    'باید پورت آزاد بعدی پیدا شود');
  assert.match(script, /port_ours\(\)/, 'پورت خودِ برنامه در به‌روزرسانی باید مجاز باشد');
});

test('رمز ساخته‌شده قواعد خود سرور را رعایت می‌کند', () => {
  assert.match(script, /password_problem\(\)/, 'بررسی قدرت رمز لازم است');
  const generator = script.slice(script.indexOf('generate_password()'), script.indexOf('password_problem()'));
  assert.ok(generator.length > 0, 'تابع generate_password پیدا نشد');
  // قواعد سرور: دست‌کم ۱۰ نویسه، حرف کوچک و بزرگ، عدد، نماد
  assert.match(generator, /Rz%s!9k/, 'رمز خودکار باید حرف بزرگ، عدد و نماد داشته باشد');
  assert.match(generator, /%s/, 'رمز خودکار باید بخش تصادفی داشته باشد');
});

test('هر فایلی که نصب‌کننده به آن نیاز دارد در مخزن هست', async () => {
  // مسیرهایی که اسکریپت مستقیم صدا می‌زند باید وجود داشته باشند، وگرنه نصب نیمه‌کاره می‌میرد
  for (const file of ['server/index.js', 'package.json', 'server/security.js']) {
    await assert.doesNotReject(
      () => readFile(path.join(ROOT, file)),
      `${file} لازم است ولی در مخزن نیست`,
    );
  }
});