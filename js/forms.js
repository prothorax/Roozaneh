/* فرم‌های ساخت و ویرایش + جست‌وجوی سریع */
import { esc, toFa, uid } from './util.js';
import { todayIso } from './jalali.js';
import { formModal, openModal, confirmDialog, toast, icon } from './ui.js';
import {
  getState, taskById, addTask, updateTask, deleteTask, setTaskStatus, restoreTasks, addTemplateFromTask,
  addProject, updateProject, deleteProject,
  addHabit, updateHabit, deleteHabit,
  addNote, updateNote, deleteNote,
  addGoal, updateGoal, deleteGoal,
  blockersOf,
  PRIORITIES, STATUSES, REPEATS, PROJECT_STATUSES, REMINDER_OFFSETS, PALETTE, HABIT_ICONS,
} from './store.js';

function splitList(value, seps = /[،,\n]/) {
  return String(value || '')
    .split(seps)
    .map((x) => x.trim())
    .filter(Boolean);
}

/* ---------------- کار ---------------- */

function dependencyOptions(task) {
  const s = getState();
  const current = new Set((task && task.blockedBy) || []);
  const candidates = s.tasks
    .filter((item) => item.id !== (task && task.id) && item.status !== 'done')
    // از وابستگی حلقه‌ای پرهیز کن: کاری که خودش به این کار وابسته است، انتخاب نمی‌شود
    .filter((item) => !(task && (item.blockedBy || []).includes(task.id)))
    .slice(0, 60);
  if (!candidates.length) return '<p class="tiny muted">کار باز دیگری برای وابستگی نیست.</p>';
  return `<div class="dep-list">${candidates.map((item) => `<label class="dep-item">
    <input type="checkbox" name="dep" value="${esc(item.id)}" ${current.has(item.id) ? 'checked' : ''}>
    <span class="grow">${esc(item.title)}</span>
    ${item.due ? `<span class="tiny muted">${esc(item.due)}</span>` : ''}
  </label>`).join('')}</div>`;
}

export function openTaskModal(task = null, defaults = {}) {
  const s = getState();
  const projectOptions = [{ value: '', label: 'بدون پروژه' }, ...s.projects.map((p) => ({ value: p.id, label: p.name }))];
  const base = task || {};
  const m = formModal({
    title: task ? 'ویرایش کار' : 'کار جدید',
    wide: true,
    submitLabel: task ? 'ذخیره تغییرات' : 'افزودن کار',
    footerExtra: task ? `<button class="btn danger sm" data-del type="button">${icon('trash', 15)} حذف</button>
      <button class="btn ghost sm" data-tpl type="button">${icon('layers', 15)} ذخیره به‌عنوان الگو</button>` : '',
    fields: [
      { name: 'title', label: 'عنوان کار', type: 'text', value: base.title || '', required: true, full: true, placeholder: 'مثلاً: آماده کردن گزارش هفتگی' },
      { name: 'projectId', label: 'پروژه', type: 'select', value: base.projectId ?? defaults.projectId ?? (s.projects[0] ? s.projects[0].id : ''), options: projectOptions },
      { name: 'due', label: 'موعد انجام', type: 'date', value: base.due ?? defaults.due ?? todayIso() },
      { name: 'time', label: 'ساعت', type: 'time', value: base.time || '' },
      { name: 'remindOffset', label: 'یادآوری', type: 'select', value: base.remindOffset == null ? (s.settings.defaultReminder ?? 10) : base.remindOffset, options: REMINDER_OFFSETS.map((r) => ({ value: r.value, label: r.label })) },
      { name: 'priority', label: 'اولویت', type: 'chips', full: true, value: base.priority || 'med', options: PRIORITIES.map((p) => ({ value: p.key, label: p.label })) },
      { name: 'status', label: 'وضعیت', type: 'select', value: base.status || defaults.status || 'todo', options: STATUSES.map((x) => ({ value: x.key, label: x.label })) },
      { name: 'repeat', label: 'تکرار', type: 'select', value: base.repeat || 'none', options: REPEATS.map((r) => ({ value: r.key, label: r.label })) },
      { name: 'estimate', label: 'زمان تخمینی (دقیقه)', type: 'number', value: base.estimate || 0, min: 0, step: 5 },
      { name: 'tags', label: 'برچسب‌ها', type: 'text', value: (base.tags || []).join('، '), placeholder: 'با ویرگول جدا کنید' },
      { name: 'subtasks', label: 'زیرکارها', type: 'textarea', rows: 3, full: true, value: (base.subtasks || []).map((x) => x.title).join('\n'), placeholder: 'هر خط یک زیرکار' },
      { name: 'note', label: 'توضیحات', type: 'textarea', rows: 3, full: true, value: base.note || '', placeholder: 'جزئیات، لینک یا یادآوری…' },
    ],
    extra: `<div class="form-block">
      <span class="field-label">وابستگی‌ها</span>
      <p class="tiny muted">تا وقتی کارهای انتخاب‌شده انجام نشوند، این کار «مسدود» نشان داده می‌شود.</p>
      ${dependencyOptions(task)}
    </div>`,
    onSubmit(data, { root }) {
      const subs = splitList(data.subtasks, /\n/);
      const existing = task ? (task.subtasks || []) : [];
      const subtasks = subs.map((title) => existing.find((x) => x.title === title) || { id: uid('sub'), title, done: false });
      const blockedBy = [...root.querySelectorAll('input[name="dep"]:checked')].map((el) => el.value);
      const patch = {
        title: data.title.trim(),
        projectId: data.projectId || '',
        due: data.due || '',
        time: String(data.time || '').slice(0, 5),
        remindOffset: Number(data.remindOffset),
        priority: data.priority || 'med',
        repeat: data.repeat || 'none',
        estimate: Number(data.estimate) || 0,
        tags: splitList(data.tags),
        subtasks,
        blockedBy,
        note: data.note || '',
      };
      if (task) {
        updateTask(task.id, patch);
        if (task.status !== data.status) setTaskStatus(task.id, data.status || 'todo');
        toast('کار به‌روزرسانی شد');
      } else {
        addTask({ ...patch, status: data.status || 'todo' });
        toast('کار جدید اضافه شد');
      }
    },
  });

  if (task) {
    const tplBtn = m.root.querySelector('[data-tpl]');
    if (tplBtn) {
      tplBtn.addEventListener('click', () => {
        addTemplateFromTask(taskById(task.id) || task);
        m.close();
        toast('الگو ذخیره شد؛ از «الگوها» در بخش کارها استفاده کنید');
      });
    }
    const del = m.root.querySelector('[data-del]');
    const blocking = getState().tasks.filter((item) => (item.blockedBy || []).includes(task.id));
    if (blocking.length && del) {
      del.title = `${toFa(blocking.length)} کار به این کار وابسته است`;
    }
    if (del) {
      del.addEventListener('click', async () => {
        m.close();
        const note = blocking.length ? ` ${toFa(blocking.length)} کار به آن وابسته است و از وابستگی خارج می‌شود.` : '';
        if (await confirmDialog(`«${task.title}» حذف شود؟${note}`)) {
          const removed = JSON.parse(JSON.stringify(task));
          deleteTask(task.id);
          toast('کار حذف شد', 'success', 7000, { label: 'بازگردانی', onClick: () => restoreTasks(removed) });
        }
      });
    }
  }
  return m;
}

