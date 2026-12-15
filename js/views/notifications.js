/* مرکز اعلان‌ها: فعالیت‌های حساب + پیام‌های سیستم و مدیر */
import { esc, toFa } from '../util.js';
import { icon, emptyState, toast } from '../ui.js';
import { todayIso, addDays, dayOfWeek, faDate, isoOf } from '../jalali.js';
import {
  getState, emit, isBlocked, upcomingReminders, habitWeekCount,
} from '../store.js';
import { currentAccess, listReceipts } from '../subscriptions.js';
import {
  listInbox, unreadCount, markRead, markAllRead, refreshInbox,
} from '../inbox.js';

const DISMISS_KEY = 'roozaneh.activity.dismissed.v1';
const DAY_MS = 24 * 60 * 60 * 1000;

function dismissedKeys() {
  try {
    const saved = JSON.parse(localStorage.getItem(DISMISS_KEY) || 'null');
    if (!saved || saved.day !== todayIso() || !Array.isArray(saved.keys)) return new Set();
    return new Set(saved.keys);
  } catch { return new Set(); }
}

function dismissActivity(key) {
  const keys = [...dismissedKeys(), key];
  try {
    localStorage.setItem(DISMISS_KEY, JSON.stringify({ day: todayIso(), keys }));
  } catch { /* ذخیرهٔ محلی اختیاری است */ }
}

function restoreActivities() {
  try { localStorage.removeItem(DISMISS_KEY); } catch { /* ignore */ }
}

function timeAgo(timestamp) {
  const value = Number(timestamp) || 0;
  if (!value) return '';
  const diff = Date.now() - value;
  if (diff < 0) return faDate(isoOf(new Date(value)));
  if (diff < 60000) return 'همین حالا';
  if (diff < 3600000) return `${toFa(Math.round(diff / 60000))} دقیقه پیش`;
  if (diff < DAY_MS) return `${toFa(Math.round(diff / 3600000))} ساعت پیش`;
  if (diff < 7 * DAY_MS) return `${toFa(Math.round(diff / DAY_MS))} روز پیش`;
  return faDate(isoOf(new Date(value)));
}

function kindIcon(kind) {
  if (kind === 'billing') return 'star';
  if (kind === 'reminder') return 'clock';
  if (kind === 'admin') return 'sparkles';
  return 'inbox';
}

