/* تمرکز و تایمر پومودورو */
import { esc, toFa, sum } from '../util.js';
import { icon, bars, emptyState, toast } from '../ui.js';
import { todayIso, lastNDays, dayOfWeek, WEEKDAYS_SHORT, faDate, jalaliOf } from '../jalali.js';
import { getState, addSession, sessionsOn, taskById } from '../store.js';

const TIMER_SIZE = 224;
const TIMER_STROKE = 12;

const timer = {
  mode: 'work',
  running: false,
  remaining: 25 * 60,
  total: 25 * 60,
  taskId: '',
  handle: null,
};

function durationFor(mode, settings) {
  const mins = mode === 'work' ? Number(settings.pomodoroWork) || 25 : Number(settings.pomodoroBreak) || 5;
  return Math.max(1, Math.round(mins)) * 60;
}

function syncDuration(s) {
  if (timer.running) return;
  const d = durationFor(timer.mode, s.settings);
  if (timer.total !== d) {
    timer.total = d;
    timer.remaining = d;
  }
}

function fmt(seconds) {
  const left = Math.max(0, Math.round(seconds));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return `${toFa(mm)}:${toFa(ss)}`;
}

function paint() {
  const timeEl = document.getElementById('timerTime');
  if (!timeEl) return;
  const left = Math.max(0, timer.remaining);
  const total = timer.total || 1;
  const modeEl = document.getElementById('timerModeLabel');
  const ringEl = document.getElementById('timerRingFill');
  const label = document.getElementById('timerStartLabel');

  timeEl.textContent = fmt(left);
  if (modeEl) modeEl.textContent = timer.running ? (timer.mode === 'work' ? 'در حال تمرکز' : 'در حال استراحت') : (timer.mode === 'work' ? 'آماده تمرکز' : 'آماده استراحت');
  if (ringEl) {
    const r = (TIMER_SIZE - TIMER_STROKE) / 2;
    const c = 2 * Math.PI * r;
    ringEl.setAttribute('stroke-dashoffset', (c * (1 - left / total)).toFixed(2));
  }
  if (label) label.textContent = timer.running ? 'توقف' : (left < total ? 'ادامه' : 'شروع');
  document.title = timer.running ? `${fmt(left)} — روزانه` : 'روزانه — مدیریت کارهای روزمره';
}

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.55);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch (e) { /* صدای اعلان در دسترس نیست */ }
}

function tick() {
  if (!timer.running) return;
  timer.remaining -= 1;
  if (timer.remaining <= 0) {
    finishSession();
    return;
  }
  paint();
}

function start() {
  if (timer.running) return;
  timer.running = true;
  clearInterval(timer.handle);
  timer.handle = setInterval(tick, 1000);
  paint();
}

function pause() {
  timer.running = false;
  if (timer.handle) clearInterval(timer.handle);
  timer.handle = null;
  paint();
}

function reset() {
  pause();
  timer.remaining = timer.total;
  paint();
}

function finishSession() {
  const wasWork = timer.mode === 'work';
  const minutes = Math.round(timer.total / 60);
  const taskId = timer.taskId;
  pause();
  beep();
  if (wasWork) {
    addSession(minutes, taskId);
    toast(`${toFa(minutes)} دقیقه تمرکز ثبت شد`, 'success');
  } else {
    toast('استراحت تمام شد؛ آماده‌ای برای تمرکز بعدی؟', 'success');
  }
  const s = getState();
  timer.mode = wasWork ? 'break' : 'work';
  timer.total = durationFor(timer.mode, s.settings);
  timer.remaining = timer.total;
  paint();
}

