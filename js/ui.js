/* اجزای رابط کاربری: آیکون، مودال، توست، نمودار، فرم و انتخابگر تاریخ */
import { esc, clamp, sum, toFa } from './util.js';
import { faDate, jalaliOf, todayIso, monthGrid, MONTHS, WEEKDAYS_SHORT } from './jalali.js';

const ICONS = {
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.6" cy="6" r="1.1" fill="currentColor" stroke="none"/><circle cx="3.6" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="3.6" cy="18" r="1.1" fill="currentColor" stroke="none"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16M15 4v16"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  repeat: '<path d="M17 1.5l3.5 3.5L17 8.5"/><path d="M3.5 11V9a4 4 0 014-4h13"/><path d="M7 22.5L3.5 19 7 15.5"/><path d="M20.5 13v2a4 4 0 01-4 4h-13"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 2"/><path d="M9 2.5h6"/>',
  note: '<path d="M14 2.5H6.5a2 2 0 00-2 2v15a2 2 0 002 2h11a2 2 0 002-2V8z"/><path d="M14 2.5V8h5.5"/><path d="M8 13h8M8 17h5"/>',
  target: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  chart: '<path d="M3.5 3v18h17"/><path d="M7 15.5l4-4 3 2.6 4.5-5.6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1A1.6 1.6 0 009 19.4a1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1A1.6 1.6 0 004.6 9a1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.6l2.5 2.4 4.5-5"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  chevronLeft: '<path d="M15 5l-7 7 7 7"/>',
  arrowLeft: '<path d="M19 12H5M11 19l-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14M13 5l7 7-7 7"/>',
  play: '<path d="M7 4.5l12.5 7.5L7 19.5z" fill="currentColor"/>',
  pause: '<path d="M9 4.5v15M15 4.5v15" stroke-width="2.4"/>',
  reset: '<path d="M22 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.6 9a9 9 0 0114.9-3.4L22 10"/><path d="M20.4 15a9 9 0 01-14.9 3.4L2 14"/>',
  flame: '<path d="M12 2.5c0 4-4 5-4 9a4 4 0 008 0c0-1.4-.7-2.5-.7-2.5S17 10.5 18 13.5a6 6 0 11-12 0c0-5 6-7 6-11z"/>',
  pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 6 4 4H6l4-4-1-6z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5"/><path d="M5 3h14"/>',
  sparkles: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="M18.4 15.2l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0l-7-7a2 2 0 01-.6-1.4V4a1 1 0 011-1h8.2a2 2 0 011.4.6l7 7a2 2 0 010 2.8z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>',
  folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  flag: '<path d="M4.5 21V4h11l-1 3h5l-2 5 2 5h-15"/>',
  more: '<circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.5" fill="currentColor" stroke="none"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.2h.01"/>',
  inbox: '<path d="M3 13h5l1 3h6l1-3h5"/><path d="M5.5 5h13l2 8v6h-17v-6z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 016.5 3H20v18H6.5A2.5 2.5 0 004 18.5z"/><path d="M4 18.5h16"/>',
  bolt: '<path d="M13 2L4.5 14H10l-1 8 9.5-12H13z"/>',
  coffee: '<path d="M4 8.5h13v6a5 5 0 01-5 5H9a5 5 0 01-5-5z"/><path d="M17 10h2a2.2 2.2 0 010 4h-2"/><path d="M3.5 22h14"/>',
  home: '<path d="M3.5 10.5L12 3l8.5 7.5V21H3.5z"/>',
  rocket: '<path d="M5 15c-1 3 0 5 0 5s2 1 5 0"/><path d="M9.5 14.5L7.5 12.5C7.5 6.5 12.5 2 20.5 2c0 8-4.5 13-10.5 13z"/><circle cx="15.5" cy="8.5" r="1.6"/>',
  star: '<path d="M12 3l2.9 6.2 6.6.9-4.8 4.6 1.2 6.6L12 18.1 6.1 21.3l1.2-6.6L2.5 10.1l6.6-.9z"/>',
  dot: '<circle cx="12" cy="12" r="3"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
};