/* فعالیت‌های لازم حساب که از داده‌های خود کاربر ساخته می‌شوند. */
function buildActivities(s, context) {
  const today = todayIso();
  const out = [];
  const open = s.tasks.filter((task) => task.status !== 'done');

  const overdue = open.filter((task) => task.due && task.due < today);
  if (overdue.length) {
    out.push({
      key: 'overdue',
      level: 'danger',
      icon: 'alert',
      title: `${toFa(overdue.length)} کار عقب‌افتاده`,
      detail: overdue.slice(0, 3).map((task) => task.title).join('، '),
      href: '#/tasks',
      action: 'دیدن کارها',
    });
  }

  const dueToday = open.filter((task) => task.due === today);
  if (dueToday.length) {
    out.push({
      key: 'today',
      level: 'info',
      icon: 'calendar',
      title: `${toFa(dueToday.length)} کار برای امروز`,
      detail: dueToday.slice(0, 3).map((task) => task.title).join('، '),
      href: '#/tasks',
      action: 'شروع کردن',
    });
  }

  const reminders = upcomingReminders(48 * 60 * 60 * 1000).slice(0, 3);
  if (reminders.length) {
    out.push({
      key: 'reminders',
      level: 'info',
      icon: 'clock',
      title: `${toFa(reminders.length)} یادآوری نزدیک`,
      detail: reminders
        .map((task) => `${task.title} — ${faDate(task.due)}${task.time ? ` ساعت ${toFa(task.time)}` : ''}`)
        .join('؛ '),
      href: '#/tasks',
      action: 'بررسی',
    });
  }

  const blocked = open.filter((task) => isBlocked(task));
  if (blocked.length) {
    out.push({
      key: 'blocked',
      level: 'warn',
      icon: 'layers',
      title: `${toFa(blocked.length)} کار مسدود`,
      detail: blocked.slice(0, 3).map((task) => task.title).join('، '),
      href: '#/projects',
      action: 'وابستگی‌ها',
    });
  }

  const projects = s.projects.filter((project) => project.status !== 'done' && project.deadline);
  const lateProjects = projects.filter((project) => project.deadline < today);
  if (lateProjects.length) {
    out.push({
      key: 'projectLate',
      level: 'danger',
      icon: 'folder',
      title: `مهلت ${toFa(lateProjects.length)} پروژه گذشته`,
      detail: lateProjects.map((project) => project.name).join('، '),
      href: '#/projects',
      action: 'دیدن پروژه‌ها',
    });
  }
  const soonProjects = projects.filter((project) => project.deadline >= today && project.deadline <= addDays(today, 7));
  if (soonProjects.length) {
    out.push({
      key: 'projectSoon',
      level: 'warn',
      icon: 'folder',
      title: `${toFa(soonProjects.length)} پروژه با مهلت نزدیک`,
      detail: soonProjects.map((project) => `${project.name} (${faDate(project.deadline)})`).join('، '),
      href: '#/projects',
      action: 'دیدن پروژه‌ها',
    });
  }

  const slotsLeft = 6 - dayOfWeek(today) + 1;
  const habitsAtRisk = s.habits.filter((habit) => {
    if (habit.log && habit.log[today]) return false;
    const left = habit.target - habitWeekCount(habit);
    return left > 0 && left >= slotsLeft;
  });
  if (habitsAtRisk.length) {
    out.push({
      key: 'habits',
      level: 'warn',
      icon: 'repeat',
      title: `${toFa(habitsAtRisk.length)} عادت در خطر`,
      detail: `${habitsAtRisk.slice(0, 3).map((habit) => habit.title).join('، ')} — برای رسیدن به هدف هفتگی امروز ثبت کنید.`,
      href: '#/habits',
      action: 'ثبت عادت',
    });
  }

  const access = currentAccess();
  if (access.account && access.account.role !== 'admin') {
    if (!access.subscription && access.required) {
      out.push({
        key: 'noSubscription',
        level: 'danger',
        icon: 'star',
        title: 'اشتراک فعالی ندارید',
        detail: 'برای استفاده از همهٔ بخش‌ها یک پلن بخرید و فیش را ارسال کنید.',
        href: '#/subscription',
        action: 'خرید اشتراک',
      });
    } else if (access.subscription) {
      const days = Math.ceil((access.subscription.expiresAt - Date.now()) / DAY_MS);
      if (days <= 7) {
        out.push({
          key: 'subscriptionSoon',
          level: 'warn',
          icon: 'star',
          title: days > 0 ? `${toFa(days)} روز تا پایان اشتراک` : 'اشتراک شما تمام شده',
          detail: `پلن ${access.subscription.planName}`,
          href: '#/subscription',
          action: 'تمدید',
        });
      }
    }
  }

  if (context && context.profile && context.profile.role === 'admin') {
    const pending = listReceipts().filter((receipt) => receipt.status === 'pending').length;
    if (pending) {
      out.push({
        key: 'pendingReceipts',
        level: 'warn',
        icon: 'inbox',
        title: `${toFa(pending)} فیش در انتظار بررسی`,
        detail: 'فیش‌های واریزی کاربران را تأیید یا رد کنید.',
        href: '#/admin',
        action: 'بررسی فیش‌ها',
      });
    }
  }

  return out;
}

function activityHTML(item) {
  return `<article class="notif level-${esc(item.level)}">
    <span class="notif-icon">${icon(item.icon, 16)}</span>
    <div class="notif-body">
      <div class="notif-head"><strong>${esc(item.title)}</strong></div>
      ${item.detail ? `<p class="small">${esc(item.detail)}</p>` : ''}
      <div class="row" style="gap:8px;margin-top:6px">
        <a class="btn ghost sm" href="${esc(item.href)}">${esc(item.action || 'دیدن')}</a>
      </div>
    </div>
    <button class="icon-btn sm plain notif-dismiss" type="button" data-act="notif:dismiss" data-key="${esc(item.key)}" aria-label="پنهان کردن">${icon('x', 15)}</button>
  </article>`;
}

