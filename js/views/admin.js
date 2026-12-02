/* مدیریت حساب‌های همین دستگاه و تنظیمات عمومی برنامه */
import { esc } from '../util.js';
import { icon, confirmDialog, toast } from '../ui.js';
import { getAppSettings, saveAppSettings, listAccounts, setAccountRole, setAccountActive, removeAccount } from '../auth.js';
import { emit, deleteAccountStorage } from '../store.js';

function settingsHTML() {
  const settings = getAppSettings();
  return `<section class="card"><div class="card-head"><div class="card-title">${icon('settings', 16)} تنظیمات سراسری</div></div>
    <div class="card-body"><div class="form-grid">
      <label class="field"><span class="field-label">نام برنامه</span><input id="adminAppName" type="text" maxlength="40" value="${esc(settings.appName)}"></label>
      <label class="toggle admin-toggle"><input id="adminRegistration" type="checkbox" ${settings.registrationEnabled ? 'checked' : ''}><span class="track"></span><span class="small">پذیرش ثبت‌نام جدید</span></label>
      <label class="field full"><span class="field-label">پیام عمومی برای کاربران</span><textarea id="adminAnnouncement" rows="3" maxlength="300">${esc(settings.announcement || '')}</textarea></label>
    </div>
    <div class="row wrap"><button class="btn primary" type="button" data-act="admin:saveSettings">ذخیرهٔ تنظیمات</button><span class="small muted">تنظیمات روی همین دستگاه ذخیره می‌شود و به داده‌های خصوصی حساب‌ها دست نمی‌زند.</span></div></div></section>`;
}

function usersHTML() {
  const users = listAccounts();
  const rows = users.map((user) => `<article class="admin-user">
    <div class="admin-user-info"><strong>${esc(user.fullName || 'بدون نام')}</strong><span dir="ltr">${esc(user.identifier)}</span><span>${user.kind === 'email' ? 'ایمیل' : 'شمارهٔ همراه'}</span></div>
    <div class="admin-user-meta"><span class="chip ${user.role === 'admin' ? 'on' : ''}">${user.role === 'admin' ? 'مدیر' : 'کاربر'}</span><span class="chip ${user.active ? 'good' : 'danger'}">${user.active ? 'فعال' : 'غیرفعال'}</span></div>
    <div class="admin-user-actions">
      ${user.isCurrent ? '<span class="small muted">حساب جاری شما</span>' : `<button class="btn ghost sm" data-act="admin:toggleActive" data-id="${esc(user.id)}" data-active="${user.active ? 'false' : 'true'}">${user.active ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>
      <button class="btn ghost sm" data-act="admin:toggleRole" data-id="${esc(user.id)}" data-role="${user.role === 'admin' ? 'user' : 'admin'}">${user.role === 'admin' ? 'گرفتن نقش مدیر' : 'ارتقا به مدیر'}</button>
      <button class="btn danger sm" data-act="admin:deleteUser" data-id="${esc(user.id)}">حذف حساب</button>`}
    </div>
  </article>`).join('');
  return `<section class="card"><div class="card-head"><div class="card-title">${icon('inbox', 16)} کاربران</div><div class="card-actions"><span class="chip">${users.length} حساب</span></div></div>
    <div class="card-body"><p class="small muted">حساب‌ها فقط روی همین دستگاه وجود دارند؛ مدیر به کارها و یادداشت‌های کاربران دسترسی ندارد.</p>
    ${rows || '<div class="empty">هنوز حسابی ساخته نشده است.</div>'}</div></section>`;
}

export const admin = {
  id: 'admin',
  title: 'مدیریت',
  icon: 'settings',

  render() {
    return `<div class="row wrap" style="justify-content:space-between;gap:10px"><div><h2 style="font-size:19px">مدیریت سامانه</h2><p class="small muted">حساب‌های همین دستگاه و تنظیمات عمومی برنامه</p></div><span class="chip">مدیر</span></div>
      ${settingsHTML()}${usersHTML()}`;
  },

  actions: {
    'admin:saveSettings': () => {
      try {
        const settings = saveAppSettings({
          appName: document.getElementById('adminAppName')?.value || '',
          registrationEnabled: Boolean(document.getElementById('adminRegistration')?.checked),
          announcement: document.getElementById('adminAnnouncement')?.value || '',
        });
        window.dispatchEvent(new CustomEvent('roozaneh:config-updated', { detail: settings }));
        toast('تنظیمات سراسری ذخیره شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:toggleActive': ({ id, active }) => {
      try {
        setAccountActive(id, active === 'true');
        toast(active === 'true' ? 'حساب کاربر فعال شد' : 'حساب کاربر غیرفعال شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:toggleRole': ({ id, role }) => {
      try {
        setAccountRole(id, role);
        toast(role === 'admin' ? 'نقش مدیر اعطا شد' : 'نقش مدیر برداشته شد');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'admin:deleteUser': async ({ id }) => {
      const user = listAccounts().find((item) => item.id === id);
      const label = user ? (user.fullName || user.identifier) : 'این حساب';
      if (!await confirmDialog(`حساب ${label} و همهٔ اطلاعات همان حساب برای همیشه حذف شود؟`, { title: 'حذف حساب', okLabel: 'حذف کامل' })) return;
      try {
        removeAccount(id);
        deleteAccountStorage(id);
        toast('حساب و داده‌های آن حذف شدند');
        emit();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
  },
};