export function icon(name, size = 18, cls = '') {
  const body = ICONS[name] || ICONS.dot;
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* ---------------- تم ---------------- */

export function applyTheme(settings) {
  const st = settings || {};
  const wants = st.theme || 'dark';
  const light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  const resolved = wants === 'system' ? (light ? 'light' : 'dark') : wants;
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.accent = st.accent || 'mint';
  root.dataset.fontFamily = ['vazirmatn', 'system'].includes(st.fontFamily) ? st.fontFamily : 'vazirmatn';
  const fontScale = [0.9, 1, 1.1, 1.2].includes(Number(st.fontScale)) ? Number(st.fontScale) : 1;
  const lineSpacingScale = { compact: 0.92, normal: 1, relaxed: 1.1 }[st.lineSpacing] || 1;
  root.style.setProperty('--font-scale', String(fontScale));
  root.style.setProperty('--line-height-scale', String(lineSpacingScale));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f6fb' : '#0e1015');
  // همگام‌سازی رنگ نوار وضعیت مرورگر با پس‌زمینه واقعی
  document.body.style.backgroundColor = resolved === 'light' ? '#f4f6fb' : '#0e1015';
  // نوار کنار در بعضی مرورگرها لایهٔ جدا دارد و رنگ تازه را نمی‌گیرد؛ رنگش را
  // مستقیم هم می‌نویسیم تا با تم هم‌گام بماند.
  const side = document.getElementById('sidebar');
  if (side) side.style.backgroundColor = resolved === 'light' ? '#ffffff' : '#12151d';
}

/* ---------------- توست ---------------- */

/* action: { label, onClick } — دکمه‌ای مثل «بازگردانی» کنار پیام */
export function toast(message, type = 'success', ms = 2600, action = null) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(type === 'error' || type === 'warn' ? 'alert' : 'checkCircle', 16)}<span>${esc(message)}</span>${action ? `<button type="button" class="toast-action">${esc(action.label)}</button>` : ''}`;
  root.appendChild(el);
  let timer = null;
  const dismiss = () => {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 240);
  };
  if (action) {
    el.querySelector('.toast-action').addEventListener('click', () => {
      dismiss();
      try { action.onClick(); } catch (error) { console.error(error); }
    });
  }
  timer = setTimeout(dismiss, ms);
}

/* ---------------- مودال ---------------- */

let activeModal = null;

export function openModal({ title, body, footer = '', wide = false, sheet = false, onInit, onClose }) {
  const root = document.getElementById('modal-root');
  activeModal?.close();
  const returnFocus = document.activeElement;
  const background = [document.getElementById('app'), document.getElementById('auth-root'), document.getElementById('toast-root')].filter(Boolean);
  const wrap = document.createElement('div');
  wrap.className = `modal-backdrop${sheet ? ' bottom-sheet-backdrop' : ''}`;
  wrap.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''} ${sheet ? 'bottom-sheet' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <header class="modal-head">
        <h3 id="modal-title">${esc(title || '')}</h3>
        <button class="icon-btn sm plain" data-close type="button" aria-label="بستن">${icon('x', 18)}</button>
      </header>
      <div class="modal-body">${body || ''}</div>
      ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
    </div>`;
  root.appendChild(wrap);
  const dialog = wrap.querySelector('.modal');
  dialog.tabIndex = -1;
  document.body.classList.add('modal-open');
  const activeBackground = background.filter((el) => !el.inert);
  activeBackground.forEach((el) => { el.inert = true; });

  const close = () => {
    if (!wrap.isConnected) return;
    if (activeModal && activeModal.root === wrap) activeModal = null;
    wrap.remove();
    activeBackground.forEach((el) => { el.inert = false; });
    document.body.classList.remove('modal-open');
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    if (typeof onClose === 'function') onClose();
  };

  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === wrap) close();
  });

  activeModal = { root: wrap, close };
  const focusables = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';
  wrap.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const items = [...dialog.querySelectorAll(focusables)].filter((el) => el.getClientRects().length);
    const first = items[0];
    const last = items.at(-1);
    if (!first || (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last || dialog : first || dialog).focus();
    }
  });
  dialog.focus({ preventScroll: true });
  if (typeof onInit === 'function') onInit(wrap, close);
  return activeModal;
}

export function closeModal() {
  if (activeModal) activeModal.close();
  else {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('modal-open');
  }
}

export function confirmDialog(message, { title = 'تأیید', okLabel = 'حذف', danger = true } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    openModal({
      title,
      body: `<p class="confirm-text">${esc(message)}</p>`,
      footer: `<span class="grow"></span><button class="btn ghost" data-close type="button">انصراف</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-ok type="button">${esc(okLabel)}</button>`,
      onInit(root, close) {
        root.querySelector('[data-ok]').addEventListener('click', () => {
          answered = true;
          close();
          resolve(true);
        });
      },
      onClose() { if (!answered) resolve(false); },
    });
  });
}

/* ---------------- فرم‌ها ---------------- */

function dateFieldHTML(name, value) {
  return `<div class="dp" data-dp>
    <input type="hidden" name="${esc(name)}" value="${esc(value || '')}">
    <button id="f_${esc(name)}" type="button" class="dp-face" aria-expanded="false">
      <span class="dp-val">${value ? esc(faDate(value)) : 'انتخاب تاریخ'}</span>
      ${icon('calendar', 16)}
    </button>
    <div class="dp-panel" hidden></div>
  </div>`;
}

