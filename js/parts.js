/* قطعه‌های مشترک رابط کاربری */
import { esc, toFa, pct } from './util.js';
import { icon, progress } from './ui.js';
import { relLabel, todayIso } from './jalali.js';
import { PRIORITIES, priorityOf, repeatOf, projectOf, isBlocked, projectStatusOf } from './store.js';

function faTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return toFa(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);
}

/* opts: { select, selected } برای حالت انتخاب گروهی (وقتی با map مستقیم صدا زده شود، opts عدد است و نادیده گرفته می‌شود) */
export function taskRow(t, opts) {
  const select = Boolean(opts && opts.select);
  const picked = select && Boolean(opts.selected);
  const prj = projectOf(t.projectId);
  const done = t.status === 'done';
  const subs = t.subtasks || [];
  const subsDone = subs.filter((x) => x.done).length;
  const late = !done && t.due && t.due < todayIso();
  const pr = priorityOf(t.priority);
  const blocked = !done && isBlocked(t);

  return `<div class="task prio-${esc(t.priority)} ${done ? 'done' : ''} ${blocked ? 'blocked' : ''} ${select ? 'select-mode' : ''} ${picked ? 'selected' : ''}">
    <button class="tcheck ${picked ? 'on' : ''}" type="button" data-act="${select ? 'task:select' : 'task:toggle'}" data-id="${esc(t.id)}" aria-label="${select ? 'انتخاب کار' : 'علامت‌گذاری به‌عنوان انجام‌شده'}: ${esc(t.title)}" aria-pressed="${select ? picked : done}">
      ${select ? (picked ? icon('check', 13) : '') : (done ? icon('check', 13) : '')}
    </button>
    <div class="tmain">
      ${select ? `<div class="ttitle">${esc(t.title)}</div>` : `<button class="ttitle task-title-button" type="button" data-act="task:open" data-id="${esc(t.id)}">${esc(t.title)}</button>`}
      <div class="tmeta">
        <span class="chip" style="color:${esc(pr.color)}">${icon('flag', 11)}${esc(pr.label)}</span>
        ${t.status === 'doing' ? '<span class="chip warn">در حال انجام</span>' : ''}
        ${blocked ? `<span class="chip danger">${icon('layers', 11)}مسدود</span>` : ''}
        ${prj ? `<span class="chip"><i style="background:${esc(prj.color)}"></i>${esc(prj.name)}</span>` : ''}
        ${t.due ? `<span class="chip ${late ? 'danger' : ''}">${icon('calendar', 11)}${esc(relLabel(t.due))}${t.time ? ` · ${esc(faTime(`2000-01-01T${t.time}:00`))}` : ''}</span>` : ''}
        ${t.remindAt ? `<span class="chip">${icon('clock', 11)}${esc(faTime(t.remindAt))}</span>` : ''}
        ${subs.length ? `<span class="chip ${subsDone === subs.length ? 'good' : ''}">${toFa(subsDone)}/${toFa(subs.length)} زیرکار</span>` : ''}
        ${t.repeat !== 'none' ? `<span class="chip">${icon('repeat', 11)}${esc(repeatOf(t.repeat).label)}</span>` : ''}
        ${(t.tags || []).map((tag) => `<span class="chip tag">#${esc(tag)}</span>`).join('')}
      </div>
    </div>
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

export function projectCard(prj, stats) {
  const status = projectStatusOf(prj.status);
  return `<article class="project-card" data-act="project:open" data-id="${esc(prj.id)}" style="--project-color:${esc(prj.color)}">
    <div class="project-card-head">
      <span class="legend-dot" style="background:${esc(prj.color)}"></span>
      <strong class="grow">${esc(prj.name)}</strong>
      <span class="chip ${prj.status === 'done' ? 'good' : prj.status === 'paused' ? 'warn' : ''}">${esc(status.label)}</span>
    </div>
    ${prj.description ? `<p class="small muted project-desc">${esc(prj.description)}</p>` : ''}
    <div class="project-meta">
      <span class="tiny muted">${toFa(stats.done)} از ${toFa(stats.total)} کار</span>
      ${stats.overdue ? `<span class="chip danger tiny">${toFa(stats.overdue)} عقب‌افتاده</span>` : ''}
      ${prj.deadline ? `<span class="chip tiny">${icon('calendar', 11)}${esc(relLabel(prj.deadline))}</span>` : ''}
    </div>
    ${progress(stats.done, stats.total || 1)}
  </article>`;
}

export function priorityDot(key) {
  const p = PRIORITIES.find((x) => x.key === key) || PRIORITIES[2];
  return `<span class="legend-dot" style="background:${esc(p.color)}"></span>`;
}

export function percentOf(a, b) {
  return pct(a, b);
}
