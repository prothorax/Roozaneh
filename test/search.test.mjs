import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSearch, matchesSearch, overridesStatus, fold } from '../js/search.js';
import { mergeDoc } from '../js/merge.js';
import { addDays } from '../js/jalali.js';

const TODAY = '2025-03-20';
const names = { p1: 'شخصی', p2: 'کار اصلی' };
const ctx = {
  today: TODAY,
  projectName: (id) => names[id] || '',
  isBlocked: (t) => t.id === 'blocked',
};
const task = (over = {}) => ({
  id: 't', title: 'ارسال گزارش', note: '', status: 'todo', priority: 'med',
  projectId: 'p1', tags: ['کار'], subtasks: [], repeat: 'none', due: TODAY, ...over,
});
const hit = (q, t = task()) => matchesSearch(t, parseSearch(q), ctx);

test('نرمال‌سازی فارسی و عربی یکسان است', () => {
  assert.equal(fold('كتاب ي'), fold('کتاب ی'));
  assert.equal(fold('۱۲۳'), '123');
  assert.equal(fold('می‌رود'), fold('میرود'));
});

test('کلمه‌ها همه باید بیایند و ی/ي فرق نمی‌کند', () => {
  assert.ok(hit('گزارش'));
  assert.ok(hit('ارسال گزارش'));
  assert.ok(!hit('گزارش خرید'));
  assert.ok(hit('گزارش', task({ title: 'گزارش‌ها' })));
  assert.ok(hit('كار', task({ title: 'یک کار' })));
});

test('عبارت دقیق و حذف کلمه', () => {
  assert.ok(hit('"ارسال گزارش"'));
  assert.ok(!hit('"گزارش ارسال"'));
  assert.ok(hit('گزارش -پیش‌نویس'));
  assert.ok(!hit('گزارش -ارسال'));
  assert.ok(hit('گزارش -'));
});

test('برچسب، پروژه و اولویت', () => {
  assert.ok(hit('#کار'));
  assert.ok(!hit('#خرید'));
  assert.ok(!hit('-#کار'));
  assert.ok(hit('@شخصی'));
  assert.ok(hit('@شخ'));
  assert.ok(!hit('@کار_اصلی'));
  assert.ok(hit('@کار_اصلی', task({ projectId: 'p2' })));
  assert.ok(hit('!متوسط'));
  assert.ok(!hit('!فوری'));
  assert.ok(hit('-!فوری'));
});

test('شرط‌های است:', () => {
  assert.ok(hit('است:امروز'));
  assert.ok(hit('است:فردا', task({ due: addDays(TODAY, 1) })));
  assert.ok(hit('است:عقب‌افتاده', task({ due: addDays(TODAY, -2) })));
  assert.ok(!hit('است:عقب‌افتاده', task({ due: addDays(TODAY, -2), status: 'done' })));
  assert.ok(hit('است:بدون‌موعد', task({ due: '' })));
  assert.ok(hit('است:مسدود', task({ id: 'blocked' })));
  assert.ok(hit('است:تکراری', task({ repeat: 'daily' })));
  assert.ok(hit('-است:تکراری'));
  assert.ok(hit('است:هفته', task({ due: addDays(TODAY, 5) })));
  assert.ok(!hit('است:هفته', task({ due: addDays(TODAY, 9) })));
});

test('جست‌وجو در زیرکار و نام پروژه', () => {
  assert.ok(hit('پیش‌نویس', task({ subtasks: [{ id: 's', title: 'نوشتن پیش‌نویس', done: false }] })));
  assert.ok(hit('شخصی'));
});

test('است:انجام‌شده فیلتر وضعیت پیش‌فرض را کنار می‌زند', () => {
  assert.equal(overridesStatus(parseSearch('است:انجام‌شده')), true);
  assert.equal(overridesStatus(parseSearch('گزارش')), false);
  assert.ok(hit('است:انجام‌شده', task({ status: 'done' })));
});

test('الگوها هم‌گام و ادغام می‌شوند', () => {
  const base = { templates: [{ id: 'x', name: 'قدیمی', updatedAt: 10 }], tombstones: {} };
  const incoming = { templates: [{ id: 'x', name: 'تازه', updatedAt: 20 }, { id: 'y', name: 'دیگر', updatedAt: 5 }], tombstones: {} };
  const merged = mergeDoc(base, incoming);
  assert.deepEqual(merged.templates.map((t) => t.name).sort(), ['تازه', 'دیگر'].sort());
  const deleted = mergeDoc({ templates: [{ id: 'x', updatedAt: 10 }], tombstones: {} }, { templates: [], tombstones: { templates: { x: Date.now() } } });
  assert.equal(deleted.templates.length, 0);
});