/* ---------------- پروژه ---------------- */

export function openProjectModal(project = null) {
  const s = getState();
  const stats = project ? {
    open: s.tasks.filter((t) => t.projectId === project.id && t.status !== 'done').length,
    total: s.tasks.filter((t) => t.projectId === project.id).length,
  } : null;
  const m = formModal({
    title: project ? 'ویرایش پروژه' : 'پروژه جدید',
    submitLabel: project ? 'ذخیره' : 'افزودن پروژه',
    footerExtra: project ? `<button class="btn danger sm" data-del type="button">${icon('trash', 15)} حذف</button>` : '',
    hint: stats ? `${toFa(stats.open)} کار باز از ${toFa(stats.total)} کار این پروژه` : '',
    fields: [
      { name: 'name', label: 'نام پروژه', type: 'text', value: project ? project.name : '', required: true, full: true, placeholder: 'مثلاً: پروژه کاری، خانه، مطالعه' },
      { name: 'description', label: 'توضیح کوتاه', type: 'text', value: project ? project.description : '', full: true, placeholder: 'هدف این پروژه در یک جمله' },
      { name: 'deadline', label: 'مهلت پروژه', type: 'date', value: project ? project.deadline : '' },
      { name: 'status', label: 'وضعیت', type: 'select', value: project ? project.status : 'active', options: PROJECT_STATUSES.map((x) => ({ value: x.key, label: x.label })) },
      { name: 'color', label: 'رنگ', type: 'color', full: true, value: project ? project.color : PALETTE[s.projects.length % PALETTE.length], options: PALETTE },
    ],
    onSubmit(data) {
      const patch = {
        name: data.name.trim(),
        description: data.description || '',
        deadline: data.deadline || '',
        status: data.status || 'active',
        color: data.color || PALETTE[0],
      };
      if (project) {
        updateProject(project.id, patch);
        toast('پروژه به‌روزرسانی شد');
      } else {
        addProject(patch);
        toast('پروژه ساخته شد');
      }
    },
  });
  if (project) {
    const del = m.root.querySelector('[data-del]');
    if (del) {
      del.addEventListener('click', async () => {
        m.close();
        if (await confirmDialog(`پروژه «${project.name}» حذف شود؟ کارهای آن بدون پروژه می‌شوند.`)) {
          deleteProject(project.id);
          toast('پروژه حذف شد');
        }
      });
    }
  }
  return m;
}

