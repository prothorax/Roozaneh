/* داشبورد */
import { esc, toFa, sum, pct } from '../util.js';
import { icon, ring, bars, progress, emptyState } from '../ui.js';
import { taskRow, statCard, projectRow } from '../parts.js';
import { todayIso, faDate, dayOfWeek, WEEKDAYS, WEEKDAYS_SHORT, lastNDays, jalaliOf, relLabel } from '../jalali.js';
import { completedOn, habitWeekCount, sortTasks, sessionsOn } from '../store.js';
import { openTaskModal } from '../forms.js';

export const dashboard = {
  id: 'dashboard',
  title: 'داشبورد',
  icon: 'grid',

  render(s) {
    const today = todayIso();
    const todays = s.tasks.filter((t) => t.due === today);
    const doneToday = todays.filter((t) => t.status === 'done');
    const openToday = sortTasks(todays.filter((t) => t.status !== 'done'));
    const late = s.tasks.filter((t) => t.status !== 'done' && t.due && t.due < today);
    const openAll = s.tasks.filter((t) => t.status !== 'done');
    const habitsDone = s.habits.filter((h) => h.log && h.log[today]);
    const focusMin = sum(sessionsOn(today).map((x) => x.minutes));
    const heroPct = pct(doneToday.length, todays.length);
    const week = lastNDays(7).map((d) => ({
      label: WEEKDAYS_SHORT[dayOfWeek(d)],
      value: completedOn(d).length,
      title: `${faDate(d)} — ${completedOn(d).length} کار`,
    }));

    const hour = new Date().getHours();
    const greet = hour < 12 ? 'صبح بخیر' : hour < 17 ? 'ظهر بخیر' : hour < 20 ? 'عصر بخیر' : 'شب بخیر';
    const recentNotes = [...s.notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3);

    return `
      <section class="hero">
        <div class="hero-main">
          <p class="hero-eyebrow">${icon('calendar', 13)} ${WEEKDAYS[dayOfWeek(today)]}، ${faDate(today)}</p>
          <h2>${greet}${s.settings.name ? `، ${esc(s.settings.name)}` : ''}</h2>
          <p>${todays.length
            ? `${toFa(doneToday.length)} از ${toFa(todays.length)} کار امروز انجام شده است.`
            : 'برای امروز کاری ثبت نشده؛ یک کار تازه اضافه کن.'}</p>
          <div class="hero-actions">
            <button class="btn primary" data-act="app:newtask">${icon('plus', 16)} کار جدید</button>
            <a class="btn ghost" href="#/focus">${icon('timer', 16)} شروع تمرکز</a>
          </div>
        </div>
        <div class="hero-ring">
          ${ring(heroPct, { size: 118, stroke: 9, label: `${toFa(heroPct)}٪`, sub: 'پیشرفت امروز' })}
        </div>
      </section>

      <div class="grid grid-stats">
        ${statCard({ label: 'کارهای باز', value: toFa(openAll.length), iconName: 'inbox' })}
        ${statCard({ label: 'انجام‌شده امروز', value: toFa(doneToday.length), iconName: 'checkCircle', hint: `${toFa(todays.length)} کار برای امروز` })}
        ${statCard({ label: 'عقب‌افتاده', value: toFa(late.length), iconName: 'alert', tone: late.length ? 'danger' : '' })}
        ${statCard({ label: 'عادت‌های امروز', value: `${toFa(habitsDone.length)}/${toFa(s.habits.length)}`, iconName: 'repeat' })}
        ${statCard({ label: 'تمرکز امروز', value: `${toFa(focusMin)}<small class="tiny muted"> دقیقه</small>`, iconName: 'timer', tone: 'info' })}
      </div>

      <div class="grid grid-2">
        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('list', 16)} کارهای امروز</div>
            <div class="card-actions">
              <button class="icon-btn sm" data-act="app:newtask" aria-label="کار جدید">${icon('plus', 16)}</button>
            </div>
          </div>
          <div class="card-body">
            ${openToday.length
              ? openToday.slice(0, 7).map(taskRow).join('')
              : (todays.length
                ? emptyState('همه کارهای امروز انجام شده', 'برای امروز کاری نمانده؛ فردا را نگاه کن', 'checkCircle')
                : emptyState('برای امروز کاری ثبت نشده', 'یک کار تازه برای امروز بساز', 'inbox'))}
            ${openToday.length > 7 ? `<a class="link-btn" href="#/tasks" style="align-self:flex-start">${toFa(openToday.length - 7)} کار دیگر…</a>` : ''}
          </div>
          <div class="card-foot">
            <a class="link-btn" href="#/tasks">همه کارها</a>
            <span class="grow"></span>
            ${late.length ? `<span class="chip danger">${toFa(late.length)} عقب‌افتاده</span>` : ''}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('repeat', 16)} عادت‌های امروز</div>
            <div class="card-actions"><a class="link-btn" href="#/habits">مدیریت</a></div>
          </div>
          <div class="card-body">
            ${s.habits.length
              ? s.habits.map((h) => {
                const on = !!(h.log && h.log[today]);
                return `<div class="row" style="padding:4px 0">
                  <div class="habit-emoji">${esc(h.icon)}</div>
                  <div class="grow">
                    <div class="small strong">${esc(h.title)}</div>
                    <div class="tiny muted">${toFa(habitWeekCount(h))} از ${toFa(h.target)} روز این هفته</div>
                  </div>
                  <button class="tcheck ${on ? 'on' : ''}" data-act="habit:toggle" data-id="${esc(h.id)}" data-date="${today}" aria-label="ثبت عادت">
                    ${on ? icon('check', 13) : ''}
                  </button>
                </div>`;
              }).join('')
              : emptyState('هنوز عادتی نساخته‌ای', 'با ساختن عادت، پیوستگی روزانه‌ات را ببین', 'repeat')}
          </div>
        </section>
      </div>

      <div class="grid grid-2">
        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('chart', 16)} کارهای انجام‌شده در ۷ روز</div>
          </div>
          <div class="card-body">
            ${bars(week, { height: 132 })}
            <div class="row between tiny muted">
              <span>مجموع هفته: ${toFa(sum(week.map((w) => w.value)))} کار</span>
              <a class="link-btn" href="#/stats">گزارش کامل</a>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('target', 16)} اهداف</div>
            <div class="card-actions"><a class="link-btn" href="#/goals">همه</a></div>
          </div>
          <div class="card-body">
            ${s.goals.length
              ? s.goals.slice(0, 4).map((g) => `<div style="display:flex;flex-direction:column;gap:5px">
                  <div class="row">
                    <span class="small strong grow">${esc(g.title)}</span>
                    <span class="tiny muted">${toFa(g.progress)}/${toFa(g.target)}</span>
                  </div>
                  ${progress(g.progress, g.target)}
                </div>`).join('')
              : emptyState('هدفی ثبت نشده', 'هدف‌های بلندمدت را تعریف کن', 'target')}
          </div>
        </section>
      </div>

      <div class="grid grid-2">
        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('note', 16)} یادداشت‌های اخیر</div>
            <div class="card-actions"><a class="link-btn" href="#/notes">همه</a></div>
          </div>
          <div class="card-body">
            ${recentNotes.length
              ? recentNotes.map((n) => `<div class="row" style="padding:5px 0;cursor:pointer" data-act="note:open" data-id="${esc(n.id)}">
                  <span class="legend-dot" style="background:${esc(n.color)}"></span>
                  <span class="small grow">${esc(n.title)}</span>
                  ${n.pinned ? `<span class="pin-flag">${icon('pin', 14)}</span>` : ''}
                </div>`).join('')
              : emptyState('یادداشتی نیست', 'ایده‌ها و نکته‌ها را ثبت کن', 'note')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('folder', 16)} پروژه‌ها</div>
            <div class="card-actions"><a class="link-btn" href="#/settings">مدیریت</a></div>
          </div>
          <div class="card-body">
            ${s.projects.length
              ? s.projects.map((p) => projectRow(p, s.tasks.filter((t) => t.projectId === p.id))).join('')
              : emptyState('پروژه‌ای ساخته نشده', 'کارها را در پروژه‌ها دسته‌بندی کن', 'folder')}
          </div>
        </section>
      </div>
    `;
  },
};
