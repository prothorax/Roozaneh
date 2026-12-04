/* مدیریت برنامه: هویت بصری، کاربران، تنظیمات، پیش‌فرض‌ها و داده‌ها */
import { esc, toFa } from '../util.js';
import { icon, confirmDialog, toast, openModal } from '../ui.js';
import {
  getAppSettings, saveAppSettings, listAccounts, refreshAccounts, addAccount, setAccountPassword,
  setAccountRole, setAccountActive, removeAccount, applyAppearanceToAllAccounts,
} from '../auth.js';
import { emit, deleteAccountStorage } from '../store.js';
import { refreshSent } from '../inbox.js';
import { PASSWORD_HINT } from '../password.js';
import {
  subscriptionUserChip, subscriptionUserButtons, subscriptionsAdminHTML, subscriptionAdminActions,
} from './admin-subscriptions.js';
import {
  notificationsAdminHTML, bindNotificationsAdmin, notificationAdminActions,
} from './admin-notifications.js';

const THEMES = [
  { key: 'dark', label: 'تیره' },
  { key: 'light', label: 'روشن' },
  { key: 'system', label: 'هماهنگ با سیستم' },
];
const ACCENTS = [
  { key: 'mint', label: 'نعنایی' },
  { key: 'iris', label: 'بنفش' },
  { key: 'amber', label: 'کهربایی' },
  { key: 'rose', label: 'گلی' },
  { key: 'sky', label: 'آبی' },
];
const FONT_FAMILIES = [
  { key: 'vazirmatn', label: 'وزیرمتن' },
  { key: 'system', label: 'فونت دستگاه' },
];
const FONT_SCALES = [
  { value: 0.9, label: 'کوچک' },
  { value: 1, label: 'معمولی' },
  { value: 1.1, label: 'بزرگ' },
  { value: 1.2, label: 'بزرگ‌تر' },
];
const LINE_SPACINGS = [
  { key: 'compact', label: 'فشرده' },
  { key: 'normal', label: 'معمولی' },
  { key: 'relaxed', label: 'باز' },
];
const WEEK_STARTS = [
  { key: 'sat', label: 'شنبه' },
  { key: 'sun', label: 'یکشنبه' },
];
const IMAGE_MAX_BYTES = 400 * 1024;
const FILE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
const DEFAULT_PATCH = {
  appName: 'روزانه', tagline: 'برنامه‌ریزی روزمره، کنار دست شما', brandText: 'روز', logoImage: '', iconImage: '',
  registrationEnabled: true, announcement: '',
  defaultTheme: 'dark', defaultAccent: 'mint', defaultFontFamily: 'vazirmatn',
  defaultFontScale: 1, defaultLineSpacing: 'normal', defaultWeekStart: 'sat',
  pomodoroWork: 25, pomodoroBreak: 5, pomodoroLong: 15,
  subscriptionRequired: true, trialDays: 7, paymentBankName: '', paymentCardHolder: '', paymentCardNumber: '', paymentIban: '', paymentNote: '',
};

const value = (id) => document.getElementById(id)?.value || '';

function broadcastConfig(config) {
  window.dispatchEvent(new CustomEvent('roozaneh:config-updated', { detail: config || getAppSettings() }));
}

function download(name, text) {
  try {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('فایل تنظیمات ساخته شد');
  } catch (error) {
    console.error(error);
    toast('ساخت فایل ممکن نشد', 'error');
  }
}

function optionsHTML(items, selected, numeric = false) {
  return items.map((item) => {
    const itemValue = numeric ? String(item.value) : item.key;
    const isSelected = numeric ? Number(selected) === Number(item.value) : selected === item.key;
    return `<option value="${esc(itemValue)}"${isSelected ? ' selected' : ''}>${esc(item.label)}</option>`;
  }).join('');
}

