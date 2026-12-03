/* حساب‌های کاربری داخل خود برنامه: ثبت‌نام، ورود، نشست و مدیریت حساب‌ها */
import { esc } from './util.js';
import { assertStrongPassword, PASSWORD_HINT } from './password.js';
import { grantSubscription } from './subscriptions.js';

const ACCOUNTS_KEY = 'roozaneh.accounts.v1';
const SESSION_KEY = 'roozaneh.auth.session.v2';
const SETTINGS_KEY = 'roozaneh.app.settings.v1';
const INITIAL_ADMIN_IDENTIFIER = 'mbahadorfar@gmail.com';
const PASSWORD_ITERATIONS = 150000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const IMAGE_PATTERN = /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 700 * 1024;
const THEME_KEYS = ['dark', 'light', 'system'];
const ACCENT_KEYS = ['mint', 'iris', 'amber', 'rose', 'sky'];
const FONT_FAMILY_KEYS = ['vazirmatn', 'system'];
const FONT_SCALE_VALUES = [0.9, 1, 1.1, 1.2];
const LINE_SPACING_KEYS = ['compact', 'normal', 'relaxed'];
const WEEK_START_KEYS = ['sat', 'sun'];
const DEFAULT_SETTINGS = {
  appName: 'روزانه',
  tagline: 'برنامه‌ریزی روزمره، کنار دست شما',
  brandText: 'روز',
  logoImage: '',
  iconImage: '',
  registrationEnabled: true,
  announcement: '',
  defaultTheme: 'dark',
  defaultAccent: 'mint',
  defaultFontFamily: 'vazirmatn',
  defaultFontScale: 1,
  defaultLineSpacing: 'normal',
  defaultWeekStart: 'sat',
  pomodoroWork: 25,
  pomodoroBreak: 5,
  pomodoroLong: 15,
  subscriptionRequired: true,
  trialDays: 7,
  paymentBankName: '',
  paymentCardHolder: '',
  paymentCardNumber: '',
  paymentIban: '',
  paymentNote: '',
};
const encoder = new TextEncoder();

function readSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return saved && typeof saved.userId === 'string' ? { userId: saved.userId } : null;
  } catch { return null; }
}

let session = readSession();
let settings = readSettings();

/* ---------------- رمزنگاری رمز عبور ---------------- */

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function randomSalt() {
  return bytesToBase64(window.crypto.getRandomValues(new Uint8Array(16)));
}

async function hashPassword(password, salt, iterations) {
  const subtle = window.crypto && window.crypto.subtle;
  if (!subtle) throw new Error('این مرورگر رمزنگاری لازم برای حساب کاربری را ندارد؛ برنامه را روی نشانی امن (https) باز کنید.');
  const key = await subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: base64ToBytes(salt), iterations, hash: 'SHA-256' }, key, 256);
  return bytesToBase64(new Uint8Array(bits));
}

function equalHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------------- شناسهٔ ورود ---------------- */

function latinDigits(text) {
  return String(text)
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

function parseIdentifier(raw) {
  const value = String(raw || '').trim();
  if (!value) throw new Error('ایمیل یا شمارهٔ همراه را وارد کنید.');
  if (value.includes('@')) {
    const email = value.toLowerCase();
    if (!EMAIL_PATTERN.test(email) || email.length > 254) throw new Error('ایمیل معتبر نیست.');
    return { kind: 'email', value: email };
  }
  let phone = latinDigits(value).replace(/[\s()-]/g, '');
  if (phone.startsWith('+98')) phone = `0${phone.slice(3)}`;
  else if (phone.startsWith('0098')) phone = `0${phone.slice(4)}`;
  else if (/^98\d{10}$/.test(phone)) phone = `0${phone.slice(2)}`;
  else if (/^9\d{9}$/.test(phone)) phone = `0${phone}`;
  if (!/^09\d{9}$/.test(phone)) throw new Error('شمارهٔ همراه معتبر نیست؛ قالب 09xxxxxxxxx را وارد کنید.');
  return { kind: 'phone', value: phone };
}

/* ---------------- حساب‌ها ---------------- */

function readAccounts() {
  try {
    const list = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
    return Array.isArray(list) ? list.filter((item) => item && typeof item === 'object' && typeof item.id === 'string') : [];
  } catch { return []; }
}

function writeAccounts(list) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  } catch (error) {
    console.warn('ذخیرهٔ حساب ناموفق بود', error);
    throw new Error('ذخیرهٔ حساب در این مرورگر ممکن نشد؛ فضای ذخیره‌سازی را بررسی کنید.');
  }
}

