/* مدیریت حساب‌ها و پیکربندی سراسری برنامه */
import { esc } from '../util.js';
import { icon, confirmDialog, toast } from '../ui.js';
import { apiRequest } from '../auth.js';
import { emit } from '../store.js';

let data = { users: [], settings: null, currentUserId: '' };
let loading = false;
let errorText = '';
let loaded = false;
let adminAccountId = '';

function settingsHTML() {
  const settings = data.settings || { appName: 'روزانه', registrationEnabled: true, announcement: '' };
  return `<section class="card"><div class="card-head"><div class="card-title">${icon('settings', 16)} تنظیمات سراسری</div></div>
    <div class="card-body"><div class="form-grid">
      <label class="field"><span class="field-label">نام برنامه</span><input id="adminAppName" type="text" maxlength="40" value="${esc(settings.appName)}"></label>
      <label class="toggle admin-toggle"><input id="adminRegistration" type="checkbox" ${settings.registrationEnabled ? 'checked' : ''}><span class="track"></span><span class="small">پذیرش ثبت‌نام جدید</span></label>
      <label class="field full"><span class="field-label">پیام عمومی برای کاربران</span><textarea id="adminAnnouncement" rows="3" maxlength="300">${esc(settings.announcement || '')}</textarea></label>
    </div><div class="row wrap"><button class="btn primary" type="button" data-act="admin:saveSettings">ذخیرهٔ تنظیمات</button><span class="small muted">تنظیمات شخصی و داده‌های خصوصی کاربران تغییر نمی‌کند.</span></div></div></section>`;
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
      try {
        const settings = await apiRequest('/api/admin/settings', {
          method: 'PATCH', body: { appName, registrationEnabled, announcement },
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
