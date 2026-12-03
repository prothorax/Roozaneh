/* اشتراک‌ها: پلن‌ها، فیش‌های کارت به کارت و فعال‌سازی حساب پس از تأیید مدیر */
import { toFa } from './util.js';
import { faDate, isoOf } from './jalali.js';
import {
  assertAdmin, currentAccountRecord, getAccountRecord, patchAccountRecord, getAppSettings,
} from './auth.js';

const PLANS_KEY = 'roozaneh.plans.v1';
const RECEIPTS_KEY = 'roozaneh.receipts.v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_RECEIPT_CHARS = 420 * 1024;

export const RECEIPT_LABELS = { pending: 'در انتظار بررسی', approved: 'تأیید شد', rejected: 'رد شد' };
export const RECEIPT_TONES = { pending: 'warn', approved: 'good', rejected: 'danger' };

/* ---------------- ابزارهای کمکی ---------------- */

function readList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list.filter((item) => item && typeof item === 'object' && typeof item.id === 'string') : [];
  } catch { return []; }
}

function writeList(key, list, label) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (error) {
    console.warn(`ذخیرهٔ ${label} ناموفق بود`, error);
    throw new Error(`ذخیرهٔ ${label} در این مرورگر ممکن نشد؛ فضای ذخیره‌سازی پر است. فیش‌های بررسی‌شدهٔ قدیمی را حذف کنید.`);
  }
}

const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const latinDigits = (text) => String(text ?? '')
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

function wholeNumber(value, min, max, label) {
  const text = latinDigits(value).replace(/[\s,٬]/g, '').trim();
  if (!/^\d+$/.test(text)) throw new Error(`${label} باید عدد صحیح باشد.`);
  const number = Number(text);
  if (number < min || number > max) throw new Error(`${label} باید بین ${toFa(min)} و ${toFa(max)} باشد.`);
  return number;
}

