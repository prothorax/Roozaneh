/* نشست ورود، ارتباط هم‌مبدأ با سرور و صفحه‌های حساب */
import { esc } from './util.js';

const SESSION_KEY = 'roozaneh.auth.session.v1';
let session = readSession();
let callbackError = '';

function readSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return saved && saved.access_token && saved.refresh_token ? saved : null;
  } catch { return null; }
}

function writeSession(value) {
  if (!value || !value.access_token || !value.refresh_token) return null;
  session = {
    access_token: value.access_token,
    refresh_token: value.refresh_token,
    expires_in: Number(value.expires_in) || 900,
    expires_at: Number(value.expires_at) || Math.floor(Date.now() / 1000) + (Number(value.expires_in) || 900),
    token_type: value.token_type || 'bearer',
    user: value.user || null,
  };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (error) { console.warn('نشست ورود ذخیره نشد', error); }
  return session;
}

const callbackMessages = {
  google_not_configured: 'ورود با Google هنوز روی سرور تنظیم نشده است.',
  google_state_invalid: 'درخواست ورود Google منقضی یا نامعتبر است؛ دوباره تلاش کنید.',
  google_login_cancelled: 'ورود Google لغو شد.',
  google_code_missing: 'پاسخ ورود Google کامل نبود؛ دوباره تلاش کنید.',
  google_token_exchange_failed: 'ورود Google کامل نشد؛ تنظیمات سرور را بررسی کنید.',
  google_identity_invalid: 'حساب Google تأیید نشد؛ حساب دیگری انتخاب کنید.',
  google_account_conflict: 'این ایمیل به یک حساب Google دیگر پیوند خورده است.',
  registration_closed: 'ثبت‌نام کاربران جدید غیرفعال است.',
  account_disabled: 'دسترسی این حساب غیرفعال شده است.',
};

function consumeAuthCallback() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#')) return;
  const params = new URLSearchParams(hash.slice(1));
  const error = params.get('error');
  if (error) callbackError = callbackMessages[error] || 'ورود با Google انجام نشد؛ دوباره تلاش کنید.';
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken && refreshToken) {
    writeSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: params.get('expires_in'),
      token_type: params.get('token_type'),
    });
  }
  if (accessToken || error) history.replaceState(null, '', `${location.pathname}${location.search}`);
}

consumeAuthCallback();

export function getSession() { return session; }
export function setSession(value) { return writeSession(value); }

export function clearSession() {
  session = null;
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

async function parseResponse(response) {
  let data = {};
  try { data = await response.json(); } catch { /* ignore empty body */ }
  if (!response.ok) {
    const error = new Error(data.error || data.msg || data.message || 'درخواست انجام نشد');
    error.status = response.status;
    error.code = data.code || 'request_failed';
    throw error;
  }
  return data;
}

async function rawRequest(path, { method = 'GET', body, token = '' } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: 'no-store',
  });
  return parseResponse(response);
}