function bindImageInput(root, selector, key, successText) {
  const input = root.querySelector(selector);
  if (!input) return;
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('فایل انتخابی تصویر نیست', 'error'); return; }
    if (file.size > IMAGE_MAX_BYTES) { toast('حجم تصویر نباید بیشتر از ۴۰۰ کیلوبایت باشد', 'error'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const config = await saveAppSettings({ [key]: String(reader.result) });
        broadcastConfig(config);
        toast(successText);
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    };
    reader.onerror = () => toast('خواندن تصویر ممکن نشد', 'error');
    reader.readAsDataURL(file);
  });
}

function brandHTML(settings) {
  const logoPreview = settings.logoImage
    ? `<img src="${esc(settings.logoImage)}" alt="لوگوی برنامه">`
    : esc(settings.brandText);
  const iconPreview = settings.iconImage
    ? `<img src="${esc(settings.iconImage)}" alt="آیکون برنامه">`
    : icon('star', 22);
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('sparkles', 16)} هویت برنامه</div><div class="card-actions"><span class="chip">برای همهٔ حساب‌ها</span></div></div>
    <div class="card-body">
      <div class="form-grid">
        <label class="field"><span class="field-label">نام برنامه</span><input id="adminAppName" type="text" maxlength="40" value="${esc(settings.appName)}"></label>
        <label class="field"><span class="field-label">شعار یا زیرنویس</span><input id="adminTagline" type="text" maxlength="80" value="${esc(settings.tagline)}"></label>
        <label class="field"><span class="field-label">نشانهٔ متنی</span><input id="adminBrandText" type="text" maxlength="4" value="${esc(settings.brandText)}"><span class="form-hint">اگر لوگو نگذارید، همین نوشته در نشان برنامه دیده می‌شود.</span></label>
      </div>
      <div class="admin-media-row">
        <div class="admin-media">
          <span class="admin-media-preview">${logoPreview}</span>
          <div class="grow"><strong class="small">لوگوی برنامه</strong><p class="tiny muted">در صفحهٔ ورود و نوار کنار برنامه دیده می‌شود.</p></div>
          <input id="adminLogoFile" type="file" accept="${FILE_ACCEPT}" hidden>
          <button class="btn ghost sm" type="button" data-act="admin:pickLogo">انتخاب تصویر</button>
          ${settings.logoImage ? '<button class="btn ghost sm" type="button" data-act="admin:clearLogo">حذف لوگو</button>' : ''}
        </div>
        <div class="admin-media">
          <span class="admin-media-preview round">${iconPreview}</span>
          <div class="grow"><strong class="small">آیکون برنامه</strong><p class="tiny muted">آیکونی که در زبانهٔ مرورگر و صفحهٔ اصلی دستگاه دیده می‌شود.</p></div>
          <input id="adminIconFile" type="file" accept="${FILE_ACCEPT}" hidden>
          <button class="btn ghost sm" type="button" data-act="admin:pickIcon">انتخاب آیکون</button>
          ${settings.iconImage ? '<button class="btn ghost sm" type="button" data-act="admin:clearIcon">حذف آیکون</button>' : ''}
        </div>
      </div>
      <div class="row wrap"><button class="btn primary" type="button" data-act="admin:saveBrand">ذخیرهٔ هویت برنامه</button><span class="small muted">تصویرها روی سرور ذخیره می‌شوند؛ حداکثر ۴۰۰ کیلوبایت.</span></div>
    </div>
  </section>`;
}

function usersHTML() {
  const users = listAccounts();
  const rows = users.map((user) => `<article class="admin-user">
    <div class="admin-user-info"><strong>${esc(user.full_name || 'بدون نام')}</strong><span dir="ltr">${esc(user.identifier)}</span><span>${user.kind === 'email' ? 'ایمیل' : 'شمارهٔ همراه'}</span></div>
    <div class="admin-user-meta">
      <span class="chip ${user.role === 'admin' ? 'on' : ''}">${user.role === 'admin' ? 'مدیر' : 'کاربر'}</span>
      <span class="chip ${user.active ? 'good' : 'danger'}">${user.active ? 'فعال' : 'غیرفعال'}</span>
      ${user.isCurrent ? '<span class="chip">حساب جاری</span>' : ''}
      ${subscriptionUserChip(user)}
    </div>
    <div class="admin-user-actions">
      <button class="btn ghost sm" type="button" data-act="admin:resetPassword" data-id="${esc(user.id)}">تغییر رمز</button>
      ${user.isCurrent ? '' : `<button class="btn ghost sm" type="button" data-act="admin:toggleActive" data-id="${esc(user.id)}" data-active="${user.active ? 'false' : 'true'}">${user.active ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>
      <button class="btn ghost sm" type="button" data-act="admin:toggleRole" data-id="${esc(user.id)}" data-role="${user.role === 'admin' ? 'user' : 'admin'}">${user.role === 'admin' ? 'گرفتن نقش مدیر' : 'ارتقا به مدیر'}</button>
      ${subscriptionUserButtons(user)}
      <button class="btn danger sm" type="button" data-act="admin:deleteUser" data-id="${esc(user.id)}">حذف حساب</button>`}
    </div>
  </article>`).join('');
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('inbox', 16)} کاربران</div>
      <div class="card-actions"><span class="chip">${toFa(users.length)} حساب</span>
        <button class="btn ghost sm" type="button" data-act="admin:refresh">${icon('reset', 14)} به‌روزرسانی</button></div></div>
    <div class="card-body">
      <form id="adminAddUser" class="form-grid" autocomplete="off">
        <label class="field"><span class="field-label">نام کاربر</span><input name="full_name" type="text" required maxlength="80"></label>
        <label class="field"><span class="field-label">ایمیل یا شمارهٔ همراه</span><input name="identifier" type="text" required maxlength="254" dir="ltr" autocapitalize="none" spellcheck="false"></label>
        <label class="field"><span class="field-label">رمز عبور</span><input name="password" type="password" required maxlength="256" dir="ltr" autocomplete="new-password" data-pw-check aria-describedby="adminPasswordHint"><span class="form-hint" id="adminPasswordHint">${PASSWORD_HINT} همین رمز را به کاربر بدهید.</span></label>
        <label class="field"><span class="field-label">تکرار رمز عبور</span><input name="password_confirm" type="password" required maxlength="256" dir="ltr" autocomplete="new-password" data-pw-confirm></label>
        <label class="field"><span class="field-label">نقش</span><select name="role"><option value="user">کاربر</option><option value="admin">مدیر</option></select></label>
        <div style="grid-column:1/-1"><button class="btn primary" type="submit">${icon('plus', 15)} افزودن کاربر</button></div>
      </form>
      <div class="divider"></div>
      ${rows || '<div class="empty">هنوز حسابی ساخته نشده است.</div>'}
      <p class="small muted">حساب‌ها روی سرور ذخیره می‌شوند و مدیر به کارها، یادداشت‌ها و داده‌های شخصی کاربران دسترسی ندارد.</p>
    </div>
  </section>`;
}