export function formatToman(amount) {
  const grouped = String(Math.round(Number(amount) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return `${toFa(grouped)} تومان`;
}

export function formatDay(timestamp) {
  return faDate(isoOf(new Date(Number(timestamp) || Date.now())));
}

export function isActive(subscription) {
  return Boolean(subscription) && Number(subscription.expiresAt) > Date.now();
}

export function activeSubscriptionOf(account) {
  return account && isActive(account.subscription) ? account.subscription : null;
}

/* ---------------- پلن‌ها ---------------- */

function normalizePlan(item) {
  return {
    id: item.id,
    name: cleanText(item.name, 60) || 'پلن',
    price: Math.max(0, Math.round(Number(item.price) || 0)),
    durationDays: Math.max(1, Math.round(Number(item.durationDays) || 30)),
    description: cleanText(item.description, 200),
    active: item.active !== false,
    createdAt: Number(item.createdAt) || Date.now(),
  };
}

export function listPlans({ activeOnly = false } = {}) {
  return readList(PLANS_KEY).map(normalizePlan)
    .filter((plan) => !activeOnly || plan.active)
    .sort((a, b) => a.price - b.price || a.createdAt - b.createdAt);
}

export function savePlan(input = {}) {
  assertAdmin();
  const name = cleanText(input.name, 60);
  if (!name) throw new Error('نام پلن را وارد کنید.');
  const price = wholeNumber(input.price, 0, 1000000000, 'قیمت');
  const durationDays = wholeNumber(input.durationDays, 1, 3650, 'مدت اشتراک (روز)');
  const plans = readList(PLANS_KEY);
  const existing = input.id ? plans.find((item) => item.id === input.id) : null;
  if (input.id && !existing) throw new Error('پلن پیدا نشد.');
  const record = {
    id: existing ? existing.id : newId('pln'),
    name,
    price,
    durationDays,
    description: cleanText(input.description, 200),
    active: input.active !== false,
    createdAt: existing ? existing.createdAt : Date.now(),
  };
  const next = existing
    ? plans.map((item) => (item.id === existing.id ? record : item))
    : [...plans, record];
  writeList(PLANS_KEY, next, 'پلن‌ها');
  return normalizePlan(record);
}

export function deletePlan(id) {
  assertAdmin();
  writeList(PLANS_KEY, readList(PLANS_KEY).filter((item) => item.id !== id), 'پلن‌ها');
}

/* ---------------- فیش‌ها ---------------- */

function normalizeReceipt(item) {
  return {
    id: item.id,
    accountId: String(item.accountId || ''),
    planId: String(item.planId || ''),
    planName: cleanText(item.planName, 60) || 'پلن',
    price: Math.max(0, Math.round(Number(item.price) || 0)),
    durationDays: Math.max(1, Math.round(Number(item.durationDays) || 30)),
    image: typeof item.image === 'string' ? item.image : '',
    trackingCode: cleanText(item.trackingCode, 40),
    status: ['pending', 'approved', 'rejected'].includes(item.status) ? item.status : 'pending',
    createdAt: Number(item.createdAt) || Date.now(),
    reviewedAt: Number(item.reviewedAt) || 0,
    rejectReason: cleanText(item.rejectReason, 200),
  };
}

function receiptsRaw() {
  return readList(RECEIPTS_KEY).map(normalizeReceipt);
}

export function listReceipts() {
  assertAdmin();
  return receiptsRaw().sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.createdAt - a.createdAt);
}

export function myReceipts() {
  const account = currentAccountRecord();
  if (!account) return [];
  return receiptsRaw()
    .filter((item) => item.accountId === account.id)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function submitReceipt({ planId, image, trackingCode }) {
  const account = currentAccountRecord();
  if (!account) throw new Error('نشست ورود پیدا نشد؛ دوباره وارد شوید.');
  const plan = listPlans({ activeOnly: true }).find((item) => item.id === planId);
  if (!plan) throw new Error('این پلن دیگر در دسترس نیست.');
  if (typeof image !== 'string' || !image.startsWith('data:image/')) throw new Error('تصویر فیش معتبر نیست.');
  const receipts = receiptsRaw();
  if (receipts.some((item) => item.accountId === account.id && item.planId === plan.id && item.status === 'pending')) {
    throw new Error('برای این پلن یک فیش در انتظار بررسی دارید؛ منتظر نتیجهٔ مدیر بمانید.');
  }
  const receipt = {
    id: newId('rcp'),
    accountId: account.id,
    planId: plan.id,
    planName: plan.name,
    price: plan.price,
    durationDays: plan.durationDays,
    image,
    trackingCode: cleanText(trackingCode, 40),
    status: 'pending',
    createdAt: Date.now(),
    reviewedAt: 0,
    rejectReason: '',
  };
  writeList(RECEIPTS_KEY, [...receipts, receipt], 'فیش‌ها');
  return receipt;
}

function pendingReceipt(receipts, id) {
  const receipt = receipts.find((item) => item.id === id);
  if (!receipt) throw new Error('فیش پیدا نشد.');
  if (receipt.status !== 'pending') throw new Error('این فیش قبلاً بررسی شده است.');
  return receipt;
}

export function approveReceipt(id) {
  assertAdmin();
  const receipts = receiptsRaw();
  const receipt = pendingReceipt(receipts, id);
  grantSubscription(receipt.accountId, {
    planId: receipt.planId,
    planName: receipt.planName,
    durationDays: receipt.durationDays,
    source: 'receipt',
  });
  receipt.status = 'approved';
  receipt.reviewedAt = Date.now();
  writeList(RECEIPTS_KEY, receipts, 'فیش‌ها');
}

export function rejectReceipt(id, reason = '') {
  assertAdmin();
  const receipts = receiptsRaw();
  const receipt = pendingReceipt(receipts, id);
  receipt.status = 'rejected';
  receipt.reviewedAt = Date.now();
  receipt.rejectReason = cleanText(reason, 200);
  writeList(RECEIPTS_KEY, receipts, 'فیش‌ها');
}

export function deleteReceipt(id) {
  assertAdmin();
  writeList(RECEIPTS_KEY, receiptsRaw().filter((item) => item.id !== id), 'فیش‌ها');
}

export function deleteReceiptsForAccount(accountId) {
  writeList(RECEIPTS_KEY, receiptsRaw().filter((item) => item.accountId !== accountId), 'فیش‌ها');
}

/* ---------------- اشتراک حساب‌ها ---------------- */

export function grantSubscription(accountId, { planId, planName, durationDays, source }) {
  const account = getAccountRecord(accountId);
  if (!account) throw new Error('حساب کاربر پیدا نشد.');
  const now = Date.now();
  const current = activeSubscriptionOf(account);
  const subscription = {
    planId,
    planName,
    source,
    startedAt: current ? current.startedAt : now,
    expiresAt: (current ? current.expiresAt : now) + durationDays * DAY_MS,
    grantedAt: now,
  };
  patchAccountRecord(accountId, { subscription });
  return subscription;
}

export function grantPlanManually(accountId, planId) {
  assertAdmin();
  const plan = listPlans().find((item) => item.id === planId);
  if (!plan) throw new Error('پلن پیدا نشد.');
  return grantSubscription(accountId, {
    planId: plan.id,
    planName: plan.name,
    durationDays: plan.durationDays,
    source: 'manual',
  });
}

export function revokeSubscription(accountId) {
  assertAdmin();
  patchAccountRecord(accountId, { subscription: null });
}

/* وضعیت دسترسی حساب جاری: کاربر عادی بدون اشتراک فعال فقط بخش اشتراک و تنظیمات را می‌بیند. */
export function currentAccess() {
  const account = currentAccountRecord();
  const required = getAppSettings().subscriptionRequired !== false;
  const subscription = account ? activeSubscriptionOf(account) : null;
  const allowed = Boolean(account) && (account.role === 'admin' || !required || Boolean(subscription));
  return { account, required, subscription, allowed };
}

export function subscriptionSummary() {
  const { account, required, subscription } = currentAccess();
  if (!account) return '';
  if (account.role === 'admin') return 'مدیر برنامه؛ به اشتراک نیاز ندارد';
  if (!subscription) {
    return required ? 'بدون اشتراک فعال؛ برای استفاده پلن بخرید' : 'بدون اشتراک فعال (اشتراک الزامی نیست)';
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

/* تصویر را کوچک و JPEG می‌کند تا در فضای ذخیرهٔ مرورگر جا شود. */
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
  try {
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
  } catch (error) {
    throw new Error('تصویر فیش خوانده نشد؛ فایل دیگری انتخاب کنید.');
  }
}
