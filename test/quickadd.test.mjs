import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from '../js/quickadd.js';
import { buildICS } from '../js/ics.js';
import { addDays, dayOfWeek } from '../js/jalali.js';

const TODAY = '2025-03-20';
const projects = [{ id: 'p1', name: 'شخصی' }, { id: 'p2', name: 'کار اصلی' }];
const parse = (text) => parseQuickAdd(text, { projects, today: TODAY });

test('عنوان ساده بدون تغییر می‌ماند', () => {
  const r = parse('خرید نان');
  assert.equal(r.title, 'خرید نان');
  assert.equal(r.due, undefined);
  assert.deepEqual(r.tags, []);
});

test('فردا و ساعت', () => {
  const r = parse('ارسال گزارش فردا ساعت ۱۴');
  assert.equal(r.title, 'ارسال گزارش');
  assert.equal(r.due, addDays(TODAY, 1));
  assert.equal(r.time, '14:00');
});

test('ساعت با دقیقه و عصر', () => {
  assert.equal(parse('جلسه ساعت ۵:۳۰ عصر').time, '17:30');
  assert.equal(parse('جلسه 09:15').time, '09:15');
});

test('پس‌فردا، امروز و چند روز دیگر', () => {
  assert.equal(parse('الف پس‌فردا').due, addDays(TODAY, 2));
  assert.equal(parse('الف امروز').due, TODAY);
  assert.equal(parse('الف ۳ روز دیگر').due, addDays(TODAY, 3));
  assert.equal(parse('الف 2 هفته دیگر').due, addDays(TODAY, 14));
});

test('نام روز هفته به نزدیک‌ترین روز آینده می‌رود', () => {
  const r = parse('کلاس سه‌شنبه');
  assert.equal(r.title, 'کلاس');
  assert.equal(dayOfWeek(r.due), 3);
  assert.ok(r.due > TODAY && r.due <= addDays(TODAY, 7));
});

test('اولویت، برچسب، پروژه، تکرار و زمان تخمینی', () => {
  const r = parse('ورزش !فوری #سلامت #صبح @شخصی هر روز ۳۰ دقیقه');
  assert.equal(r.title, 'ورزش');
  assert.equal(r.priority, 'urgent');
  assert.deepEqual(r.tags, ['سلامت', 'صبح']);
  assert.equal(r.projectId, 'p1');
  assert.equal(r.repeat, 'daily');
  assert.equal(r.estimate, 30);
});

test('پروژهٔ ناشناخته در عنوان می‌ماند', () => {
  const r = parse('تماس @ناشناخته');
  assert.equal(r.projectId, undefined);
  assert.ok(r.title.includes('@ناشناخته'));
});

test('تاریخ شمسی با نام ماه', () => {
  const r = parse('تحویل ۲۵ اسفند ۱۴۰۴');
  assert.equal(r.title, 'تحویل');
  assert.match(r.due, /^\d{4}-\d{2}-\d{2}$/);
});

test('فقط عبارت زمانی: عنوان خالی نمی‌شود', () => {
  assert.equal(parse('فردا').title, 'فردا');
});

test('خروجی ICS: فقط کارهای باز دارای موعد', () => {
  const ics = buildICS([
    { id: 'a1', title: 'با ساعت; ویرگول, تست', due: '2025-03-21', time: '14:00', status: 'todo', priority: 'high', tags: ['x'], remindOffset: 10, note: 'خط۱\nخط۲' },
    { id: 'a2', title: 'تمام‌روز', due: '2025-03-22', status: 'todo', repeat: 'weekly' },
    { id: 'a3', title: 'انجام‌شده', due: '2025-03-22', status: 'done' },
    { id: 'a4', title: 'بدون موعد', due: '', status: 'todo' },
  ], { now: new Date(Date.UTC(2025, 2, 20, 8, 0, 0)) });
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART:20250321T140000'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20250322'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20250323'));
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY'));
  assert.ok(ics.includes('TRIGGER:-PT10M'));
  assert.ok(ics.includes('\\;'));
  assert.ok(!ics.includes('انجام‌شده'));
  assert.ok(ics.split('\r\n').every((line) => Array.from(line).length <= 51));
});
