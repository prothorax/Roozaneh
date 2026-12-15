/* یادداشت‌ها */
import { esc, toFa, truncate } from '../util.js';
import { icon, emptyState, toast } from '../ui.js';
import { isoOf, faDate } from '../jalali.js';
import { getState, deleteNote, updateNote, emit } from '../store.js';
import { openNoteModal } from '../forms.js';
import { confirmDialog } from '../ui.js';

const view = { q: '' };

function matchesNote(n) {
  const q = view.q.trim().toLowerCase();
  if (!q) return true;
  return `${n.title} ${n.body}`.toLowerCase().includes(q);
}

export const notes = {
  id: 'notes',
  title: 'یادداشت‌ها',
  icon: 'note',

  render(s) {
    const list = s.notes.filter(matchesNote);
    const pinned = list.filter((n) => n.pinned).sort((a, b) => b.updatedAt - a.updatedAt);
    const rest = list.filter((n) => !n.pinned).sort((a, b) => b.updatedAt - a.updatedAt);
    const ordered = [...pinned, ...rest];

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">یادداشت‌ها</h2>
          <p class="small muted">${toFa(s.notes.length)} یادداشت • ${toFa(pinned.length)} سنجاق‌شده</p>
        </div>
        <button class="btn primary" data-act="note:new">${icon('plus', 16)} یادداشت جدید</button>
      </div>

      <div class="filters">
        <div class="search-box grow">
          ${icon('search', 16)}
          <input id="noteSearch" type="text" placeholder="جست‌وجو در یادداشت‌ها…" value="${esc(view.q)}" autocomplete="off">
        </div>
      </div>

      ${ordered.length ? `<div class="note-grid">
        ${ordered.map((n) => `<div class="note-card" style="--note-c:${esc(n.color)}" data-act="note:open" data-id="${esc(n.id)}">
          <div class="row">
            <button class="note-title grow note-title-button" type="button" data-act="note:open" data-id="${esc(n.id)}">${esc(n.title)}</button>
            ${n.pinned ? `<span class="pin-flag">${icon('pin', 14)}</span>` : ''}
          </div>
          <p class="note-body">${esc(truncate(n.body, 150)) || '<span class="tiny">بدون متن</span>'}</p>
          <div class="note-meta">
            <span>${faDate(isoOf(new Date(n.updatedAt)))}</span>
            <span class="grow"></span>
            <button class="icon-btn sm plain" data-act="note:pin" data-id="${esc(n.id)}" aria-label="${n.pinned ? 'برداشتن سنجاق' : 'سنجاق'}" title="سنجاق">${icon('pin', 14)}</button>
            <button class="icon-btn sm plain" data-act="note:delete" data-id="${esc(n.id)}" aria-label="حذف یادداشت" title="حذف">${icon('trash', 14)}</button>
          </div>
        </div>`).join('')}
      </div>` : emptyState('یادداشتی نیست', 'ایده‌ها، فهرست‌ها و نکته‌های مهم را اینجا بنویس', 'note')}
    `;
  },

  mount(root) {
    const search = root.querySelector('#noteSearch');
    if (search) search.addEventListener('input', () => { view.q = search.value; emit(); });
  },

  actions: {
    'note:new': () => openNoteModal(),
    'note:open': ({ id }) => {
      const n = getState().notes.find((x) => x.id === id);
      if (n) openNoteModal(n);
    },
    'note:pin': ({ id }) => {
      const n = getState().notes.find((x) => x.id === id);
      if (n) updateNote(id, { pinned: !n.pinned });
    },
    'note:delete': async ({ id }) => {
      const n = getState().notes.find((x) => x.id === id);
      if (!n) return;
      if (await confirmDialog(`یادداشت «${n.title}» حذف شود؟`)) {
        deleteNote(id);
        toast('یادداشت حذف شد');
      }
    },
  },
};
