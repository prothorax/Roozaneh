/* حساب‌ها روی سرور: ورود، ثبت‌نام، پروفایل و تنظیمات عمومی برنامه */
import { esc } from './util.js';
import { api } from './api.js';
import { PASSWORD_HINT } from './password.js';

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

const THEME_KEYS = ['dark', 'light', 'system'];
const ACCENT_KEYS = ['mint', 'iris', 'amber', 'rose', 'sky'];
const FONT_FAMILY_KEYS = ['vazirmatn', 'system'];
const FONT_SCALE_VALUES = [0.9, 1, 1.1, 1.2];
const LINE_SPACING_KEYS = ['compact', 'normal', 'relaxed'];
const WEEK_START_KEYS = ['sat', 'sun'];
const IMAGE_PATTERN = /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 700 * 1024;

let config = { ...DEFAULT_SETTINGS };
let session = null;
let accounts = [];

const cleanText = (value, max, fallback = '') => {
  const text = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return text || fallback;
};
const cleanNumber = (value, min, max, fallback) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.min(max, Math.max(min, number)));
};

function normalizeSettings(source) {
  const input = source && typeof source === 'object' ? source : {};
  return {
    appName: cleanText(input.appName, 40, DEFAULT_SETTINGS.appName),
    tagline: cleanText(input.tagline, 80, DEFAULT_SETTINGS.tagline),
    brandText: cleanText(input.brandText, 4, DEFAULT_SETTINGS.brandText),
    logoImage: typeof input.logoImage === 'string' && input.logoImage.length <= MAX_IMAGE_CHARS && IMAGE_PATTERN.test(input.logoImage) ? input.logoImage : '',
    iconImage: typeof input.iconImage === 'string' && input.iconImage.length <= MAX_IMAGE_CHARS && IMAGE_PATTERN.test(input.iconImage) ? input.iconImage : '',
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
    paymentCardNumber: String(input.paymentCardNumber || '').replace(/\D/g, '').slice(0, 19),
    paymentIban: cleanText(input.paymentIban, 34),
    paymentNote: typeof input.paymentNote === 'string' ? input.paymentNote.trim().slice(0, 300) : '',
  };
}

/* ---------------- تنظیمات عمومی ---------------- */

export function getAppSettings() { return { ...config }; }

export async function loadConfig() {
  const res = await api('/config');
  config = normalizeSettings(res.config || {});
  return getAppSettings();
}

export function setLocalConfig(patch = {}) {
  config = normalizeSettings({ ...config, ...patch });
  return getAppSettings();
}

export async function saveAppSettings(patch = {}) {
  assertAdmin();
  const res = await api('/admin/settings', { method: 'PATCH', body: patch });
  config = normalizeSettings(res.config || {});
  return getAppSettings();
}

export async function applyAppearanceToAllAccounts(patch = {}) {
  assertAdmin();
  const res = await api('/admin/appearance', { method: 'POST', body: { appearance: patch } });
  return Number(res.updated) || 0;
}

/* ---------------- نشست ---------------- */

export function getSession() { return session ? { ...session } : null; }

export function clearSession() { session = null; }

export function setSessionUser(user) {
  if (!user) return null;
  session = { ...(session || {}), ...user };
  return session;
}

export async function loadSession() {
  const res = await api('/auth/me');
  session = res.user || null;
  if (session) session.allowed = res.billing ? res.billing.allowed : true;
  return session;
}

export async function signOut() {
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* نشست محلی پاک می‌شود */ }
  session = null;
  accounts = [];
}

export async function signIn({ identifier, password }) {
  const res = await api('/auth/login', { method: 'POST', body: { identifier, password } });
  session = res.user ? { ...res.user, allowed: res.billing ? res.billing.allowed : true } : null;
  return session;
}

export async function signUp({ fullName, identifier, password }) {
  const res = await api('/auth/register', { method: 'POST', body: { fullName, identifier, password } });
  session = res.user ? { ...res.user, allowed: res.billing ? res.billing.allowed : true } : null;
  return session;
}

export async function updateProfileName(fullName) {
  const res = await api('/auth/profile', { method: 'PATCH', body: { fullName } });
  setSessionUser(res.user);
  const index = accounts.findIndex((item) => item.id === res.user.id);
  if (index >= 0) accounts[index] = { ...accounts[index], ...res.user };
  return res.user;
}

