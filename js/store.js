/* وضعیت برنامه، ذخیره‌سازی و عملیات پایه */
import { uid } from './util.js';
import { todayIso, addDays, addJalaliMonths, weekStartIso, isoOf, isValidIso } from './jalali.js';

const KEY = 'roozaneh.state.v1';

export const PRIORITIES = [
  { key: 'urgent', label: 'فوری', color: '#ff6b6b' },
  { key: 'high', label: 'زیاد', color: '#ffa94d' },
  { key: 'med', label: 'متوسط', color: '#4dabf7' },
  { key: 'low', label: 'کم', color: '#94a3b8' },
];
export const PRIORITY_ORDER = { urgent: 0, high: 1, med: 2, low: 3 };
export const STATUSES = [
  { key: 'todo', label: 'در انتظار', color: '#94a3b8' },
  { key: 'doing', label: 'در حال انجام', color: '#4dabf7' },
  { key: 'done', label: 'انجام شده', color: '#2dd4a7' },
];
export const REPEATS = [
  { key: 'none', label: 'بدون تکرار' },
  { key: 'daily', label: 'هر روز' },
  { key: 'weekly', label: 'هر هفته' },
  { key: 'monthly', label: 'هر ماه' },
];
export const PALETTE = ['#2dd4bf', '#7c9cff', '#ff8fab', '#ffc46b', '#a78bfa', '#4ade80', '#38bdf8', '#f472b6'];
export const HABIT_ICONS = ['💧', '🏃', '📚', '🧘', '🌙', '🥗', '✍️', '💪', '☀️', '🎯', '🚭', '🧹'];

export const priorityOf = (k) => PRIORITIES.find((p) => p.key === k) || PRIORITIES[2];
export const statusOf = (k) => STATUSES.find((s) => s.key === k) || STATUSES[0];
export const repeatOf = (k) => REPEATS.find((r) => r.key === k) || REPEATS[0];

function emptyShape() {
  return {
    version: 1,
    settings: {
      name: '',
      theme: 'dark',
      accent: 'mint',
      weekStart: 'sat',
      pomodoroWork: 25,
      pomodoroBreak: 5,
      pomodoroLong: 15,
      showDone: true,
    },
    projects: [],
    tasks: [],
    habits: [],
    notes: [],
    goals: [],
    sessions: [],
    updatedAt: Date.now(),
  };
}

