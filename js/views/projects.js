/* پروژه‌ها: نگاه کلی به پروژه‌ها، پیشرفت، مهلت و کارهای هر پروژه */
import { esc, toFa } from '../util.js';
import { icon, emptyState, progress, toast } from '../ui.js';
import { relLabel, todayIso } from '../jalali.js';
import {
  getState, projectOf, projectStats, projectStatusOf, sortTasks, isBlocked, taskById,
} from '../store.js';
import { openProjectModal, openTaskModal } from '../forms.js';
import { setProjectFilter } from './tasks.js';

function taskLine(task) {
  const late = task.status !== 'done' && task.due && task.due < todayIso();
  const blocked = task.status !== 'done' && isBlocked(task);
  return `<button type="button" class="project-task ${task.status === 'done' ? 'done' : ''}" data-act="task:open" data-id="${esc(task.id)}">
    <span class="tcheck sm" aria-hidden="true">${task.status === 'done' ? icon('check', 11) : ''}</span>
    <span class="grow">${esc(task.title)}</span>
    ${blocked ? `<span class="chip danger tiny">مسدود</span>` : ''}
    ${task.due ? `<span class="tiny muted ${late ? 'danger-text' : ''}">${esc(relLabel(task.due))}</span>` : ''}
  </button>`;
}

function projectBlock(project) {
  const s = getState();
  const stats = projectStats(project.id);
  const tasks = sortTasks(s.tasks.filter((t) => t.projectId === project.id && t.status !== 'done')).slice(0, 6);
  const status = projectStatusOf(project.status);
  return `<section class="card project-block" style="--project-color:${esc(project.color)}">
    <div class="card-head">
      <div class="card-title"><span class="legend-dot" style="background:${esc(project.color)}"></span> ${esc(project.name)}</div>
      <div class="card-actions">
        <span class="chip ${project.status === 'done' ? 'good' : project.status === 'paused' ? 'warn' : ''}">${esc(status.label)}</span>
        <button class="btn ghost sm" type="button" data-act="project:edit" data-id="${esc(project.id)}">${icon('edit', 14)} ویرایش</button>
        <button class="btn primary sm" type="button" data-act="project:addTask" data-id="${esc(project.id)}">${icon('plus', 14)} کار</button>
      </div>
    </div>
    <div class="card-body">
      ${project.description ? `<p class="small muted">${esc(project.description)}</p>` : ''}
      <div class="project-meta">
        <span class="chip">${toFa(stats.done)} از ${toFa(stats.total)} کار انجام شده</span>
        ${stats.overdue ? `<span class="chip danger">${toFa(stats.overdue)} عقب‌افتاده</span>` : ''}
        ${project.deadline ? `<span class="chip ${project.deadline < todayIso() && project.status !== 'done' ? 'danger' : ''}">${icon('calendar', 11)} مهلت ${esc(relLabel(project.deadline))}</span>` : ''}
        <span class="chip">${toFa(stats.percent)}٪</span>
      </div>
      ${progress(stats.done, stats.total || 1)}
      ${tasks.length ? `<div class="project-tasks">${tasks.map(taskLine).join('')}</div>` : '<p class="tiny muted" style="margin-top:10px">کار بازی در این پروژه نیست.</p>'}
      <div class="row" style="margin-top:10px"><button class="link-btn" type="button" data-act="project:filter" data-id="${esc(project.id)}">دیدن همهٔ کارهای این پروژه</button></div>
    </div>
  </section>`;
}

export const projects = {
  id: 'projects',
  title: 'پروژه‌ها',
  icon: 'folder',

  render(s) {
    const active = s.projects.filter((p) => p.archived !== true);
    const done = active.filter((p) => p.status === 'done').length;
    const unassigned = s.tasks.filter((t) => !t.projectId && t.status !== 'done').length;
    const blocked = s.tasks.filter((t) => t.status !== 'done' && isBlocked(t)).length;

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">پروژه‌ها</h2>
          <p class="small muted">${toFa(active.length)} پروژه • ${toFa(done)} تمام‌شده${blocked ? ` • ${toFa(blocked)} کار مسدود` : ''}</p>
        </div>
        <div class="row" style="gap:6px">
          <button class="btn primary" type="button" data-act="project:new">${icon('plus', 15)} پروژه جدید</button>
        </div>
      </div>
      ${active.length ? active.map(projectBlock).join('') : emptyState('هنوز پروژه‌ای نساخته‌اید', 'کارها را در پروژه‌ها دسته‌بندی کنید تا تمرکز و پیشرفت روشن‌تر شود.', 'folder')}
      ${unassigned ? `<section class="card"><div class="card-body">
        <div class="row wrap"><span class="chip warn">${toFa(unassigned)} کار بدون پروژه</span><span class="grow"></span>
        <button class="btn ghost sm" type="button" data-act="project:filter" data-id="">دیدن این کارها</button></div>
      </div></section>` : ''}
    `;
  },

  actions: {
    'project:new': () => openProjectModal(),
    'project:edit': ({ id }) => {
      const project = projectOf(id);
      if (project) openProjectModal(project);
    },
    'project:addTask': ({ id }) => openTaskModal(null, { projectId: id }),
    'project:filter': ({ id }) => {
      setProjectFilter(id);
      location.hash = '#/tasks';
    },
    'project:openTask': ({ id }) => {
      const task = taskById(id);
      if (task) openTaskModal(task);
    },
    'project:unblock': () => toast('ابتدا کارهای وابسته را انجام دهید', 'warn'),
  },
};
