/* وضعیت برنامه، ذخیره‌سازی محلی، همگام‌سازی با سرور و عملیات پایه */
import { uid, uniq } from './util.js';
import { todayIso, addDays, addJalaliMonths, weekStartIso, isoOf, isValidIso, dayDiff } from './jalali.js';
import { mergeDoc, MERGE_COLLECTIONS } from './merge.js';

const KEY = 'roozaneh.state.v1';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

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
export const PROJECT_STATUSES = [
  { key: 'active', label: 'در جریان' },
  { key: 'paused', label: 'متوقف' },
  { key: 'done', label: 'تمام‌شده' },
];
export const REMINDER_OFFSETS = [
  { value: -1, label: 'بدون یادآوری' },
  { value: 0, label: 'در همان ساعت' },
  { value: 10, label: '۱۰ دقیقه قبل' },
  { value: 30, label: '۳۰ دقیقه قبل' },
  { value: 60, label: '۱ ساعت قبل' },
  { value: 1440, label: '۱ روز قبل' },
];
export const PALETTE = ['#2dd4bf', '#7c9cff', '#ff8fab', '#ffc46b', '#a78bfa', '#4ade80', '#38bdf8', '#f472b6'];
export const HABIT_ICONS = ['💧', '🏃', '📚', '🧘', '🌙', '🥗', '✍️', '💪', '☀️', '🎯', '🚭', '🧹'];

export const priorityOf = (k) => PRIORITIES.find((p) => p.key === k) || PRIORITIES[2];
export const statusOf = (k) => STATUSES.find((s) => s.key === k) || STATUSES[0];
export const repeatOf = (k) => REPEATS.find((r) => r.key === k) || REPEATS[0];
export const projectStatusOf = (k) => PROJECT_STATUSES.find((s) => s.key === k) || PROJECT_STATUSES[0];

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
      remindersEnabled: true,
      quietHours: false,
      quietStart: '22:00',
      quietEnd: '07:00',
      defaultReminder: 10,
    },
    settingsUpdatedAt: 0,
    projects: [],
    tasks: [],
    habits: [],
    notes: [],
    goals: [],
    sessions: [],
    templates: [],
    tombstones: {},
    updatedAt: Date.now(),
  };
}

