/* وضعیت برنامه، ذخیره‌سازی و عملیات پایه */
import { uid } from './util.js';
import { todayIso, addDays, addJalaliMonths, weekStartIso, isoOf, isValidIso } from './jalali.js';

const KEY = 'roozaneh.state.v1';
const DEMO_KEY = `${KEY}.demo`;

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
      fontFamily: 'vazirmatn',
      fontScale: 1,
      lineSpacing: 'normal',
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

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeText = (value, fallback = '', maxLength = 500) => {
  const primitive = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
  const text = primitive ? String(value) : '';
  return (text || fallback).slice(0, maxLength);
};
const safeNumber = (value, min, max, fallback) => {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(Math.max(min, Math.min(max, number))) : fallback;
};
const safeTimestamp = (value, fallback) => {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= 8640000000000000 ? number : fallback;
};
const safeColor = (value, fallback) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const safeIso = (value) => typeof value === 'string' && isValidIso(value) ? value : '';

function normalize(input) {
  const base = emptyShape();
  const source = isRecord(input) ? input : {};
  const s = { ...base };
  const rawSettings = isRecord(source.settings) ? source.settings : {};
  const now = Date.now();
  const today = todayIso();
  const rows = (key) => Array.isArray(source[key]) ? source[key].filter(isRecord) : [];

  s.version = 1;
  s.settings = {
    name: safeText(rawSettings.name, '', 24),
    theme: ['dark', 'light', 'system'].includes(rawSettings.theme) ? rawSettings.theme : 'dark',
    accent: ['mint', 'iris', 'amber', 'rose', 'sky'].includes(rawSettings.accent) ? rawSettings.accent : 'mint',
    weekStart: ['sat', 'sun'].includes(rawSettings.weekStart) ? rawSettings.weekStart : 'sat',
    pomodoroWork: safeNumber(rawSettings.pomodoroWork, 1, 180, 25),
    pomodoroBreak: safeNumber(rawSettings.pomodoroBreak, 1, 60, 5),
    pomodoroLong: safeNumber(rawSettings.pomodoroLong, 1, 90, 15),
    showDone: rawSettings.showDone !== false,
    fontFamily: ['vazirmatn', 'system'].includes(rawSettings.fontFamily) ? rawSettings.fontFamily : 'vazirmatn',
    fontScale: [0.9, 1, 1.1, 1.2].includes(Number(rawSettings.fontScale)) ? Number(rawSettings.fontScale) : 1,
    lineSpacing: ['compact', 'normal', 'relaxed'].includes(rawSettings.lineSpacing) ? rawSettings.lineSpacing : 'normal',
  };

  s.tasks = rows('tasks').map((task) => ({
    id: safeText(task.id, uid('tsk'), 128),
    title: safeText(task.title, 'بدون عنوان', 500),
    note: safeText(task.note, '', 10000),
    status: STATUSES.some((item) => item.key === task.status) ? task.status : (task.done === true ? 'done' : 'todo'),
    priority: PRIORITIES.some((item) => item.key === task.priority) ? task.priority : 'med',
    projectId: safeText(task.projectId, '', 128),
    tags: Array.isArray(task.tags) ? task.tags
      .filter((tag) => typeof tag === 'string' || typeof tag === 'number')
      .slice(0, 100).map((tag) => safeText(tag, '', 100)).filter(Boolean) : [],
    subtasks: Array.isArray(task.subtasks) ? task.subtasks.filter(isRecord).slice(0, 100).map((item) => ({
      id: safeText(item.id, uid('sub'), 128),
      title: safeText(item.title, 'زیرکار', 500),
      done: item.done === true,
    })) : [],
    repeat: REPEATS.some((item) => item.key === task.repeat) ? task.repeat : 'none',
    due: safeIso(task.due),
    estimate: safeNumber(task.estimate, 0, 1440, 0),
    createdAt: safeTimestamp(task.createdAt, now),
    doneAt: task.doneAt == null ? null : safeTimestamp(task.doneAt, null),
    order: safeNumber(task.order, -1000000, 1000000, 0),
  }));

  s.habits = rows('habits').map((habit) => {
    const log = {};
    if (isRecord(habit.log)) {
      Object.entries(habit.log).forEach(([date, value]) => {
        if (isValidIso(date) && date <= today && value) log[date] = 1;
      });
    }
    return {
      id: safeText(habit.id, uid('hab'), 128),
      title: safeText(habit.title, 'عادت', 250),
      icon: safeText(habit.icon, '✅', 16),
      color: safeColor(habit.color, '#2dd4bf'),
      target: safeNumber(habit.target, 1, 7, 7),
      createdAt: safeTimestamp(habit.createdAt, now),
      log,
    };
  });

  s.notes = rows('notes').map((note) => ({
    id: safeText(note.id, uid('not'), 128),
    title: safeText(note.title, 'بدون عنوان', 500),
    body: safeText(note.body, '', 50000),
    pinned: note.pinned === true,
    color: safeColor(note.color, '#7c9cff'),
    createdAt: safeTimestamp(note.createdAt, now),
    updatedAt: safeTimestamp(note.updatedAt, safeTimestamp(note.createdAt, now)),
  }));

  s.goals = rows('goals').map((goal) => {
    const target = safeNumber(goal.target, 1, 1000000, 1);
    return {
      id: safeText(goal.id, uid('gol'), 128),
      title: safeText(goal.title, 'هدف', 500),
      note: safeText(goal.note, '', 10000),
      target,
      progress: safeNumber(goal.progress, 0, target, 0),
      deadline: safeIso(goal.deadline),
      createdAt: safeTimestamp(goal.createdAt, now),
    };
  });

  s.projects = rows('projects').map((project) => ({
    id: safeText(project.id, uid('prj'), 128),
    name: safeText(project.name, 'پروژه', 200),
    color: safeColor(project.color, '#2dd4bf'),
    order: safeNumber(project.order, -1000000, 1000000, 0),
  }));

  const taskIds = new Set(s.tasks.map((task) => task.id));
  s.sessions = rows('sessions').map((session) => {
    const taskId = safeText(session.taskId, '', 128);
    return {
      id: safeText(session.id, uid('ses'), 128),
      date: safeIso(session.date),
      minutes: safeNumber(session.minutes, 0, 1440, 0),
      taskId: taskIds.has(taskId) ? taskId : '',
      at: safeTimestamp(session.at, now),
    };
  }).filter((session) => session.date);
  s.updatedAt = safeTimestamp(source.updatedAt, now);
  return s;
}