function profileOf(account) {
  return {
    id: account.id,
    full_name: account.fullName || '',
    role: account.role === 'admin' ? 'admin' : 'user',
    email: account.kind === 'email' ? account.identifier : '',
    phone: account.kind === 'phone' ? account.identifier : '',
    identifier: account.identifier || '',
    kind: account.kind || 'email',
    localAccount: true,
  };
}

function currentAccount() {
  if (!session) return null;
  const account = readAccounts().find((item) => item.id === session.userId);
  if (!account || account.active === false) { clearSession(); return null; }
  return account;
}

export function getSession() {
  const account = currentAccount();
  return account ? profileOf(account) : null;
}

export function clearSession() {
  session = null;
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

export async function signOut() { clearSession(); }

/* ---------------- ثبت‌نام و ورود ---------------- */

async function buildAccount({ fullName, identifier, password, role }) {
  const name = String(fullName || '').trim();
  if (!name || name.length > 80) throw new Error('نام باید بین ۱ تا ۸۰ نویسه باشد.');
  const parsed = parseIdentifier(identifier);
  const pass = String(password || '');
  assertStrongPassword(pass);
  if (pass.length > 256) throw new Error('رمز عبور بیش از حد بلند است.');

  const accounts = readAccounts();
  if (accounts.some((item) => item.identifier === parsed.value)) throw new Error('با این ایمیل یا شماره قبلاً حساب ساخته شده است.');

  const salt = randomSalt();
  const hash = await hashPassword(pass, salt, PASSWORD_ITERATIONS);
  const automaticRole = accounts.length === 0 || parsed.value === INITIAL_ADMIN_IDENTIFIER ? 'admin' : 'user';
  const account = {
    id: `usr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    fullName: name,
    identifier: parsed.value,
    kind: parsed.kind,
    salt,
    hash,
    iterations: PASSWORD_ITERATIONS,
    role: role === 'admin' || role === 'user' ? role : automaticRole,
    active: true,
    createdAt: Date.now(),
  };
  accounts.push(account);
  writeAccounts(accounts);
  return account;
}

async function createAccount({ fullName, identifier, password }) {
  if (settings.registrationEnabled === false) throw new Error('ثبت‌نام کاربران جدید در تنظیمات بسته شده است.');
  const account = await buildAccount({ fullName, identifier, password, role: 'auto' });
  if (settings.trialDays > 0) {
    grantSubscription(account.id, {
      planId: 'trial',
      planName: 'اشتراک آزمایشی',
      durationDays: settings.trialDays,
      source: 'trial',
    });
  }
  startSession(account.id);
  return profileOf(account);
}

export async function addAccount({ fullName, identifier, password, role }) {
  requireAdmin();
  const account = await buildAccount({ fullName, identifier, password, role });
  return profileOf(account);
}

export async function setAccountPassword(id, password) {
  requireAdmin();
  const pass = String(password || '');
  assertStrongPassword(pass);
  if (pass.length > 256) throw new Error('رمز عبور بیش از حد بلند است.');
  const accounts = readAccounts();
  const account = accounts.find((item) => item.id === id);
  if (!account) throw new Error('حساب پیدا نشد.');
  const salt = randomSalt();
  account.salt = salt;
  account.iterations = PASSWORD_ITERATIONS;
  account.hash = await hashPassword(pass, salt, PASSWORD_ITERATIONS);
  writeAccounts(accounts);
  return true;
}

async function signIn({ identifier, password }) {
  const parsed = parseIdentifier(identifier);
  const account = readAccounts().find((item) => item.identifier === parsed.value);
  if (!account) throw new Error('حسابی با این ایمیل یا شماره پیدا نشد.');
  if (account.active === false) throw new Error('این حساب غیرفعال شده است.');
  if (!password) throw new Error('رمز عبور را وارد کنید.');
  const hash = await hashPassword(String(password), account.salt, account.iterations || PASSWORD_ITERATIONS);
  if (!equalHash(hash, account.hash)) throw new Error('رمز عبور نادرست است.');
  startSession(account.id);
  return profileOf(account);
}

function startSession(userId) {
  session = { userId };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, at: Date.now() })); } catch (error) { console.warn('نشست ورود ذخیره نشد', error); }
}

export function updateProfileName(fullName) {
  const name = String(fullName || '').trim();
  if (!name || name.length > 80) throw new Error('نام باید بین ۱ تا ۸۰ نویسه باشد.');
  const me = currentAccount();
  if (!me) throw new Error('نشست ورود پیدا نشد؛ دوباره وارد شوید.');
  const accounts = readAccounts();
  const account = accounts.find((item) => item.id === me.id);
  account.fullName = name;
  writeAccounts(accounts);
  return profileOf(account);
}

/* ---------------- تنظیمات عمومی برنامه ---------------- */

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (saved && typeof saved === 'object') return normalizeSettings(saved);
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}

function cleanText(value, maxLength, fallback = '') {
  const text = typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
  return text || fallback;
}

function cleanImage(value) {
  return typeof value === 'string' && value.length <= MAX_IMAGE_CHARS && IMAGE_PATTERN.test(value) ? value : '';
}

function cleanNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.min(max, Math.max(min, number)));
}

function normalizeSettings(source) {
  const input = source && typeof source === 'object' ? source : {};
  return {
    appName: cleanText(input.appName, 40, DEFAULT_SETTINGS.appName),
    tagline: cleanText(input.tagline, 80, DEFAULT_SETTINGS.tagline),
    brandText: cleanText(input.brandText, 4, DEFAULT_SETTINGS.brandText),
    logoImage: cleanImage(input.logoImage),
    iconImage: cleanImage(input.iconImage),
    registrationEnabled: input.registrationEnabled !== false,
    announcement: typeof input.announcement === 'string' ? input.announcement.slice(0, 300) : '',
    defaultTheme: THEME_KEYS.includes(input.defaultTheme) ? input.defaultTheme : DEFAULT_SETTINGS.defaultTheme,
    defaultAccent: ACCENT_KEYS.includes(input.defaultAccent) ? input.defaultAccent : DEFAULT_SETTINGS.defaultAccent,
    defaultFontFamily: FONT_FAMILY_KEYS.includes(input.defaultFontFamily) ? input.defaultFontFamily : DEFAULT_SETTINGS.defaultFontFamily,
    defaultFontScale: FONT_SCALE_VALUES.includes(Number(input.defaultFontScale)) ? Number(input.defaultFontScale) : DEFAULT_SETTINGS.defaultFontScale,
    defaultLineSpacing: LINE_SPACING_KEYS.includes(input.defaultLineSpacing) ? input.defaultLineSpacing : DEFAULT_SETTINGS.defaultLineSpacing,
    defaultWeekStart: WEEK_START_KEYS.includes(input.defaultWeekStart) ? input.defaultWeekStart : DEFAULT_SETTINGS.defaultWeekStart,
    pomodoroWork: cleanNumber(input.pomodoroWork, 1, 180, DEFAULT_SETTINGS.pomodoroWork),
    pomodoroBreak: cleanNumber(input.pomodoroBreak, 1, 60, DEFAULT_SETTINGS.pomodoroBreak),
    pomodoroLong: cleanNumber(input.pomodoroLong, 1, 90, DEFAULT_SETTINGS.pomodoroLong),
    subscriptionRequired: input.subscriptionRequired !== false,
    trialDays: cleanNumber(input.trialDays, 0, 365, DEFAULT_SETTINGS.trialDays),
    paymentBankName: cleanText(input.paymentBankName, 40),
    paymentCardHolder: cleanText(input.paymentCardHolder, 60),
    paymentCardNumber: latinDigits(typeof input.paymentCardNumber === 'string' ? input.paymentCardNumber : '').replace(/\D/g, '').slice(0, 19),
    paymentIban: cleanText(input.paymentIban, 34),
    paymentNote: typeof input.paymentNote === 'string' ? input.paymentNote.trim().slice(0, 300) : '',
  };
}

export function getAppSettings() { return { ...settings }; }

export function saveAppSettings(patch = {}) {
  settings = normalizeSettings({ ...settings, ...patch });
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('ذخیرهٔ تنظیمات ناموفق بود', error);
    throw new Error('ذخیرهٔ تنظیمات در این مرورگر ممکن نشد؛ فضای ذخیره‌سازی را بررسی کنید.');
  }
  return getAppSettings();
}

/* ---------------- مدیریت حساب‌ها ---------------- */

export function listAccounts() {
  const me = currentAccount();
  return readAccounts().map((account) => ({
    id: account.id,
    fullName: account.fullName || '',
    identifier: account.identifier || '',
    kind: account.kind || 'email',
    role: account.role === 'admin' ? 'admin' : 'user',
    active: account.active !== false,
    isCurrent: Boolean(me && me.id === account.id),
    createdAt: account.createdAt || 0,
    subscription: account.subscription || null,
  }));
}

function requireAdmin() {
  const me = currentAccount();
  if (!me) throw new Error('نشست ورود پیدا نشد؛ دوباره وارد شوید.');
  if (me.role !== 'admin') throw new Error('این بخش فقط برای مدیر برنامه است.');
  return me;
}

export function setAccountRole(id, role) {
  const me = requireAdmin();
  if (id === me.id) throw new Error('نقش حساب خودتان را نمی‌توانید تغییر دهید.');
  const accounts = readAccounts();
  const account = accounts.find((item) => item.id === id);
  if (!account) throw new Error('حساب پیدا نشد.');
  account.role = role === 'admin' ? 'admin' : 'user';
  writeAccounts(accounts);
  return listAccounts();
}

export function setAccountActive(id, active) {
  const me = requireAdmin();
  if (id === me.id) throw new Error('حساب خودتان را نمی‌توانید غیرفعال کنید.');
  const accounts = readAccounts();
  const account = accounts.find((item) => item.id === id);
  if (!account) throw new Error('حساب پیدا نشد.');
  account.active = Boolean(active);
  writeAccounts(accounts);
  return listAccounts();
}

export function removeAccount(id) {
  const me = requireAdmin();
  if (id === me.id) throw new Error('حساب خودتان را نمی‌توانید حذف کنید.');
  const accounts = readAccounts();
  if (!accounts.some((item) => item.id === id)) throw new Error('حساب پیدا نشد.');
  writeAccounts(accounts.filter((item) => item.id !== id));
  return listAccounts();
}

/* ---------------- صفحهٔ ورود و ثبت‌نام ---------------- */

function authShell(message = '') {
  const mark = settings.logoImage
    ? `<img class="brand-image" src="${esc(settings.logoImage)}" alt="">`
    : esc(settings.brandText);
  return `<main class="auth-shell"><section class="auth-card" aria-labelledby="authTitle">
    <div class="auth-brand"><span class="brand-mark" aria-hidden="true">${mark}</span><div><h1 id="authTitle">${esc(settings.appName)}</h1><p>${esc(settings.tagline)}</p></div></div>
    <div class="auth-message" data-auth-message role="status" aria-live="polite">${message ? esc(message) : ''}</div>
    <div data-auth-form></div>
    <section class="auth-demo" aria-label="ورود آزمایشی">
      <button class="btn ghost block" type="button" data-demo-entry>ورود آزمایشی</button>
      <p>بدون ساخت حساب؛ داده‌ها فقط در همین مرورگر و جدا از حساب‌ها می‌مانند.</p>
    </section>
  </section><p class="auth-footnote">حساب‌ها روی همین دستگاه ساخته می‌شوند و به هیچ سرویس بیرونی وصل نیستند.</p></main>`;
}

export function mountAuthScreen(root, { onAuthenticated, onDemo } = {}) {
  root.innerHTML = authShell();
  root.hidden = false;
  const formRoot = root.querySelector('[data-auth-form]');
  const messageEl = root.querySelector('[data-auth-message]');
  let busy = false;
  let mode = 'signin';

  const showMessage = (text, type = 'info') => {
    messageEl.textContent = text || '';
    messageEl.className = `auth-message ${type}`;
    messageEl.setAttribute('role', type === 'error' ? 'alert' : 'status');
    messageEl.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  };

  root.onclick = (event) => {
    const button = event.target.closest('[data-demo-entry]');
    if (!button || typeof onDemo !== 'function' || button.disabled) return;
    event.preventDefault();
    button.disabled = true;
    Promise.resolve().then(() => onDemo()).catch((error) => {
      button.disabled = false;
      showMessage(error.message || 'ورود آزمایشی ممکن نشد.', 'error');
    });
  };

  const setBusy = (button, value) => {
    busy = value;
    if (!button) return;
    if (value) {
      button.dataset.previousLabel = button.textContent;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.textContent = 'لطفاً صبر کنید…';
    } else {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = button.dataset.previousLabel || button.textContent;
      delete button.dataset.previousLabel;
    }
  };

  const identifierField = () => `<label class="field"><span class="field-label">ایمیل یا شمارهٔ همراه</span><input type="text" name="identifier" autocomplete="username" inputmode="text" dir="ltr" autocapitalize="none" spellcheck="false" required maxlength="254" aria-describedby="authIdentifierHint"><span class="form-hint" id="authIdentifierHint">برای شمارهٔ همراه ایران، قالب 09xxxxxxxxx را وارد کنید.</span></label>`;

  const signinForm = () => `<form class="auth-form" data-form="signin">
    <h2>ورود به حساب</h2>
    ${identifierField()}
    <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="current-password" required maxlength="256"></label>
    <button class="btn primary block" type="submit">ورود</button>
    <div class="auth-links"><button class="link-btn" type="button" data-mode="signup">ساخت حساب تازه</button></div>
  </form>`;

  const signupForm = () => `<form class="auth-form" data-form="signup">
    <h2>ساخت حساب</h2>
    <label class="field"><span class="field-label">نام</span><input type="text" name="full_name" autocomplete="name" required maxlength="80"></label>
    ${identifierField()}
    <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="new-password" required maxlength="256" data-pw-check aria-describedby="authPasswordHint"><span class="form-hint" id="authPasswordHint">${PASSWORD_HINT}</span></label>
    <label class="field"><span class="field-label">تکرار رمز عبور</span><input type="password" name="password_confirm" autocomplete="new-password" required maxlength="256" data-pw-confirm></label>
    <p class="form-hint">بی‌درنگ وارد برنامه می‌شوید؛ تأیید ایمیل، پیامک یا سرویس بیرونی لازم نیست.</p>
    <button class="btn primary block" type="submit">ثبت‌نام</button>
    <div class="auth-links"><button class="link-btn" type="button" data-mode="signin">قبلاً حساب ساخته‌ام</button></div>
  </form>`;

  const draw = () => {
    if (mode === 'signup') {
      formRoot.innerHTML = settings.registrationEnabled === false
        ? `<div class="auth-setup"><strong>ثبت‌نام بسته است</strong><p>مدیر برنامه پذیرش حساب تازه را موقتاً غیرفعال کرده است.</p><button class="link-btn" type="button" data-mode="signin">بازگشت به ورود</button></div>`
        : signupForm();
      return;
    }
    formRoot.innerHTML = signinForm();
  };

  formRoot.addEventListener('click', (event) => {
    const modeButton = event.target.closest('[data-mode]');
    if (!modeButton || busy) return;
    event.preventDefault();
    mode = modeButton.dataset.mode === 'signup' ? 'signup' : 'signin';
    showMessage('');
    draw();
  });

  formRoot.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-form]');
    if (!form || busy) return;
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      const signup = form.dataset.form === 'signup';
      if (signup && values.password !== values.password_confirm) throw new Error('رمز عبور و تکرار آن یکسان نیستند.');
      const profile = signup
        ? await createAccount({ fullName: values.full_name, identifier: values.identifier, password: values.password })
        : await signIn({ identifier: values.identifier, password: values.password });
      if (typeof onAuthenticated === 'function') await onAuthenticated(profile);
    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      setBusy(button, false);
    }
  });

  draw();
  if (!readAccounts().length) showMessage('هنوز حسابی روی این دستگاه ساخته نشده است؛ از «ساخت حساب تازه» شروع کنید.', 'info');

  return {
    showMessage,
    async completeLogin() {
      const account = currentAccount();
      if (!account) throw new Error('نشست ورود پیدا نشد؛ دوباره وارد شوید.');
      if (typeof onAuthenticated === 'function') await onAuthenticated(profileOf(account));
    },
  };
}


/* ---------------- دسترسی به رکوردهای حساب برای ماژول اشتراک ---------------- */

export function currentAccountRecord() { return currentAccount(); }

export function getAccountRecord(id) {
  return readAccounts().find((item) => item.id === id) || null;
}

export function patchAccountRecord(id, patch) {
  const accounts = readAccounts();
  const account = accounts.find((item) => item.id === id);
  if (!account) throw new Error('حساب پیدا نشد.');
  Object.assign(account, patch);
  writeAccounts(accounts);
  return account;
}

export function assertAdmin() { return requireAdmin(); }
