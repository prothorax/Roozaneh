/* جست‌وجوی پیشرفتهٔ کارها: نرمال‌سازی فارسی و عملگرها
   #برچسب  @پروژه  !اولویت  است:امروز  -کلمه  "عبارت دقیق" */
import { addDays } from './jalali.js';

/* ی/ي، ک/ك، ارقام فارسی و عربی، اعراب و نیم‌فاصله یکسان دیده می‌شوند */
export function fold(text) {
  return String(text ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[\u064b-\u065f\u0640\u200c\u200d\u200e\u200f]/g, '')
    .toLowerCase();
}

const PRIORITY_KEYS = {
  [fold('فوری')]: 'urgent',
  [fold('زیاد')]: 'high',
  [fold('متوسط')]: 'med',
  [fold('کم')]: 'low',
};

const FLAGS = {
  [fold('باز')]: 'open',
  [fold('انجام‌شده')]: 'done',
  [fold('انجام')]: 'done',
  [fold('امروز')]: 'today',
  [fold('فردا')]: 'tomorrow',
  [fold('عقب‌افتاده')]: 'late',
  [fold('عقب')]: 'late',
  [fold('هفته')]: 'week',
  [fold('بدون‌موعد')]: 'nodue',
  [fold('مسدود')]: 'blocked',
  [fold('تکراری')]: 'repeat',
};
const FLAG_PREFIX = fold('است:');

export function parseSearch(query) {
  const out = {
    words: [], phrases: [], exclude: [],
    tags: [], notTags: [], projects: [], notProjects: [],
    priorities: [], notPriorities: [], flags: [],
  };
  const text = fold(query);
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      if (m[1].trim()) out.phrases.push(m[1].trim());
      continue;
    }
    let token = m[2];
    if (token === '-') continue;
    let neg = false;
    if (token.length > 1 && token[0] === '-') { neg = true; token = token.slice(1); }
    const body = token.slice(1);
    if (token[0] === '#' && body) {
      (neg ? out.notTags : out.tags).push(body);
    } else if (token[0] === '@' && body) {
      (neg ? out.notProjects : out.projects).push(body);
    } else if (token[0] === '!' && PRIORITY_KEYS[body]) {
      (neg ? out.notPriorities : out.priorities).push(PRIORITY_KEYS[body]);
    } else if (token.startsWith(FLAG_PREFIX) && FLAGS[token.slice(FLAG_PREFIX.length)]) {
      const key = FLAGS[token.slice(FLAG_PREFIX.length)];
      out.flags.push(neg ? `!${key}` : key);
    } else {
      const word = token.replace(/"/g, '');
      if (word) (neg ? out.exclude : out.words).push(word);
    }
  }
  return out;
}

/* وقتی کاربر خودش «انجام‌شده» را می‌خواهد، فیلتر وضعیت پیش‌فرض نباید مانعش شود */
export function overridesStatus(parsed) {
  return parsed.flags.some((f) => f === 'done' || f === '!open');
}

function flagTest(key, task, today, isBlocked) {
  const done = task.status === 'done';
  switch (key) {
    case 'open': return !done;
    case 'done': return done;
    case 'today': return task.due === today;
    case 'tomorrow': return task.due === addDays(today, 1);
    case 'late': return !done && Boolean(task.due) && task.due < today;
    case 'week': return Boolean(task.due) && task.due >= today && task.due <= addDays(today, 7);
    case 'nodue': return !task.due;
    case 'blocked': return !done && isBlocked(task);
    case 'repeat': return Boolean(task.repeat) && task.repeat !== 'none';
    default: return true;
  }
}

const compact = (s) => s.replace(/[\s_]+/g, '');

export function matchesSearch(task, parsed, ctx = {}) {
  const { today = '', projectName = () => '', isBlocked = () => false } = ctx;
  const project = projectName(task.projectId) || '';
  const tags = (task.tags || []).map(fold);
  const hay = fold([
    task.title, task.note, (task.tags || []).join(' '), project,
    (task.subtasks || []).map((x) => x.title).join(' '),
  ].join(' '));

  if (!parsed.words.every((w) => hay.includes(w))) return false;
  if (!parsed.phrases.every((w) => hay.includes(w))) return false;
  if (parsed.exclude.some((w) => hay.includes(w))) return false;

  const tagHit = (q) => tags.some((t) => t === q || t.startsWith(q));
  if (!parsed.tags.every(tagHit)) return false;
  if (parsed.notTags.some(tagHit)) return false;

  const name = compact(fold(project));
  const projectHit = (q) => {
    const key = compact(q);
    return name !== '' && key !== '' && (name === key || name.startsWith(key));
  };
  if (parsed.projects.length && !parsed.projects.some(projectHit)) return false;
  if (parsed.notProjects.some(projectHit)) return false;

  if (parsed.priorities.length && !parsed.priorities.includes(task.priority)) return false;
  if (parsed.notPriorities.includes(task.priority)) return false;

  return parsed.flags.every((f) => {
    const neg = f[0] === '!';
    const result = flagTest(neg ? f.slice(1) : f, task, today, isBlocked);
    return neg ? !result : result;
  });
}