const LEGACY_MIGRATION_KEY = `${KEY}.legacy-owner`;
let accountId = null;
let demoMode = false;
let remoteSync = null;
let remoteReady = false;
let accountGeneration = 0;
let remoteTimer = null;

let state = load();

/* ظاهر پیش‌فرضی که مدیر برنامه در بخش مدیریت تعیین می‌کند */
let appearanceDefaults = null;

export function setAppearanceDefaults(settings = {}) {
  appearanceDefaults = settings && typeof settings === 'object' ? settings : null;
}

function withAppearanceDefaults(settings, defaults = appearanceDefaults) {
  if (!defaults) return settings;
  return {
    ...settings,
    theme: defaults.defaultTheme || settings.theme,
    accent: defaults.defaultAccent || settings.accent,
    fontFamily: defaults.defaultFontFamily || settings.fontFamily,
    fontScale: Number(defaults.defaultFontScale) || settings.fontScale,
    lineSpacing: defaults.defaultLineSpacing || settings.lineSpacing,
    weekStart: defaults.defaultWeekStart || settings.weekStart,
    pomodoroWork: Number(defaults.pomodoroWork) || settings.pomodoroWork,
    pomodoroBreak: Number(defaults.pomodoroBreak) || settings.pomodoroBreak,
    pomodoroLong: Number(defaults.pomodoroLong) || settings.pomodoroLong,
  };
}

export function applyAppearanceToAllAccounts(defaults = appearanceDefaults) {
  if (!defaults) return 0;
  const prefix = `${KEY}.account.`;
  let count = 0;
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(prefix) || key === KEY || key === DEMO_KEY)) keys.push(key);
    }
    keys.forEach((key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        const next = normalize(parsed);
        next.settings = withAppearanceDefaults(next.settings, defaults);
        next.updatedAt = Date.now();
        localStorage.setItem(key, JSON.stringify(next));
        count += 1;
      } catch (error) { console.warn('اعمال ظاهر پیش‌فرض روی یک حساب ممکن نشد', error); }
    });
  } catch (error) { console.warn('اعمال ظاهر پیش‌فرض ممکن نشد', error); }
  if (accountId || demoMode) {
    state = normalize({ ...state, settings: withAppearanceDefaults(state.settings, defaults) });
    save();
    emit();
  }
  return count;
}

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

function accountStorageKey(id = accountId) {
  return `${KEY}.account.${encodeURIComponent(id)}`;
}

export function deleteAccountStorage(id) {
  if (!id) return;
  try { localStorage.removeItem(accountStorageKey(id)); } catch (error) { console.warn('حذف داده‌های حساب ممکن نشد', error); }
}

