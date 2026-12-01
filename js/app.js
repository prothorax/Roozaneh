/* نقطه شروع برنامه: مسیریابی، پوسته و رویدادهای عمومی */
import { esc, toFa, pct } from './util.js';
import { icon, closeModal, progress, toast, applyTheme, openModal } from './ui.js';
import { WEEKDAYS, dayOfWeek, faDate, isoOf, todayIso } from './jalali.js';
import { getState, subscribe, updateSettings, connectAccount, disconnectAccount, enterDemoMode } from './store.js';
import { apiRequest, getSession, signOut, clearSession, mountAuthScreen } from './auth.js';
import { openTaskModal, openSearch } from './forms.js';
import { dashboard } from './views/dashboard.js';
import { tasks } from './views/tasks.js';
import { board } from './views/board.js';
import { calendar } from './views/calendar.js';
import { habits } from './views/habits.js';
import { focus } from './views/focus.js';
import { notes } from './views/notes.js';
import { goals } from './views/goals.js';
import { stats } from './views/stats.js';
import { settings } from './views/settings.js';
import { admin } from './views/admin.js';

const BASE_VIEWS = [dashboard, tasks, board, calendar, habits, focus, notes, goals, stats, settings];
const VIEWS = [...BASE_VIEWS, admin];
const byId = VIEWS.reduce((acc, v) => { acc[v.id] = v; return acc; }, {});

const sidebarEl = document.getElementById('sidebar');
const topbarEl = document.getElementById('topbar');
const viewEl = document.getElementById('view');
const appRoot = document.getElementById('app');
const authRoot = document.getElementById('auth-root');
const announcementEl = document.getElementById('announcement');

let appConfig = { configured: false, appName: 'روزانه', registrationEnabled: true, announcement: '' };
let accountProfile = null;
let appReady = false;
let authController = null;

const actions = {};
VIEWS.forEach((v) => Object.assign(actions, v.actions || {}));

actions['app:newtask'] = () => openTaskModal();
actions['app:search'] = () => openSearch();
actions['app:reset'] = () => { location.hash = '#/settings'; };
actions['app:signout'] = async () => {
  await signOut();
  showAuthScreen('از حساب خارج شدید.');
};
actions['app:exitDemo'] = () => showAuthScreen('از حالت آزمایشی خارج شدید.');
actions['app:navMore'] = () => {
  const visibleViews = availableViews();
  openModal({
    title: 'همه بخش‌ها',
    body: `<div class="palette-list">
      ${visibleViews.map((v) => `<div class="palette-item ${v.id === currentId() ? 'on' : ''}" data-goto="${v.id}">
        ${icon(v.icon, 17)}
        <span class="grow">${esc(v.title)}</span>
        ${v.id === currentId() ? '<span class="palette-kind">فعلی</span>' : ''}
      </div>`).join('')}
    </div>`,
    onInit(root, close) {
      root.querySelectorAll('[data-goto]').forEach((el) => {
        el.addEventListener('click', () => {
          close();
          location.hash = `#/${el.dataset.goto}`;
        });
      });
    },
  });
};
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  toast('روزانه روی دستگاه نصب شد');
});
window.addEventListener('roozaneh:storage-error', () => {
  toast('ذخیره‌سازی ناموفق بود؛ فضای خالی کنید یا از اطلاعات خروجی پشتیبان بگیرید.', 'error', 5000);
});

actions['app:install'] = async () => {
  const installed = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
    || navigator.standalone === true;
  if (installed) {
    toast('روزانه از قبل به‌صورت برنامه نصب شده است');
    return;
  }
  if (deferredInstallPrompt) {
    const prompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    toast(choice && choice.outcome === 'accepted' ? 'نصب روزانه انجام شد' : 'نصب لغو شد', choice && choice.outcome === 'accepted' ? 'success' : 'warn');
    return;
  }
  const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instructions = appleMobile
    ? 'در Safari دکمهٔ اشتراک‌گذاری را بزنید و «افزودن به صفحهٔ اصلی» را انتخاب کنید.'
    : 'از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.';
  openModal({
    title: 'نصب روزانه',
    body: `<p class="confirm-text">${instructions}</p><p class="small muted">برای ورود به حساب و همگام‌سازی داده‌ها به اتصال اینترنت نیاز است.</p>`,
    footer: '<span class="grow"></span><button class="btn primary" data-close type="button">متوجه شدم</button>',
  });
};

