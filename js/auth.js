/* نشست ورود، ارتباط هم‌مبدأ با سرور و صفحه‌های حساب */
import { esc } from './util.js';

const SESSION_KEY = 'roozaneh.auth.session.v1';
let session = readSession();
let recoveryMode = false;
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
    expires_in: Number(value.expires_in) || 3600,
    expires_at: Number(value.expires_at) || Math.floor(Date.now() / 1000) + (Number(value.expires_in) || 3600),
    token_type: value.token_type || 'bearer',
    user: value.user || null,
  };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (error) { console.warn('نشست ورود ذخیره نشد', error); }
  return session;
}

function consumeAuthCallback() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#')) return;
  const params = new URLSearchParams(hash.slice(1));
  const error = params.get('error_description') || params.get('error');
  if (error) callbackError = error.replace(/\+/g, ' ').slice(0, 240);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (params.get('type') === 'recovery') recoveryMode = true;
  if (accessToken && refreshToken) {
    writeSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: params.get('expires_in'),
      token_type: params.get('token_type'),
    });
    if (params.get('type') === 'recovery') recoveryMode = true;
  }
  if (accessToken || error || recoveryMode) {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  }
}

consumeAuthCallback();

export function getSession() { return session; }
export function isRecoveryFlow() { return recoveryMode; }
export function callbackMessage() { return callbackError; }
export function setSession(value) { return writeSession(value); }

export function clearSession() {
  session = null;
  recoveryMode = false;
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
  try {
    if (session) await rawRequest('/api/auth/logout', { method: 'POST', token: session.access_token });
  } catch { /* local sign-out must still complete */ }
  clearSession();
}

function phoneForSupabase(value) {
  const input = String(value || '').trim().replace(/[\s()-]/g, '');
  if (/^09\d{9}$/.test(input)) return `+98${input.slice(1)}`;
  if (/^989\d{9}$/.test(input)) return `+${input}`;
  if (/^\+[1-9]\d{7,14}$/.test(input)) return input;
  throw new Error('شماره را با کد کشور وارد کنید؛ نمونه: +989123456789');
}