let refreshInFlight = null;
async function refreshSession() {
  if (!session || !session.refresh_token) throw new Error('نشست ورود منقضی شده است؛ دوباره وارد شوید');
  if (!refreshInFlight) {
    refreshInFlight = rawRequest('/api/auth/refresh', {
      method: 'POST', body: { refresh_token: session.refresh_token },
    }).then((data) => writeSession(data)).catch((error) => {
      clearSession();
      throw error;
    }).finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export async function apiRequest(path, { method = 'GET', body, auth = true, retry = true } = {}) {
  if (auth && session && Number(session.expires_at) < Math.floor(Date.now() / 1000) + 45) {
    await refreshSession();
  }
  try {
    return await rawRequest(path, { method, body, token: auth && session ? session.access_token : '' });
  } catch (error) {
    if (auth && retry && error.status === 401 && session) {
      await refreshSession();
      return rawRequest(path, { method, body, token: session ? session.access_token : '' });
    }
    throw error;
  }
}

export async function signOut() {
  const refreshToken = session && session.refresh_token;
  try {
    if (refreshToken) await rawRequest('/api/auth/logout', { method: 'POST', body: { refresh_token: refreshToken } });
  } catch { /* local sign-out must still complete */ }
  clearSession();
}

function authShell(appName, message = '') {
  return `<main class="auth-shell"><section class="auth-card" aria-labelledby="authTitle">
    <div class="auth-brand"><span class="brand-mark" aria-hidden="true">روز</span><div><h1 id="authTitle">${esc(appName || 'روزانه')}</h1><p>برنامه‌ریزی روزمره، کنار دست شما</p></div></div>
    <div class="auth-message" data-auth-message role="status" aria-live="polite">${message ? esc(message) : ''}</div>
    <div data-auth-form></div>
    <section class="auth-demo" aria-label="ورود آزمایشی">
      <button class="btn ghost block" type="button" data-demo-entry>ورود آزمایشی</button>
      <p>بدون ثبت‌نام یا تنظیم سرور؛ داده‌ها فقط در همین مرورگر و جدا از حساب‌های واقعی می‌مانند.</p>
    </section>
  </section><p class="auth-footnote">اطلاعات هر حساب جدا نگهداری می‌شود.</p></main>`;
}

export function mountAuthScreen(root, { config, initialProfile = null, onAuthenticated, onSignedOut, onDemo } = {}) {
  const appName = config && config.appName || 'روزانه';
  root.innerHTML = authShell(appName, callbackError);
  root.hidden = false;
  const formRoot = root.querySelector('[data-auth-form]');
  const messageEl = root.querySelector('[data-auth-message]');
  let busy = false;
  let mode = 'signin';
  let pendingSignup = null;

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
  const setBusy = (button, value, label) => {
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
      button.textContent = button.dataset.previousLabel || label || button.textContent;
      delete button.dataset.previousLabel;
    }
  };
  const switchMode = (next, message = '') => { mode = next; showMessage(message); draw(); };
  const googleButton = () => config && config.googleEnabled
    ? `<div class="auth-divider"><span>یا</span></div><a class="btn auth-google block" href="/api/auth/google">ورود با حساب Google (Gmail)</a>`
    : '';
  const identifierField = (value = '') => `<label class="field"><span class="field-label">ایمیل یا شمارهٔ همراه</span><input type="text" name="identifier" autocomplete="username" inputmode="text" dir="ltr" autocapitalize="none" spellcheck="false" required maxlength="254" value="${esc(value)}" aria-describedby="authIdentifierHint"><span class="form-hint" id="authIdentifierHint">برای شمارهٔ همراه ایران، قالب 09xxxxxxxxx را وارد کنید.</span></label>`;
  const draw = () => {
    if (!config || config.configured !== true) {
      formRoot.innerHTML = `<div class="auth-setup"><strong>ورود هنوز آماده نیست</strong><p>${esc(config && config.error || 'سرور حساب کاربری پیکربندی نشده است.')}</p><p>راهنمای راه‌اندازی در فایل SETUP.md پروژه است.</p></div>`;
      return;
    }
    if (mode === 'signup' && config.registrationEnabled === false) {
      formRoot.innerHTML = `<div class="auth-setup"><strong>ثبت‌نام بسته است</strong><p>مدیر برنامه ثبت‌نام کاربران جدید را موقتاً غیرفعال کرده است.</p><button class="link-btn" type="button" data-mode="signin">بازگشت به ورود</button></div>`;
      return;
    }
    if (mode === 'signin') {
      formRoot.innerHTML = `<form class="auth-form" data-form="signin">
        <h2>ورود به حساب</h2>
        ${identifierField()}
        <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="current-password" required minlength="8" maxlength="256"></label>
        <button class="btn primary block" type="submit">ورود</button>
        <div class="auth-links"><button class="link-btn" type="button" data-mode="signup">ساخت حساب تازه</button></div>
        ${googleButton()}
      </form>`;
    } else if (mode === 'signup') {
      const draftName = pendingSignup ? pendingSignup.full_name : '';
      const draftIdentifier = pendingSignup ? pendingSignup.identifier : '';
      formRoot.innerHTML = `<form class="auth-form" data-form="signup">
        <h2>ساخت حساب</h2>
        <label class="field"><span class="field-label">نام</span><input type="text" name="full_name" autocomplete="name" required maxlength="80" value="${esc(draftName)}"></label>
        ${identifierField(draftIdentifier)}
        <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="new-password" required minlength="8" maxlength="256" aria-describedby="authPasswordHint"><span class="form-hint" id="authPasswordHint">رمز عبور باید دست‌کم ۸ نویسه باشد.</span></label>
        <label class="field"><span class="field-label">تکرار رمز عبور</span><input type="password" name="password_confirm" autocomplete="new-password" required minlength="8" maxlength="256"></label>
        <button class="btn primary block" type="submit">ثبت‌نام</button>
        <div class="auth-links"><button class="link-btn" type="button" data-mode="signin">قبلاً حساب ساخته‌ام</button>${pendingSignup ? '<button class="link-btn" type="button" data-mode="phone-signup">بازگشت به کد پیامکی</button>' : ''}</div>
        ${googleButton()}
      </form>`;
    } else if (mode === 'phone-signup') {
      formRoot.innerHTML = `<form class="auth-form" data-form="phone-signup">
        <h2>تأیید شمارهٔ همراه</h2>
        <p class="small muted">کد ارسال‌شده به <b dir="ltr">${esc(pendingSignup && pendingSignup.identifier || '')}</b> را وارد کنید. کد تا ۵ دقیقه اعتبار دارد.</p>
        <label class="field"><span class="field-label">کد پیامکی</span><input type="text" name="token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9۰-۹٠-٩]{6}" maxlength="6" required aria-describedby="authCodeHint"><span class="form-hint" id="authCodeHint">کد ۶ رقمی پیامک‌شده را وارد کنید.</span></label>
        <button class="btn primary block" type="submit">تأیید و ورود</button>
        <div class="auth-links"><button class="link-btn" type="button" data-action="resend-phone-signup">ارسال دوبارهٔ کد</button><button class="link-btn" type="button" data-mode="signup">بازگشت به ثبت‌نام</button></div>
      </form>`;
    }
  };

  const completeLogin = async (authSession) => {
    if (authSession) writeSession(authSession);
    const result = await apiRequest('/api/me');
    initialProfile = {
      ...result.user,
      ...result.profile,
      email: result.user.email,
      emailConfirmed: result.user.emailConfirmed,
      phoneConfirmed: result.user.phoneConfirmed,
    };
    if (typeof onAuthenticated === 'function') await onAuthenticated(initialProfile);
  };

  formRoot.addEventListener('click', async (event) => {
    const modeButton = event.target.closest('[data-mode]');
    if (modeButton) {
      if (busy) return;
      event.preventDefault();
      switchMode(modeButton.dataset.mode);
      return;
    }
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton || busy) return;
    event.preventDefault();
    const action = actionButton.dataset.action;
    try {
      setBusy(actionButton, true);
      if (action === 'resend-phone-signup') {
        if (!pendingSignup) throw new Error('اطلاعات ثبت‌نام پیدا نشد؛ ثبت‌نام را دوباره آغاز کنید.');
        await apiRequest('/api/auth/signup', { method: 'POST', auth: false, body: pendingSignup });
        showMessage('کد تازه پیامک شد. اگر کد قبلی هنوز معتبر است، همان را هم می‌توانید وارد کنید.', 'success');
      } else if (action === 'signout') {
        await signOut();
        if (typeof onSignedOut === 'function') onSignedOut();
        initialProfile = null;
        pendingSignup = null;
        switchMode('signin', 'از حساب خارج شدید.');
      }
    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      setBusy(actionButton, false);
    }
  });

  formRoot.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-form]');
    if (!form || busy) return;
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      if (form.dataset.form === 'signup') {
        if (values.password !== values.password_confirm) throw new Error('رمز عبور و تکرار آن یکسان نیستند.');
        pendingSignup = {
          full_name: values.full_name.trim(),
          identifier: values.identifier.trim(),
          password: values.password,
        };
        const result = await apiRequest('/api/auth/signup', { method: 'POST', auth: false, body: pendingSignup });
        if (result.requiresPhoneVerification) {
          pendingSignup.identifier = result.phone || pendingSignup.identifier;
          mode = 'phone-signup';
          showMessage('کد تأیید به شمارهٔ همراه فرستاده شد.', 'success');
          draw();
        } else {
          pendingSignup = null;
          await completeLogin(result);
        }
      } else if (form.dataset.form === 'signin') {
        const result = await apiRequest('/api/auth/signin', {
          method: 'POST', auth: false,
          body: { identifier: values.identifier.trim(), password: values.password },
        });
        await completeLogin(result);
      } else if (form.dataset.form === 'phone-signup') {
        if (!pendingSignup) throw new Error('اطلاعات ثبت‌نام منقضی شده است؛ ثبت‌نام را دوباره آغاز کنید.');
        const result = await apiRequest('/api/auth/phone/verify-signup', {
          method: 'POST', auth: false,
          body: { phone: pendingSignup.identifier, token: values.token.trim() },
        });
        pendingSignup = null;
        await completeLogin(result);
      }
    } catch (error) {
      showMessage(error.message, 'error');
    } finally {
      setBusy(button, false);
    }
  });

  draw();
  if (callbackError) showMessage(callbackError, 'error');
  return { showMessage, completeLogin };
}
