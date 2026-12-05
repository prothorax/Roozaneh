/* خروجی تقویم (ICS) برای افزودن کارها به تقویم گوشی، گوگل و اپل */

const PRIORITY_ICS = { urgent: 1, high: 3, med: 5, low: 9 };
const REPEAT_RULE = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY' };
const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const pad = (n) => String(n).padStart(2, '0');

function escapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/* خط‌های بلند طبق استاندارد شکسته می‌شوند (ادامه با یک فاصله) */
function fold(line) {
  const parts = [];
  const chars = Array.from(line);
  for (let i = 0; i < chars.length; i += 50) parts.push(chars.slice(i, i + 50).join(''));
  return parts.map((part, i) => (i === 0 ? part : ` ${part}`));
}

function localStamp(date) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
}

function utcDay(date) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
}

function eventLines(task, { projectName, now }) {
  const [y, m, d] = task.due.split('-').map(Number);
  const hasTime = TIME_PATTERN.test(String(task.time || ''));
  const lines = ['BEGIN:VEVENT', `UID:${String(task.id).replace(/[^\w.-]/g, '')}@roozaneh`];
  lines.push(`DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, '')}`);

  if (hasTime) {
    const [hh, mm] = task.time.split(':').map(Number);
    const start = new Date(y, m - 1, d, hh, mm, 0, 0);
    const span = Number(task.estimate) > 0 ? Number(task.estimate) : 30;
    const end = new Date(start.getTime() + span * 60000);
    lines.push(`DTSTART:${localStamp(start)}`, `DTEND:${localStamp(end)}`);
  } else {
    const start = new Date(Date.UTC(y, m - 1, d));
    const end = new Date(Date.UTC(y, m - 1, d + 1));
    lines.push(`DTSTART;VALUE=DATE:${utcDay(start)}`, `DTEND;VALUE=DATE:${utcDay(end)}`);
  }

  lines.push(`SUMMARY:${escapeText(task.title)}`);
  const project = projectName(task.projectId);
  const description = [project ? `پروژه: ${project}` : '', task.note || ''].filter(Boolean).join('\n');
  if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
  if (Array.isArray(task.tags) && task.tags.length) {
    lines.push(`CATEGORIES:${task.tags.map(escapeText).join(',')}`);
  }
  if (PRIORITY_ICS[task.priority]) lines.push(`PRIORITY:${PRIORITY_ICS[task.priority]}`);
  if (REPEAT_RULE[task.repeat]) lines.push(`RRULE:${REPEAT_RULE[task.repeat]}`);
  if (hasTime && Number(task.remindOffset) >= 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(task.title)}`,
      `TRIGGER:-PT${Math.round(Number(task.remindOffset))}M`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT');
  return lines;
}

/* فقط کارهای باز و دارای موعد در خروجی می‌آیند */
export function buildICS(tasks, { projectName = () => '', now = new Date(), calName = 'روزانه' } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Roozaneh//FA//',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(calName)}`,
  ];
  (Array.isArray(tasks) ? tasks : [])
    .filter((t) => t && t.status !== 'done' && t.id && t.title && ISO_PATTERN.test(String(t.due || '')))
    .forEach((t) => lines.push(...eventLines(t, { projectName, now })));
  lines.push('END:VCALENDAR');
  return `${lines.flatMap(fold).join('\r\n')}\r\n`;
}