function seed() {
  const s = emptyShape();
  const t = todayIso();
  const d = (n) => addDays(t, n);

  const personal = { id: uid('prj'), name: 'شخصی', color: '#2dd4bf', order: 0, description: 'کارهای روزمرهٔ خودم', status: 'active' };
  const work = { id: uid('prj'), name: 'کاری', color: '#7c9cff', order: 1, description: 'کارها و پروژه‌های شغلی', status: 'active' };
  const home = { id: uid('prj'), name: 'خانه', color: '#ffc46b', order: 2, description: '', status: 'active' };
  s.projects = [personal, work, home];

  s.tasks = [
    {
      id: uid('tsk'), title: 'برنامه‌ریزی هفته و تعیین اولویت‌ها', note: 'سه کار مهم هفته را انتخاب کن.',
      status: 'todo', priority: 'high', projectId: work.id, tags: ['برنامه‌ریزی'],
      subtasks: [], repeat: 'weekly', due: t, time: '09:00', remindOffset: 10, estimate: 20,
      createdAt: Date.now(), doneAt: null, order: 0,
    },
    {
      id: uid('tsk'), title: 'پیاده‌روی ۳۰ دقیقه‌ای', note: '',
      status: 'todo', priority: 'med', projectId: personal.id, tags: ['سلامتی'],
      subtasks: [], repeat: 'daily', due: t, time: '18:00', remindOffset: 10, estimate: 30,
      createdAt: Date.now(), doneAt: null, order: 1,
    },
    {
      id: uid('tsk'), title: 'مرور گزارش ماه گذشته', note: 'اعداد فروش و بازخورد مشتری‌ها را جمع‌بندی کن.',
      status: 'doing', priority: 'high', projectId: work.id, tags: ['گزارش'],
      subtasks: [
        { id: uid('sub'), title: 'جمع‌آوری آمار فروش', done: true },
        { id: uid('sub'), title: 'نوشتن خلاصه مدیریتی', done: false },
      ],
      repeat: 'monthly', due: d(1), time: '11:00', remindOffset: 30, estimate: 45,
      createdAt: Date.now(), doneAt: null, order: 2,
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
const safeTime = (value) => typeof value === 'string' && TIME_PATTERN.test(value) ? value : '';
const safeStringList = (value, max = 100) => (Array.isArray(value) ? uniq(value
  .filter((item) => typeof item === 'string' || typeof item === 'number')
  .map((item) => safeText(item, '', 100)).filter(Boolean)).slice(0, max) : []);

function normalizeTombstones(source) {
  const out = {};
  if (!isRecord(source)) return out;
  MERGE_COLLECTIONS.forEach((key) => {
    const list = source[key];
    if (!isRecord(list)) return;
    const clean = {};
    Object.entries(list).forEach(([id, ts]) => {
      const value = Number(ts);
      if (typeof id === 'string' && id && Number.isFinite(value) && value > 0) clean[id] = value;
    });
    if (Object.keys(clean).length) out[key] = clean;
  });
  return out;
}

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
    remindersEnabled: rawSettings.remindersEnabled !== false,
    quietHours: rawSettings.quietHours === true,
    quietStart: safeTime(rawSettings.quietStart) || '22:00',
    quietEnd: safeTime(rawSettings.quietEnd) || '07:00',
    defaultReminder: safeNumber(rawSettings.defaultReminder, -1, 10080, 10),
  };

  s.projects = rows('projects').map((project) => ({
    id: safeText(project.id, uid('prj'), 128),
    name: safeText(project.name, 'پروژه', 200),
    color: safeColor(project.color, '#2dd4bf'),
    order: safeNumber(project.order, -1000000, 1000000, 0),
    description: safeText(project.description, '', 500),
    deadline: safeIso(project.deadline),
    status: ['active', 'paused', 'done'].includes(project.status) ? project.status : 'active',
    archived: project.archived === true,
    createdAt: safeTimestamp(project.createdAt, now),
    updatedAt: safeTimestamp(project.updatedAt, safeTimestamp(project.createdAt, now)),
  }));

  s.tasks = rows('tasks').map((task) => ({
    id: safeText(task.id, uid('tsk'), 128),
    title: safeText(task.title, 'بدون عنوان', 500),
    note: safeText(task.note, '', 10000),
    status: STATUSES.some((item) => item.key === task.status) ? task.status : (task.done === true ? 'done' : 'todo'),
    priority: PRIORITIES.some((item) => item.key === task.priority) ? task.priority : 'med',
    projectId: safeText(task.projectId, '', 128),
    tags: safeStringList(task.tags),
    subtasks: Array.isArray(task.subtasks) ? task.subtasks.filter(isRecord).slice(0, 100).map((item) => ({
      id: safeText(item.id, uid('sub'), 128),
      title: safeText(item.title, 'زیرکار', 500),
      done: item.done === true,
    })) : [],
    repeat: REPEATS.some((item) => item.key === task.repeat) ? task.repeat : 'none',
    due: safeIso(task.due),
    time: safeTime(task.time),
    remindOffset: safeNumber(task.remindOffset, -1, 10080, -1),
    remindAt: safeTimestamp(task.remindAt, 0),
    blockedBy: safeStringList(task.blockedBy, 20),
    estimate: safeNumber(task.estimate, 0, 1440, 0),
    createdAt: safeTimestamp(task.createdAt, now),
    doneAt: task.doneAt == null ? null : safeTimestamp(task.doneAt, null),
    order: safeNumber(task.order, -1000000, 1000000, 0),
    updatedAt: safeTimestamp(task.updatedAt, safeTimestamp(task.createdAt, now)),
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
      updatedAt: safeTimestamp(habit.updatedAt, safeTimestamp(habit.createdAt, now)),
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
      updatedAt: safeTimestamp(goal.updatedAt, safeTimestamp(goal.createdAt, now)),
    };
  });

  const taskIds = new Set(s.tasks.map((task) => task.id));
  s.sessions = rows('sessions').map((session) => {
    const taskId = safeText(session.taskId, '', 128);
    return {
      id: safeText(session.id, uid('ses'), 128),
      date: safeIso(session.date),
      minutes: safeNumber(session.minutes, 0, 1440, 0),
      taskId: taskIds.has(taskId) ? taskId : '',
      at: safeTimestamp(session.at, now),
      updatedAt: safeTimestamp(session.updatedAt, safeTimestamp(session.at, now)),
    };
  }).filter((session) => session.date);

  s.templates = rows('templates').slice(0, 200).map((tpl) => ({
    id: safeText(tpl.id, uid('tpl'), 128),
    name: safeText(tpl.name, 'الگو', 120),
    title: safeText(tpl.title, 'کار جدید', 500),
    note: safeText(tpl.note, '', 10000),
    priority: PRIORITIES.some((item) => item.key === tpl.priority) ? tpl.priority : 'med',
    projectId: safeText(tpl.projectId, '', 128),
    tags: safeStringList(tpl.tags),
    subtasks: Array.isArray(tpl.subtasks)
      ? tpl.subtasks.filter((item) => typeof item === 'string').map((item) => safeText(item, '', 500)).filter(Boolean).slice(0, 100)
      : [],
    repeat: REPEATS.some((item) => item.key === tpl.repeat) ? tpl.repeat : 'none',
    time: safeTime(tpl.time),
    remindOffset: safeNumber(tpl.remindOffset, -1, 10080, 10),
    estimate: safeNumber(tpl.estimate, 0, 1440, 0),
    dueOffset: safeNumber(tpl.dueOffset, -1, 365, -1),
    createdAt: safeTimestamp(tpl.createdAt, now),
    updatedAt: safeTimestamp(tpl.updatedAt, safeTimestamp(tpl.createdAt, now)),
  }));

  s.tombstones = normalizeTombstones(source.tombstones);
  s.settingsUpdatedAt = safeTimestamp(source.settingsUpdatedAt, 0);
  s.updatedAt = safeTimestamp(source.updatedAt, now);
  return s;
}

/* ---------------- وضعیت و همگام‌سازی ---------------- */

let accountId = null;
let remoteSync = null;
let remoteReady = false;
let accountGeneration = 0;
let remoteTimer = null;
let retryStep = 0;
let snapshot = { settings: '', collections: {} };
let pendingPush = false;

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch (error) {
    console.warn('بارگذاری داده‌های محلی ناموفق بود', error);
    return null;
  }
}