export const focus = {
  id: 'focus',
  title: 'تمرکز',
  icon: 'timer',

  render(s) {
    syncDuration(s);
    const today = todayIso();
    const todays = sessionsOn(today);
    const todayMin = sum(todays.map((x) => x.minutes));
    const week = lastNDays(7).map((d) => ({
      label: WEEKDAYS_SHORT[dayOfWeek(d)],
      value: sum(s.sessions.filter((x) => x.date === d).map((x) => x.minutes)),
      title: `${faDate(d)} — ${sum(s.sessions.filter((x) => x.date === d).map((x) => x.minutes))} دقیقه`,
    }));
    const openTasks = s.tasks.filter((t) => t.status !== 'done').slice(0, 40);
    const r = (TIMER_SIZE - TIMER_STROKE) / 2;
    const c = 2 * Math.PI * r;
    const left = Math.max(0, timer.remaining);
    const offset = c * (1 - left / (timer.total || 1));
    const workMin = Number(s.settings.pomodoroWork) || 25;
    const breakMin = Number(s.settings.pomodoroBreak) || 5;

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">تمرکز</h2>
          <p class="small muted">جلسه‌های پومودورو ${toFa(workMin)} دقیقه‌ای با استراحت ${toFa(breakMin)} دقیقه‌ای</p>
        </div>
        <a class="btn ghost sm" href="#/settings">${icon('settings', 15)} تنظیم زمان‌ها</a>
      </div>

      <div class="focus-wrap">
        <section class="card timer-card">
          <div class="timer-mode">
            <button class="${timer.mode === 'work' ? 'on' : ''}" data-act="focus:mode" data-mode="work">تمرکز ${toFa(workMin)}′</button>
            <button class="${timer.mode === 'break' ? 'on' : ''}" data-act="focus:mode" data-mode="break">استراحت ${toFa(breakMin)}′</button>
          </div>

          <div class="ring" style="width:${TIMER_SIZE}px;height:${TIMER_SIZE}px">
            <svg width="${TIMER_SIZE}" height="${TIMER_SIZE}" viewBox="0 0 ${TIMER_SIZE} ${TIMER_SIZE}">
              <circle class="ring-bg" cx="${TIMER_SIZE / 2}" cy="${TIMER_SIZE / 2}" r="${r}" fill="none" stroke-width="${TIMER_STROKE}"/>
              <circle id="timerRingFill" class="ring-fg" cx="${TIMER_SIZE / 2}" cy="${TIMER_SIZE / 2}" r="${r}" fill="none"
                stroke-width="${TIMER_STROKE}" stroke-linecap="round"
                stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
                transform="rotate(-90 ${TIMER_SIZE / 2} ${TIMER_SIZE / 2})"/>
            </svg>
            <div class="ring-label">
              <span class="timer-time" id="timerTime">${fmt(left)}</span>
              <small id="timerModeLabel">${timer.running ? (timer.mode === 'work' ? 'در حال تمرکز' : 'در حال استراحت') : 'آماده تمرکز'}</small>
            </div>
          </div>

          <div class="timer-controls">
            <button class="btn primary" data-act="focus:toggle">
              ${icon('play', 15)}<span id="timerStartLabel">${timer.running ? 'توقف' : (left < timer.total ? 'ادامه' : 'شروع')}</span>
            </button>
            <button class="btn ghost" data-act="focus:reset">${icon('reset', 15)} بازنشانی</button>
          </div>

          <div class="field" style="width:100%;max-width:340px">
            <label class="field-label" for="focusTask">در حال تمرکز روی</label>
            <div class="select-wrap">
              <select id="focusTask">
                <option value="">— بدون کار مشخص —</option>
                ${openTasks.map((t) => `<option value="${esc(t.id)}" ${timer.taskId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}
              </select>
              ${icon('chevronDown', 16)}
            </div>
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:16px">
          <section class="card">
            <div class="card-head"><div class="card-title">${icon('chart', 16)} امروز</div></div>
            <div class="card-body">
              <div class="grid grid-2" style="gap:10px">
                <div class="stat" style="background:var(--surface-2)">
                  <span class="stat-label">دقیقه تمرکز</span>
                  <span class="stat-value">${toFa(todayMin)}</span>
                </div>
                <div class="stat" style="background:var(--surface-2)">
                  <span class="stat-label">جلسه‌ها</span>
                  <span class="stat-value">${toFa(todays.length)}</span>
                </div>
              </div>
              ${bars(week, { height: 118 })}
            </div>
          </section>

          <section class="card">
            <div class="card-head"><div class="card-title">${icon('clock', 16)} جلسه‌های امروز</div></div>
            <div class="card-body">
              ${todays.length
                ? [...todays].reverse().map((x) => {
                  const t = x.taskId ? taskById(x.taskId) : null;
                  const time = new Date(x.at);
                  const hh = String(time.getHours()).padStart(2, '0');
                  const mm = String(time.getMinutes()).padStart(2, '0');
                  return `<div class="session-row">
                    ${icon('checkCircle', 15)}
                    <span class="grow">${toFa(x.minutes)} دقیقه${t ? ` — ${esc(t.title)}` : ''}</span>
                    <span class="tiny muted">${toFa(hh)}:${toFa(mm)}</span>
                  </div>`;
                }).join('')
                : emptyState('هنوز جلسه‌ای ثبت نشده', 'تایمر را شروع کن تا اولین جلسه ثبت شود', 'timer')}
            </div>
          </section>

          <section class="card">
            <div class="card-body">
              <p class="small muted" style="margin:6px 0">
                هر جلسه تمرکز در گزارش‌ها ثبت می‌شود. بعد از پایان هر جلسه، ${toFa(breakMin)} دقیقه استراحت کن و آب بنوش.
              </p>
            </div>
          </section>
        </div>
      </div>
    `;
  },

  mount(root) {
    const sel = root.querySelector('#focusTask');
    if (sel) {
      sel.value = timer.taskId || '';
      sel.addEventListener('change', () => { timer.taskId = sel.value; });
    }
    paint();
  },

  actions: {
    'focus:toggle': () => { if (timer.running) pause(); else start(); },
    'focus:reset': () => reset(),
    'focus:mode': ({ mode }) => {
      const s = getState();
      pause();
      timer.mode = mode === 'break' ? 'break' : 'work';
      timer.total = durationFor(timer.mode, s.settings);
      timer.remaining = timer.total;
      paint();
    },
  },
};