/* ---------------- عادت ---------------- */

export function openHabitModal(habit = null) {
  const m = formModal({
    title: habit ? 'ویرایش عادت' : 'عادت جدید',
    submitLabel: habit ? 'ذخیره' : 'افزودن عادت',
    footerExtra: habit ? `<button class="btn danger sm" data-del type="button">${icon('trash', 15)} حذف</button>` : '',
    fields: [
      { name: 'title', label: 'نام عادت', type: 'text', value: habit ? habit.title : '', required: true, full: true, placeholder: 'مثلاً: ورزش صبحگاهی' },
      { name: 'icon', label: 'نماد', type: 'chips', full: true, value: habit ? habit.icon : '✅', options: HABIT_ICONS.map((e) => ({ value: e, label: e })) },
      { name: 'target', label: 'هدف هفتگی (روز)', type: 'number', value: habit ? habit.target : 7, min: 1, max: 7 },
      { name: 'color', label: 'رنگ', type: 'color', value: habit ? habit.color : PALETTE[0], options: PALETTE },
    ],
    onSubmit(data) {
      if (habit) {
        updateHabit(habit.id, { title: data.title.trim(), icon: data.icon || '✅', target: Math.max(1, Math.min(7, Number(data.target) || 7)), color: data.color || PALETTE[0] });
        toast('عادت به‌روزرسانی شد');
      } else {
        addHabit({ title: data.title.trim(), icon: data.icon || '✅', target: Math.max(1, Math.min(7, Number(data.target) || 7)), color: data.color || PALETTE[0] });
        toast('عادت اضافه شد');
      }
    },
  });
  if (habit) {
    const del = m.root.querySelector('[data-del]');
    if (del) {
      del.addEventListener('click', async () => {
        m.close();
        if (await confirmDialog(`عادت «${habit.title}» و همه ثبت‌های آن حذف شود؟`)) {
          deleteHabit(habit.id);
          toast('عادت حذف شد');
        }
      });
    }
  }
  return m;
}

/* ---------------- یادداشت ---------------- */

export function openNoteModal(note = null) {
  const s = getState();
  const m = formModal({
    title: note ? 'ویرایش یادداشت' : 'یادداشت جدید',
    wide: true,
    submitLabel: note ? 'ذخیره' : 'افزودن یادداشت',
    footerExtra: note ? `<button class="btn danger sm" data-del type="button">${icon('trash', 15)} حذف</button>` : '',
    fields: [
      { name: 'title', label: 'عنوان', type: 'text', value: note ? note.title : '', required: true, full: true, placeholder: 'موضوع یادداشت' },
      { name: 'body', label: 'متن', type: 'textarea', rows: 8, full: true, value: note ? note.body : '', placeholder: 'هر چه می‌خواهی بنویس…' },
      { name: 'color', label: 'رنگ', type: 'color', value: note ? note.color : PALETTE[(s.notes.length + 1) % PALETTE.length], options: PALETTE },
      { name: 'pinned', label: 'سنجاق', type: 'check', text: 'در بالای فهرست نمایش داده شود', value: note ? note.pinned : false },
    ],
    onSubmit(data) {
      if (note) {
        updateNote(note.id, { title: data.title.trim(), body: data.body || '', color: data.color || PALETTE[0], pinned: data.pinned === 'on' });
        toast('یادداشت ذخیره شد');
      } else {
        addNote({ title: data.title.trim(), body: data.body || '', color: data.color || PALETTE[0], pinned: data.pinned === 'on' });
        toast('یادداشت اضافه شد');
      }
    },
  });
  if (note) {
    const del = m.root.querySelector('[data-del]');
    if (del) {
      del.addEventListener('click', async () => {
        m.close();
        if (await confirmDialog(`یادداشت «${note.title}» حذف شود؟`)) {
          deleteNote(note.id);
          toast('یادداشت حذف شد');
        }
      });
    }
  }
  return m;
}

/* ---------------- هدف ---------------- */

