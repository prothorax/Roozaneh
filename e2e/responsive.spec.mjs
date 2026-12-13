import { test, expect } from '@playwright/test';

async function expectFits(page, selector) {
  await expect(page.locator(selector).first()).toBeVisible();
  const outside = await page.locator(selector).evaluateAll((nodes) => {
    const w = document.documentElement.clientWidth;
    return nodes.filter((el) => {
      if (!el.getClientRects().length) return false;
      const r = el.getBoundingClientRect();
      return r.left < -1 || r.right > w + 1;
    }).map((el) => `${el.tagName} ${el.className}: ${el.textContent.trim().slice(0, 40)}`);
  });
  expect(outside).toEqual([]);
}

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => {
    const candidates = [
      ['document', document.scrollingElement],
      ...['#view', '.task-header', '.task-actions', '.task-list', '.bulk-bar', '.modal', '.modal-foot']
        .map((selector) => [selector, document.querySelector(selector)]),
    ];
    return candidates
      .filter(([, el]) => el && el.getClientRects().length && el.scrollWidth > el.clientWidth + 1)
      .map(([name, el]) => `${name}: ${el.scrollWidth}px > ${el.clientWidth}px`);
  });
  expect(overflow).toEqual([]);
}

async function expectTouchTargets(page) {
  const tooSmall = await page.locator(
    '.task-actions > button, .task-search-line > button, .task .tcheck, .task-title-button, .bulk-bar button, .bulk-bar select, .modal-head .icon-btn, .modal-foot > .btn',
  ).evaluateAll((nodes) => nodes.filter((el) => el.getClientRects().length).flatMap((el) => {
    const { width, height } = el.getBoundingClientRect();
    return width < 44 || height < 44 ? [`${el.className || el.tagName}: ${Math.round(width)}×${Math.round(height)}`] : [];
  }));
  expect(tooSmall).toEqual([]);
}

for (const [width, height, theme] of [[320, 568, 'light'], [366, 608, 'light'], [390, 844, 'dark'], [844, 390, 'light'], [1280, 800, 'dark']]) {
  test(`بخش کارها در ${width}×${height} (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = [];
    const apiCalls = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) apiCalls.push(request.url()); });
    await page.goto('/?demo=1#/tasks');
    await expect(page.locator('.task-header')).toBeVisible();
    await page.evaluate(async (theme) => {
      const store = await import('/js/store.js');
      const long = 'نمونه‌عنوان‌طولانی'.repeat(12);
      const project = store.addProject({ name: long });
      store.addTask({ title: long, projectId: project.id, tags: [long] });
      store.updateSettings({ theme, fontScale: 1.2 });
    }, theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expectNoHorizontalOverflow(page);

    await page.locator('[data-act="task:selectMode"]').click();
    await page.locator('[data-act="bulk:selectAll"]').click();
    await expect(page.locator('[data-act="bulk:done"]')).toBeEnabled();
    await expectFits(page, '.bulk-bar, .bulk-bar button, .bulk-bar select');
    await expectNoHorizontalOverflow(page);
    if (width <= 560) await expectTouchTargets(page);
    await page.locator('[data-act="bulk:cancel"]').click();
    await expect(page.locator('.bulk-bar')).toHaveCount(0);
    await expectFits(page, '.task-actions > button, .task-search-line > *, .task-filters > select, .task .chip');
    await expectNoHorizontalOverflow(page);

    await page.locator('.task-title-button').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectFits(page, '.modal-foot > .btn');
    await expectNoHorizontalOverflow(page);
    if (width <= 560) await expectTouchTargets(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expect(errors).toEqual([]);
    expect(apiCalls).toEqual([]);
  });
}
