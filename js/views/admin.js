/* مدیریت حساب‌ها و پیکربندی سراسری برنامه */
import { esc } from '../util.js';
import { icon, confirmDialog, toast } from '../ui.js';
import { apiRequest } from '../auth.js';
import { emit } from '../store.js';

let data = { users: [], settings: null, currentUserId: '' };
let loading = false;

document.addEventListener('change', (event) => {
  if (event.target && event.target.id === 'adminSmsProvider') {
    const selected = event.target.value;
    document.querySelectorAll('[data-sms-fields]').forEach((panel) => {
      panel.hidden = panel.dataset.smsFields !== selected;
    });
    const clearCredentials = document.getElementById('adminSmsClearWrap');
    if (clearCredentials) clearCredentials.hidden = selected === 'supabase';
  }
});
let errorText = '';
let loaded = false;
let adminAccountId = '';

function settingsHTML() {
  const settings = data.settings || { appName: 'روزانه', registrationEnabled: true, announcement: '' };
  const smsProvider = settings.smsProvider || 'supabase';
  const smsFields = settings.smsFields || {};
  const smsSaved = settings.smsSaved || {};
  const secretHint = 'برای حفظ مقدار ذخیره‌شده خالی بگذارید';
  const smsStatus = smsProvider === 'supabase'
    ? 'ارسال پیامک با تنظیمات Supabase انجام می‌شود'
    : (settings.smsConfigured ? 'پیکربندی کامل' : 'نیازمند تکمیل تنظیمات');
  return `<section class="card"><div class="card-head"><div class="card-title">${icon('settings', 16)} تنظیمات سراسری</div></div>
    <div class="card-body"><div class="form-grid">
      <label class="field"><span class="field-label">نام برنامه</span><input id="adminAppName" type="text" maxlength="40" value="${esc(settings.appName)}"></label>
      <label class="toggle admin-toggle"><input id="adminRegistration" type="checkbox" ${settings.registrationEnabled ? 'checked' : ''}><span class="track"></span><span class="small">پذیرش ثبت‌نام جدید</span></label>
      <label class="field full"><span class="field-label">پیام عمومی برای کاربران</span><textarea id="adminAnnouncement" rows="3" maxlength="300">${esc(settings.announcement || '')}</textarea></label>
    </div>
    <div class="admin-sms-settings">
      <h3>پنل پیامکی و تأیید موبایل</h3>
      <p class="small muted">این پنل‌ها برای شماره‌های ایران هستند. کلیدها در سرور رمزگذاری می‌شوند و دوباره به مرورگر نمایش داده نمی‌شوند؛ پیامک‌های تأیید ممکن است هزینه داشته باشند.</p>
      <div class="form-grid">
        <label class="field full"><span class="field-label">ارائه‌دهندهٔ پیامک</span><select id="adminSmsProvider">
          <option value="supabase" ${smsProvider === 'supabase' ? 'selected' : ''}>Supabase (ارائه‌دهندهٔ پیامک تنظیم‌شده در Supabase)</option>
          <option value="sms_ir" ${smsProvider === 'sms_ir' ? 'selected' : ''}>SMS.ir</option>
          <option value="meli_payamak" ${smsProvider === 'meli_payamak' ? 'selected' : ''}>ملی پیامک</option>
          <option value="faraz_sms" ${smsProvider === 'faraz_sms' ? 'selected' : ''}>فراز اس‌ام‌اس</option>
        </select></label>
        <div class="admin-sms-status full"><span class="chip ${settings.smsConfigured ? 'good' : (smsProvider === 'supabase' ? 'good' : 'warn')}">${smsStatus}</span><span class="small muted">اگر اطلاعات پنل ناقص باشد، ارسال کد انجام نمی‌شود.</span></div>
        <div class="admin-sms-fields full" data-sms-fields="sms_ir" ${smsProvider === 'sms_ir' ? '' : 'hidden'}>
          <div class="form-grid">
            <label class="field"><span class="field-label">کلید API در SMS.ir</span><input id="adminSmsIrKey" type="password" autocomplete="new-password" placeholder="${smsSaved.apiKey ? secretHint : 'کلید API پنل'}"></label>
            <label class="field"><span class="field-label">شناسهٔ قالب تأیید</span><input id="adminSmsIrTemplate" inputmode="numeric" value="${esc(smsFields.templateId)}" placeholder="شناسهٔ الگوی تأیید"></label>
            <label class="field"><span class="field-label">نام متغیر کد در قالب</span><input id="adminSmsIrParameter" value="${esc(smsFields.parameterName || 'Code')}" placeholder="مثلاً Code"></label>
            <p class="form-hint full">در قالب SMS.ir متغیر کد را با همان نام وارد کنید؛ مستندات: <a href="https://sms.ir/rest-api/" target="_blank" rel="noopener noreferrer">راهنمای رسمی SMS.ir</a></p>
          </div>
        </div>
        <div class="admin-sms-fields full" data-sms-fields="meli_payamak" ${smsProvider === 'meli_payamak' ? '' : 'hidden'}>
          <div class="form-grid">
            <label class="field"><span class="field-label">نام کاربری پنل</span><input id="adminMeliUsername" type="password" autocomplete="new-password" placeholder="${smsSaved.username ? secretHint : 'نام کاربری ملی پیامک'}"></label>
            <label class="field"><span class="field-label">رمز عبور یا کلید API</span><input id="adminMeliPassword" type="password" autocomplete="new-password" placeholder="${smsSaved.password ? secretHint : 'رمز عبور یا API Key'}"></label>
            <label class="field"><span class="field-label">شناسهٔ متن پیش‌فرض (bodyId)</span><input id="adminMeliBodyId" inputmode="numeric" value="${esc(smsFields.bodyId)}" placeholder="شناسهٔ پترن تأییدشده"></label>
            <p class="form-hint full">متن پیش‌فرض باید یک متغیر برای کد داشته باشد؛ مستندات: <a href="https://www.melipayamak.com/api/sendbybasenumber2/" target="_blank" rel="noopener noreferrer">راهنمای رسمی ملی پیامک</a></p>
          </div>
        </div>
        <div class="admin-sms-fields full" data-sms-fields="faraz_sms" ${smsProvider === 'faraz_sms' ? '' : 'hidden'}>
          <div class="form-grid">
            <label class="field"><span class="field-label">کلید API</span><input id="adminFarazKey" type="password" autocomplete="new-password" placeholder="${smsSaved.apiKey ? secretHint : 'کلید API فراز اس‌ام‌اس'}"></label>
            <label class="field"><span class="field-label">کد پترن</span><input id="adminFarazPattern" value="${esc(smsFields.patternCode)}" placeholder="کد الگوی تأیید"></label>
            <label class="field"><span class="field-label">شمارهٔ خط خدماتی</span><input id="adminFarazLine" inputmode="numeric" value="${esc(smsFields.lineNumber)}" placeholder="شمارهٔ خط پنل"></label>
            <label class="field"><span class="field-label">نام متغیر کد</span><input id="adminFarazAttribute" value="${esc(smsFields.attributeName || 'var1')}" placeholder="مثلاً var1"></label>
            <p class="form-hint full">نام متغیر باید با پترن پنل یکسان باشد؛ مستندات: <a href="https://www.farazsms.com/webservice/" target="_blank" rel="noopener noreferrer">راهنمای رسمی فراز اس‌ام‌اس</a></p>
          </div>
        </div>
        <label id="adminSmsClearWrap" class="toggle admin-toggle full" ${smsProvider === 'supabase' ? 'hidden' : ''}><input id="adminSmsClear" type="checkbox"><span class="track"></span><span class="small">حذف اطلاعات محرمانهٔ ذخیره‌شدهٔ این پنل</span></label>
      </div>
    </div>
    <div class="row wrap"><button class="btn primary" type="button" data-act="admin:saveSettings">ذخیرهٔ تنظیمات</button><span class="small muted">تنظیمات شخصی و داده‌های خصوصی کاربران تغییر نمی‌کند.</span></div></div></section>`;
}