function seed() {
  const s = emptyShape();
  const t = todayIso();
  const d = (n) => addDays(t, n);

  const personal = { id: uid('prj'), name: 'شخصی', color: '#2dd4bf', order: 0 };
  const work = { id: uid('prj'), name: 'کاری', color: '#7c9cff', order: 1 };
  const home = { id: uid('prj'), name: 'خانه', color: '#ffc46b', order: 2 };
  s.projects = [personal, work, home];

  s.tasks = [
    {
      id: uid('tsk'), title: 'برنامه‌ریزی هفته و تعیین اولویت‌ها', note: 'سه کار مهم هفته را انتخاب کن.',
      status: 'todo', priority: 'high', projectId: work.id, tags: ['برنامه‌ریزی'],
      subtasks: [], repeat: 'weekly', due: t, estimate: 20, createdAt: Date.now(), doneAt: null, order: 0,
    },
    {
      id: uid('tsk'), title: 'پیاده‌روی ۳۰ دقیقه‌ای', note: '',
      status: 'todo', priority: 'med', projectId: personal.id, tags: ['سلامتی'],
      subtasks: [], repeat: 'daily', due: t, estimate: 30, createdAt: Date.now(), doneAt: null, order: 1,
    },
    {
      id: uid('tsk'), title: 'مرور گزارش ماه گذشته', note: 'اعداد فروش و بازخورد مشتری‌ها را جمع‌بندی کن.',
      status: 'doing', priority: 'high', projectId: work.id, tags: ['گزارش'],
      subtasks: [
        { id: uid('sub'), title: 'جمع‌آوری آمار فروش', done: true },
        { id: uid('sub'), title: 'نوشتن خلاصه مدیریتی', done: false },
      ],
      repeat: 'monthly', due: d(1), estimate: 45, createdAt: Date.now(), doneAt: null, order: 2,
    },
    {
      id: uid('tsk'), title: 'پرداخت قبض‌های ماه', note: '',
      status: 'todo', priority: 'urgent', projectId: home.id, tags: ['مالی'],
      subtasks: [], repeat: 'monthly', due: d(-1), estimate: 15, createdAt: Date.now(), doneAt: null, order: 3,
    },
    {
      id: uid('tsk'), title: 'خواندن ۲۰ صفحه کتاب', note: '',
      status: 'todo', priority: 'low', projectId: personal.id, tags: ['کتاب'],
      subtasks: [], repeat: 'daily', due: t, estimate: 25, createdAt: Date.now(), doneAt: null, order: 4,
    },
    {
      id: uid('tsk'), title: 'تماس با خانواده', note: '',
      status: 'done', priority: 'med', projectId: personal.id, tags: [],
      subtasks: [], repeat: 'none', due: d(-1), estimate: 20, createdAt: Date.now(), doneAt: Date.now() - 86400000, order: 5,
    },
  ];

  s.habits = [
    {
      id: uid('hab'), title: 'نوشیدن آب', icon: '💧', color: '#38bdf8', target: 7, createdAt: Date.now(),
      log: { [d(-1)]: 1, [d(-2)]: 1, [d(-4)]: 1, [d(-5)]: 1 },
    },
    {
      id: uid('hab'), title: 'ورزش', icon: '🏃', color: '#2dd4bf', target: 4, createdAt: Date.now(),
      log: { [d(-1)]: 1, [d(-3)]: 1, [d(-6)]: 1 },
    },
    {
      id: uid('hab'), title: 'مطالعه', icon: '📚', color: '#a78bfa', target: 5, createdAt: Date.now(),
      log: { [d(-2)]: 1, [d(-5)]: 1 },
    },
  ];

  s.notes = [
    {
      id: uid('not'), title: 'ایده‌های این هفته', body: '• بازطراحی صفحه گزارش‌ها\n• نوشتن مقاله کوتاه درباره تمرکز\n• بررسی ابزار جدید مدیریت پروژه',
      pinned: true, color: '#7c9cff', createdAt: Date.now(), updatedAt: Date.now(),
    },
    {
      id: uid('not'), title: 'فهرست خرید', body: 'نان، شیر، میوه، قهوه، دستمال',
      pinned: false, color: '#ffc46b', createdAt: Date.now() - 3600000, updatedAt: Date.now() - 3600000,
    },
  ];

  s.goals = [
    {
      id: uid('gol'), title: 'خواندن ۱۲ کتاب در سال', note: 'هر ماه یک کتاب', target: 12, progress: 5,
      deadline: addJalaliMonths(t, 6), createdAt: Date.now(),
    },
    {
      id: uid('gol'), title: '۳۰ جلسه ورزش در سه ماه', note: '', target: 30, progress: 11,
      deadline: d(45), createdAt: Date.now(),
    },
  ];

  s.sessions = [
    { id: uid('ses'), date: d(-1), minutes: 25, taskId: '', at: Date.now() - 86400000 },
    { id: uid('ses'), date: d(-2), minutes: 50, taskId: '', at: Date.now() - 172800000 },
  ];

  return s;
}

function normalize(input) {
  const base = emptyShape();
  const s = { ...base, ...(input || {}) };
  s.settings = { ...base.settings, ...((input && input.settings) || {}) };
  ['projects', 'tasks', 'habits', 'notes', 'goals', 'sessions'].forEach((k) => {
    if (!Array.isArray(s[k])) s[k] = [];
  });
  s.tasks = s.tasks.map((t) => ({
    id: t.id || uid('tsk'),
    title: String(t.title || 'بدون عنوان'),
    note: String(t.note || ''),
    status: STATUSES.some((x) => x.key === t.status) ? t.status : (t.done ? 'done' : 'todo'),
    priority: PRIORITIES.some((x) => x.key === t.priority) ? t.priority : 'med',
    projectId: t.projectId || '',
    tags: Array.isArray(t.tags) ? t.tags : [],
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
    repeat: REPEATS.some((x) => x.key === t.repeat) ? t.repeat : 'none',
    due: isValidIso(t.due) ? t.due : '',
    estimate: Number(t.estimate) || 0,
    createdAt: t.createdAt || Date.now(),
    doneAt: t.doneAt || null,
    order: Number(t.order) || 0,
  }));
  s.habits = s.habits.map((h) => ({
    id: h.id || uid('hab'),
    title: String(h.title || 'عادت'),
    icon: h.icon || '✅',
    color: h.color || '#2dd4bf',
    target: Number(h.target) || 7,
    createdAt: h.createdAt || Date.now(),
    log: h.log && typeof h.log === 'object' ? h.log : {},
  }));
  s.notes = s.notes.map((n) => ({
    id: n.id || uid('not'),
    title: String(n.title || 'بدون عنوان'),
    body: String(n.body || ''),
    pinned: !!n.pinned,
    color: n.color || '#7c9cff',
    createdAt: n.createdAt || Date.now(),
    updatedAt: n.updatedAt || n.createdAt || Date.now(),
  }));
  s.goals = s.goals.map((g) => ({
    id: g.id || uid('gol'),
    title: String(g.title || 'هدف'),
    note: String(g.note || ''),
    target: Math.max(1, Number(g.target) || 1),
    progress: Math.max(0, Number(g.progress) || 0),
    deadline: isValidIso(g.deadline) ? g.deadline : '',
    createdAt: g.createdAt || Date.now(),
  }));
  s.projects = s.projects.map((p) => ({
    id: p.id || uid('prj'),
    name: String(p.name || 'پروژه'),
    color: p.color || '#2dd4bf',
    order: Number(p.order) || 0,
  }));
  return s;
}

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) {
    console.warn('بارگذاری اطلاعات ناموفق بود', e);
  }
  const seeded = normalize(seed());
  try { localStorage.setItem(KEY, JSON.stringify(seeded)); } catch (e) { /* ignore */ }
  return seeded;
}