function generalHTML(settings) {
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('settings', 16)} تنظیمات عمومی</div></div>
    <div class="card-body">
      <div class="form-grid">
        <label class="toggle admin-toggle"><input id="adminRegistration" type="checkbox" ${settings.registrationEnabled ? 'checked' : ''}><span class="track"></span><span class="small">پذیرش ثبت‌نام کاربر تازه</span></label>
        <label class="field full"><span class="field-label">پیام عمومی برای کاربران</span><textarea id="adminAnnouncement" rows="3" maxlength="300">${esc(settings.announcement)}</textarea><span class="form-hint">بالای صفحهٔ کاربران دیده می‌شود؛ خالی بگذارید تا چیزی نشان داده نشود.</span></label>
      </div>
      <div class="row wrap"><button class="btn primary" type="button" data-act="admin:saveGeneral">ذخیرهٔ تنظیمات عمومی</button></div>
    </div>
  </section>`;
}

function defaultsHTML(settings) {
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('layers', 16)} ظاهر و پیش‌فرض‌ها</div><div class="card-actions"><span class="chip">حساب‌های تازه</span></div></div>
    <div class="card-body">
      <p class="small muted">این مقادیر برای حساب‌های تازه به کار می‌رود. با دکمهٔ «اعمال روی همه» می‌توانید همین ظاهر را روی حساب‌های موجود هم بگذارید.</p>
      <div class="form-grid">
        <label class="field"><span class="field-label">تم</span><select id="adminDefaultTheme">${optionsHTML(THEMES, settings.defaultTheme)}</select></label>
        <label class="field"><span class="field-label">رنگ اصلی</span><select id="adminDefaultAccent">${optionsHTML(ACCENTS, settings.defaultAccent)}</select></label>
        <label class="field"><span class="field-label">فونت</span><select id="adminDefaultFontFamily">${optionsHTML(FONT_FAMILIES, settings.defaultFontFamily)}</select></label>
        <label class="field"><span class="field-label">اندازهٔ نوشته</span><select id="adminDefaultFontScale">${optionsHTML(FONT_SCALES, settings.defaultFontScale, true)}</select></label>
        <label class="field"><span class="field-label">فاصلهٔ خطوط</span><select id="adminDefaultLineSpacing">${optionsHTML(LINE_SPACINGS, settings.defaultLineSpacing)}</select></label>
        <label class="field"><span class="field-label">شروع هفته</span><select id="adminDefaultWeekStart">${optionsHTML(WEEK_STARTS, settings.defaultWeekStart)}</select></label>
        <label class="field"><span class="field-label">زمان تمرکز (دقیقه)</span><input id="adminPomodoroWork" type="number" min="1" max="180" value="${Number(settings.pomodoroWork)}"></label>
        <label class="field"><span class="field-label">استراحت کوتاه (دقیقه)</span><input id="adminPomodoroBreak" type="number" min="1" max="60" value="${Number(settings.pomodoroBreak)}"></label>
        <label class="field"><span class="field-label">استراحت بلند (دقیقه)</span><input id="adminPomodoroLong" type="number" min="1" max="90" value="${Number(settings.pomodoroLong)}"></label>
      </div>
      <div class="row wrap">
        <button class="btn primary" type="button" data-act="admin:saveDefaults">ذخیرهٔ پیش‌فرض‌ها</button>
        <button class="btn ghost" type="button" data-act="admin:applyDefaults">اعمال روی همهٔ حساب‌ها</button>
      </div>
    </div>
  </section>`;
}