function dispatchSyncEvent(name, detail = '') {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
}

function scheduleRemoteSync() {
  if (!accountId || !remoteReady || !remoteSync || typeof remoteSync.save !== 'function') return;
  if (remoteTimer) clearTimeout(remoteTimer);
  const id = accountId;
  const sync = remoteSync;
  remoteTimer = setTimeout(() => {
    remoteTimer = null;
    if (accountId !== id || remoteSync !== sync) return;
    const snapshot = JSON.parse(JSON.stringify(state));
    Promise.resolve().then(() => sync.save(snapshot)).then(() => {
      if (accountId === id && remoteSync === sync) dispatchSyncEvent('roozaneh:sync-status', 'saved');
    }).catch((error) => {
      if (accountId === id && remoteSync === sync) dispatchSyncEvent('roozaneh:sync-error', error && error.message || 'همگام‌سازی انجام نشد');
    });
  }, 650);
}

export function enterDemoMode() {
  accountGeneration += 1;
  if (remoteTimer) clearTimeout(remoteTimer);
  remoteTimer = null;
  accountId = null;
  remoteSync = null;
  remoteReady = false;
  demoMode = true;

  try {
    const cached = localStorage.getItem(DEMO_KEY);
    if (cached) {
      state = normalize(JSON.parse(cached));
    } else {
      const fresh = seed();
      fresh.settings = withAppearanceDefaults(fresh.settings);
      state = normalize(fresh);
    }
  } catch (error) {
    console.warn('بارگذاری داده‌های آزمایشی ناموفق بود', error);
    const fresh = seed();
    fresh.settings = withAppearanceDefaults(fresh.settings);
    state = normalize(fresh);
  }
  save();
  emit();
  return true;
}

export async function connectAccount(id, sync) {
  if (!id) throw new Error('شناسهٔ حساب معتبر نیست.');
  demoMode = false;
  const generation = ++accountGeneration;
  if (remoteTimer) clearTimeout(remoteTimer);
  accountId = String(id);
  remoteSync = sync || null;
  remoteReady = false;

  const remote = remoteSync && typeof remoteSync.load === 'function' ? await remoteSync.load() : null;
  if (generation !== accountGeneration) return false;

  let nextState = null;
  if (remote && remote.state) {
    nextState = normalize(remote.state);
  } else {
    try {
      const cached = localStorage.getItem(accountStorageKey());
      if (cached) nextState = normalize(JSON.parse(cached));
    } catch (e) { console.warn('بارگذاری نسخهٔ محلی حساب ناموفق بود', e); }
  }

  try {
    if (!localStorage.getItem(LEGACY_MIGRATION_KEY)) {
      const legacy = localStorage.getItem(KEY);
      if (!nextState && legacy) nextState = normalize(JSON.parse(legacy));
      localStorage.setItem(LEGACY_MIGRATION_KEY, String(id));
      localStorage.removeItem(KEY);
    }
  } catch (e) { console.warn('انتقال داده‌های قدیمی ممکن نشد', e); }
  if (!nextState) {
    const fresh = seed();
    fresh.settings = withAppearanceDefaults(fresh.settings);
    nextState = normalize(fresh);
  }

  state = nextState;
  save();
  emit();
  remoteReady = true;
  if (!remote || !remote.state) scheduleRemoteSync();
  return true;
}

export function disconnectAccount() {
  accountGeneration += 1;
  if (remoteTimer) clearTimeout(remoteTimer);
  remoteTimer = null;
  accountId = null;
  demoMode = false;
  remoteSync = null;
  remoteReady = false;
  state = normalize(emptyShape());
  emit();
}

export function save() {
  let saved = true;
  try {
    localStorage.setItem(demoMode ? DEMO_KEY : (accountId ? accountStorageKey() : KEY), JSON.stringify(state));
  } catch (e) {
    saved = false;
    console.warn('ذخیره‌سازی ناموفق بود', e);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('roozaneh:storage-error'));
  }
  scheduleRemoteSync();
  return saved;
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
  const content = String(text ?? '');
  if (content.length > MAX_BACKUP_BYTES) throw new Error('فایل پشتیبان بیش از حد بزرگ است');
  const parsed = JSON.parse(content);
  const collections = ['projects', 'tasks', 'habits', 'notes', 'goals', 'sessions'];
  if (!isRecord(parsed) || parsed.version !== 1 || !collections.every((key) => Array.isArray(parsed[key]))) {
    throw new Error('ساختار فایل معتبر نیست');
  }
  state = normalize(parsed);
  const saved = save();
  emit();
  return saved;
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