const subs = new Set();

export function getState() { return state; }

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export function emit() {
  subs.forEach((fn) => {
    try { fn(state); } catch (e) { console.error(e); }
  });
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('ذخیره‌سازی ناموفق بود', e); }
}

export function mutate(fn) {
  const r = fn(state);
  state.updatedAt = Date.now();
  save();
  emit();
  return r;
}

/* ---------------- کارها ---------------- */

export function addTask(data = {}) {
  const t = {
    id: uid('tsk'),
    title: 'کار جدید',
    note: '',
    status: 'todo',
    priority: 'med',
    projectId: state.projects[0] ? state.projects[0].id : '',
    tags: [],
    subtasks: [],
    repeat: 'none',
    due: todayIso(),
    estimate: 0,
    createdAt: Date.now(),
    doneAt: null,
    order: state.tasks.length,
    ...data,
  };
  mutate((s) => { s.tasks.unshift(t); });
  return t;
}

export function updateTask(id, patch) {
  mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (t) Object.assign(t, patch);
  });
}

export function deleteTask(id) {
  mutate((s) => { s.tasks = s.tasks.filter((x) => x.id !== id); });
}

export function nextRepeatDate(iso, repeat) {
  if (!iso) return '';
  if (repeat === 'daily') return addDays(iso, 1);
  if (repeat === 'weekly') return addDays(iso, 7);
  if (repeat === 'monthly') return addJalaliMonths(iso, 1);
  return iso;
}

export function setTaskDone(id, done) {
  mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    if (done) {
      if (t.repeat !== 'none' && t.due) {
        const clone = {
          ...t,
          id: uid('tsk'),
          status: 'todo',
          doneAt: null,
          createdAt: Date.now(),
          due: nextRepeatDate(t.due, t.repeat),
          subtasks: (t.subtasks || []).map((x) => ({ ...x, done: false })),
        };
        s.tasks.unshift(clone);
      }
      t.status = 'done';
      t.doneAt = Date.now();
    } else {
      t.status = 'todo';
      t.doneAt = null;
    }
  });
}

export function setTaskStatus(id, status) {
  if (status === 'done') {
    setTaskDone(id, true);
    return;
  }
  mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    t.status = status;
    t.doneAt = null;
  });
}

export function toggleSubtask(taskId, subId) {
  mutate((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (!t) return;
    const sub = (t.subtasks || []).find((x) => x.id === subId);
    if (sub) sub.done = !sub.done;
  });
}

export const isDone = (t) => t.status === 'done';
export const openTasks = () => state.tasks.filter((t) => !isDone(t));
export const tasksOn = (iso) => state.tasks.filter((t) => t.due === iso);
export const todayTasks = () => state.tasks.filter((t) => t.due === todayIso());
export const overdueTasks = () => {
  const t = todayIso();
  return state.tasks.filter((x) => !isDone(x) && x.due && x.due < t);
};
export const completedOn = (iso) => state.tasks.filter((x) => x.doneAt && isoOf(new Date(x.doneAt)) === iso);
export const taskById = (id) => state.tasks.find((t) => t.id === id) || null;
export const projectOf = (id) => state.projects.find((p) => p.id === id) || null;

export function sortTasks(list) {
  return [...list].sort((a, b) => {
    if (isDone(a) !== isDone(b)) return isDone(a) ? 1 : -1;
    const ad = a.due || '9999-99-99';
    const bd = b.due || '9999-99-99';
    if (ad !== bd) return ad < bd ? -1 : 1;
    const ap = PRIORITY_ORDER[a.priority] ?? 9;
    const bp = PRIORITY_ORDER[b.priority] ?? 9;
    if (ap !== bp) return ap - bp;
    return (a.order || 0) - (b.order || 0);
  });
}