export function initDatePickers(root) {
  root.querySelectorAll('[data-dp]').forEach((wrap) => {
    if (wrap.dataset.ready) return;
    wrap.dataset.ready = '1';
    const input = wrap.querySelector('input[type="hidden"]');
    const face = wrap.querySelector('.dp-face');
    const faceVal = wrap.querySelector('.dp-val');
    const panel = wrap.querySelector('.dp-panel');
    const startJ = jalaliOf(input.value || todayIso());
    let vy = startJ.jy;
    let vm = startJ.jm;

    const setValue = (iso) => {
      input.value = iso;
      faceVal.textContent = iso ? faDate(iso) : 'انتخاب تاریخ';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const draw = () => {
      const cells = monthGrid(vy, vm);
      panel.innerHTML = `
        <div class="dp-head">
          <button type="button" class="icon-btn sm plain" data-dp-nav="-1" aria-label="ماه قبل">${icon('chevronRight', 16)}</button>
          <strong>${MONTHS[vm - 1]} ${toFa(vy)}</strong>
          <button type="button" class="icon-btn sm plain" data-dp-nav="1" aria-label="ماه بعد">${icon('chevronLeft', 16)}</button>
        </div>
        <div class="dp-week">${WEEKDAYS_SHORT.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="dp-grid">${cells.map((c) => `<button type="button" class="dp-day ${c.inMonth ? '' : 'out'} ${c.isToday ? 'today' : ''} ${c.iso === input.value ? 'sel' : ''}" data-day="${c.iso}" ${c.inMonth ? '' : 'disabled'}>${toFa(c.jd)}</button>`).join('')}</div>
        <div class="dp-foot">
          <button type="button" class="link-btn" data-dp-today>امروز</button>
          <button type="button" class="link-btn" data-dp-clear>پاک کردن</button>
        </div>`;
    };

    const setExpanded = (expanded, restoreFocus = false) => {
      panel.hidden = !expanded;
      face.setAttribute('aria-expanded', String(expanded));
      if (restoreFocus) face.focus({ preventScroll: true });
    };
    face.addEventListener('click', () => {
      const expanded = panel.hidden;
      if (expanded) draw();
      setExpanded(expanded);
    });

    wrap.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-dp-nav]');
      if (nav) {
        const dir = Number(nav.dataset.dpNav);
        vm += dir;
        if (vm > 12) { vm = 1; vy += 1; }
        if (vm < 1) { vm = 12; vy -= 1; }
        draw();
        return;
      }
      const day = e.target.closest('[data-day]');
      if (day && !day.disabled) { setValue(day.dataset.day); setExpanded(false, true); return; }
      if (e.target.closest('[data-dp-today]')) { setValue(todayIso()); setExpanded(false, true); return; }
      if (e.target.closest('[data-dp-clear]')) { setValue(''); setExpanded(false, true); }
    });
  });
}

