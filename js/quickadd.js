/* افزودن سریع هوشمند: از یک جملهٔ فارسی، موعد، ساعت، اولویت، برچسب، پروژه و تکرار را می‌خواند.
   نمونه: «ارسال گزارش فردا ساعت ۱۴ !فوری #کار @شخصی» */
import {
  MONTHS, WEEKDAYS, todayIso, addDays, addJalaliMonths, dayOfWeek, jalaliOf, j2d,
  isoFromJdn, jalaliMonthLength,
} from './jalali.js';

const PRIORITY_WORDS = { 'فوری': 'urgent', 'زیاد': 'high', 'متوسط': 'med', 'کم': 'low' };
const REPEAT_WORDS = { 'روز': 'daily', 'هفته': 'weekly', 'ماه': 'monthly' };
const WEEKDAY_PREFIX = { 'یک': 1, 'دو': 2, 'سه': 3, 'چهار': 4, 'پنج': 5 };
const PM_WORDS = ['عصر', 'شب', 'بعدازظهر'];

function normalize(text) {
  return String(text ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200e\u200f]/g, '')
    .replace(/(سه|پنج|چهار|یک|دو)[\s\u200c]*شنبه/g, (m, a) => WEEKDAYS[WEEKDAY_PREFIX[a]]);
}

/* عبارتی را که با فاصله یا ابتدا/انتهای متن جدا شده پیدا و از متن حذف می‌کند */
function take(ctx, source) {
  const re = new RegExp(`(^|\\s)(?:${source})[،,.؛]?(?=\\s|$)`);
  const m = re.exec(ctx.text);
  if (!m) return null;
  ctx.text = ctx.text.slice(0, m.index) + m[1] + ctx.text.slice(m.index + m[0].length);
  return m;
}

const squash = (s) => String(s || '').replace(/[\s\u200c_]+/g, '').toLowerCase();

function pickProject(token, projects) {
  const key = squash(token);
  if (!key) return null;
  const list = Array.isArray(projects) ? projects : [];
  return list.find((p) => squash(p.name) === key)
    || list.find((p) => squash(p.name).startsWith(key))
    || null;
}

function parseTime(ctx) {
  const saved = ctx.text;
  let m = take(ctx, 'ساعت\\s+(\\d{1,2})(?::(\\d{2}))?(?:\\s+(صبح|ظهر|عصر|شب|بعدازظهر))?');
  let hour; let minute; let period = '';
  if (m) {
    hour = Number(m[2]);
    minute = m[3] ? Number(m[3]) : 0;
    period = m[4] || '';
  } else {
    m = take(ctx, '(\\d{1,2}):(\\d{2})');
    if (!m) return '';
    hour = Number(m[2]);
    minute = Number(m[3]);
  }
  if (PM_WORDS.includes(period) && hour < 12) hour += 12;
  else if (period === 'ظهر' && hour < 11) hour += 12;
  if (hour > 23 || minute > 59) {
    ctx.text = saved;
    return '';
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function parseDate(ctx, today) {
  let m = take(ctx, '(\\d{1,3})\\s*(روز|هفته|ماه)\\s+(?:دیگر|بعد)');
  if (!m) m = take(ctx, 'تا\\s+(\\d{1,3})\\s*(روز|هفته|ماه)\\s+(?:دیگر|بعد)');
  if (m) {
    const n = Number(m[2]);
    if (m[3] === 'روز') return addDays(today, n);
    if (m[3] === 'هفته') return addDays(today, n * 7);
    return addJalaliMonths(today, n);
  }
  if (take(ctx, 'پس[\\s\\u200c]*فردا')) return addDays(today, 2);
  if (take(ctx, 'فردا')) return addDays(today, 1);
  if (take(ctx, 'امروز')) return today;

  const saved = ctx.text;
  m = take(ctx, '(\\d{1,2})\\s+(' + MONTHS.join('|') + ')(?:\\s+(\\d{4}))?');
  if (m) {
    const jd = Number(m[2]);
    const jm = MONTHS.indexOf(m[3]) + 1;
    const explicitYear = m[4] ? Number(m[4]) : 0;
    let jy = explicitYear || jalaliOf(today).jy;
    let iso = '';
    const build = () => {
      if (jd < 1 || jd > jalaliMonthLength(jy, jm)) return '';
      return isoFromJdn(j2d(jy, jm, jd));
    };
    iso = build();
    if (iso && !explicitYear && iso < today) {
      jy += 1;
      iso = build();
    }
    if (iso) return iso;
    ctx.text = saved;
  }

  const names = [...WEEKDAYS].sort((a, b) => b.length - a.length).join('|');
  m = take(ctx, `(${names})`);
  if (m) {
    const target = WEEKDAYS.indexOf(m[2]);
    const diff = (target - dayOfWeek(today) + 7) % 7 || 7;
    return addDays(today, diff);
  }
  return '';
}

/* خروجی: { title, due?, time?, priority?, projectId?, tags, repeat?, estimate? } */
export function parseQuickAdd(raw, { projects = [], today = todayIso() } = {}) {
  const original = String(raw ?? '').trim();
  const ctx = { text: ` ${normalize(original)} ` };
  const out = { title: original, tags: [] };

  let m;
  while ((m = take(ctx, '#([^\\s#!@،,]+)'))) {
    if (!out.tags.includes(m[2])) out.tags.push(m[2]);
  }

  const beforeProject = ctx.text;
  m = take(ctx, '@([^\\s#!@،,]+)');
  if (m) {
    const project = pickProject(m[2], projects);
    if (project) out.projectId = project.id;
    else ctx.text = beforeProject;
  }

  m = take(ctx, '!(فوری|زیاد|متوسط|کم)');
  if (m) out.priority = PRIORITY_WORDS[m[2]];

  const minutes = take(ctx, '(\\d{1,3})\\s*دقیقه');
  if (minutes) out.estimate = Number(minutes[2]);

  const time = parseTime(ctx);
  if (time) out.time = time;

  const due = parseDate(ctx, today);
  if (due) out.due = due;

  m = take(ctx, 'هر\\s+(روز|هفته|ماه)');
  if (m) out.repeat = REPEAT_WORDS[m[2]];

  const title = ctx.text.replace(/\s+/g, ' ').trim();
  out.title = title || original;
  return out;
}
