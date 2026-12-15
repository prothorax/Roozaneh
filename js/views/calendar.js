/* تقویم شمسی */
import { esc, toFa } from '../util.js';
import { icon, emptyState } from '../ui.js';
import { taskRow } from '../parts.js';
import {
  todayIso, jalaliOf, monthGrid, faMonthYear, faDate, WEEKDAYS_SHORT, shiftMonth,
} from '../jalali.js';
import { getState, sortTasks, emit } from '../store.js';
import { openTaskModal } from '../forms.js';

const view = { jy: 0, jm: 0, selected: todayIso() };

function ensure() {
  if (view.jy) return;
  const j = jalaliOf(todayIso());
  view.jy = j.jy;
  view.jm = j.jm;
}

export const calendar = {
  id: 'calendar',
  title: 'تقویم',
  icon: 'calendar',

  render(s) {
    ensure();
    const today = todayIso();
    const cells = monthGrid(view.jy, view.jm);
    const sel = view.selected || today;
    const selTasks = sortTasks(s.tasks.filter((t) => t.due === sel));
    const selHabits = s.habits.filter((h) => h.log && h.log[sel]);

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div class="cal-head" style="flex:1;min-width:240px">
          <button class="icon-btn sm" data-act="cal:prev" aria-label="ماه قبل">${icon('chevronRight', 16)}</button>
          <strong style="font-size:16px;min-width:120px;text-align:center">${faMonthYear(view.jy, view.jm)}</strong>
          <button class="icon-btn sm" data-act="cal:next" aria-label="ماه بعد">${icon('chevronLeft', 16)}</button>
          <button class="btn ghost sm" data-act="cal:today">امروز</button>
        </div>
        <button class="btn primary" data-act="app:newtask">${icon('plus', 16)} کار جدید</button>
      </div>

      <section class="card">
        <div class="card-body" style="padding:14px">
          <div class="cal-week">${WEEKDAYS_SHORT.map((w) => `<span>${w}</span>`).join('')}</div>
          <div class="cal-grid">
            ${cells.map((c) => {
              const dayTasks = s.tasks.filter((t) => t.due === c.iso);
              const habitN = s.habits.filter((h) => h.log && h.log[c.iso]).length;
              const label = `${faDate(c.iso)}${dayTasks.length ? `، ${toFa(dayTasks.length)} کار` : ''}`;
              return `<button type="button" class="cal-cell ${c.inMonth ? '' : 'out'} ${c.isToday ? 'today' : ''} ${sel === c.iso ? 'sel' : ''}"
                  id="cal-day-${c.iso}" data-act="cal:select" data-date="${c.iso}"
                  aria-label="${esc(label)}" aria-pressed="${sel === c.iso}">
                <span class="cal-day">
                  <span>${toFa(c.jd)}</span>
                  ${dayTasks.length ? `<span class="badge">${toFa(dayTasks.length)}</span>` : ''}
                </span>
                ${dayTasks.slice(0, 2).map((t) => `<span class="cal-chip ${t.status === 'done' ? 'done' : ''}" title="${esc(t.title)}">${esc(t.title)}</span>`).join('')}
                ${dayTasks.length > 2 ? `<span class="cal-more">${toFa(dayTasks.length - 2)} کار دیگر</span>` : ''}
                ${habitN ? `<span class="tiny cal-habit-dots" aria-hidden="true">${'●'.repeat(Math.min(habitN, 4))}</span>` : ''}
              </button>`;
            }).join('')}
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div class="card-title">${icon('calendar', 16)} ${faDate(sel, { weekday: true })}</div>
          <div class="card-actions">
            <button class="btn primary sm" data-act="cal:add" data-date="${sel}">${icon('plus', 15)} کار برای این روز</button>
          </div>
        </div>
        <div class="card-body">
          ${selTasks.length
            ? selTasks.map(taskRow).join('')
            : emptyState('کاری برای این روز نیست', 'می‌توانی همین حالا یک کار برای این روز بسازی', 'calendar')}
          ${selHabits.length ? `<div class="row wrap" style="gap:5px;margin-top:6px">
            ${selHabits.map((h) => `<span class="chip good">${esc(h.icon)} ${esc(h.title)}</span>`).join('')}
          </div>` : ''}
        </div>
      </section>
    `;
  },

  actions: {
    'cal:prev': () => {
      ensure();
      const t = shiftMonth(view.jy, view.jm, -1);
      view.jy = t.jy; view.jm = t.jm;
      emit();
    },
    'cal:next': () => {
      ensure();
      const t = shiftMonth(view.jy, view.jm, 1);
      view.jy = t.jy; view.jm = t.jm;
      emit();
    },
    'cal:today': () => {
      const j = jalaliOf(todayIso());
      view.jy = j.jy; view.jm = j.jm; view.selected = todayIso();
      emit();
    },
    'cal:select': ({ date }) => {
      view.selected = date;
      const j = jalaliOf(date);
      view.jy = j.jy; view.jm = j.jm;
      emit();
    },
    'cal:add': ({ date }) => openTaskModal(null, { due: date || todayIso() }),
  },
};