/* ---------------- پروژه‌ها ---------------- */

export function addProject(data = {}) {
  const p = { id: uid('prj'), name: 'پروژه جدید', color: PALETTE[state.projects.length % PALETTE.length], order: state.projects.length, ...data };
  mutate((s) => { s.projects.push(p); });
  return p;
}

export function updateProject(id, patch) {
  mutate((s) => {
    const p = s.projects.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
  });
}

export function deleteProject(id) {
  mutate((s) => {
    s.projects = s.projects.filter((p) => p.id !== id);
    s.tasks.forEach((t) => { if (t.projectId === id) t.projectId = ''; });
  });
}

/* ---------------- عادت‌ها ---------------- */

export function addHabit(data = {}) {
  const h = { id: uid('hab'), title: 'عادت جدید', icon: '✅', color: '#2dd4bf', target: 7, createdAt: Date.now(), log: {}, ...data };
  mutate((s) => { s.habits.push(h); });
  return h;
}

export function updateHabit(id, patch) {
  mutate((s) => {
    const h = s.habits.find((x) => x.id === id);
    if (h) Object.assign(h, patch);
  });
}

export function deleteHabit(id) {
  mutate((s) => { s.habits = s.habits.filter((h) => h.id !== id); });
}

export function toggleHabitDay(habitId, iso) {
  const day = iso || todayIso();
  // ثبت روزهای آینده معنی ندارد؛ فقط امروز و گذشته قابل ثبت است
  if (day > todayIso()) return;
  mutate((s) => {
    const h = s.habits.find((x) => x.id === habitId);
    if (!h) return;
    if (!h.log) h.log = {};
    if (h.log[day]) delete h.log[day];
    else h.log[day] = 1;
  });
}

export function habitStreak(h) {
  if (!h || !h.log) return 0;
  let iso = todayIso();
  if (!h.log[iso]) iso = addDays(iso, -1);
  let n = 0;
  while (h.log[iso]) { n += 1; iso = addDays(iso, -1); }
  return n;
}

export function habitWeekCount(h, startIso = weekStartIso()) {
  if (!h || !h.log) return 0;
  let n = 0;
  for (let i = 0; i < 7; i += 1) if (h.log[addDays(startIso, i)]) n += 1;
  return n;
}

/* ---------------- یادداشت‌ها ---------------- */

export function addNote(data = {}) {
  const n = { id: uid('not'), title: 'یادداشت جدید', body: '', pinned: false, color: '#7c9cff', createdAt: Date.now(), updatedAt: Date.now(), ...data };
  mutate((s) => { s.notes.unshift(n); });
  return n;
}

export function updateNote(id, patch) {
  mutate((s) => {
    const n = s.notes.find((x) => x.id === id);
    if (n) { Object.assign(n, patch); n.updatedAt = Date.now(); }
  });
}

export function deleteNote(id) {
  mutate((s) => { s.notes = s.notes.filter((n) => n.id !== id); });
}

/* ---------------- اهداف ---------------- */

export function addGoal(data = {}) {
  const g = { id: uid('gol'), title: 'هدف جدید', note: '', target: 10, progress: 0, deadline: '', createdAt: Date.now(), ...data };
  mutate((s) => { s.goals.push(g); });
  return g;
}

export function updateGoal(id, patch) {
  mutate((s) => {
    const g = s.goals.find((x) => x.id === id);
    if (g) Object.assign(g, patch);
  });
}

export function deleteGoal(id) {
  mutate((s) => { s.goals = s.goals.filter((g) => g.id !== id); });
}

/* ---------------- جلسات تمرکز ---------------- */

export function addSession(minutes, taskId = '') {
  const ses = { id: uid('ses'), date: todayIso(), minutes: Math.round(minutes), taskId, at: Date.now() };
  mutate((s) => { s.sessions.push(ses); });
  return ses;
}

export const sessionsOn = (iso) => state.sessions.filter((x) => x.date === iso);

/* ---------------- تنظیمات و داده ---------------- */

export function updateSettings(patch) {
  mutate((s) => { s.settings = { ...s.settings, ...patch }; });
}

export function exportJSON() {
  return JSON.stringify(state, null, 2);
}

export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') throw new Error('ساختار فایل معتبر نیست');
  state = normalize(parsed);
  save();
  emit();
}

export function resetAll() {
  state = normalize(seed());
  save();
  emit();
}

export function clearAll() {
  const s = emptyShape();
  s.projects = [{ id: uid('prj'), name: 'شخصی', color: '#2dd4bf', order: 0 }];
  state = normalize(s);
  save();
  emit();
}