let state = readCache(KEY) || normalize(seed());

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

function collectionSnapshot(source) {
  const out = {};
  MERGE_COLLECTIONS.forEach((key) => {
    const map = {};
    (source[key] || []).forEach((item) => {
      if (item && item.id) map[item.id] = JSON.stringify(item);
    });
    out[key] = map;
  });
  return out;
}

function takeSnapshot() {
  snapshot = { settings: JSON.stringify(state.settings), collections: collectionSnapshot(state) };
}

function addTombstone(key, id, at) {
  if (!state.tombstones) state.tombstones = {};
  if (!state.tombstones[key]) state.tombstones[key] = {};
  state.tombstones[key][id] = at;
}

/* تغییرها را با نسخهٔ پیشین مقایسه می‌کند تا مهر زمانی هر رکورد و حذف‌ها ثبت شوند. */
function markChanges() {
  const now = Date.now();
  let changed = false;
  MERGE_COLLECTIONS.forEach((key) => {
    const previous = snapshot.collections[key] || {};
    const next = {};
    (state[key] || []).forEach((item) => {
      if (!item || !item.id) return;
      let json = JSON.stringify(item);
      if (previous[item.id] !== json) {
        item.updatedAt = now;
        json = JSON.stringify(item);
        changed = true;
      }
      next[item.id] = json;
    });
    Object.keys(previous).forEach((id) => {
      if (!(id in next)) {
        addTombstone(key, id, now);
        changed = true;
      }
    });
    snapshot.collections[key] = next;
  });
  const settingsJson = JSON.stringify(state.settings);
  if (snapshot.settings && snapshot.settings !== settingsJson) {
    state.settingsUpdatedAt = now;
    changed = true;
  }
  snapshot.settings = settingsJson;
  if (changed) state.updatedAt = now;
  return changed;
}

