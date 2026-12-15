/* آزمون رندر همهٔ بخش‌های رابط بدون مرورگر.
   خطای واقعی که این آزمون می‌گیرد: کارت کانبان با <article> باز و با </div> بسته می‌شد؛
   مرورگر آن را بی‌صدا اصلاح می‌کند و ساختار صفحه به‌هم می‌ریزد بی‌آنکه خطایی دیده شود. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installDomShim } from './dom-shim.mjs';

installDomShim();

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/* پشتهٔ تگ‌ها را دنبال می‌کند و هر باز/بستهٔ ناجور را گزارش می‌دهد. */
export function unbalancedTags(html) {
  const stack = [];
  const problems = [];
  const withoutComments = String(html).replace(/<!--[\s\S]*?-->/g, '');
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = re.exec(withoutComments))) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const selfClosing = m[4] === '/';
    if (VOID_TAGS.has(name) || selfClosing) continue;
    if (closing) {
      const top = stack.pop();
      if (top !== name) {
        problems.push(`</${name}> بسته شد ولی انتظار ${top ? `</${top}>` : 'چیزی'} می‌رفت`);
      }
    } else {
      stack.push(name);
    }
  }
  stack.forEach((name) => problems.push(`<${name}> هرگز بسته نشد`));
  return problems;
}

const state = await import('../js/store.js');

// دادهٔ نمونه: چند مورد لبه تا مسیرهای خالی و پر هر دو دیده شوند
const project = state.addProject({ name: 'پروژهٔ آزمایشی', description: 'توضیح کوتاه' });
state.addTask({
  title: 'کار با عنوان طولانی برای آزمون چیدمان',
  projectId: project.id,
  tags: ['برچسب'],
  time: '10:00',
  subtasks: [{ id: 'sub1', title: 'زیرکار', done: false }],
});
state.addNote({ title: 'یادداشت آزمایشی', body: 'متن یادداشت' });
state.addHabit({ title: 'عادت آزمایشی' });
state.addGoal({ title: 'هدف آزمایشی' });
state.updateSettings({ quietHours: true });

const fixture = state.getState();

const VIEW_NAMES = [
  'dashboard', 'tasks', 'board', 'projects', 'calendar', 'habits', 'focus',
  'notes', 'goals', 'stats', 'notifications', 'subscription', 'settings', 'admin',
];

const adminContext = { profile: { id: 'u1', role: 'admin', email: 'a@b.c', full_name: 'کاربر' }, config: {}, preview: false };

async function loadView(name) {
  const mod = await import(`../js/views/${name}.js`);
  const view = Object.values(mod).find((v) => v && typeof v.render === 'function' && typeof v.id === 'string');
  assert.ok(view, `${name}: بخشی با تابع render پیدا نشد`);
  return view;
}

test('همهٔ بخش‌ها رندر می‌شوند و HTML متوازن دارند', async () => {
  const failures = [];
  for (const name of VIEW_NAMES) {
    let html;
    try {
      const view = await loadView(name);
      html = view.render(fixture, adminContext);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
      continue;
    }
    assert.equal(typeof html, 'string', `${name}: خروجی رندر باید رشته باشد`);
    const problems = unbalancedTags(html);
    if (problems.length) failures.push(`${name}: ${problems.join('؛ ')}`);
  }
  assert.deepEqual(failures, [], `مشکل‌های رندر:\n${failures.join('\n')}`);
});

test('کارت کانبان با همان تگی بسته می‌شود که باز شده', async () => {
  const { board } = await import('../js/views/board.js');
  const html = board.render(fixture, adminContext);

  const opened = (html.match(/<article\b/g) || []).length;
  const closed = (html.match(/<\/article>/g) || []).length;
  assert.ok(opened > 0, 'دست‌کم یک کارت باید رندر شود');
  assert.equal(opened, closed, `${opened} کارت باز شد ولی ${closed} کارت بسته شد`);
  assert.deepEqual(unbalancedTags(html), []);
});

