/* اهداف */
import { esc, toFa, pct } from '../util.js';
import { icon, emptyState, progress } from '../ui.js';
import { relLabel, todayIso } from '../jalali.js';
import { getState, updateGoal } from '../store.js';
import { openGoalModal } from '../forms.js';

export const goals = {
  id: 'goals',
  title: 'اهداف',
  icon: 'target',

  render(s) {
    const avg = s.goals.length
      ? Math.round(s.goals.reduce((a, g) => a + pct(g.progress, g.target), 0) / s.goals.length)
      : 0;

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">اهداف</h2>
          <p class="small muted">${toFa(s.goals.length)} هدف • میانگین پیشرفت ${toFa(avg)}٪</p>
        </div>
        <button class="btn primary" data-act="goal:new">${icon('plus', 16)} هدف جدید</button>
      </div>

      ${s.goals.length ? `<div class="grid grid-auto">
        ${s.goals.map((g) => {
          const p = pct(g.progress, g.target);
          const late = g.deadline && g.deadline < todayIso() && g.progress < g.target;
          return `<div class="goal">
            <div class="goal-head">
              <div class="grow">
                <div class="goal-title">${esc(g.title)}</div>
                ${g.note ? `<div class="tiny muted">${esc(g.note)}</div>` : ''}
              </div>
              <button class="icon-btn sm plain" data-act="goal:edit" data-id="${esc(g.id)}" aria-label="ویرایش">${icon('edit', 16)}</button>
            </div>
            ${progress(g.progress, g.target)}
            <div class="goal-nums">
              <span>${toFa(g.progress)} از ${toFa(g.target)}</span>
              <span>${toFa(p)}٪${g.deadline ? ` • ${esc(relLabel(g.deadline))}` : ''}</span>
            </div>
            <div class="row" style="gap:6px">
              <button class="btn ghost sm" data-act="goal:inc" data-id="${esc(g.id)}" data-dir="-1" aria-label="کاهش">${icon('minus', 15)}</button>
              <button class="btn ghost sm grow" data-act="goal:inc" data-id="${esc(g.id)}" data-dir="1">${icon('plus', 14)} یک قدم جلوتر</button>
            </div>
            ${late ? '<span class="chip danger" style="align-self:flex-start">مهلت گذشته</span>' : ''}
          </div>`;
        }).join('')}
      </div>` : emptyState('هدفی ثبت نشده', 'هدف‌های سه‌ماهه یا سالانه‌ات را بنویس و پیشرفت را دنبال کن', 'target')}
    `;
  },

  actions: {
    'goal:new': () => openGoalModal(),
    'goal:edit': ({ id }) => {
      const g = getState().goals.find((x) => x.id === id);
      if (g) openGoalModal(g);
    },
    'goal:inc': ({ id, dir }) => {
      const g = getState().goals.find((x) => x.id === id);
      if (!g) return;
      const next = Math.max(0, Math.min(g.target, g.progress + Number(dir)));
      updateGoal(id, { progress: next });
    },
  },
};