function contentKey(doc) {
  return JSON.stringify({
    settings: doc.settings,
    settingsUpdatedAt: doc.settingsUpdatedAt,
    projects: doc.projects,
    tasks: doc.tasks,
    habits: doc.habits,
    notes: doc.notes,
    goals: doc.goals,
    sessions: doc.sessions,
    templates: doc.templates,
  });
}

function cache() {
  try {
    localStorage.setItem(accountId ? accountStorageKey() : KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('ذخیره‌سازی محلی ناموفق بود', error);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('roozaneh:storage-error'));
    return false;
  }
}

function applyRemoteDoc(doc) {
  const next = normalize(doc);
  if (contentKey(next) === contentKey(state)) {
    state.tombstones = next.tombstones;
    takeSnapshot();
    return false;
  }
  state = next;
  takeSnapshot();
  cache();
  emit();
  return true;
}

function scheduleRemoteSync(delay = 900) {
  if (!accountId || !remoteReady || !remoteSync || typeof remoteSync.save !== 'function') return;
  if (remoteTimer) clearTimeout(remoteTimer);
  const id = accountId;
  const sync = remoteSync;
  remoteTimer = setTimeout(() => {
    remoteTimer = null;
    if (accountId !== id || remoteSync !== sync) return;
    pushRemote(id, sync);
  }, delay);
}

async function pushRemote(id, sync) {
  const doc = JSON.parse(JSON.stringify(state));
  dispatchSyncEvent('roozaneh:sync-status', 'saving');
  try {
    const result = await sync.save(doc);
    if (accountId !== id || remoteSync !== sync) return;
    pendingPush = false;
    retryStep = 0;
    if (result && result.doc) applyRemoteDoc(result.doc);
    dispatchSyncEvent('roozaneh:sync-status', 'saved');
  } catch (error) {
    if (accountId !== id || remoteSync !== sync) return;
    pendingPush = true;
    dispatchSyncEvent('roozaneh:sync-error', (error && error.message) || 'همگام‌سازی انجام نشد');
    const blocked = Boolean(error && error.status === 403);
    dispatchSyncEvent('roozaneh:sync-status', blocked ? 'blocked' : 'offline');
    // تا وقتی دسترسی بسته است (اشتراک فعال نیست) تلاش تکراری بی‌فایده است
    if (blocked) return;
    const waits = [15000, 45000, 120000];
    const wait = waits[Math.min(retryStep, waits.length - 1)];
    retryStep += 1;
    if (remoteTimer) clearTimeout(remoteTimer);
    remoteTimer = setTimeout(() => {
      remoteTimer = null;
      if (accountId === id && remoteSync === sync) pushRemote(id, sync);
    }, wait);
  }
}

/* گرفتن تازه‌ترین نسخهٔ سرور و ادغام آن با تغییرهای محلی */
export async function pullRemote() {
  if (!accountId || !remoteReady || !remoteSync || typeof remoteSync.load !== 'function') return false;
  const id = accountId;
  try {
    const remote = await remoteSync.load({ ifChanged: true });
    if (accountId !== id) return false;
    if (!remote || !remote.state) return false;
    const merged = mergeDoc(state, remote.state);
    const changed = applyRemoteDoc(merged);
    if (pendingPush) scheduleRemoteSync(400);
    return changed;
  } catch (error) {
    dispatchSyncEvent('roozaneh:sync-error', (error && error.message) || 'دریافت اطلاعات انجام نشد');
    return false;
  }
}

