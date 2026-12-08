/* تست E2E مسیرهای اصلی: ثبت‌نام، افزودن کار، همگام‌سازی با سرور و خروجی. مرورگر واقعی و سرور واقعی. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const SUFFIX = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const EMAIL = `e2e-${SUFFIX}@example.com`;
const PASSWORD = 'StrongPass!234';
const TASK = `کار آزمایشی ${SUFFIX}`;

let page;

test.describe.serial('مسیرهای اصلی', () => {
  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ acceptDownloads: true });
    page = await context.newPage();
  });

  test.afterAll(async () => {
    await page.context().close();
  });

  test('ثبت‌نام و ورود به برنامه', async () => {
    await page.goto('/');
    // صفحهٔ ورود پس از اتصال به سرور ساخته می‌شود؛ پیش از کلیک منتظر آماده شدنش می‌مانیم
    const signupLink = page.locator('button[data-mode="signup"]');
    await expect(signupLink).toBeVisible();
    await signupLink.click();
    const form = page.locator('form[data-form="signup"]');
    await expect(form).toBeVisible();
    await form.locator('input[name="full_name"]').fill('کاربر آزمایشی');
    await form.locator('input[name="identifier"]').fill(EMAIL);
    await form.locator('input[name="password"]').fill(PASSWORD);
    await form.locator('input[name="password_confirm"]').fill(PASSWORD);
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('#app')).toBeVisible();
  });

  test('افزودن کار با جملهٔ فارسی', async () => {
    await page.goto('/#/tasks');
    const input = page.locator('#quickInput');
    const saved = page.waitForResponse((r) => r.url().endsWith('/api/sync') && r.request().method() === 'PUT');
    await input.fill(`${TASK} فردا ساعت ۱۴`);
    await input.press('Enter');
    await expect(page.locator('.ttitle', { hasText: TASK })).toBeVisible();
    // کار باید به سرور رسیده باشد، وگرنه تست بعدی حافظهٔ محلی را می‌خواند
    await saved;
  });

  test('همگام‌سازی: کار پس از پاک‌شدن حافظهٔ مرورگر از سرور برمی‌گردد', async () => {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.ttitle', { hasText: TASK })).toBeVisible();
  });

  test('خروجی پشتیبان JSON و تقویم ICS', async () => {
    await page.goto('/#/settings');

    const jsonDownload = page.waitForEvent('download');
    await page.locator('[data-act="set:export"]').click();
    const json = await jsonDownload;
    expect(json.suggestedFilename()).toMatch(/^roozaneh-backup-.*\.json$/);
    const backup = JSON.parse(fs.readFileSync(await json.path(), 'utf8'));
    expect(backup.tasks.some((task) => task.title === TASK)).toBe(true);

    const icsDownload = page.waitForEvent('download');
    await page.locator('[data-act="set:exportIcs"]').click();
    const ics = await icsDownload;
    expect(ics.suggestedFilename()).toMatch(/\.ics$/);
    // خط‌های بلند شکسته می‌شوند؛ پیش از بررسی به حالت اصلی برمی‌گردانیم
    const text = fs.readFileSync(await ics.path(), 'utf8').replace(/\r?\n /g, '');
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain(TASK);
  });
});
