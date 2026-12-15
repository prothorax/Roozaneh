/* برد کانبان */
import { esc, toFa, clamp } from '../util.js';
import { icon, emptyState } from '../ui.js';
import { relLabel } from '../jalali.js';
import { STATUSES, priorityOf, projectOf, taskById, setTaskStatus, emit } from '../store.js';
import { openTaskModal } from '../forms.js';

const filters = { project: 'all' };

function cardHTML(t) {
  const prj = projectOf(t.projectId);
  const pr = priorityOf(t.priority);
  const subs = t.subtasks || [];
  return `<article class="kcard" draggable="true" data-drag="${esc(t.id)}">
    <button class="kcard-title task-title-button" type="button" data-act="task:open" data-id="${esc(t.id)}">${esc(t.title)}</button>
    <div class="tmeta">
      ${prj ? `<span class="chip"><i style="background:${esc(prj.color)}"></i>${esc(prj.name)}</span>` : ''}
      ${t.due ? `<span class="chip">${icon('calendar', 11)}${esc(relLabel(t.due))}</span>` : ''}
      ${subs.length ? `<span class="chip">${icon('check', 11)}${toFa(subs.filter((x) => x.done).length)}/${toFa(subs.length)}</span>` : ''}
    </div>
    <div class="kcard-foot">
      <span class="chip" style="color:${pr.color}">${icon('flag', 11)}${pr.label}</span>
      <span class="grow"></span>
      <button class="icon-btn sm plain" data-act="board:move" data-id="${esc(t.id)}" data-dir="-1" title="مرحله قبل">${icon('chevronRight', 15)}</button>
      <button class="icon-btn sm plain" data-act="board:move" data-id="${esc(t.id)}" data-dir="1" title="مرحله بعد">${icon('chevronLeft', 15)}</button>
    </div>
  </article>`;
}

export const board = {
  id: 'board',
  title: 'برد کارها',
  icon: 'columns',

  render(s) {
    const list = s.tasks.filter((t) => filters.project === 'all' || t.projectId === filters.project);

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">برد کارها</h2>
          <p class="small muted">کارت‌ها را بکشید یا با فلش‌ها بین مرحله‌ها جابه‌جا کنید</p>
        </div>
        <button class="btn primary" data-act="app:newtask">${icon('plus', 16)} کار جدید</button>
      </div>

      <div class="row wrap" style="gap:6px">
        <button class="chip button ${filters.project === 'all' ? 'on' : ''}" data-act="board:filter" data-project="all">همه پروژه‌ها</button>
        <button class="chip button ${filters.project === '' ? 'on' : ''}" data-act="board:filter" data-project="">بدون پروژه</button>
        ${s.projects.map((p) => `<button class="chip button ${filters.project === p.id ? 'on' : ''}" data-act="board:filter" data-project="${esc(p.id)}">
          <i style="background:${esc(p.color)}"></i>${esc(p.name)}
        </button>`).join('')}
      </div>

      <div class="kanban">
        ${STATUSES.map((st) => {
          const colTasks = list.filter((t) => t.status === st.key);
          return `<div class="kcol" data-drop="${st.key}">
            <div class="kcol-head">
              <span class="dot" style="background:${st.color}"></span>
              ${st.label}
              <span class="badge">${toFa(colTasks.length)}</span>
            </div>
            <div class="kcol-body">
              ${colTasks.length ? colTasks.map(cardHTML).join('') : `<p class="tiny muted center" style="padding:14px 0">کارتی نیست</p>`}
            </div>
            <button class="btn ghost sm block" data-act="board:add" data-status="${st.key}">${icon('plus', 14)} افزودن</button>
          </div>`;
        }).join('')}
      </div>
    `;
  },

  mount(root) {
    root.querySelectorAll('[data-drag]').forEach((el) => {
      el.addEventListener('dragstart', (e) => {
        try {
          e.dataTransfer.setData('text/plain', el.dataset.drag);
          e.dataTransfer.effectAllowed = 'move';
        } catch (err) { /* مرورگر بدون پشتیبانی درگ */ }
        el.classList.add('dragging');
      });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
    });

    root.querySelectorAll('[data-drop]').forEach((col) => {
      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        col.classList.add('over');
      });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        col.classList.remove('over');
        const id = e.dataTransfer.getData('text/plain');
        if (id) setTaskStatus(id, col.dataset.drop);
      });
    });
  },

  actions: {
    'board:filter': ({ project }) => {
      filters.project = project;
      emit();
    },
    'board:move': ({ id, dir }) => {
      const t = taskById(id);
      if (!t) return;
      const i = STATUSES.findIndex((x) => x.key === t.status);
      const next = STATUSES[clamp(i + Number(dir), 0, STATUSES.length - 1)];
      if (next && next.key !== t.status) setTaskStatus(id, next.key);
    },
    'board:add': ({ status }) => openTaskModal(null, {
      status,
      projectId: filters.project !== 'all' ? filters.project : undefined,
    }),
  },
};
