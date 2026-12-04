import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeDoc } from '../js/merge.js';

/* مهرها واقعی‌اند تا قاعدهٔ نگه‌داری ۱۲۰ روزهٔ tombstone هم آزموده شود */
const NOW = Date.now();
const OLD = NOW - 60 * 60 * 1000;
const NEW = NOW - 60 * 1000;

const doc = (over = {}) => ({
  version: 1,
  settings: { theme: 'dark' },
  settingsUpdatedAt: 0,
  projects: [],
  tasks: [],
  habits: [],
  notes: [],
  goals: [],
  sessions: [],
  tombstones: {},
  updatedAt: 0,
  ...over,
});

test('نسخهٔ تازه‌تر یک رکورد برنده است، در هر دو جهت ادغام', () => {
  const older = doc({ tasks: [{ id: 't1', title: 'قدیمی', updatedAt: OLD }] });
  const newer = doc({ tasks: [{ id: 't1', title: 'تازه', updatedAt: NEW }] });
  assert.equal(mergeDoc(older, newer).tasks[0].title, 'تازه');
  assert.equal(mergeDoc(newer, older).tasks[0].title, 'تازه');
});

test('تومبستون رکورد قدیمی‌تر را حذف می‌کند', () => {
  const withTask = doc({ tasks: [{ id: 't1', title: 'کار', updatedAt: OLD }] });
  const deleted = doc({ tombstones: { tasks: { t1: NEW } } });
  assert.equal(mergeDoc(withTask, deleted).tasks.length, 0);
  assert.equal(mergeDoc(deleted, withTask).tasks.length, 0);
});

test('رکوردی که پس از حذف ویرایش شده دوباره زنده می‌شود', () => {
  const edited = doc({ tasks: [{ id: 't1', title: 'بازگشته', updatedAt: NEW }] });
  const deleted = doc({ tombstones: { tasks: { t1: OLD } } });
  const merged = mergeDoc(deleted, edited);
  assert.equal(merged.tasks.length, 1);
  assert.equal(merged.tasks[0].title, 'بازگشته');
});

test('تومبستون بسیار قدیمی نگه داشته نمی‌شود', () => {
  const ancient = Date.now() - 400 * 24 * 60 * 60 * 1000;
  const withTask = doc({ tasks: [{ id: 't1', title: 'کار', updatedAt: ancient }] });
  const deleted = doc({ tombstones: { tasks: { t1: ancient + 1000 } } });
  const merged = mergeDoc(withTask, deleted);
  assert.equal(merged.tasks.length, 1);
  assert.equal(merged.tombstones.tasks, undefined);
});

test('رکوردهای دو دستگاه با هم جمع می‌شوند', () => {
  const a = doc({ tasks: [{ id: 'a', title: 'الف', updatedAt: OLD }] });
  const b = doc({ tasks: [{ id: 'b', title: 'ب', updatedAt: OLD }] });
  const merged = mergeDoc(a, b);
  assert.deepEqual(merged.tasks.map((task) => task.id).sort(), ['a', 'b']);
});

test('تنظیم‌ها بر پایهٔ settingsUpdatedAt انتخاب می‌شوند', () => {
  const older = doc({ settings: { theme: 'dark' }, settingsUpdatedAt: OLD });
  const newer = doc({ settings: { theme: 'light' }, settingsUpdatedAt: NEW });
  assert.equal(mergeDoc(older, newer).settings.theme, 'light');
  assert.equal(mergeDoc(newer, older).settings.theme, 'light');
});

test('ادغام ورودی‌ها را تغییر نمی‌دهد', () => {
  const a = doc({ tasks: [{ id: 'a', title: 'الف', updatedAt: OLD }] });
  const b = doc({ tasks: [{ id: 'b', title: 'ب', updatedAt: OLD }], tombstones: { tasks: { zz: NEW } } });
  const snapshotA = JSON.stringify(a);
  const snapshotB = JSON.stringify(b);
  mergeDoc(a, b);
  assert.equal(JSON.stringify(a), snapshotA);
  assert.equal(JSON.stringify(b), snapshotB);
});

test('رکوردهای بی‌شناسه نادیده گرفته می‌شوند', () => {
  const broken = doc({ tasks: [{ title: 'بی‌شناسه' }, null, { id: 'ok', title: 'درست', updatedAt: OLD }] });
  const merged = mergeDoc(doc(), broken);
  assert.deepEqual(merged.tasks.map((task) => task.id), ['ok']);
});
