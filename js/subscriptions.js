/* اشتراک‌ها: پلن‌ها، فیش‌های کارت به کارت و فعال‌سازی روی سرور */
import { toFa } from './util.js';
import { faDate, isoOf } from './jalali.js';
import { api } from './api.js';
import {
  assertAdmin, currentAccountRecord, getAppSettings, setSessionUser,
} from './auth.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_RECEIPT_CHARS = 420 * 1024;

let plans = [];
let ownReceipts = [];
let everyReceipt = [];

export const RECEIPT_LABELS = { pending: 'در انتظار بررسی', approved: 'تأیید شد', rejected: 'رد شد' };
export const RECEIPT_TONES = { pending: 'warn', approved: 'good', rejected: 'danger' };

export function formatToman(amount) {
  const grouped = String(Math.round(Number(amount) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return `${toFa(grouped)} تومان`;
}

export function formatDay(timestamp) {
  if (!timestamp) return '';
  return faDate(isoOf(new Date(Number(timestamp) || Date.now())));
}

export function isActive(subscription) {
  return Boolean(subscription) && Number(subscription.expiresAt) > Date.now();
}

export function activeSubscriptionOf(account) {
  return account && isActive(account.subscription) ? account.subscription : null;
}

/* ---------------- پلن‌ها ---------------- */

export function listPlans({ activeOnly = false } = {}) {
  return [...plans]
    .filter((plan) => !activeOnly || plan.active)
    .sort((a, b) => a.price - b.price || a.createdAt - b.createdAt);
}

export async function refreshPlans() {
  const res = await api('/billing/plans');
  plans = Array.isArray(res.plans) ? res.plans : [];
  return plans;
}

export async function savePlan(input = {}) {
  assertAdmin();
  const body = {
    name: String(input.name || '').trim(),
    price: Number(String(input.price || 0).replace(/[^\d]/g, '')) || 0,
    durationDays: Math.max(1, Math.round(Number(input.durationDays) || 30)),
    description: String(input.description || ''),
    active: input.active !== false,
  };
  if (!body.name) throw new Error('نام پلن را وارد کنید.');
  if (input.id) {
    const res = await api(`/billing/plans/${encodeURIComponent(input.id)}`, { method: 'PATCH', body });
    const index = plans.findIndex((plan) => plan.id === input.id);
    if (index >= 0) plans[index] = res.plan;
    return res.plan;
  }
  const res = await api('/billing/plans', { method: 'POST', body });
  plans = [...plans, res.plan];
  return res.plan;
}

export async function deletePlan(id) {
  assertAdmin();
  await api(`/billing/plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
  plans = plans.filter((plan) => plan.id !== id);
}

/* ---------------- فیش‌ها ---------------- */

export function myReceipts() {
  return [...ownReceipts].sort((a, b) => b.createdAt - a.createdAt);
}

export function listReceipts() {
  return [...everyReceipt].sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.createdAt - a.createdAt);
}

export async function refreshReceipts({ all = false } = {}) {
  const res = await api(`/billing/receipts${all ? '?all=1' : ''}`);
  const list = Array.isArray(res.receipts) ? res.receipts : [];
  if (all) everyReceipt = list;
  else ownReceipts = list;
  return list;
}

export async function submitReceipt({ planId, image, trackingCode }) {
  if (typeof image !== 'string' || !image.startsWith('data:image/')) throw new Error('تصویر فیش معتبر نیست.');
  const res = await api('/billing/receipts', {
    method: 'POST',
    body: { planId, image, trackingCode: String(trackingCode || '') },
    timeout: 60000,
  });
  ownReceipts = [res.receipt, ...ownReceipts];
  return res.receipt;
}

export async function approveReceipt(id) {
  assertAdmin();
  await api(`/billing/receipts/${encodeURIComponent(id)}/approve`, { method: 'POST' });
  await refreshReceipts({ all: true });
}

export async function rejectReceipt(id, reason = '') {
  assertAdmin();
  await api(`/billing/receipts/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } });
  await refreshReceipts({ all: true });
}

export async function deleteReceipt(id) {
  assertAdmin();
  await api(`/billing/receipts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  everyReceipt = everyReceipt.filter((item) => item.id !== id);
}

/* ---------------- اشتراک حساب‌ها ---------------- */

export async function grantPlanManually(accountId, planId) {
  assertAdmin();
  const res = await api('/billing/grant', { method: 'POST', body: { userId: accountId, planId } });
  return res.user;
}

export async function revokeSubscription(accountId) {
  assertAdmin();
  const res = await api('/billing/revoke', { method: 'POST', body: { userId: accountId } });
  if (res.user && currentAccountRecord() && currentAccountRecord().id === res.user.id) setSessionUser(res.user);
  return res.user;
}

/* وضعیت دسترسی حساب جاری: کاربر عادی بدون اشتراک فعال فقط بخش اشتراک و تنظیمات را می‌بیند. */
export function currentAccess() {
  const account = currentAccountRecord();
  const settings = getAppSettings();
  const required = settings.subscriptionRequired !== false;
  const subscription = account ? activeSubscriptionOf(account) : null;
  const allowed = Boolean(account) && (account.role === 'admin' || !required || Boolean(subscription));
  return { account, required, subscription, allowed };
}

export function subscriptionSummary() {
  const { account, required, subscription } = currentAccess();
  if (!account) return '';
  if (account.role === 'admin') return 'مدیر برنامه؛ به اشتراک نیاز ندارد';
  if (!subscription) {
    if (!required) return 'بدون اشتراک فعال (اشتراک الزامی نیست)';
    return getAppSettings().trialDays > 0
      ? 'بدون اشتراک فعال؛ برای ادامه یک پلن بخرید'
      : 'بدون اشتراک فعال؛ برای استفاده پلن بخرید';
  }
  const days = Math.max(0, Math.ceil((subscription.expiresAt - Date.now()) / DAY_MS));
  return `${subscription.planName} تا ${formatDay(subscription.expiresAt)} (${toFa(days)} روز مانده)`;
}

/* ---------------- تصویر فیش ---------------- */

const RECEIPT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تصویر فیش خوانده نشد؛ فایل دیگری انتخاب کنید.'));
    img.src = src;
  });
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('خواندن تصویر فیش ممکن نشد.'));
    reader.readAsDataURL(file);
  });
}

/* تصویر را کوچک و JPEG می‌کند تا ارسال و نگه‌داری آن سبک باشد. */
export async function compressReceipt(file) {
  if (!file) throw new Error('فایلی انتخاب نشده است.');
  if (!RECEIPT_IMAGE_TYPES.includes(file.type)) {
    const hint = file.type === 'image/heic' || file.type === 'image/heif'
      ? ' تصاویر HEIC (عکس آی‌فون) پشتیبانی نمی‌شوند. لطفاً تصویر را به JPEG یا PNG تبدیل کنید.'
      : ' فقط فایل‌های JPEG، PNG، WebP یا GIF قابل ارسال است.';
    throw new Error('فرمت تصویر معتبر نیست.' + hint);
  }
  if (file.size > MAX_INPUT_BYTES) throw new Error('حجم تصویر بیش از ۱۵ مگابایت است.');
  const dataUrl = await readAsDataURL(file);
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.66, 0.5]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length <= MAX_RECEIPT_CHARS) return data;
  }
  throw new Error('تصویر پس از فشرده‌سازی هنوز بزرگ است؛ تصویر واضح‌تر ولی کم‌جزئیات‌تری بفرستید.');
}