test('کنترل‌های اصلی کلیک‌پذیر معناشناسی دکمه دارند', async () => {
  /* کارت‌هایی که div کلیک‌پذیر بودند با صفحه‌کلید کار نمی‌کردند.
     هر کارت باید دست‌کم یک دکمهٔ واقعی برای بازکردن داشته باشد. */
  const boardHTML = (await import('../js/views/board.js')).board.render(fixture, adminContext);
  assert.match(boardHTML, /<button class="kcard-title[^"]*"[^>]*data-act="task:open"/,
    'عنوان کارت کانبان باید دکمه باشد');

  const notesHTML = (await import('../js/views/notes.js')).notes.render(fixture, adminContext);
  assert.match(notesHTML, /<button class="note-title[^"]*"[^>]*data-act="note:open"/,
    'عنوان یادداشت باید دکمه باشد');

  const dashHTML = (await import('../js/views/dashboard.js')).dashboard.render(fixture, adminContext);
  assert.match(dashHTML, /<button[^>]*dashboard-note[^>]*data-act="note:open"/,
    'یادداشت اخیر باید دکمه باشد');

  const projectsHTML = (await import('../js/views/projects.js')).projects.render(fixture, adminContext);
  if (projectsHTML.includes('class="project-task')) {
    assert.match(projectsHTML, /<button[^>]*class="project-task/, 'کار درون پروژه باید دکمه باشد');
  }

  const calHTML = (await import('../js/views/calendar.js')).calendar.render(fixture, adminContext);
  assert.match(calHTML, /<button type="button" class="cal-cell/, 'خانهٔ تقویم باید دکمه باشد');
  assert.match(calHTML, /aria-pressed="(true|false)"/, 'انتخاب روز باید aria-pressed داشته باشد');

  /* در بخش کارها، ردیف کار نباید خودش کلیک‌پذیر باشد؛ کلیک روی عنوان انجام می‌شود. */
  const tasksHTML = (await import('../js/views/tasks.js')).tasks.render(fixture, adminContext);
  assert.match(tasksHTML, /<button class="ttitle task-title-button"[^>]*data-act="task:open"/);
  const rowAct = [...tasksHTML.matchAll(/<div class="task [^"]*"\s+data-act=/g)];
  assert.deepEqual(rowAct, [], 'ردیف کار نباید خودش data-act داشته باشد');
});

test('هیچ کنترل کلیک‌پذیری روی عنصر بدون معناشناسی دکمه نمانده', async () => {
  /* عناصری که کلیک‌پذیر بودنشان معنادار است: دکمه، پیوند، برچسب و ورودی.
     استثنای عمدی: پوشش کارت یادداشت data-act دارد تا کل کارت کلیک‌پذیر بماند؛
     دکمهٔ عنوان درونش هم برای صفحه‌کلید هست. */
  const clickable = new Set(['button', 'a', 'label', 'input', 'option', 'select', 'summary']);
  const failures = [];

  for (const name of VIEW_NAMES) {
    const view = await loadView(name);
    const html = view.render(fixture, adminContext);
    const tagRe = /<([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*\bdata-act=/g;
    let m;
    while ((m = tagRe.exec(html))) {
      const tag = m[1].toLowerCase();
      if (clickable.has(tag)) continue;
      const snippet = m[0].slice(-160);
      if (/class="note-card/.test(snippet)) continue;
      failures.push(`${name}: <${tag}> ${snippet.replace(/\s+/g, ' ')}`);
    }
  }
  assert.deepEqual(failures, [], `کنترل کلیک‌پذیر بدون نقش دکمه:\n${failures.join('\n')}`);
});

test('برچسب‌ها به عناصر موجود اشاره می‌کنند', async () => {
  /* برچسب span بدون for، فیلد را برای صفحه‌خوان بی‌نام می‌گذاشت؛
     برچسبی که به شناسهٔ ناموجود اشاره کند همان‌قدر بی‌فایده است. */
  const failures = [];
  for (const name of VIEW_NAMES) {
    const view = await loadView(name);
    const html = view.render(fixture, adminContext);
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

    const fors = [...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]);
    fors.forEach((target) => {
      if (!ids.has(target)) failures.push(`${name}: برچسب به «${target}» اشاره می‌کند که وجود ندارد`);
    });

    const labelled = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    labelled.forEach((target) => {
      target.split(/\s+/).forEach((one) => {
        if (one && !ids.has(one)) failures.push(`${name}: aria-labelledby به «${one}» اشاره می‌کند که وجود ندارد`);
      });
    });
  }
  assert.deepEqual(failures, [], `مشکل‌های دسترس‌پذیری:\n${failures.join('\n')}`);
});

test('رندر در حالت پیش‌نمایش هم سالم است', async () => {
  const failures = [];
  for (const name of VIEW_NAMES) {
    const view = await loadView(name);
    try {
      const html = view.render(fixture, { profile: { id: 'preview.local', role: 'user' }, config: {}, preview: true });
      const problems = unbalancedTags(html);
      if (problems.length) failures.push(`${name}: ${problems.join('؛ ')}`);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }
  assert.deepEqual(failures, [], `مشکل‌های رندر پیش‌نمایش:\n${failures.join('\n')}`);
});

test('رندر با داده‌های خالی هم خطا نمی‌دهد', async () => {
  /* حساب تازه هیچ کاری ندارد؛ نباید صفحه بشکند. */
  state.clearAll();
  const empty = state.getState();
  const failures = [];
  for (const name of VIEW_NAMES) {
    const view = await loadView(name);
    try {
      const html = view.render(empty, adminContext);
      const problems = unbalancedTags(html);
      if (problems.length) failures.push(`${name}: ${problems.join('؛ ')}`);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }
  assert.deepEqual(failures, [], `مشکل‌های رندر با دادهٔ خالی:\n${failures.join('\n')}`);
});