function usersHTML() {
  if (loading && !loaded) return '<section class="card"><div class="empty">در حال بارگذاری فهرست کاربران…</div></section>';
  if (errorText) return `<section class="card"><div class="empty"><strong>فهرست بارگذاری نشد</strong><span class="small">${esc(errorText)}</span><button class="btn ghost sm" data-act="admin:reload">تلاش دوباره</button></div></section>`;
  const rows = data.users.map((user) => {
    const isCurrentUser = user.id === data.currentUserId;
    return `<article class="admin-user">
      <div class="admin-user-info"><strong>${esc(user.fullName || 'بدون نام')}</strong><span>${esc(user.email)}</span><span>${esc(user.phone || 'بدون شماره')} · ${user.phoneConfirmed ? 'تأییدشده' : 'تأییدنشده'}</span></div>
      <div class="admin-user-meta"><span class="chip ${user.role === 'admin' ? 'on' : ''}">${user.role === 'admin' ? 'مدیر' : 'کاربر'}</span><span class="chip ${user.active ? 'good' : 'danger'}">${user.active ? 'فعال' : 'غیرفعال'}</span><span class="tiny muted">ایمیل ${user.emailConfirmed ? 'تأییدشده' : 'تأییدنشده'}</span></div>
      <div class="admin-user-actions">
        ${isCurrentUser ? '<span class="small muted">حساب مدیر جاری</span>' : `<button class="btn ghost sm" data-act="admin:toggleActive" data-id="${esc(user.id)}" data-active="${!user.active}">${user.active ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>
        <button class="btn ghost sm" data-act="admin:toggleRole" data-id="${esc(user.id)}" data-role="${user.role === 'admin' ? 'user' : 'admin'}">${user.role === 'admin' ? 'گرفتن نقش مدیر' : 'ارتقا به مدیر'}</button>
        <button class="btn danger sm" data-act="admin:deleteUser" data-id="${esc(user.id)}" aria-label="حذف حساب ${esc(user.email)}">حذف حساب</button>`}
      </div>
    </article>`;
  }).join('');
  return `<section class="card"><div class="card-head"><div class="card-title">${icon('inbox', 16)} کاربران</div><div class="card-actions"><button class="icon-btn sm" data-act="admin:reload" aria-label="بارگذاری دوباره">${icon('reset', 15)}</button></div></div>
    <div class="card-body"><p class="small muted">${data.users.length} حساب در این صفحه. مدیران به کارها و یادداشت‌های کاربران دسترسی ندارند.</p>
    ${rows || '<div class="empty">هنوز حسابی ساخته نشده است.</div>'}</div></section>`;
}

export const admin = {
  id: 'admin',
  title: 'مدیریت',
  icon: 'settings',

  render() {
    return `<div class="row wrap" style="justify-content:space-between;gap:10px"><div><h2 style="font-size:19px">مدیریت سامانه</h2><p class="small muted">حساب‌ها و تنظیمات عمومی برنامه</p></div><span class="chip">مدیر</span></div>
      ${settingsHTML()}${usersHTML()}`;
  },

  mount(root, state, context = {}) {
    const nextAdminId = context.profile && context.profile.id || '';
    if (nextAdminId && nextAdminId !== adminAccountId) {
      resetAdminView();
      adminAccountId = nextAdminId;
    }
    if (!loaded && !loading) this.actions['admin:reload']();
  },

  actions: {
    'admin:reload': async () => {
      if (loading) return;
      loading = true;
      errorText = '';
      emit();
      try {
        const [users, settings] = await Promise.all([
          apiRequest('/api/admin/users'),
          apiRequest('/api/admin/settings'),
        ]);
        data = { users: users.users || [], settings, currentUserId: users.currentUserId || '' };
        loaded = true;
      } catch (error) {
        errorText = error.message;
      } finally {
        loading = false;
        emit();
      }
    },
    'admin:saveSettings': async () => {
      const appName = document.getElementById('adminAppName')?.value || '';
      const registrationEnabled = Boolean(document.getElementById('adminRegistration')?.checked);
      const announcement = document.getElementById('adminAnnouncement')?.value || '';
      const smsProvider = document.getElementById('adminSmsProvider')?.value || 'supabase';
      const value = (id) => document.getElementById(id)?.value || '';
      const smsConfig = smsProvider === 'sms_ir' ? {
        apiKey: value('adminSmsIrKey'),
        templateId: value('adminSmsIrTemplate'),
        parameterName: value('adminSmsIrParameter'),
      } : smsProvider === 'meli_payamak' ? {
        username: value('adminMeliUsername'),
        password: value('adminMeliPassword'),
        bodyId: value('adminMeliBodyId'),
      } : smsProvider === 'faraz_sms' ? {
        apiKey: value('adminFarazKey'),
        patternCode: value('adminFarazPattern'),
        lineNumber: value('adminFarazLine'),
        attributeName: value('adminFarazAttribute'),
      } : {};
      const clearSmsCredentials = Boolean(document.getElementById('adminSmsClear')?.checked);
      try {
        const settings = await apiRequest('/api/admin/settings', {
          method: 'PATCH', body: { appName, registrationEnabled, announcement, smsProvider, smsConfig, clearSmsCredentials },
        });
        data.settings = settings;
        window.dispatchEvent(new CustomEvent('roozaneh:config-updated', { detail: settings }));
        toast('تنظیمات سراسری ذخیره شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:toggleActive': async ({ id, active }) => {
      try {
        await apiRequest(`/api/admin/users/${encodeURIComponent(id)}`, {
          method: 'PATCH', body: { active: active === 'true' },
        });
        loaded = false;
        toast(active === 'true' ? 'حساب کاربر فعال شد' : 'حساب کاربر غیرفعال شد');
        await admin.actions['admin:reload']();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:toggleRole': async ({ id, role }) => {
      try {
        await apiRequest(`/api/admin/users/${encodeURIComponent(id)}`, {
          method: 'PATCH', body: { role },
        });
        loaded = false;
        toast(role === 'admin' ? 'نقش مدیر اعطا شد' : 'نقش مدیر برداشته شد');
        await admin.actions['admin:reload']();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:deleteUser': async ({ id }, element) => {
      const user = data.users.find((item) => item.id === id);
      const email = user && user.email || 'این کاربر';
      if (!await confirmDialog(`حساب ${email} و همه اطلاعات همان حساب برای همیشه حذف شود؟`, { title: 'حذف حساب', okLabel: 'حذف کامل' })) return;
      try {
        await apiRequest(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
        loaded = false;
        toast('حساب و داده‌های آن حذف شدند');
        await admin.actions['admin:reload']();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
  },
};

export function resetAdminView() {
  data = { users: [], settings: null, currentUserId: '' };
  loading = false;
  errorText = '';
  loaded = false;
}
