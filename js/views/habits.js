/* عادت‌ها */
import { esc, toFa, pct, sum } from '../util.js';
import { icon, emptyState, progress } from '../ui.js';
import {
  todayIso, faDateShort, addDays, dayOfWeek, WEEKDAYS_SHORT, jalaliOf, weekStartIso, lastNDays,
} from '../jalali.js';
import {
  getState, habitStreak, habitWeekCount, toggleHabitDay, emit,
} from '../store.js';
import { openHabitModal } from '../forms.js';

const view = { weekStart: weekStartIso() };

export const habits = {
  id: 'habits',
  title: 'عادت‌ها',
  icon: 'repeat',

  render(s) {
    const today = todayIso();
    const start = view.weekStart;
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const bestStreak = s.habits.reduce((m, h) => Math.max(m, habitStreak(h)), 0);
    const weekDone = sum(s.habits.map((h) => habitWeekCount(h, start)));
    const weekGoal = sum(s.habits.map((h) => h.target)) || 1;
    const month = lastNDays(30);
    const consistency = s.habits.length
      ? Math.round((sum(s.habits.map((h) => month.filter((d) => h.log && h.log[d]).length)) / (s.habits.length * 30)) * 100)
      : 0;

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">عادت‌ها</h2>
          <p class="small muted">${toFa(s.habits.length)} عادت • بهترین پیوستگی ${toFa(bestStreak)} روز</p>
        </div>
        <button class="btn primary" data-act="habit:add">${icon('plus', 16)} عادت جدید</button>
      </div>

      <div class="grid grid-stats">
        <div class="stat"><div class="stat-top"><span class="stat-label">این هفته</span><span class="stat-icon">${icon('checkCircle', 17)}</span></div>
          <span class="stat-value">${toFa(weekDone)}/${toFa(weekGoal)}</span><span class="tiny muted">ثبت موفق</span></div>
        <div class="stat"><div class="stat-top"><span class="stat-label">پیوستگی برتر</span><span class="stat-icon">${icon('flame', 17)}</span></div>
          <span class="stat-value">${toFa(bestStreak)}</span><span class="tiny muted">روز پشت سر هم</span></div>
        <div class="stat info"><div class="stat-top"><span class="stat-label">نظم ۳۰ روز</span><span class="stat-icon">${icon('chart', 17)}</span></div>
          <span class="stat-value">${toFa(consistency)}٪</span><span class="tiny muted">میانگین ثبت</span></div>
        <div class="stat"><div class="stat-top"><span class="stat-label">امروز</span><span class="stat-icon">${icon('sun', 17)}</span></div>
          <span class="stat-value">${toFa(s.habits.filter((h) => h.log && h.log[today]).length)}/${toFa(s.habits.length)}</span><span class="tiny muted">عادت انجام‌شده</span></div>
      </div>

      <div class="filters" style="justify-content:space-between">
        <div class="row" style="gap:6px">
          <button class="icon-btn sm" data-act="habit:week" data-dir="-1" aria-label="هفته قبل">${icon('chevronRight', 16)}</button>
          <strong class="small" style="min-width:130px;text-align:center">${faDateShort(start)} تا ${faDateShort(addDays(start, 6))}</strong>
          <button class="icon-btn sm" data-act="habit:week" data-dir="1" aria-label="هفته بعد">${icon('chevronLeft', 16)}</button>
        </div>
        <button class="link-btn" data-act="habit:thisWeek">بازگشت به این هفته</button>
      </div>

      ${s.habits.length ? `<div class="grid grid-auto">
        ${s.habits.map((h) => {
          const streak = habitStreak(h);
          const weekCount = habitWeekCount(h, start);
          const p = pct(weekCount, h.target);
          return `<div class="habit">
            <div class="habit-head">
              <div class="habit-emoji" style="background:color-mix(in srgb, ${esc(h.color)} 22%, transparent)">${esc(h.icon)}</div>
              <div class="grow">
                <div class="habit-title">${esc(h.title)}</div>
                <div class="habit-sub">
                  ${icon('flame', 12)} ${toFa(streak)} روز پیوسته
                  ${h.log && h.log[today] ? '<span class="chip good" style="margin-inline-start:4px">امروز انجام شد</span>' : ''}
                </div>
              </div>
              <button class="icon-btn sm plain" data-act="habit:edit" data-id="${esc(h.id)}" aria-label="ویرایش">${icon('edit', 16)}</button>
            </div>
            <div class="habit-strip">
              ${days.map((d) => {
                const on = !!(h.log && h.log[d]);
                return `<button class="hdot ${on ? 'on' : ''} ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}"
                    data-act="habit:toggle" data-id="${esc(h.id)}" data-date="${d}"
                    style="${on ? `background:color-mix(in srgb, ${esc(h.color)} 26%, transparent);border-color:${esc(h.color)};color:${esc(h.color)}` : ''}"
                    aria-label="${esc(h.title)} ${faDateShort(d)}">
                  <small>${WEEKDAYS_SHORT[dayOfWeek(d)]}</small>${toFa(jalaliOf(d).jd)}
                </button>`;
              }).join('')}
            </div>
            <div>
              <div class="row between tiny muted" style="margin-bottom:4px">
                <span>${toFa(weekCount)} از ${toFa(h.target)} روز این هفته</span>
                <span>${toFa(p)}٪</span>
              </div>
              ${progress(weekCount, h.target)}
            </div>
          </div>`;
        }).join('')}
      </div>` : emptyState('هنوز عادتی نساخته‌ای', 'عادت‌های کوچک روزانه، تغییرهای بزرگ می‌سازند', 'repeat')}
    `;
  },

  actions: {
    'habit:toggle': ({ id, date }) => toggleHabitDay(id, date || todayIso()),
    'habit:add': () => openHabitModal(),
    'habit:edit': ({ id }) => {
      const h = getState().habits.find((x) => x.id === id);
      if (h) openHabitModal(h);
    },
    'habit:week': ({ dir }) => {
      view.weekStart = addDays(view.weekStart, Number(dir) * 7);
      emit();
    },
    'habit:thisWeek': () => {
      view.weekStart = weekStartIso();
      emit();
    },
  },
};