export async function connectAccount(id, sync) {
  if (!id) throw new Error('شناسهٔ حساب معتبر نیست.');
  const generation = ++accountGeneration;
  if (remoteTimer) clearTimeout(remoteTimer);
  remoteTimer = null;
  retryStep = 0;
  accountId = String(id);
  remoteSync = sync || null;
  remoteReady = false;
  pendingPush = false;

  let remote = null;
  if (remoteSync && typeof remoteSync.load === 'function') {
    try {
      remote = await remoteSync.load();
    } catch (error) {
      console.warn('دریافت داده‌های حساب از سرور ممکن نشد', error);
      remote = null;
    }
  }
  if (generation !== accountGeneration) return false;

  let nextState = null;
  if (remote && remote.state) nextState = normalize(remote.state);
  if (!nextState) nextState = readCache(accountStorageKey());
  if (!nextState) {
    const fresh = seed();
    fresh.settings = withAppearanceDefaults(fresh.settings);
    nextState = normalize(fresh);
  }

  state = nextState;
  takeSnapshot();
  cache();
  emit();
  remoteReady = true;
  if (!remote || !remote.state) scheduleRemoteSync(0);
  return true;
}

export function disconnectAccount() {
  accountGeneration += 1;
  if (remoteTimer) clearTimeout(remoteTimer);
  remoteTimer = null;
  retryStep = 0;
  pendingPush = false;
  accountId = null;
  remoteSync = null;
  remoteReady = false;
  state = normalize(emptyShape());
  takeSnapshot();
  emit();
}

export function save() {
  markChanges();
  const saved = cache();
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
    time: '',
    remindOffset: state.settings.defaultReminder,
    remindAt: 0,
    blockedBy: [],
    estimate: 0,
    createdAt: Date.now(),
    doneAt: null,
    order: state.tasks.length,
    ...data,
  };
  t.remindAt = t.remindAt || computeRemindAt(t.due, t.time, t.remindOffset);
  mutate((s) => { s.tasks.unshift(t); });
  return t;
}

export function updateTask(id, patch) {
  mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    Object.assign(t, patch);
    if ('due' in patch || 'time' in patch || 'remindOffset' in patch) {
      t.remindAt = computeRemindAt(t.due, t.time, t.remindOffset);
    }
  });
}

export function deleteTask(id) {
  mutate((s) => {
    s.tasks = s.tasks.filter((x) => x.id !== id);
    s.tasks.forEach((t) => {
      if (Array.isArray(t.blockedBy) && t.blockedBy.includes(id)) t.blockedBy = t.blockedBy.filter((x) => x !== id);
    });
  });
}

/* بازگرداندن کار (یا کارهای) حذف‌شده؛ tombstone محلی برداشته می‌شود تا ادغام آن را دوباره حذف نکند */
export function restoreTasks(list) {
  const items = (Array.isArray(list) ? list : [list]).filter((t) => t && t.id);
  if (!items.length) return;
  mutate((s) => {
    const have = new Set(s.tasks.map((t) => t.id));
    items.forEach((t) => {
      if (have.has(t.id)) return;
      s.tasks.unshift({ ...t });
      if (s.tombstones && s.tombstones.tasks) delete s.tombstones.tasks[t.id];
    });
  });
}

/* ویرایش گروهی در یک تغییر: patch روی همهٔ کارها، افزودن برچسب و تغییر وضعیت. شمار کارهای تغییرکرده را برمی‌گرداند. */
export function bulkUpdateTasks(ids, patch = {}, { addTags = [] } = {}) {
  const wanted = new Set(ids);
  const { status, ...rest } = patch;
  let count = 0;
  mutate((s) => {
    // روی نسخهٔ کپی می‌چرخیم چون انجام‌دادن کار تکراری، کار تازه به ابتدای فهرست می‌افزاید
    [...s.tasks].forEach((t) => {
      if (!wanted.has(t.id)) return;
      count += 1;
      Object.assign(t, rest);
      if (addTags.length) t.tags = uniq([...(t.tags || []), ...addTags]).slice(0, 100);
      if ('due' in rest) t.remindAt = computeRemindAt(t.due, t.time, t.remindOffset);
      if (status && status !== t.status) {
        if (status === 'done') completeTask(s, t);
        else { t.status = status; t.doneAt = null; }
      }
    });
  });
  return count;
}

/* حذف گروهی؛ نسخهٔ کارهای حذف‌شده را برای «بازگردانی» برمی‌گرداند */
export function bulkDeleteTasks(ids) {
  const wanted = new Set(ids);
  let removed = [];
  mutate((s) => {
    removed = s.tasks.filter((t) => wanted.has(t.id)).map((t) => JSON.parse(JSON.stringify(t)));
    s.tasks = s.tasks.filter((t) => !wanted.has(t.id));
    s.tasks.forEach((t) => {
      if (Array.isArray(t.blockedBy) && t.blockedBy.some((id) => wanted.has(id))) {
        t.blockedBy = t.blockedBy.filter((id) => !wanted.has(id));
      }
    });
  });
  return removed;
}

