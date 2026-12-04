/* اعلان‌های درون‌برنامه: کش، شمار ناخوانده و ارسال مدیر */
import { api } from './api.js';

let items = [];
let unread = 0;
let sentItems = [];

function announce() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('roozaneh:inbox-updated', { detail: unread }));
}

export const listInbox = () => items;
export const unreadCount = () => unread;
export const listSent = () => sentItems;

export async function refreshInbox() {
  const res = await api('/notifications?limit=60');
  items = Array.isArray(res.notifications) ? res.notifications : [];
  unread = Number(res.unread) || 0;
  announce();
  return items;
}

export async function markRead(ids = []) {
  const list = ids.map(String).filter(Boolean);
  if (!list.length) return;
  await api('/notifications/read', { method: 'POST', body: { ids: list } });
  await refreshInbox();
}

export async function markAllRead() {
  await api('/notifications/read-all', { method: 'POST' });
  await refreshInbox();
}

export async function refreshSent() {
  const res = await api('/notifications/sent');
  sentItems = Array.isArray(res.notifications) ? res.notifications : [];
  return sentItems;
}

export async function sendNotification(payload) {
  const res = await api('/notifications', { method: 'POST', body: payload });
  await refreshSent();
  return res.notification;
}

export async function deleteNotification(id) {
  await api(`/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
  sentItems = sentItems.filter((item) => item.id !== id);
}

export function clearInbox() {
  items = [];
  unread = 0;
  sentItems = [];
  announce();
}
