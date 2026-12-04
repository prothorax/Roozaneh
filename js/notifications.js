/* اعلان‌ها: اجازهٔ نمایش، عضویت Web Push و یادآوری درون‌برنامه‌ای */
import { api } from './api.js';
import { getState } from './store.js';
import { toast } from './ui.js';

const FIRED_KEY = 'roozaneh.reminders.fired.v1';
let watchTimer = null;

export function notificationsSupported() {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window;
}

export function notificationPermission() {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function activeRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  try {
    return await navigator.serviceWorker.register('./sw.js');
  } catch (error) {
    console.warn('ثبت سرویس‌ورکر ناموفق بود', error);
    return null;
  }
}

export async function enableNotifications() {
  if (!notificationsSupported()) throw new Error('این مرورگر اعلان‌های برنامه را پشتیبانی نمی‌کند.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('اجازهٔ اعلان داده نشد؛ از تنظیمات مرورگر اجازه بدهید.');
  const registration = await activeRegistration();
  if (!registration || !registration.pushManager) throw new Error('ثبت سرویس‌ورکر ممکن نشد؛ صفحه را دوباره باز کنید.');
  const config = await api('/push/key');
  if (!config.key) throw new Error('اعلان‌های سرور فعال نیست؛ بعداً تلاش کنید.');
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.key),
    });
  }
  await api('/push/subscribe', { method: 'POST', body: { subscription: subscription.toJSON() } });
  return true;
}

export async function disableNotifications() {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = registration && registration.pushManager
    ? await registration.pushManager.getSubscription()
    : null;
  if (subscription) {
    try { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: subscription.endpoint } }); } catch { /* ignore */ }
    await subscription.unsubscribe().catch(() => {});
  }
  return true;
}

/* ---------------- یادآوری درون‌برنامه‌ای ---------------- */

function firedSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FIRED_KEY) || '[]'));
  } catch { return new Set(); }
}

function saveFired(set) {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify([...set].slice(-300)));
  } catch { /* ignore */ }
}

function withinQuietHours(settings, date = new Date()) {
  if (!settings || settings.quietHours !== true) return false;
  const toMinutes = (value) => {
    const [h, m] = String(value || '0:0').split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const now = date.getHours() * 60 + date.getMinutes();
  const start = toMinutes(settings.quietStart || '22:00');
  const end = toMinutes(settings.quietEnd || '07:00');
  return start <= end ? now >= start && now < end : now >= start || now < end;
}

async function showNotification(title, body, tag) {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration || !registration.showNotification) return false;
  await registration.showNotification(title, {
    body,
    tag,
    badge: './favicon.png',
    icon: './favicon.png',
    dir: 'rtl',
    lang: 'fa',
    data: { url: './#/tasks' },
  });
  return true;
}

export async function checkReminders() {
  const settings = getState().settings;
  if (settings.remindersEnabled === false) return;
  if (withinQuietHours(settings)) return;
  const now = Date.now();
  const fired = firedSet();
  let changed = false;
  const due = getState().tasks.filter((task) => task.status !== 'done'
    && task.remindAt > 0
    && task.remindAt <= now
    && now - task.remindAt < 45 * 60 * 1000
    && !fired.has(task.id));
  for (const task of due) {
    let shown = false;
    if (notificationPermission() === 'granted') {
      try { shown = await showNotification('یادآوری کار', task.title, `task-${task.id}`); } catch { shown = false; }
    }
    if (!shown) toast(`یادآوری: ${task.title}`, 'warn', 6000);
    fired.add(task.id);
    changed = true;
  }
  if (changed) saveFired(fired);
}

export function startReminderWatch() {
  if (watchTimer) return;
  const run = () => { checkReminders().catch(() => {}); };
  setTimeout(run, 5000);
  watchTimer = setInterval(run, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
}

export function stopReminderWatch() {
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = null;
}