function dataHTML() {
  const users = listAccounts();
  const admins = users.filter((user) => user.role === 'admin').length;
  const active = users.filter((user) => user.active).length;
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('download', 16)} داده و پشتیبان</div></div>
    <div class="card-body">
      <div class="admin-stats">
        <span class="chip">${toFa(users.length)} کاربر</span>
        <span class="chip">${toFa(admins)} مدیر</span>
        <span class="chip">${toFa(active)} فعال</span>
        <span class="chip">داده‌ها روی سرور</span>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>پشتیبان تنظیمات</strong><span>خروجی JSON از هویت برنامه و تنظیمات مدیریت</span></div>
        <button class="btn ghost sm" type="button" data-act="admin:exportSettings">${icon('download', 15)} خروجی</button>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>بازگردانی تنظیمات</strong><span>بارگذاری فایل پشتیبان تنظیمات</span></div>
        <button class="btn ghost sm" type="button" data-act="admin:importSettings">${icon('upload', 15)} ورودی</button>
        <input id="adminImportSettings" type="file" accept="application/json,.json" hidden>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>بازگشت به تنظیمات پیش‌فرض</strong><span>نام، لوگو، آیکون و تنظیمات مدیریت پاک می‌شود</span></div>
        <button class="btn danger sm" type="button" data-act="admin:resetSettings">${icon('reset', 15)} بازنشانی</button>
      </div>
      <p class="small muted">دادهٔ هر کاربر (کارها، عادت‌ها، یادداشت‌ها) در پایگاه‌دادهٔ سرور نگه داشته می‌شود و کاربر می‌تواند از «تنظیمات ← داده‌ها» پشتیبان بگیرد.</p>
    </div>
  </section>`;
}

export const admin = {
  id: 'admin',
  title: 'مدیریت',
  icon: 'settings',

  render() {
    const settings = getAppSettings();
    return `<div class="row wrap" style="justify-content:space-between;gap:10px">
        <div><h2 style="font-size:19px">مدیریت برنامه</h2><p class="small muted">هویت، کاربران، تنظیمات و داده‌های روزانه</p></div>
        <span class="chip">مدیر</span>
      </div>
      ${brandHTML(settings)}${usersHTML()}${notificationsAdminHTML()}${subscriptionsAdminHTML(settings)}${generalHTML(settings)}${defaultsHTML(settings)}${dataHTML()}`;
  },

  mount(root) {
    const form = root.querySelector('#adminAddUser');
    if (form) {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const values = Object.fromEntries(new FormData(form).entries());
        if (values.password !== values.password_confirm) {
          toast('رمز عبور و تکرار آن یکسان نیستند', 'error', 5000);
          return;
        }
        button.disabled = true;
        try {
          await addAccount({ fullName: values.full_name, identifier: values.identifier, password: values.password, role: values.role });
          toast('کاربر تازه اضافه شد');
          emit();
        } catch (error) {
          toast(error.message, 'error', 5000);
        } finally {
          button.disabled = false;
        }
      });
    }
    bindImageInput(root, '#adminLogoFile', 'logoImage', 'لوگو ذخیره شد');
    bindImageInput(root, '#adminIconFile', 'iconImage', 'آیکون برنامه ذخیره شد');
    bindNotificationsAdmin(root);
    const importer = root.querySelector('#adminImportSettings');
    if (importer) {
      importer.addEventListener('change', () => {
        const file = importer.files && importer.files[0];
        importer.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const parsed = JSON.parse(String(reader.result));
            if (!parsed || typeof parsed !== 'object') throw new Error('ساختار فایل معتبر نیست');
            const config = await saveAppSettings(parsed);
            broadcastConfig(config);
            toast('تنظیمات بازگردانی شد');
            emit();
          } catch (error) { toast(error.message || 'فایل معتبر نیست', 'error', 5000); }
        };
        reader.onerror = () => toast('خواندن فایل ممکن نشد', 'error');
        reader.readAsText(file);
      });
    }
  },

  actions: {
    ...subscriptionAdminActions,
    ...notificationAdminActions,
    'admin:refresh': async () => {
      try {
        await refreshAccounts();
        await refreshSent().catch(() => {});
        toast('فهرست کاربران به‌روز شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:saveBrand': async () => {
      try {
        const config = await saveAppSettings({ appName: value('adminAppName'), tagline: value('adminTagline'), brandText: value('adminBrandText') });
        broadcastConfig(config);
        toast('هویت برنامه ذخیره شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:pickLogo': () => document.getElementById('adminLogoFile')?.click(),
    'admin:pickIcon': () => document.getElementById('adminIconFile')?.click(),
    'admin:clearLogo': async () => {
      try {
        const config = await saveAppSettings({ logoImage: '' });
        broadcastConfig(config);
        toast('لوگو حذف شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:clearIcon': async () => {
      try {
        const config = await saveAppSettings({ iconImage: '' });
        broadcastConfig(config);
        toast('آیکون برنامه حذف شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:saveGeneral': async () => {
      try {
        const config = await saveAppSettings({
          registrationEnabled: Boolean(document.getElementById('adminRegistration')?.checked),
          announcement: value('adminAnnouncement'),
        });
        broadcastConfig(config);
        toast('تنظیمات عمومی ذخیره شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:saveDefaults': async () => {
      try {
        const config = await saveAppSettings({
          defaultTheme: value('adminDefaultTheme'),
          defaultAccent: value('adminDefaultAccent'),
          defaultFontFamily: value('adminDefaultFontFamily'),
          defaultFontScale: value('adminDefaultFontScale'),
          defaultLineSpacing: value('adminDefaultLineSpacing'),
          defaultWeekStart: value('adminDefaultWeekStart'),
          pomodoroWork: value('adminPomodoroWork'),
          pomodoroBreak: value('adminPomodoroBreak'),
          pomodoroLong: value('adminPomodoroLong'),
        });
        broadcastConfig(config);
        toast('پیش‌فرض‌ها ذخیره شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:applyDefaults': async () => {
      try {
        const count = await applyAppearanceToAllAccounts(getAppSettings());
        toast(count ? `ظاهر پیش‌فرض روی ${toFa(count)} حساب اعمال شد` : 'برای اعمال، اول پیش‌فرض‌ها را ذخیره کنید');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:toggleActive': async ({ id, active }) => {
      try {
        await setAccountActive(id, active === 'true');
        toast(active === 'true' ? 'حساب کاربر فعال شد' : 'حساب کاربر غیرفعال شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:toggleRole': async ({ id, role }) => {
      try {
        await setAccountRole(id, role);
        toast(role === 'admin' ? 'نقش مدیر اعطا شد' : 'نقش مدیر برداشته شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:resetPassword': ({ id }) => {
      const user = listAccounts().find((item) => item.id === id);
      const label = user ? (user.full_name || user.identifier) : 'این حساب';
      openModal({
        title: 'تغییر رمز عبور',
        body: `<p class="small muted">رمز تازه برای «${esc(label)}»</p>
          <label class="field"><span class="field-label">رمز عبور تازه</span><input id="adminNewPassword" type="password" autocomplete="new-password" maxlength="256" dir="ltr" data-pw-check><span class="form-hint">${PASSWORD_HINT}</span></label>
          <label class="field"><span class="field-label">تکرار رمز تازه</span><input id="adminNewPasswordConfirm" type="password" autocomplete="new-password" maxlength="256" dir="ltr" data-pw-confirm></label>
          <p class="form-hint">با تغییر رمز، نشست‌های فعلی این کاربر بسته می‌شوند.</p>`,
        footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">انصراف</button><button class="btn primary" data-save type="button">ذخیرهٔ رمز</button>',
        onInit(root, close) {
          root.querySelector('[data-save]').addEventListener('click', async (event) => {
            const button = event.currentTarget;
            const pass = root.querySelector('#adminNewPassword').value;
            const confirm = root.querySelector('#adminNewPasswordConfirm').value;
            if (pass !== confirm) { toast('رمز و تکرار آن یکسان نیستند', 'error'); return; }
            button.disabled = true;
            try {
              await setAccountPassword(id, pass);
              close();
              toast('رمز عبور تغییر کرد');
            } catch (error) {
              toast(error.message, 'error', 6000);
              button.disabled = false;
            }
          });
        },
      });
    },
    'admin:deleteUser': async ({ id }) => {
      const user = listAccounts().find((item) => item.id === id);
      const label = user ? (user.full_name || user.identifier) : 'این حساب';
      if (!await confirmDialog(`حساب ${label} و همهٔ اطلاعات همان حساب برای همیشه حذف شود؟`, { title: 'حذف حساب', okLabel: 'حذف کامل' })) return;
      try {
        await removeAccount(id);
        deleteAccountStorage(id);
        toast('حساب و داده‌های آن حذف شدند');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:exportSettings': () => {
      download('roozaneh-settings.json', JSON.stringify(getAppSettings(), null, 2));
    },
    'admin:importSettings': () => document.getElementById('adminImportSettings')?.click(),
    'admin:resetSettings': async () => {
      if (!await confirmDialog('تنظیمات مدیریت به حالت پیش‌فرض برگردد؟ نام، لوگو، آیکون و پیام عمومی پاک می‌شوند.', { title: 'بازنشانی تنظیمات', okLabel: 'بازنشانی' })) return;
      try {
        const config = await saveAppSettings(DEFAULT_PATCH);
        broadcastConfig(config);
        toast('تنظیمات بازنشانی شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
  },
};
