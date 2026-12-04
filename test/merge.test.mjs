import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeDoc } from '../js/merge.js';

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
  const older = doc({ tasks: [{ id: 't1', title: 'قدیمی', updatedAt: 10 }] });
  const newer = doc({ tasks: [{ id: 't1', title: 'تازه', updatedAt: 20 }] });
  assert.equal(mergeDoc(older, newer).tasks[0].title, 'تازه');
  assert.equal(mergeDoc(newer, older).tasks[0].title, 'تازه');
});

test('تومبستون رکورد قدیمی‌تر را حذف می‌کند', () => {
  const withTask = doc({ tasks: [{ id: 't1', title: 'کار', updatedAt: 10 }] });
  const deleted = doc({ tombstones: { tasks: { t1: 15 } } });
  assert.equal(mergeDoc(withTask, deleted).tasks.length, 0);
  assert.equal(mergeDoc(deleted, withTask).tasks.length, 0);
});

test('رکوردی که پس از حذف ویرایش شده دوباره زنده می‌شود', () => {
  const edited = doc({ tasks: [{ id: 't1', title: 'بازگشته', updatedAt: 20 }] });
  const deleted = doc({ tombstones: { tasks: { t1: 15 } } });
  const merged = mergeDoc(deleted, edited);
  assert.equal(merged.tasks.length, 1);
  assert.equal(merged.tasks[0].title, 'بازگشته');
});

test('رکوردهای دو دستگاه با هم جمع می‌شوند', () => {
  const a = doc({ tasks: [{ id: 'a', title: 'الف', updatedAt: 1 }] });
  const b = doc({ tasks: [{ id: 'b', title: 'ب', updatedAt: 1 }] });
  const merged = mergeDoc(a, b);
  assert.deepEqual(merged.tasks.map((task) => task.id).sort(), ['a', 'b']);
});

test('تنظیم‌ها بر پایهٔ settingsUpdatedAt انتخاب می‌شوند', () => {
  const older = doc({ settings: { theme: 'dark' }, settingsUpdatedAt: 100 });
  const newer = doc({ settings: { theme: 'light' }, settingsUpdatedAt: 200 });
  assert.equal(mergeDoc(older, newer).settings.theme, 'light');
  assert.equal(mergeDoc(newer, older).settings.theme, 'light');
});

test('ادغام ورودی‌ها را تغییر نمی‌دهد', () => {
  const a = doc({ tasks: [{ id: 'a', title: 'الف', updatedAt: 1 }] });
  const b = doc({ tasks: [{ id: 'b', title: 'ب', updatedAt: 1 }], tombstones: { tasks: { zz: 5 } } });
  const snapshotA = JSON.stringify(a);
  const snapshotB = JSON.stringify(b);
  mergeDoc(a, b);
  assert.equal(JSON.stringify(a), snapshotA);
  assert.equal(JSON.stringify(b), snapshotB);
});

test('رکوردهای بی‌شناسه نادیده گرفته می‌شوند', () => {
  const broken = doc({ tasks: [{ title: 'بی‌شناسه' }, null, { id: 'ok', title: 'درست', updatedAt: 3 }] });
  const merged = mergeDoc(doc(), broken);
  assert.deepEqual(merged.tasks.map((task) => task.id), ['ok']);
});
