/* قطعه‌های مشترک رابط کاربری */
import { esc, toFa, pct } from './util.js';
import { icon, progress } from './ui.js';
import { relLabel, todayIso } from './jalali.js';
import { PRIORITIES, priorityOf, repeatOf, projectOf } from './store.js';

export function taskRow(t) {
  const prj = projectOf(t.projectId);
  const done = t.status === 'done';
  const subs = t.subtasks || [];
  const subsDone = subs.filter((x) => x.done).length;
  const late = !done && t.due && t.due < todayIso();
  const pr = priorityOf(t.priority);

  return `<div class="task prio-${esc(t.priority)} ${done ? 'done' : ''}" data-act="task:open" data-id="${esc(t.id)}">
    <button class="tcheck" data-act="task:toggle" data-id="${esc(t.id)}" aria-label="${done ? 'برگرداندن' : 'انجام شد'}">
      ${done ? icon('check', 13) : ''}
    </button>
    <div class="tmain">
      <div class="ttitle">${esc(t.title)}</div>
      <div class="tmeta">
        ${t.status === 'doing' ? '<span class="chip warn">در حال انجام</span>' : ''}
        ${prj ? `<span class="chip"><i style="background:${esc(prj.color)}"></i>${esc(prj.name)}</span>` : ''}
        ${t.due ? `<span class="chip ${late ? 'danger' : ''}">${icon('calendar', 11)}${esc(relLabel(t.due))}</span>` : ''}
        ${subs.length ? `<span class="chip ${subsDone === subs.length ? 'good' : ''}">${toFa(subsDone)}/${toFa(subs.length)} زیرکار</span>` : ''}
        ${t.repeat !== 'none' ? `<span class="chip">${icon('repeat', 11)}${esc(repeatOf(t.repeat).label)}</span>` : ''}
        ${(t.tags || []).map((tag) => `<span class="chip tag">#${esc(tag)}</span>`).join('')}
      </div>
    </div>
    <span class="prio-dot" style="background:${esc(pr.color)}" title="اولویت ${esc(pr.label)}"></span>
  </div>`;
}

export function statCard({ label, value, iconName = 'dot', tone = '', hint = '' }) {
  return `<div class="stat ${tone}">
    <div class="stat-top">
      <span class="stat-label">${esc(label)}</span>
      <span class="stat-icon">${icon(iconName, 17)}</span>
    </div>
    <span class="stat-value">${value}</span>
    ${hint ? `<span class="tiny muted">${esc(hint)}</span>` : ''}
  </div>`;
}

export function projectRow(prj, tasks) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'done').length;
  return `<div class="row" style="padding:6px 0">
    <span class="legend-dot" style="background:${esc(prj.color)}"></span>
    <span class="small grow">${esc(prj.name)}</span>
    <span class="tiny muted">${toFa(done)}/${toFa(total)}</span>
    <div style="width:84px">${progress(done, total || 1)}</div>
  </div>`;
}

export function priorityDot(key) {
  const p = PRIORITIES.find((x) => x.key === key) || PRIORITIES[2];
  return `<span class="legend-dot" style="background:${esc(p.color)}"></span>`;
}

export function percentOf(a, b) {
  return pct(a, b);
}