actions['app:theme'] = () => {
  const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const next = current === 'light' ? 'dark' : 'light';
  applyTheme({ ...getState().settings, theme: next });
  updateSettings({ theme: next });
};

function availableViews() {
  return accountProfile && accountProfile.role === 'admin' ? VIEWS : BASE_VIEWS;
}

function currentId() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
  return availableViews().some((view) => view.id === raw) ? raw : 'dashboard';
}

function errorCard(err) {
  return `<section class="card"><div class="empty">
    <div class="empty-icon">${icon('alert', 22)}</div>
    <strong>نمایش این بخش ممکن نشد</strong>
    <span class="small">${esc((err && err.message) || 'خطای نامشخص')}</span>
    <div class="row" style="gap:8px;margin-top:6px">
      <a class="btn ghost sm" href="#/tasks">رفتن به کارها</a>
      <button class="btn ghost sm" data-act="app:reset">تنظیمات و داده‌ها</button>
    </div>
  </div></section>`;
}

function renderSidebar(s, activeId) {
  const today = todayIso();
  const open = s.tasks.filter((t) => t.status !== 'done');
  const late = open.filter((t) => t.due && t.due < today);
  const todayTasks = s.tasks.filter((t) => t.due === today);
  const doneToday = todayTasks.filter((t) => t.status === 'done').length;
  const p = pct(doneToday, todayTasks.length);
  const FIRST_ON_MOBILE = ['dashboard', 'tasks', 'calendar', 'habits', 'focus'];
  const activeIsExtra = !FIRST_ON_MOBILE.includes(activeId);

  sidebarEl.innerHTML = `
    <div class="brand">
      <div class="brand-mark">${icon('rocket', 22)}</div>
      <div class="brand-text"><strong>${esc(appConfig.appName || 'روزانه')}</strong><span>دستیار کارهای روزمره</span></div>
    </div>
    <nav class="nav" aria-label="بخش‌ها">
      ${availableViews().map((v) => {
        let badge = '';
        if (v.id === 'tasks' && late.length) badge = `<span class="nav-badge hot">${toFa(late.length)}</span>`;
        else if (v.id === 'tasks' && open.length) badge = `<span class="nav-badge">${toFa(open.length)}</span>`;
        if (v.id === 'notes' && s.notes.filter((n) => n.pinned).length) badge = `<span class="nav-badge">${toFa(s.notes.filter((n) => n.pinned).length)}</span>`;
        const extra = FIRST_ON_MOBILE.includes(v.id) ? '' : 'extra';
        return `<a class="nav-item ${v.id === activeId ? 'active' : ''} ${extra}" href="#/${v.id}" data-nav="${v.id}">
          <span class="nav-icon">${icon(v.icon, 19)}</span>
          <span class="nav-label">${v.title}</span>
          ${badge}
        </a>`;
      }).join('')}
      <button class="nav-item nav-more ${activeIsExtra ? 'active' : ''}" data-act="app:navMore" type="button">
        <span class="nav-icon">${icon('more', 19)}</span>
        <span class="nav-label">بیشتر</span>
      </button>
    </nav>
    <div class="side-card">
      <div class="side-card-title"><span>پیشرفت امروز</span><strong>${toFa(p)}٪</strong></div>
      ${progress(doneToday, todayTasks.length || 1)}
      <span class="tiny muted">${toFa(doneToday)} از ${toFa(todayTasks.length)} کار امروز انجام شده</span>
    </div>
    <div class="side-foot">
      <button class="btn primary block" data-act="app:newtask">${icon('plus', 16)} کار جدید</button>
      <button class="btn ghost block" data-act="app:search">${icon('search', 16)} جست‌وجوی سریع <span class="kbd">⌘K</span></button>
    </div>
  `;
}