/* ---------------- الگوی کار ---------------- */

export function addTemplateFromTask(task, name = '') {
  const today = todayIso();
  let dueOffset = -1;
  if (task.due && isValidIso(task.due)) dueOffset = Math.max(0, Math.min(365, dayDiff(task.due, today)));
  const tpl = {
    id: uid('tpl'),
    name: String(name || task.title || 'الگو').trim().slice(0, 120) || 'الگو',
    title: task.title,
    note: task.note || '',
    priority: task.priority || 'med',
    projectId: task.projectId || '',
    tags: [...(task.tags || [])],
    subtasks: (task.subtasks || []).map((x) => x.title).filter(Boolean),
    repeat: task.repeat || 'none',
    time: task.time || '',
    remindOffset: Number.isFinite(Number(task.remindOffset)) ? Number(task.remindOffset) : 10,
    estimate: Number(task.estimate) || 0,
    dueOffset,
    createdAt: Date.now(),
  };
  mutate((s) => { s.templates.unshift(tpl); s.templates = s.templates.slice(0, 200); });
  return tpl;
}

export function deleteTemplate(id) {
  mutate((s) => { s.templates = s.templates.filter((x) => x.id !== id); });
}

export function createTaskFromTemplate(id) {
  const tpl = state.templates.find((x) => x.id === id);
  if (!tpl) return null;
  const projectId = tpl.projectId && state.projects.some((p) => p.id === tpl.projectId) ? tpl.projectId : '';
  return addTask({
    title: tpl.title,
    note: tpl.note,
    priority: tpl.priority,
    projectId,
    tags: [...tpl.tags],
    subtasks: tpl.subtasks.map((title) => ({ id: uid('sub'), title, done: false })),
    repeat: tpl.repeat,
    time: tpl.time,
    remindOffset: tpl.remindOffset,
    estimate: tpl.estimate,
    due: tpl.dueOffset >= 0 ? addDays(todayIso(), tpl.dueOffset) : '',
  });
}

export function nextRepeatDate(iso, repeat) {
  if (!iso) return '';
  if (repeat === 'daily') return addDays(iso, 1);
  if (repeat === 'weekly') return addDays(iso, 7);
  if (repeat === 'monthly') return addJalaliMonths(iso, 1);
  return iso;
}

/* انجام‌دادن کار؛ کار تکرارشونده نمونهٔ بعدی‌اش را می‌سازد */
function completeTask(s, t) {
  if (t.repeat !== 'none' && t.due) {
    const nextDue = nextRepeatDate(t.due, t.repeat);
    const clone = {
      ...t,
      id: uid('tsk'),
      status: 'todo',
      doneAt: null,
      createdAt: Date.now(),
      due: nextDue,
      remindAt: computeRemindAt(nextDue, t.time, t.remindOffset),
      subtasks: (t.subtasks || []).map((x) => ({ ...x, done: false })),
    };
    s.tasks.unshift(clone);
  }
  t.status = 'done';
  t.doneAt = Date.now();
}