export function openGoalModal(goal = null) {
  const m = formModal({
    title: goal ? 'ویرایش هدف' : 'هدف جدید',
    submitLabel: goal ? 'ذخیره' : 'افزودن هدف',
    footerExtra: goal ? `<button class="btn danger sm" data-del type="button">${icon('trash', 15)} حذف</button>` : '',
    fields: [
      { name: 'title', label: 'عنوان هدف', type: 'text', value: goal ? goal.title : '', required: true, full: true, placeholder: 'مثلاً: خواندن ۱۲ کتاب در سال' },
      { name: 'target', label: 'هدف کل', type: 'number', value: goal ? goal.target : 10, min: 1 },
      { name: 'progress', label: 'پیشرفت فعلی', type: 'number', value: goal ? goal.progress : 0, min: 0 },
      { name: 'deadline', label: 'مهلت', type: 'date', value: goal ? goal.deadline : '' },
      { name: 'note', label: 'توضیح', type: 'textarea', rows: 2, full: true, value: goal ? goal.note : '', placeholder: 'چطور به این هدف می‌رسی؟' },
    ],
    onSubmit(data) {
      const target = Math.max(1, Number(data.target) || 1);
      const patch = {
        title: data.title.trim(),
        target,
        progress: Math.max(0, Math.min(target, Number(data.progress) || 0)),
        deadline: data.deadline || '',
        note: data.note || '',
      };
      if (goal) { updateGoal(goal.id, patch); toast('هدف به‌روزرسانی شد'); }
      else { addGoal(patch); toast('هدف اضافه شد'); }
    },
  });
  if (goal) {
    const del = m.root.querySelector('[data-del]');
    if (del) {
      del.addEventListener('click', async () => {
        m.close();
        if (await confirmDialog(`هدف «${goal.title}» حذف شود؟`)) {
          deleteGoal(goal.id);
          toast('هدف حذف شد');
        }
      });
    }
  }
  return m;
}

/* ---------------- جست‌وجوی سریع ---------------- */

export function openSearch() {
  const m = openModal({
    title: 'جست‌وجوی سریع',
    wide: true,
    body: `<label class="sr-only" for="paletteInput">جست‌وجوی سریع</label><input id="paletteInput" class="palette-input" placeholder="کار، یادداشت، عادت، هدف یا پروژه…" autocomplete="off" spellcheck="false">
      <div class="palette-list" id="paletteList"></div>
      <p class="form-hint">برای بستن کلید Esc را بزنید</p>`,
  });
  const input = m.root.querySelector('#paletteInput');
  const list = m.root.querySelector('#paletteList');
  let rows = [];

  const build = (q) => {
    const s = getState();
    const term = String(q || '').trim().toLowerCase();
    const hit = (...vals) => !term || vals.some((v) => String(v || '').toLowerCase().includes(term));
    const out = [];
    s.tasks.filter((t) => hit(t.title, t.note, (t.tags || []).join(' '))).slice(0, 6)
      .forEach((t) => out.push({ kind: 'کار', label: t.title, icon: 'list', go: `task:${t.id}`, sub: t.status === 'done' ? 'انجام شده' : '' }));
    s.notes.filter((n) => hit(n.title, n.body)).slice(0, 5)
      .forEach((n) => out.push({ kind: 'یادداشت', label: n.title, icon: 'note', go: `note:${n.id}` }));
    s.habits.filter((h) => hit(h.title)).slice(0, 4)
      .forEach((h) => out.push({ kind: 'عادت', label: h.title, icon: 'repeat', go: `habit:${h.id}` }));
    s.goals.filter((g) => hit(g.title, g.note)).slice(0, 3)
      .forEach((g) => out.push({ kind: 'هدف', label: g.title, icon: 'target', go: `goal:${g.id}` }));
    s.projects.filter((p) => hit(p.name, p.description)).slice(0, 4)
      .forEach((p) => out.push({ kind: 'پروژه', label: p.name, icon: 'folder', go: `project:${p.id}` }));
    return out;
  };

  const draw = (q) => {
    rows = build(q);
    list.innerHTML = rows.length
      ? rows.map((r, i) => `<button class="palette-item ${i === 0 ? 'active' : ''}" type="button" data-go="${esc(r.go)}">
          ${icon(r.icon, 16)}
          <span class="grow">${esc(r.label)}</span>
          <span class="palette-kind">${esc(r.kind)}</span>
        </button>`).join('')
      : '<p class="empty small">نتیجه‌ای پیدا نشد</p>';
  };

  const openGo = (go) => {
    const [kind, id] = String(go).split(':');
    m.close();
    if (kind === 'task') { const t = taskById(id); if (t) openTaskModal(t); }
    if (kind === 'note') { const n = getState().notes.find((x) => x.id === id); if (n) openNoteModal(n); }
    if (kind === 'habit') { const h = getState().habits.find((x) => x.id === id); if (h) openHabitModal(h); }
    if (kind === 'goal') { const g = getState().goals.find((x) => x.id === id); if (g) openGoalModal(g); }
    if (kind === 'project') { const p = getState().projects.find((x) => x.id === id); if (p) openProjectModal(p); }
  };

  draw('');
  setTimeout(() => input.focus(), 80);
  input.addEventListener('input', () => draw(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && rows[0]) { e.preventDefault(); openGo(rows[0].go); }
  });
  list.addEventListener('click', (e) => {
    const row = e.target.closest('[data-go]');
    if (row) openGo(row.dataset.go);
  });
}

export { blockersOf };