function notificationHTML(item) {
  return `<article class="notif level-${esc(item.level)} ${item.read ? 'read' : 'unread'}">
    <span class="notif-icon">${icon(kindIcon(item.kind), 16)}</span>
    <div class="notif-body">
      <div class="notif-head">
        <strong>${esc(item.title)}</strong>
        <span class="tiny muted">${esc(timeAgo(item.createdAt))}</span>
      </div>
      ${item.body ? `<p class="small">${esc(item.body)}</p>` : ''}
      ${(item.url || !item.read) ? `<div class="row" style="gap:8px;margin-top:6px">
        ${item.url ? `<a class="btn ghost sm" href="${esc(item.url)}">دیدن</a>` : ''}
        ${!item.read ? `<button class="link-btn" type="button" data-act="notif:read" data-id="${esc(item.id)}">خوانده شد</button>` : ''}
      </div>` : ''}
    </div>
    ${!item.read ? '<span class="notif-dot" aria-hidden="true"></span>' : ''}
  </article>`;
}

export const notifications = {
  id: 'notifications',
  title: 'اعلان‌ها',
  icon: 'inbox',

  render(s, context = {}) {
    const hidden = dismissedKeys();
    const activities = buildActivities(s, context).filter((item) => !hidden.has(item.key));
    const messages = listInbox();
    const unread = unreadCount();

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">اعلان‌ها</h2>
          <p class="small muted">${unread ? `${toFa(unread)} اعلان خوانده‌نشده` : 'همهٔ اعلان‌ها خوانده شده‌اند'}${activities.length ? ` • ${toFa(activities.length)} فعالیت نیازمند توجه` : ''}</p>
        </div>
        ${context.preview ? '' : `<div class="row" style="gap:6px">
          <button class="btn ghost sm" type="button" data-act="notif:refresh">${icon('reset', 15)} تازه‌سازی</button>
          ${unread ? `<button class="btn primary sm" type="button" data-act="notif:readAll">${icon('check', 15)} خواندن همه</button>` : ''}
        </div>`}
      </div>

      <section class="card">
        <div class="card-head">
          <div class="card-title">${icon('bolt', 16)} فعالیت‌های حساب</div>
          <div class="card-actions"><span class="chip">${toFa(activities.length)} مورد</span></div>
        </div>
        <div class="card-body">
          ${activities.length
    ? `<div class="notif-list">${activities.map(activityHTML).join('')}</div>`
    : emptyState('همه‌چیز مرتب است', 'کار عقب‌افتاده، کار مسدود یا مهلت نزدیکی نمانده است.', 'checkCircle')}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div class="card-title">${icon('inbox', 16)} اعلان‌های دریافتی</div>
          <div class="card-actions">${unread ? `<span class="chip warn">${toFa(unread)} ناخوانده</span>` : '<span class="chip good">خوانده‌شده</span>'}</div>
        </div>
        <div class="card-body">
          ${messages.length
    ? `<div class="notif-list">${messages.map(notificationHTML).join('')}</div>`
    : emptyState('اعلانی نیامده', 'یادآوری کارها، تغییر وضعیت اشتراک و پیام‌های مدیر اینجا نمایش داده می‌شوند.', 'inbox')}
        </div>
      </section>
    `;
  },

  actions: {
    'notif:refresh': async () => {
      await refreshInbox();
      toast('اعلان‌ها به‌روز شد');
      emit();
    },
    'notif:read': async ({ id }) => {
      await markRead([id]);
      emit();
    },
    'notif:readAll': async () => {
      await markAllRead();
      toast('همهٔ اعلان‌ها خوانده شد');
      emit();
    },
    'notif:dismiss': ({ key }) => {
      if (!key) return;
      dismissActivity(key);
      emit();
    },
    'notif:restore': () => {
      restoreActivities();
      toast('فعالیت‌های پنهان‌شده بازگشتند');
      emit();
    },
  },
};