function renderTopbar(s, view) {
  const today = todayIso();
  const light = document.documentElement.dataset.theme === 'light';
  topbarEl.innerHTML = `
    <div class="topbar-title">
      <h1 class="sr-only">${esc(view.title)}</h1>
      ${view.id === 'dashboard' ? '' : `<p class="topbar-sub">${WEEKDAYS[dayOfWeek(today)]}، ${faDate(today)}</p>`}
    </div>
    <div class="topbar-actions">
      <button class="icon-btn" data-act="app:search" aria-label="جست‌وجو">${icon('search', 18)}</button>
      <button class="icon-btn" data-act="app:theme" aria-label="تغییر تم">${icon(light ? 'moon' : 'sun', 18)}</button>
      <button class="btn primary" data-act="app:newtask">${icon('plus', 16)}<span>کار جدید</span></button>
    </div>
  `;
}

function render() {
  if (!appReady || !accountProfile) return;
  const s = getState();
  applyTheme(s.settings);
  const id = currentId();
  const view = byId[id];
  const context = { profile: accountProfile, config: appConfig };

  renderSidebar(s, id);
  renderTopbar(s, view);
  const demoNotice = accountProfile.isDemo
    ? 'حالت آزمایشی — داده‌ها فقط در این مرورگر ذخیره می‌شوند و به حساب واقعی یا فضای ابری نمی‌روند.'
    : String(appConfig.announcement || '').trim();
  announcementEl.hidden = !demoNotice;
  announcementEl.textContent = demoNotice;
  announcementEl.classList.toggle('demo-announcement', Boolean(accountProfile.isDemo));

  const activeEl = document.activeElement;
  const keepId = activeEl && viewEl.contains(activeEl) && activeEl.id ? activeEl.id : null;
  let selStart = null;
  try {
    if (keepId && typeof activeEl.selectionStart === 'number') selStart = activeEl.selectionStart;
  } catch (e) { selStart = null; }

  let html = '';
  try {
    html = view.render(s, context);
  } catch (err) {
    console.error('render failed', view.id, err);
    html = errorCard(err);
  }
  viewEl.innerHTML = html;
  if (typeof view.mount === 'function') {
    try { view.mount(viewEl, s, context); } catch (e) { console.error('mount failed', e); }
  }

  if (keepId) {
    const el = document.getElementById(keepId);
    if (el) {
      try {
        el.focus({ preventScroll: true });
        if (selStart != null && typeof el.setSelectionRange === 'function') el.setSelectionRange(selStart, selStart);
      } catch (e) { /* ignore */ }
    }
  }
}

let scheduled = false;
let scheduleTimer = null;
function scheduleRender() {
  if (scheduled) return;
  scheduled = true;
  const run = () => {
    if (!scheduled) return;
    scheduled = false;
    if (scheduleTimer) clearTimeout(scheduleTimer);
    scheduleTimer = null;
    render();
  };
  // اگر مرورگر در پس‌زمینه باشد requestAnimationFrame اجرا نمی‌شود؛
  // زمان‌بند پشتیبان تضمین می‌کند تغییرها همیشه روی صفحه بیایند.
  requestAnimationFrame(run);
  scheduleTimer = setTimeout(run, 80);
}

