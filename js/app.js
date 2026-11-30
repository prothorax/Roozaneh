/* نقطه شروع برنامه: مسیریابی، پوسته و رویدادهای عمومی */
import { esc, toFa, pct } from './util.js';
import { icon, closeModal, progress, toast } from './ui.js';
import { WEEKDAYS, dayOfWeek, faDate, isoOf, todayIso } from './jalali.js';
import { getState, subscribe, updateSettings } from './store.js';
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

const VIEWS = [dashboard, tasks, board, calendar, habits, focus, notes, goals, stats, settings];
const byId = VIEWS.reduce((acc, v) => { acc[v.id] = v; return acc; }, {});

const sidebarEl = document.getElementById('sidebar');
const topbarEl = document.getElementById('topbar');
const viewEl = document.getElementById('view');

const actions = {};
VIEWS.forEach((v) => Object.assign(actions, v.actions || {}));

actions['app:newtask'] = () => openTaskModal();
actions['app:search'] = () => openSearch();
actions['app:theme'] = () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  updateSettings({ theme: next });
};

function currentId() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
  return byId[raw] ? raw : 'dashboard';
}

function applyTheme(s) {
  const wants = s.settings.theme || 'dark';
  const light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  const resolved = wants === 'system' ? (light ? 'light' : 'dark') : wants;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.accent = s.settings.accent || 'mint';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f6fb' : '#0e1015');
}

function renderSidebar(s, activeId) {
  const today = todayIso();
  const open = s.tasks.filter((t) => t.status !== 'done');
  const late = open.filter((t) => t.due && t.due < today);
  const todayTasks = s.tasks.filter((t) => t.due === today);
  const doneToday = s.tasks.filter((t) => t.doneAt && isoOf(new Date(t.doneAt)) === today).length;
  const p = pct(doneToday, todayTasks.length);

  sidebarEl.innerHTML = `
    <div class="brand">
      <div class="brand-mark">${icon('rocket', 22)}</div>
      <div class="brand-text"><strong>روزانه</strong><span>دستیار کارهای روزمره</span></div>
    </div>
    <nav class="nav" aria-label="بخش‌ها">
      ${VIEWS.map((v) => {
        let badge = '';
        if (v.id === 'tasks' && open.length) badge = `<span class="nav-badge ${late.length ? 'hot' : ''}">${toFa(open.length)}</span>`;
        if (v.id === 'notes' && s.notes.filter((n) => n.pinned).length) badge = `<span class="nav-badge">${toFa(s.notes.filter((n) => n.pinned).length)}</span>`;
        return `<a class="nav-item ${v.id === activeId ? 'active' : ''}" href="#/${v.id}">
          <span class="nav-icon">${icon(v.icon, 19)}</span>
          <span class="nav-label">${v.title}</span>
          ${badge}
        </a>`;
      }).join('')}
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
      <h1>${esc(view.title)}</h1>
      <p class="topbar-sub">${WEEKDAYS[dayOfWeek(today)]}، ${faDate(today)}</p>
    </div>
    <div class="topbar-actions">
      <button class="icon-btn" data-act="app:search" aria-label="جست‌وجو">${icon('search', 18)}</button>
      <button class="icon-btn" data-act="app:theme" aria-label="تغییر تم">${icon(light ? 'moon' : 'sun', 18)}</button>
      <button class="btn primary" data-act="app:newtask">${icon('plus', 16)}<span>کار جدید</span></button>
    </div>
  `;
}

function render() {
  const s = getState();
  applyTheme(s);
  const id = currentId();
  const view = byId[id];

  renderSidebar(s, id);
  renderTopbar(s, view);

  const activeEl = document.activeElement;
  const keepId = activeEl && viewEl.contains(activeEl) && activeEl.id ? activeEl.id : null;
  let selStart = null;
  try {
    if (keepId && typeof activeEl.selectionStart === 'number') selStart = activeEl.selectionStart;
  } catch (e) { selStart = null; }

  viewEl.innerHTML = view.render(s);
  if (typeof view.mount === 'function') {
    try { view.mount(viewEl, s); } catch (e) { console.error('mount failed', e); }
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
function scheduleRender() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    render();
  });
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

subscribe(scheduleRender);
render();
