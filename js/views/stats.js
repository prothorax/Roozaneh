/* گزارش‌ها و آمار */
import { esc, toFa, sum, pct } from '../util.js';
import { icon, bars, donut, progress, emptyState } from '../ui.js';
import { projectRow } from '../parts.js';
import { todayIso, lastNDays, jalaliOf, faDate, dayOfWeek, WEEKDAYS_SHORT } from '../jalali.js';
import { PRIORITIES, completedOn, habitStreak, sessionsOn } from '../store.js';

function fa1(n) {
  const rounded = Math.round(Number(n) * 10) / 10;
  return toFa(String(rounded)).replace('.', '٫');
}

export const stats = {
  id: 'stats',
  title: 'گزارش‌ها',
  icon: 'chart',

  render(s) {
    const today = todayIso();
    const days14 = lastNDays(14);
    const doneSeries = days14.map((d) => ({
      label: toFa(jalaliOf(d).jd),
      value: completedOn(d).length,
      title: `${faDate(d)} — ${completedOn(d).length} کار`,
    }));
    const done14 = sum(doneSeries.map((x) => x.value));
    const doneTotal = s.tasks.filter((t) => t.status === 'done').length;
    const openTotal = s.tasks.filter((t) => t.status !== 'done').length;
    const focusTotal = sum(s.sessions.map((x) => x.minutes));
    const focusToday = sum(sessionsOn(today).map((x) => x.minutes));
    const focusWeek = lastNDays(7).map((d) => ({
      label: WEEKDAYS_SHORT[dayOfWeek(d)],
      value: sum(s.sessions.filter((x) => x.date === d).map((x) => x.minutes)),
    }));
    const openByPriority = PRIORITIES.map((p) => ({
      label: p.label,
      value: s.tasks.filter((t) => t.status !== 'done' && t.priority === p.key).length,
      color: p.color,
    }));
    const month = lastNDays(30);
    const habitRows = s.habits.map((h) => {
      const hits = month.filter((d) => h.log && h.log[d]).length;
      return { h, hits, streak: habitStreak(h), rate: pct(hits, 30) };
    }).sort((a, b) => b.rate - a.rate);
    const bestDay = doneSeries.reduce((best, x) => (x.value > best.value ? x : best), { label: '—', value: 0, title: '' });
    const bestStreak = s.habits.reduce((m, h) => Math.max(m, habitStreak(h)), 0);
    const avg = done14 / 14;

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">گزارش‌ها</h2>
          <p class="small muted">تصویر کلی از کارها، عادت‌ها و تمرکز تو</p>
        </div>
      </div>

      <div class="grid grid-stats">
        <div class="stat"><div class="stat-top"><span class="stat-label">انجام‌شده کل</span><span class="stat-icon">${icon('checkCircle', 17)}</span></div>
          <span class="stat-value">${toFa(doneTotal)}</span><span class="tiny muted">کار</span></div>
        <div class="stat"><div class="stat-top"><span class="stat-label">۱۴ روز گذشته</span><span class="stat-icon">${icon('chart', 17)}</span></div>
          <span class="stat-value">${toFa(done14)}</span><span class="tiny muted">میانگین ${fa1(avg)} در روز</span></div>
        <div class="stat info"><div class="stat-top"><span class="stat-label">تمرکز کل</span><span class="stat-icon">${icon('timer', 17)}</span></div>
          <span class="stat-value">${toFa(focusTotal)}</span><span class="tiny muted">دقیقه • امروز ${toFa(focusToday)}</span></div>
        <div class="stat"><div class="stat-top"><span class="stat-label">کارهای باز</span><span class="stat-icon">${icon('inbox', 17)}</span></div>
          <span class="stat-value">${toFa(openTotal)}</span><span class="tiny muted">در انتظار انجام</span></div>
        <div class="stat"><div class="stat-top"><span class="stat-label">پیوستگی عادت</span><span class="stat-icon">${icon('flame', 17)}</span></div>
          <span class="stat-value">${toFa(bestStreak)}</span><span class="tiny muted">روز پشت سر هم</span></div>
      </div>

      <div class="grid grid-2">
        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('chart', 16)} کارهای انجام‌شده (۱۴ روز)</div>
          </div>
          <div class="card-body">
            ${bars(doneSeries, { height: 158 })}
            <div class="row between tiny muted">
              <span>بهترین روز: ${esc(bestDay.title || '—')}</span>
              <span>مجموع: ${toFa(done14)}</span>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('filter', 16)} کارهای باز بر اساس اولویت</div>
          </div>
          <div class="card-body">
            ${openTotal ? `<div class="donut-wrap">
              ${donut(openByPriority, { centerLabel: toFa(openTotal) })}
              <div class="donut-legend">
                ${openByPriority.map((p) => `<div class="legend-item">
                  <span class="legend-dot" style="background:${p.color}"></span>
                  ${esc(p.label)}
                  <b>${toFa(p.value)}</b>
                </div>`).join('')}
              </div>
            </div>` : emptyState('همه کارها انجام شده', 'کار بازي برای تحلیل اولویت نیست', 'checkCircle')}
          </div>
        </section>
      </div>

      <div class="grid grid-2">
        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('folder', 16)} پیشرفت پروژه‌ها</div>
          </div>
          <div class="card-body">
            ${s.projects.length
              ? s.projects.map((p) => projectRow(p, s.tasks.filter((t) => t.projectId === p.id))).join('')
              : emptyState('پروژه‌ای وجود ندارد', 'کارها را در پروژه‌ها دسته‌بندی کن', 'folder')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${icon('timer', 16)} تمرکز در ۷ روز</div>
          </div>
          <div class="card-body">
            ${bars(focusWeek, { height: 130 })}
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-head">
          <div class="card-title">${icon('repeat', 16)} عملکرد عادت‌ها (۳۰ روز)</div>
        </div>
        <div class="card-body">
          ${habitRows.length ? habitRows.map(({ h, hits, streak, rate }) => `<div style="display:flex;flex-direction:column;gap:5px">
            <div class="row">
              <span class="habit-emoji" style="width:26px;height:26px;flex:0 0 26px;font-size:14px">${esc(h.icon)}</span>
              <span class="small strong grow">${esc(h.title)}</span>
              <span class="tiny muted">${toFa(hits)} روز • پیوستگی ${toFa(streak)}</span>
              <span class="badge">${toFa(rate)}٪</span>
            </div>
            ${progress(hits, 30)}
          </div>`).join('') : emptyState('عادتی ثبت نشده', 'برای دیدن عملکرد، اول یک عادت بساز', 'repeat')}
        </div>
      </section>
    `;
  },
};