export function setTaskDone(id, done) {
  mutate((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    if (done) {
      completeTask(s, t);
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

/* ---------------- وابستگی کارها ---------------- */

export function blockersOf(task) {
  if (!task || !Array.isArray(task.blockedBy)) return [];
  return task.blockedBy.map((id) => taskById(id)).filter(Boolean);
}

export function isBlocked(task) {
  return blockersOf(task).some((blocker) => blocker.status !== 'done');
}

export function blockedByTitles(task) {
  return blockersOf(task).filter((blocker) => blocker.status !== 'done').map((blocker) => blocker.title);
}

/* ---------------- یادآوری ---------------- */

export function computeRemindAt(due, time, offsetMinutes) {
  if (!due || !isValidIso(due)) return 0;
  const offset = Number(offsetMinutes);
  if (!Number.isFinite(offset) || offset < 0) return 0;
  const [hh, mm] = (safeTime(time) || '09:00').split(':').map(Number);
  const [y, m, d] = due.split('-').map(Number);
  const at = new Date(y, m - 1, d, hh, mm, 0, 0).getTime() - offset * 60000;
  return at > 0 ? at : 0;
}

export function upcomingReminders(withinMs = 7 * 86400000) {
  const now = Date.now();
  return state.tasks
    .filter((task) => task.status !== 'done' && task.remindAt > now && task.remindAt <= now + withinMs)
    .sort((a, b) => a.remindAt - b.remindAt);
}

/* ---------------- پروژه‌ها ---------------- */

export function projectStats(projectId) {
  const list = state.tasks.filter((t) => t.projectId === projectId);
  const done = list.filter((t) => t.status === 'done').length;
  return {
    total: list.length,
    done,
    open: list.length - done,
    percent: list.length ? Math.round((done / list.length) * 100) : 0,
    overdue: list.filter((t) => t.status !== 'done' && t.due && t.due < todayIso()).length,
  };
}

export function addProject(data = {}) {
  const p = {
    id: uid('prj'),
    name: 'پروژه جدید',
    color: PALETTE[state.projects.length % PALETTE.length],
    order: state.projects.length,
    description: '',
    deadline: '',
    status: 'active',
    archived: false,
    createdAt: Date.now(),
    ...data,
  };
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

export function backupSummary(text) {
  const content = String(text ?? '');
  if (content.length > MAX_BACKUP_BYTES) throw new Error('فایل پشتیبان بیش از حد بزرگ است');
  let parsed;
  try { parsed = JSON.parse(content); } catch { throw new Error('فایل پشتیبان خوانده نشد؛ ساختار JSON آن معتبر نیست.'); }
  const collections = ['projects', 'tasks', 'habits', 'notes', 'goals', 'sessions'];
  if (!isRecord(parsed) || !collections.every((key) => Array.isArray(parsed[key]))) {
    throw new Error('ساختار فایل پشتیبان معتبر نیست؛ این فایل از روزانه گرفته نشده است.');
  }
  const counts = {};
  collections.forEach((key) => { counts[key] = parsed[key].length; });
  return { counts, updatedAt: Number(parsed.updatedAt) || 0 };
}

export function importJSON(text, { merge = false } = {}) {
  const summary = backupSummary(text);
  const parsed = normalize(JSON.parse(String(text)));
  if (merge) {
    state = normalize(mergeDoc(state, parsed));
  } else {
    state = parsed;
    state.tombstones = {};
  }
  // بدون بازسازی snapshot، save() تفاوت‌ها را می‌بیند و برای رکوردهای حذف‌شده
  // tombstone می‌سازد؛ وگرنه ادغام سرور آن‌ها را برمی‌گرداند.
  const saved = save();
  emit();
  return { saved, summary };
}

export function exportCSV() {
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [[
    'عنوان', 'وضعیت', 'اولویت', 'پروژه', 'موعد', 'ساعت', 'یادآوری', 'برچسب‌ها', 'توضیحات', 'ساخته‌شده',
  ]];
  [...state.tasks].sort(sortTasks).forEach((task) => {
    const project = projectOf(task.projectId);
    rows.push([
      task.title,
      statusOf(task.status).label,
      priorityOf(task.priority).label,
      project ? project.name : '',
      task.due || '',
      task.time || '',
      task.remindAt ? new Date(task.remindAt).toISOString() : '',
      (task.tags || []).join(' | '),
      task.note || '',
      task.createdAt ? new Date(task.createdAt).toISOString() : '',
    ]);
  });
  return `\ufeff${rows.map((row) => row.map(quote).join(',')).join('\r\n')}`;
}

export function resetAll() {
  state = normalize(seed());
  save();
  emit();
}

export function clearAll() {
  const s = emptyShape();
  s.projects = [{ id: uid('prj'), name: 'شخصی', color: '#2dd4bf', order: 0, description: '', status: 'active' }];
  state = normalize(s);
  state.tombstones = {};
  save();
  emit();
}
