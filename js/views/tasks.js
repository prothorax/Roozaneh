/* فهرست کارها */
import { esc, toFa, debounce } from '../util.js';
import { icon, toast, emptyState, confirmDialog, openModal, formModal } from '../ui.js';
import { taskRow } from '../parts.js';
import { todayIso, addDays, faDate } from '../jalali.js';
import { parseQuickAdd } from '../quickadd.js';
import { parseSearch, matchesSearch, overridesStatus } from '../search.js';
import {
  getState, taskById, addTask, setTaskDone, mutate, sortTasks,
  emit, PRIORITIES, projectOf, restoreTasks, isBlocked,
  bulkUpdateTasks, bulkDeleteTasks, createTaskFromTemplate, deleteTemplate,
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

/* حالت انتخاب گروهی */
let selectMode = false;
const selection = new Set();

function matches(t, parsed, ctx) {
  if (!overridesStatus(parsed)) {
    if (filters.status === 'open' && t.status === 'done') return false;
    if (['todo', 'doing', 'done'].includes(filters.status) && t.status !== filters.status) return false;
  }
  if (filters.project !== 'all' && t.projectId !== filters.project) return false;
  if (filters.priority !== 'all' && t.priority !== filters.priority) return false;
  return matchesSearch(t, parsed, ctx);
}

function visibleTasks(s) {
  const parsed = parseSearch(filters.q);
  const ctx = {
    today: todayIso(),
    projectName: (id) => { const p = projectOf(id); return p ? p.name : ''; },
    isBlocked,
  };
  return s.tasks.filter((t) => matches(t, parsed, ctx));
}

const splitTags = (value) => String(value || '').split(/[،,\n]/).map((x) => x.trim().replace(/^#/, '')).filter(Boolean);

function bulkBar(s) {
  const count = selection.size;
  return `<div class="bulk-bar" role="toolbar" aria-label="عملیات گروهی">
    <strong class="bulk-count">${toFa(count)} انتخاب‌شده</strong>
    <button class="btn ghost sm" data-act="bulk:selectAll" type="button">همهٔ نتایج</button>
    <button class="btn primary sm" data-act="bulk:done" type="button" ${count ? '' : 'disabled'}>${icon('check', 14)} انجام شد</button>
    <select data-bulk="priority" aria-label="اولویت" ${count ? '' : 'disabled'}>
      <option value="" selected disabled hidden>اولویت…</option>
      ${PRIORITIES.map((p) => `<option value="${p.key}">${p.label}</option>`).join('')}
    </select>
    <select data-bulk="project" aria-label="پروژه" ${count ? '' : 'disabled'}>
      <option value="" selected disabled hidden>پروژه…</option>
      <option value="__none">بدون پروژه</option>
      ${s.projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
    </select>
    <select data-bulk="due" aria-label="موعد" ${count ? '' : 'disabled'}>
      <option value="" selected disabled hidden>موعد…</option>
      <option value="today">امروز</option>
      <option value="tomorrow">فردا</option>
      <option value="week">یک هفته بعد</option>
      <option value="none">بدون موعد</option>
    </select>
    <button class="btn ghost sm" data-act="bulk:tag" type="button" ${count ? '' : 'disabled'}>${icon('tag', 14)} برچسب</button>
    <button class="btn danger sm" data-act="bulk:delete" type="button" ${count ? '' : 'disabled'}>${icon('trash', 14)} حذف</button>
    <button class="btn ghost sm" data-act="bulk:cancel" type="button">پایان</button>
  </div>`;
}

function dueFor(key) {
  const today = todayIso();
  if (key === 'today') return today;
  if (key === 'tomorrow') return addDays(today, 1);
  if (key === 'week') return addDays(today, 7);
  return '';
}

function openSearchHelp() {
  openModal({
    title: 'راهنمای جست‌وجوی پیشرفته',
    body: `<p class="small muted">چند شرط را با فاصله کنار هم بنویسید؛ همهٔ آن‌ها باید برقرار باشند. «ی/ي»، «ک/ك»، ارقام فارسی و نیم‌فاصله فرقی نمی‌کنند.</p>
      <dl class="pay-info">
        <div><dt><bdi dir="ltr">#کار</bdi></dt><dd>برچسب</dd></div>
        <div><dt><bdi dir="ltr">@شخصی</bdi></dt><dd>پروژه</dd></div>
        <div><dt><bdi dir="ltr">!فوری</bdi></dt><dd>اولویت (فوری، زیاد، متوسط، کم)</dd></div>
        <div><dt><bdi dir="ltr">است:امروز</bdi></dt><dd>امروز، فردا، هفته، عقب‌افتاده، مسدود، تکراری، بدون‌موعد، انجام‌شده</dd></div>
        <div><dt><bdi dir="ltr">-کلمه</bdi></dt><dd>حذف نتایجی که این کلمه را دارند (برای #، @، !، است: هم کار می‌کند)</dd></div>
        <div><dt><bdi dir="ltr">"عبارت دقیق"</bdi></dt><dd>جست‌وجوی یک عبارت پشت‌سرهم</dd></div>
      </dl>
      <p class="small muted">نمونه: <bdi>گزارش !فوری #کار -پیش‌نویس است:هفته</bdi></p>`,
    footer: '<span class="grow"></span><button class="btn primary" data-close type="button">متوجه شدم</button>',
  });
}

function openTemplates() {
  const draw = () => getState().templates;
  const rowHTML = (tpl) => {
    const bits = [];
    if (tpl.subtasks.length) bits.push(`${toFa(tpl.subtasks.length)} زیرکار`);
    if (tpl.dueOffset >= 0) bits.push(tpl.dueOffset === 0 ? 'موعد: امروز' : `موعد: ${toFa(tpl.dueOffset)} روز بعد`);
    if (tpl.repeat !== 'none') bits.push('تکرارشونده');
    if (tpl.tags.length) bits.push(tpl.tags.map((x) => `#${x}`).join(' '));
    return `<div class="tpl-row">
      <div class="grow">
        <strong>${esc(tpl.name)}</strong>
        <div class="tiny muted">${esc(tpl.title)}${bits.length ? ` · ${esc(bits.join(' · '))}` : ''}</div>
      </div>
      <button class="btn primary sm" data-use="${esc(tpl.id)}" type="button">${icon('plus', 14)} ساخت کار</button>
      <button class="icon-btn sm plain" data-rm="${esc(tpl.id)}" type="button" aria-label="حذف الگو">${icon('trash', 15)}</button>
    </div>`;
  };
  const body = () => (draw().length
    ? `<div class="tpl-list">${draw().map(rowHTML).join('')}</div>`
    : emptyState('هنوز الگویی نداری', 'در ویرایش هر کار، «ذخیره به‌عنوان الگو» را بزن', 'layers'));
  openModal({
    title: 'الگوهای کار',
    body: `<div id="tplBody">${body()}</div>`,
    footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">بستن</button>',
    onInit(root, close) {
      const holder = root.querySelector('#tplBody');
      holder.addEventListener('click', (e) => {
        const use = e.target.closest('[data-use]');
        const rm = e.target.closest('[data-rm]');
        if (use) {
          const task = createTaskFromTemplate(use.dataset.use);
          close();
          if (task) toast('کار از روی الگو ساخته شد');
        } else if (rm) {
          const tpl = draw().find((x) => x.id === rm.dataset.rm);
          deleteTemplate(rm.dataset.rm);
          holder.innerHTML = body();
          if (tpl) toast(`الگوی «${tpl.name}» حذف شد`);
        }
      });
    },
  });
}

function renderList(list) {
  const row = (t) => taskRow(t, { select: selectMode, selected: selection.has(t.id) });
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
      ${items.map(row).join('')}
    </div>`;
  });
  if (rest.length) html += `<div class="task-group">${rest.map(row).join('')}</div>`;
  if (done.length) {
    html += `<div class="task-group">
      <div class="group-head">انجام شده<span class="count">${toFa(done.length)}</span></div>
      ${done.map(row).join('')}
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
    const known = new Set(s.tasks.map((t) => t.id));
    selection.forEach((id) => { if (!known.has(id)) selection.delete(id); });
    const list = visibleTasks(s);
    const openCount = s.tasks.filter((t) => t.status !== 'done').length;
    const lateCount = s.tasks.filter((t) => t.status !== 'done' && t.due && t.due < today).length;
    const doneCount = s.tasks.filter((t) => t.status === 'done').length;

    return `
      <div class="task-header">
        <div>
          <h2 style="font-size:19px">کارها</h2>
          <p class="small muted">${toFa(openCount)} کار باز • ${toFa(lateCount)} عقب‌افتاده • ${toFa(doneCount)} انجام‌شده</p>
        </div>
        <div class="task-actions" role="group" aria-label="مدیریت کارها">
          <button class="btn ghost sm" type="button" data-act="task:newProject">${icon('folder', 15)} پروژه</button>
          <button class="btn ghost sm" type="button" data-act="task:templates">${icon('layers', 15)} الگوها</button>
          <button class="btn ghost sm ${selectMode ? 'on' : ''}" type="button" data-act="task:selectMode" aria-pressed="${selectMode}">${icon('checkCircle', 15)} انتخاب</button>
          <button class="btn ghost sm" type="button" data-act="task:clearDone">${icon('trash', 15)} پاک‌سازی</button>
          <button class="btn primary" type="button" data-act="app:newtask">${icon('plus', 16)} کار جدید</button>
        </div>
      </div>

      <form class="quick-add" id="quickForm">
        <label class="sr-only" for="quickInput">افزودن سریع کار</label>
        <input id="quickInput" type="text" placeholder="افزودن سریع: ارسال گزارش فردا ساعت ۱۴ !فوری #کار @پروژه" autocomplete="off" value="">
        <button class="btn primary" type="submit" aria-label="افزودن">${icon('plus', 17)}</button>
      </form>

      <div class="filters task-filters">
        <div class="task-search-line">
          <div class="search-box grow">
            ${icon('search', 16)}
            <label class="sr-only" for="taskSearch">جست‌وجوی کارها</label>
            <input id="taskSearch" type="text" placeholder="جست‌وجو: گزارش #کار @شخصی !فوری است:امروز" value="${esc(filters.q)}" autocomplete="off">
          </div>
          <button class="icon-btn sm" data-act="task:searchHelp" type="button" aria-label="راهنمای جست‌وجو" title="راهنمای جست‌وجو">؟</button>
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

      ${selectMode ? bulkBar(s) : ''}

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

    root.querySelectorAll('[data-bulk]').forEach((el) => {
      el.addEventListener('change', () => {
        const ids = [...selection];
        const value = el.value;
        if (!ids.length || !value) return;
        let patch = null;
        if (el.dataset.bulk === 'priority') patch = { priority: value };
        else if (el.dataset.bulk === 'project') patch = { projectId: value === '__none' ? '' : value };
        else if (el.dataset.bulk === 'due') patch = { due: dueFor(value) };
        if (!patch) return;
        const n = bulkUpdateTasks(ids, patch);
        toast(`${toFa(n)} کار به‌روزرسانی شد`);
      });
    });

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
    'task:searchHelp': () => openSearchHelp(),
    'task:templates': () => openTemplates(),
    'task:selectMode': () => {
      selectMode = !selectMode;
      selection.clear();
      emit();
    },
    'task:select': ({ id }) => {
      if (selection.has(id)) selection.delete(id); else selection.add(id);
      emit();
    },
    'bulk:selectAll': () => {
      const all = visibleTasks(getState());
      const allSelected = all.length > 0 && all.every((t) => selection.has(t.id));
      selection.clear();
      if (!allSelected) all.forEach((t) => selection.add(t.id));
      emit();
    },
    'bulk:cancel': () => {
      selectMode = false;
      selection.clear();
      emit();
    },
    'bulk:done': () => {
      const n = bulkUpdateTasks([...selection], { status: 'done' });
      selection.clear();
      toast(`${toFa(n)} کار انجام شد`);
    },
    'bulk:tag': () => {
      const ids = [...selection];
      if (!ids.length) return;
      formModal({
        title: `افزودن برچسب به ${toFa(ids.length)} کار`,
        submitLabel: 'افزودن',
        fields: [{ name: 'tags', label: 'برچسب‌ها', type: 'text', required: true, full: true, placeholder: 'با ویرگول جدا کنید' }],
        onSubmit(data) {
          const tags = splitTags(data.tags);
          if (!tags.length) return false;
          bulkUpdateTasks(ids, {}, { addTags: tags });
          toast('برچسب‌ها افزوده شد');
          return true;
        },
      });
    },
    'bulk:delete': async () => {
      const ids = [...selection];
      if (!ids.length) return;
      const ok = await confirmDialog(`${toFa(ids.length)} کار انتخاب‌شده حذف شود؟`);
      if (!ok) return;
      const removed = bulkDeleteTasks(ids);
      selection.clear();
      toast(`${toFa(removed.length)} کار حذف شد`, 'success', 7000, { label: 'بازگردانی', onClick: () => restoreTasks(removed) });
    },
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