function fieldHTML(f) {
  const v = f.value ?? '';
  const id = `f_${f.name}`;
  /* انواعی که یک کنترل تک دارند برچسب واقعی می‌گیرند؛ گروه‌ها با aria-labelledby معرفی می‌شوند. */
  const single = !['chips', 'color', 'check'].includes(f.type);
  const label = single
    ? `<label class="field-label" for="${id}">${esc(f.label)}</label>`
    : `<span class="field-label" id="fl_${esc(f.name)}">${esc(f.label)}</span>`;
  const group = single ? '' : ` role="group" aria-labelledby="fl_${esc(f.name)}"`;
  let control = '';
  switch (f.type) {
    case 'textarea':
      control = `<textarea id="${id}" name="${esc(f.name)}" rows="${f.rows || 3}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`;
      break;
    case 'select':
      control = `<div class="select-wrap"><select id="${id}" name="${esc(f.name)}">${(f.options || []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${icon('chevronDown', 16)}</div>`;
      break;
    case 'date':
      control = dateFieldHTML(f.name, v);
      break;
    case 'time':
      control = `<input id="${id}" type="time" name="${esc(f.name)}" value="${esc(v)}" dir="ltr">`;
      break;
    case 'number':
      control = `<input id="${id}" type="number" name="${esc(f.name)}" value="${esc(v)}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step ?? 1}" inputmode="numeric">`;
      break;
    case 'chips':
      control = `<div class="chips"${group}>${(f.options || []).map((o) => `<label class="chip-radio"><input type="radio" name="${esc(f.name)}" value="${esc(o.value)}" ${String(o.value) === String(v) ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>`;
      break;
    case 'color':
      control = `<div class="swatches"${group}>${(f.options || []).map((c) => `<label class="swatch" style="--c:${esc(c)}"><input type="radio" name="${esc(f.name)}" value="${esc(c)}" ${c === v ? 'checked' : ''}><span></span></label>`).join('')}</div>`;
      break;
    case 'check':
      control = `<div${group}><label class="toggle"><input type="checkbox" name="${esc(f.name)}" ${v ? 'checked' : ''}><span class="track"></span><span class="small muted">${esc(f.text || '')}</span></label></div>`;
      break;
    default:
      control = `<input id="${id}" type="text" name="${esc(f.name)}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}" ${f.autofocus ? 'autofocus' : ''}>`;
  }
  return `<div class="field ${f.full ? 'full' : ''}">${label}${control}</div>`;
}

export function formModal({ title, fields = [], submitLabel = 'ذخیره', onSubmit, wide = false, extra = '', footerExtra = '', hint = '' }) {
  const body = `<form class="form-grid" data-form novalidate>
      ${fields.map(fieldHTML).join('')}
      ${extra ? `<div class="form-extra">${extra}</div>` : ''}
      ${hint ? `<p class="form-hint">${esc(hint)}</p>` : ''}
    </form>`;
  return openModal({
    title,
    wide,
    body,
    footer: `${footerExtra}<span class="grow"></span>
      <button class="btn ghost" data-close type="button">انصراف</button>
      <button class="btn primary" data-submit type="button">${esc(submitLabel)}</button>`,
    onInit(root, close) {
      initDatePickers(root);
      const form = root.querySelector('[data-form]');
      const btn = root.querySelector('[data-submit]');
      const submit = async () => {
        const data = {};
        new FormData(form).forEach((val, key) => { data[key] = val; });
        const missing = fields.find((f) => f.required && !String(data[f.name] || '').trim());
        if (missing) {
          toast(`«${missing.label}» را وارد کنید`, 'warn');
          const el = form.querySelector(`[name="${missing.name}"]`);
          if (el && el.focus) el.focus();
          return;
        }
        btn.disabled = true;
        try {
          const result = await onSubmit(data, { close, root, form });
          if (result !== false) close();
        } catch (err) {
          console.error(err);
          toast('ذخیره نشد؛ دوباره تلاش کنید', 'error');
          btn.disabled = false;
        }
      };
      btn.addEventListener('click', submit);
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
      const first = form.querySelector('input[type="text"]');
      if (first) setTimeout(() => first.focus(), 60);
    },
  });
}

/* ---------------- نمودارها ---------------- */

export function ring(value, { size = 120, stroke = 10, label = '', sub = '' } = {}) {
  const p = clamp(value, 0, 100);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - p / 100);
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
      <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring-label">${label}${sub ? `<small>${sub}</small>` : ''}</div>
  </div>`;
}

export function bars(items, { height = 150 } = {}) {
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  return `<div class="bars" style="height:${height}px">
    ${items.map((i) => {
      const v = Number(i.value) || 0;
      const h = v ? Math.max(8, Math.round((v / max) * 100)) : 0;
      return `<div class="bar-col" title="${esc(i.title || `${i.label}: ${toFa(v)}`)}">
        <span class="bar-value">${v ? toFa(v) : ''}</span>
        <div class="bar-track"><div class="bar-fill ${v ? '' : 'zero'}" style="height:${h}%"></div></div>
        <span class="bar-label">${esc(i.label)}</span>
      </div>`;
    }).join('')}
  </div>`;
}

export function donut(items, { size = 132, stroke = 14, centerLabel = '' } = {}) {
  const total = sum(items.map((i) => Number(i.value) || 0)) || 1;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const segs = items.filter((i) => Number(i.value) > 0).map((i) => {
    const frac = (Number(i.value) || 0) / total;
    const dash = Math.max(frac * c - 3, 0.5);
    const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${i.color}" stroke-width="${stroke}"
      stroke-linecap="round" stroke-dasharray="${dash.toFixed(2)} ${(c - dash).toFixed(2)}"
      stroke-dashoffset="${(-acc * c).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    acc += frac;
    return seg;
  }).join('');
  return `<div class="donut" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"/>
      ${segs}
    </svg>
    <div class="donut-label">${centerLabel || toFa(total)}<small>مورد</small></div>
  </div>`;
}

export function progress(value, max) {
  const p = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
  return `<div class="progress"><span style="width:${p.toFixed(1)}%"></span></div>`;
}

export function emptyState(text, sub = '', iconName = 'inbox') {
  return `<div class="empty">
    <div class="empty-icon">${icon(iconName, 22)}</div>
    <strong>${esc(text)}</strong>
    ${sub ? `<span class="small">${esc(sub)}</span>` : ''}
  </div>`;
}