export async function changePassword({ currentPassword, newPassword }) {
  await api('/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
  return true;
}

export async function signOutOtherDevices() {
  const res = await api('/auth/sessions/others', { method: 'POST' });
  return Number(res.signedOut) || 0;
}

export async function deleteAccount(password) {
  await api('/auth/delete', { method: 'POST', body: { password } });
  return true;
}

/* ---------------- مدیریت حساب‌ها ---------------- */

export async function refreshAccounts() {
  const res = await api('/admin/users');
  accounts = Array.isArray(res.users) ? res.users : [];
  return accounts;
}

export function listAccounts() {
  const me = session;
  return accounts.map((account) => ({ ...account, isCurrent: Boolean(me && me.id === account.id) }));
}

function replaceAccount(user) {
  if (!user) return;
  const index = accounts.findIndex((item) => item.id === user.id);
  if (index >= 0) accounts[index] = user;
  if (session && session.id === user.id) setSessionUser(user);
}

export async function addAccount({ fullName, identifier, password, role }) {
  const res = await api('/admin/users', { method: 'POST', body: { fullName, identifier, password, role } });
  accounts = [...accounts, res.user];
  return res.user;
}

export async function setAccountPassword(id, password) {
  const res = await api(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: { password } });
  replaceAccount(res.user);
  return true;
}

export async function setAccountRole(id, role) {
  const res = await api(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: { role } });
  replaceAccount(res.user);
  return listAccounts();
}

export async function setAccountActive(id, active) {
  const res = await api(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: { active: Boolean(active) } });
  replaceAccount(res.user);
  return listAccounts();
}

export async function removeAccount(id) {
  await api(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
  accounts = accounts.filter((item) => item.id !== id);
  return listAccounts();
}

export function currentAccountRecord() { return session; }

export function getAccountRecord(id) {
  return accounts.find((item) => item.id === id) || (session && session.id === id ? session : null);
}

export function patchAccountRecord(id, patch) {
  const index = accounts.findIndex((item) => item.id === id);
  if (index >= 0) accounts[index] = { ...accounts[index], ...patch };
  if (session && session.id === id) setSessionUser(patch);
  return getAccountRecord(id);
}

export function assertAdmin() {
  if (!session) throw new Error('نشست ورود پیدا نشد؛ دوباره وارد شوید.');
  if (session.role !== 'admin') throw new Error('این بخش فقط برای مدیر برنامه است.');
  return session;
}

/* ---------------- صفحهٔ ورود و ثبت‌نام ---------------- */

function authShell(message = '', tone = 'info') {
  const mark = config.logoImage
    ? `<img class="brand-image" src="${esc(config.logoImage)}" alt="">`
    : esc(config.brandText);
  return `<main class="auth-shell"><section class="auth-card" aria-labelledby="authTitle">
    <div class="auth-brand"><span class="brand-mark" aria-hidden="true">${mark}</span><div><h1 id="authTitle">${esc(config.appName)}</h1><p>${esc(config.tagline)}</p></div></div>
    <div class="auth-message ${tone}" data-auth-message role="status" aria-live="polite">${message ? esc(message) : ''}</div>
    <div data-auth-form></div>
  </section>
  <p class="auth-footnote">حساب شما روی سرور ذخیره می‌شود و از هر دستگاهی در دسترس است.</p></main>`;
}

export function mountAuthScreen(root, { onAuthenticated, onSignedOut } = {}) {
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
    <p class="form-hint">رمز عبور را فراموش کرده‌اید؟ از مدیر برنامه بخواهید رمز تازه برای حساب شما بگذارد.</p>
  </form>`;

  const signupForm = () => `<form class="auth-form" data-form="signup">
    <h2>ساخت حساب</h2>
    <label class="field"><span class="field-label">نام</span><input type="text" name="full_name" autocomplete="name" required maxlength="80"></label>
    ${identifierField()}
    <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="new-password" required maxlength="256" data-pw-check aria-describedby="authPasswordHint"><span class="form-hint" id="authPasswordHint">${PASSWORD_HINT}</span></label>
    <label class="field"><span class="field-label">تکرار رمز عبور</span><input type="password" name="password_confirm" autocomplete="new-password" required maxlength="256" data-pw-confirm></label>
    <p class="form-hint">${config.trialDays > 0 ? `پس از ثبت‌نام ${esc(String(config.trialDays))} روز اشتراک آزمایشی رایگان دارید.` : 'پس از ثبت‌نام برای استفاده باید یک پلن بخرید.'}</p>
    <button class="btn primary block" type="submit">ثبت‌نام</button>
    <div class="auth-links"><button class="link-btn" type="button" data-mode="signin">قبلاً حساب ساخته‌ام</button></div>
  </form>`;

  const draw = () => {
    if (mode === 'signup') {
      formRoot.innerHTML = config.registrationEnabled === false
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
        ? await signUp({ fullName: values.full_name, identifier: values.identifier, password: values.password })
        : await signIn({ identifier: values.identifier, password: values.password });
      if (typeof onAuthenticated === 'function') await onAuthenticated(profile);
    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      setBusy(button, false);
    }
  });

  draw();

  return {
    showMessage,
    async completeLogin() {
      const user = await loadSession();
      if (!user) throw new Error('نشست ورود پیدا نشد؛ دوباره وارد شوید.');
      if (typeof onAuthenticated === 'function') await onAuthenticated(user);
    },
  };
}

export { DEFAULT_SETTINGS };