function authShell(appName, message = '') {
  return `<main class="auth-shell"><section class="auth-card" aria-labelledby="authTitle">
    <div class="auth-brand"><span class="brand-mark">روز</span><div><h1 id="authTitle">${esc(appName || 'روزانه')}</h1><p>حساب امن و اطلاعات شخصی شما</p></div></div>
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
  let pendingPhone = initialProfile && initialProfile.phone || '';
  let mode = recoveryMode ? 'new-password' : (initialProfile && initialProfile.emailConfirmed && !initialProfile.phoneConfirmed ? 'phone' : 'signin');

  const showMessage = (text, type = 'info') => {
    messageEl.textContent = text || '';
    messageEl.className = `auth-message ${type}`;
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
    if (button) {
      if (value) button.dataset.previousLabel = button.textContent;
      button.disabled = value;
      button.textContent = value ? 'لطفاً صبر کنید…' : (button.dataset.previousLabel || label || button.textContent);
    }
  };
  const switchMode = (next, message = '') => { mode = next; showMessage(message); draw(); };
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
        <h2>ورود</h2>
        <label class="field"><span class="field-label">ایمیل</span><input type="email" name="email" autocomplete="email" required maxlength="254"></label>
        <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="current-password" required minlength="8"></label>
        <button class="btn primary block" type="submit">ورود به حساب</button>
        <div class="auth-links"><button class="link-btn" type="button" data-mode="signup">ساخت حساب</button><button class="link-btn" type="button" data-mode="recover">فراموشی رمز</button><button class="link-btn" type="button" data-action="resend">ارسال دوبارهٔ تأیید ایمیل</button></div>
      </form>`;
    } else if (mode === 'signup') {
      formRoot.innerHTML = `<form class="auth-form" data-form="signup">
        <h2>ساخت حساب</h2>
        <label class="field"><span class="field-label">نام کامل</span><input type="text" name="full_name" autocomplete="name" required maxlength="80"></label>
        <label class="field"><span class="field-label">ایمیل</span><input type="email" name="email" autocomplete="email" required maxlength="254"></label>
        <label class="field"><span class="field-label">شمارهٔ موبایل</span><input type="tel" name="phone" autocomplete="tel" placeholder="+989123456789" required maxlength="20"><span class="form-hint">شماره پس از تأیید پیامکی به حساب پیوند می‌شود.</span></label>
        <label class="field"><span class="field-label">رمز عبور</span><input type="password" name="password" autocomplete="new-password" required minlength="8"></label>
        <label class="field"><span class="field-label">تکرار رمز عبور</span><input type="password" name="password_confirm" autocomplete="new-password" required minlength="8"></label>
        <button class="btn primary block" type="submit">ثبت‌نام و ارسال ایمیل تأیید</button>
        <div class="auth-links"><button class="link-btn" type="button" data-mode="signin">قبلاً حساب دارم</button></div>
      </form>`;
    } else if (mode === 'phone') {
      formRoot.innerHTML = `<form class="auth-form" data-form="phone">
        <h2>تأیید شمارهٔ موبایل</h2><p class="small muted">برای تکمیل ثبت‌نام، کد پیامکی را وارد کنید.</p>
        <label class="field"><span class="field-label">شمارهٔ موبایل</span><input type="tel" name="phone" autocomplete="tel" value="${esc(pendingPhone)}" placeholder="+989123456789" required maxlength="20"></label>
        <div class="row wrap" style="gap:8px"><button class="btn ghost" type="button" data-action="send-phone">ارسال کد پیامکی</button>
        <label class="field grow"><span class="field-label">کد تأیید</span><input type="text" name="token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="کد ۶ رقمی" required></label></div>
        <button class="btn primary block" type="submit">تأیید و ورود</button>
        <button class="link-btn" type="button" data-action="signout">خروج از این حساب</button>
      </form>`;
    } else if (mode === 'verify-email') {
      const email = initialProfile && initialProfile.email || '';
      formRoot.innerHTML = `<div class="auth-form"><h2>تأیید ایمیل</h2><p class="small muted">برای ${esc(email)} پیوند تأیید فرستاده شده است. ایمیل را تأیید کنید و سپس وارد شوید.</p>
        <button class="btn primary block" type="button" data-action="resend">ارسال دوبارهٔ ایمیل تأیید</button><button class="link-btn" type="button" data-action="signout">بازگشت به ورود</button></div>`;
    } else if (mode === 'recover') {
      formRoot.innerHTML = `<form class="auth-form" data-form="recover"><h2>بازیابی رمز عبور</h2><label class="field"><span class="field-label">ایمیل حساب</span><input type="email" name="email" autocomplete="email" required maxlength="254"></label><button class="btn primary block" type="submit">ارسال پیوند بازیابی</button><button class="link-btn" type="button" data-mode="signin">بازگشت به ورود</button></form>`;
    } else if (mode === 'new-password') {
      formRoot.innerHTML = `<form class="auth-form" data-form="new-password"><h2>تعیین رمز تازه</h2><label class="field"><span class="field-label">رمز عبور جدید</span><input type="password" name="password" autocomplete="new-password" required minlength="8"></label><label class="field"><span class="field-label">تکرار رمز عبور</span><input type="password" name="password_confirm" autocomplete="new-password" required minlength="8"></label><button class="btn primary block" type="submit">ذخیرهٔ رمز</button></form>`;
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
    if (!result.user.emailConfirmed) {
      mode = 'verify-email';
      showMessage('ابتدا ایمیل خود را تأیید کنید.', 'warn');
      draw();
      return;
    }
    if (!result.user.phoneConfirmed) {
      pendingPhone = result.user.phone || result.profile.phone || pendingPhone;
      mode = 'phone';
      showMessage('ایمیل تأیید شد؛ حالا شمارهٔ موبایل را با کد پیامکی تأیید کنید.', 'success');
      draw();
      return;
    }
    if (recoveryMode) {
      mode = 'new-password';
      draw();
      return;
    }
    recoveryMode = false;
    if (typeof onAuthenticated === 'function') await onAuthenticated(initialProfile);
  };

  formRoot.addEventListener('click', async (event) => {
    const modeButton = event.target.closest('[data-mode]');
    if (modeButton) { event.preventDefault(); switchMode(modeButton.dataset.mode); return; }
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton || busy) return;
    event.preventDefault();
    const action = actionButton.dataset.action;
    try {
      setBusy(actionButton, true);
      if (action === 'send-phone') {
        const phoneInput = formRoot.querySelector('[name="phone"]');
        pendingPhone = phoneForSupabase(phoneInput && phoneInput.value);
        await apiRequest('/api/auth/phone/send', { method: 'POST', body: { phone: pendingPhone } });
        if (phoneInput) phoneInput.value = pendingPhone;
        showMessage('کد پیامکی ارسال شد. اگر کد نرسید، کمی بعد دوباره تلاش کنید.', 'success');
      } else if (action === 'resend') {
        const email = formRoot.querySelector('[name="email"]')?.value || (initialProfile && initialProfile.email) || '';
        if (!email) throw new Error('ایمیل حساب را ابتدا وارد کنید.');
        await apiRequest('/api/auth/resend', { method: 'POST', auth: false, body: { email } });
        showMessage('اگر این ایمیل حسابی دارد، پیوند تأیید برایش ارسال شده است.', 'success');
      } else if (action === 'signout') {
        await signOut();
        if (typeof onSignedOut === 'function') onSignedOut();
        initialProfile = null;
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
        pendingPhone = phoneForSupabase(values.phone);
        const result = await apiRequest('/api/auth/signup', {
          method: 'POST', auth: false,
          body: { full_name: values.full_name.trim(), email: values.email.trim(), phone: pendingPhone, password: values.password },
        });
        if (result.access_token) {
          writeSession(result);
          await completeLogin(result);
        } else {
          switchMode('signin', 'ثبت‌نام انجام شد. ایمیل را باز و پیوند تأیید را بزنید؛ سپس وارد شوید.');
        }
      } else if (form.dataset.form === 'signin') {
        const result = await apiRequest('/api/auth/signin', {
          method: 'POST', auth: false,
          body: { email: values.email.trim(), password: values.password },
        });
        await completeLogin(result);
      } else if (form.dataset.form === 'phone') {
        const phone = phoneForSupabase(values.phone);
        const result = await apiRequest('/api/auth/phone/verify', {
          method: 'POST', body: { phone, token: values.token.trim() },
        });
        if (result.access_token) writeSession(result);
        await completeLogin(result.access_token ? result : undefined);
      } else if (form.dataset.form === 'recover') {
        await apiRequest('/api/auth/recover', { method: 'POST', auth: false, body: { email: values.email.trim() } });
        switchMode('signin', 'اگر ایمیلی برای این حساب ثبت شده باشد، پیوند بازیابی ارسال می‌شود.');
      } else if (form.dataset.form === 'new-password') {
        if (values.password !== values.password_confirm) throw new Error('رمز عبور و تکرار آن یکسان نیستند.');
        await apiRequest('/api/auth/user', { method: 'PUT', body: { password: values.password } });
        await signOut();
        switchMode('signin', 'رمز تازه ذخیره شد؛ با رمز جدید وارد شوید.');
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
