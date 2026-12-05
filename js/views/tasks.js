/* فهرست کارها */
import { esc, toFa, uniq, debounce } from '../util.js';
import { icon, toast, emptyState, confirmDialog } from '../ui.js';
import { taskRow } from '../parts.js';
import { todayIso, addDays, faDate } from '../jalali.js';
import { parseQuickAdd } from '../quickadd.js';
import {
  getState, taskById, addTask, setTaskDone, mutate, sortTasks,
  emit, PRIORITIES, projectOf, restoreTasks,
} from '../store.js';
import { openTaskModal, openProjectModal } from '../forms.js';

const filters = { q: '', project: 'all', priority: 'all', status: 'open' };

/* از بخش پروژه‌ها برای دیدن کارهای یک پروژه */
export function setProjectFilter(projectId) {
  filters.project = projectId === undefined || projectId === null ? 'all' : projectId;
}

const STATUS_FILTERS = [
  { value: 'open', label: 'باز (انجام‌نشده)' },
  { value: 'todo', label: 'در انتظار' },
  { value: 'doing', label: 'در حال انجام' },
  { value: 'done', label: 'انجام شده' },
  { value: 'all', label: 'همه' },
];

function matches(t) {
  if (filters.status === 'open' && t.status === 'done') return false;
  if (['todo', 'doing', 'done'].includes(filters.status) && t.status !== filters.status) return false;
  if (filters.project !== 'all' && t.projectId !== filters.project) return false;
  if (filters.priority !== 'all' && t.priority !== filters.priority) return false;
  if (filters.q) {
    const q = filters.q.trim().toLowerCase();
    const hay = `${t.title} ${t.note || ''} ${(t.tags || []).join(' ')}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function renderList(list) {
  const today = todayIso();
  const tomorrow = addDays(today, 1);
  const open = sortTasks(list.filter((t) => t.status !== 'done'));
  const done = sortTasks(list.filter((t) => t.status === 'done'));

  const buckets = [
    { key: 'late', label: 'عقب‌افتاده', color: 'var(--danger)', test: (t) => t.due && t.due < today },
    { key: 'today', label: 'امروز', test: (t) => t.due === today },
    { key: 'tomorrow', label: 'فردا', test: (t) => t.due === tomorrow },
    { key: 'week', label: 'این هفته', test: (t) => t.due && t.due > tomorrow && t.due <= addDays(today, 7) },
    { key: 'later', label: 'بعدتر', test: (t) => t.due && t.due > addDays(today, 7) },
    { key: 'none', label: 'بدون موعد', test: (t) => !t.due },
  ];

  let html = '';
  let rest = [...open];
  buckets.forEach((b) => {
    const items = rest.filter((t) => b.test(t));
    rest = rest.filter((t) => !b.test(t));
    if (!items.length) return;
    html += `<div class="task-group">
      <div class="group-head">${b.label}<span class="count">${toFa(items.length)}</span></div>
      ${items.map(taskRow).join('')}
    </div>`;
  });
  if (rest.length) html += `<div class="task-group">${rest.map(taskRow).join('')}</div>`;
  if (done.length) {
    html += `<div class="task-group">
      <div class="group-head">انجام شده<span class="count">${toFa(done.length)}</span></div>
      ${done.map(taskRow).join('')}
    </div>`;
  }
  return html || emptyState('کاری پیدا نشد', 'فیلترها را تغییر بده یا کار تازه‌ای اضافه کن', 'inbox');
}

export const tasks = {
  id: 'tasks',
  title: 'کارها',
  icon: 'list',

  render(s) {
    const today = todayIso();
    const list = s.tasks.filter(matches);
    const openCount = s.tasks.filter((t) => t.status !== 'done').length;
    const lateCount = s.tasks.filter((t) => t.status !== 'done' && t.due && t.due < today).length;
    const doneCount = s.tasks.filter((t) => t.status === 'done').length;

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">کارها</h2>
          <p class="small muted">${toFa(openCount)} کار باز • ${toFa(lateCount)} عقب‌افتاده • ${toFa(doneCount)} انجام‌شده</p>
        </div>
        <div class="row" style="gap:6px">
          <button class="btn ghost sm" data-act="task:newProject">${icon('folder', 15)} پروژه</button>
          <button class="btn ghost sm" data-act="task:clearDone">${icon('trash', 15)} پاک‌سازی</button>
          <button class="btn primary" data-act="app:newtask">${icon('plus', 16)} کار جدید</button>
        </div>
      </div>

      <form class="quick-add" id="quickForm">
        <input id="quickInput" type="text" placeholder="افزودن سریع: ارسال گزارش فردا ساعت ۱۴ !فوری #کار @پروژه" autocomplete="off" value="">
        <button class="btn primary" type="submit" aria-label="افزودن">${icon('plus', 17)}</button>
      </form>

      <div class="filters">
        <div class="search-box grow">
          ${icon('search', 16)}
          <input id="taskSearch" type="text" placeholder="جست‌وجو در عنوان، توضیح و برچسب‌ها…" value="${esc(filters.q)}" autocomplete="off">
        </div>
        <select id="fProject" aria-label="پروژه">
          <option value="all" ${filters.project === 'all' ? 'selected' : ''}>همه پروژه‌ها</option>
          <option value="" ${filters.project === '' ? 'selected' : ''}>بدون پروژه</option>
          ${s.projects.map((p) => `<option value="${esc(p.id)}" ${filters.project === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
        </select>
        <select id="fPriority" aria-label="اولویت">
          <option value="all" ${filters.priority === 'all' ? 'selected' : ''}>همه اولویت‌ها</option>
          ${PRIORITIES.map((p) => `<option value="${p.key}" ${filters.priority === p.key ? 'selected' : ''}>${p.label}</option>`).join('')}
        </select>
        <select id="fStatus" aria-label="وضعیت">
          ${STATUS_FILTERS.map((f) => `<option value="${f.value}" ${filters.status === f.value ? 'selected' : ''}>${f.label}</option>`).join('')}
        </select>
      </div>

      <div class="task-list">
        ${renderList(list)}
      </div>
    `;
  },

  mount(root) {
    const search = root.querySelector('#taskSearch');
    if (search) {
      // هر کلید یک بازرسم کامل لازم ندارد؛ نوشتن را نرم می‌کند
      const applySearch = debounce(() => emit(), 220);
      search.addEventListener('input', () => {
        filters.q = search.value;
        applySearch();
      });
    }
    const bind = (id, key) => {
      const el = root.querySelector(`#${id}`);
      if (el) el.addEventListener('change', () => { filters[key] = el.value; emit(); });
    };
    bind('fProject', 'project');
    bind('fPriority', 'priority');
    bind('fStatus', 'status');

    const quick = root.querySelector('#quickForm');
    if (quick) {
      quick.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = quick.querySelector('#quickInput');
        const title = (input.value || '').trim();
        if (!title) { input.focus(); return; }
        const s = getState();
        const parsed = parseQuickAdd(title, { projects: s.projects });
        const fallbackProject = filters.project !== 'all' ? filters.project : (s.projects[0] ? s.projects[0].id : '');
        addTask({
          title: parsed.title,
          due: parsed.due || todayIso(),
          time: parsed.time || '',
          projectId: parsed.projectId ?? fallbackProject,
          priority: parsed.priority || (filters.priority !== 'all' ? filters.priority : 'med'),
          tags: parsed.tags,
          repeat: parsed.repeat || 'none',
          estimate: parsed.estimate || 0,
        });
        input.value = '';
        toast(parsed.due ? `کار اضافه شد · ${faDate(parsed.due)}${parsed.time ? ` · ${toFa(parsed.time)}` : ''}` : 'کار اضافه شد');
        setTimeout(() => {
          const again = document.getElementById('quickInput');
          if (again) again.focus();
        }, 60);
      });
    }
  },

  actions: {
    'task:open': ({ id }) => {
      const t = taskById(id);
      if (t) openTaskModal(t);
    },
    'task:toggle': ({ id }) => {
      const t = taskById(id);
      if (t) setTaskDone(id, t.status !== 'done');
    },
    'task:newProject': () => openProjectModal(),
    'task:clearDone': async () => {
      const done = getState().tasks.filter((t) => t.status === 'done');
      if (!done.length) { toast('کار انجام‌شده‌ای برای پاک کردن نیست', 'warn'); return; }
      const ok = await confirmDialog(`${toFa(done.length)} کار انجام‌شده برای همیشه حذف شود؟`);
      if (!ok) return;
      const removed = done.map((t) => ({ ...t }));
      mutate((s) => { s.tasks = s.tasks.filter((t) => t.status !== 'done'); });
      toast('کارهای انجام‌شده پاک شدند', 'success', 7000, { label: 'بازگردانی', onClick: () => restoreTasks(removed) });
    },
  },
};