/* ---------------- رویدادها ---------------- */

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const handler = actions[el.dataset.act];
  if (!handler) return;
  e.preventDefault();
  try {
    const result = handler({ ...el.dataset }, el, e);
    if (result && typeof result.catch === 'function') {
      result.catch((err) => { console.error(err); toast('انجام این کار ممکن نشد', 'error'); });
    }
  } catch (err) {
    console.error(err);
    toast('انجام این کار ممکن نشد', 'error');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); return; }
  if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === 'k') {
    e.preventDefault();
    openSearch();
    return;
  }
  const el = document.activeElement;
  const typing = el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  if (typing) return;
  if (String(e.key).toLowerCase() === 'n') {
    e.preventDefault();
    openTaskModal();
  } else if (e.key === '/') {
    e.preventDefault();
    openSearch();
  }
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onChange = () => { if (getState().settings.theme === 'system') scheduleRender(); };
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else if (mq.addListener) mq.addListener(onChange);
}

window.addEventListener('roozaneh:profile-updated', (event) => {
  if (!accountProfile || !event.detail) return;
  accountProfile = { ...accountProfile, ...event.detail };
  render();
});

window.addEventListener('roozaneh:config-updated', (event) => {
  if (!event.detail) return;
  appConfig = { ...appConfig, ...event.detail, configured: true };
  document.title = `${appConfig.appName || 'روزانه'} — مدیریت کارهای روزمره`;
  render();
});

window.addEventListener('roozaneh:sync-error', (event) => {
  toast(event.detail || 'همگام‌سازی داده‌ها انجام نشد؛ اتصال اینترنت را بررسی کنید.', 'error', 5000);
});

async function onAuthenticated(profile) {
  if (accountProfile && accountProfile.isDemo) { clearSession(); return; }
  if (!profile || !profile.id) throw new Error('پروفایل حساب پیدا نشد.');
  accountProfile = profile;
  try {
    await connectAccount(profile.id, {
      load: () => apiRequest('/api/state'),
      save: (state) => apiRequest('/api/state', { method: 'PUT', body: { state } }),
    });
  } catch (error) {
    accountProfile = null;
    disconnectAccount();
    throw error;
  }
  appReady = true;
  authRoot.hidden = true;
  appRoot.hidden = false;
  document.title = `${appConfig.appName || 'روزانه'} — مدیریت کارهای روزمره`;
  render();
}

function onDemoRequested() {
  clearSession();
  enterDemoMode();
  accountProfile = {
    id: 'local-demo',
    full_name: 'کاربر آزمایشی',
    role: 'demo',
    isDemo: true,
  };
  appReady = true;
  authRoot.hidden = true;
  appRoot.hidden = false;
  document.title = `${appConfig.appName || 'روزانه'} — نسخهٔ آزمایشی`;
  render();
}

function showAuthScreen(message = '') {
  appReady = false;
  accountProfile = null;
  disconnectAccount();
  appRoot.hidden = true;
  authRoot.hidden = false;
  document.title = `${appConfig.appName || 'روزانه'} — مدیریت کارهای روزمره`;
  authController = mountAuthScreen(authRoot, {
    config: appConfig,
    onAuthenticated,
    onSignedOut: () => showAuthScreen(),
    onDemo: onDemoRequested,
  });
  if (message) authController.showMessage(message, 'success');
}

async function startApp() {
  appRoot.hidden = true;
  authRoot.hidden = false;
  try {
    appConfig = await apiRequest('/api/config', { auth: false });
  } catch (error) {
    appConfig = {
      configured: false,
      appName: 'روزانه',
      registrationEnabled: false,
      announcement: '',
      error: error.message || 'ارتباط با سرور برقرار نشد.',
    };
  }
  document.title = `${appConfig.appName || 'روزانه'} — مدیریت کارهای روزمره`;
  authController = mountAuthScreen(authRoot, {
    config: appConfig,
    onAuthenticated,
    onSignedOut: () => showAuthScreen(),
    onDemo: onDemoRequested,
  });
  if (getSession()) {
    try {
      await authController.completeLogin();
    } catch (error) {
      if (authController) authController.showMessage(error.message, 'error');
    }
  }
}

subscribe(scheduleRender);
startApp();
