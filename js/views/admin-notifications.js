/* بخش مدیریت: ارسال اعلان به همه یا یک کاربر */
import { esc, toFa } from '../util.js';
import { icon, toast, confirmDialog } from '../ui.js';
import { listAccounts } from '../auth.js';
import { listSent, sendNotification, deleteNotification } from '../inbox.js';
import { emit } from '../store.js';

const LEVELS = [
  { key: 'info', label: 'اطلاعی' },
  { key: 'success', label: 'خبر خوب' },
  { key: 'warn', label: 'هشدار' },
  { key: 'danger', label: 'مهم' },
];
const LEVEL_LABELS = LEVELS.reduce((acc, item) => { acc[item.key] = item.label; return acc; }, {});
const value = (id) => document.getElementById(id)?.value || '';

export function notificationsAdminHTML() {
  const users = listAccounts().filter((user) => user.active);
  const sent = listSent();
  const rows = sent.slice(0, 25).map((item) => `<article class="admin-user">
    <div class="admin-user-info">
      <strong>${esc(item.title)}</strong>
      ${item.body ? `<span>${esc(item.body.slice(0, 120))}</span>` : ''}
      <span>${item.audience === 'all' ? 'همهٔ کاربران' : esc(item.target || 'یک کاربر')} · ${toFa(item.readCount)} خوانده</span>
    </div>
    <div class="admin-user-meta">
      <span class="chip ${item.level === 'danger' ? 'danger' : item.level === 'warn' ? 'warn' : item.level === 'success' ? 'good' : ''}">${esc(LEVEL_LABELS[item.level] || 'اطلاعی')}</span>
    </div>
    <div class="admin-user-actions">
      <button class="btn danger sm" type="button" data-act="admin:deleteNotification" data-id="${esc(item.id)}">حذف</button>
    </div>
  </article>`).join('');

  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('inbox', 16)} ارسال اعلان</div>
      <div class="card-actions"><span class="chip">${toFa(sent.length)} اعلان ارسالی</span></div></div>
    <div class="card-body">
      <p class="small muted">اعلان در مرکز اعلان‌های کاربر دیده می‌شود و در صورت روشن بودن اعلان مرورگر، به دستگاهش هم می‌رسد.</p>
      <div class="form-grid">
        <label class="field full"><span class="field-label">عنوان</span><input id="adminNotifyTitle" type="text" maxlength="120" placeholder="مثلاً: به‌روزرسانی برنامه"></label>
        <label class="field full"><span class="field-label">متن اعلان</span><textarea id="adminNotifyBody" rows="3" maxlength="2000" placeholder="توضیح کوتاه برای کاربر"></textarea></label>
        <label class="field"><span class="field-label">نوع</span>
          <select id="adminNotifyLevel">${LEVELS.map((level) => `<option value="${level.key}"${level.key === 'info' ? ' selected' : ''}>${level.label}</option>`).join('')}</select>
        </label>
        <label class="field"><span class="field-label">گیرنده</span>
          <select id="adminNotifyAudience">
            <option value="all">همهٔ کاربران</option>
            <option value="user">یک کاربر</option>
          </select>
        </label>
        <label class="field"><span class="field-label">کاربر مقصد</span>
          <select id="adminNotifyUser" disabled>
            ${users.map((user) => `<option value="${esc(user.id)}">${esc(user.full_name || user.identifier)} — ${esc(user.identifier)}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span class="field-label">نشانی مقصد (اختیاری)</span><input id="adminNotifyUrl" type="text" dir="ltr" maxlength="300" placeholder="#/tasks"></label>
      </div>
      <div class="row wrap"><button class="btn primary" type="button" data-act="admin:sendNotification">${icon('bolt', 15)} ارسال اعلان</button></div>
      <div class="divider"></div>
      ${rows || '<div class="empty">هنوز اعلانی ارسال نشده است.</div>'}
    </div>
  </section>`;
}

export function bindNotificationsAdmin(root) {
  const audience = root.querySelector('#adminNotifyAudience');
  const userSelect = root.querySelector('#adminNotifyUser');
  if (!audience || !userSelect) return;
  const sync = () => { userSelect.disabled = audience.value !== 'user'; };
  audience.addEventListener('change', sync);
  sync();
}

export const notificationAdminActions = {
  'admin:sendNotification': async () => {
    const title = value('adminNotifyTitle').trim();
    if (!title) {
      toast('عنوان اعلان را وارد کنید', 'warn');
      return;
    }
    const audience = value('adminNotifyAudience') === 'all' ? 'all' : 'user';
    const userId = value('adminNotifyUser');
    if (audience === 'user' && !userId) {
      toast('کاربر مقصد را انتخاب کنید', 'warn');
      return;
    }
    try {
      await sendNotification({
        title,
        body: value('adminNotifyBody'),
        level: value('adminNotifyLevel'),
        url: value('adminNotifyUrl'),
        audience,
        userId,
      });
      toast(audience === 'all' ? 'اعلان برای همهٔ کاربران ارسال شد' : 'اعلان برای کاربر ارسال شد');
      emit();
    } catch (error) {
      toast(error.message, 'error', 5000);
    }
  },
  'admin:deleteNotification': async ({ id }) => {
    if (!await confirmDialog('این اعلان برای همهٔ کاربران حذف شود؟', { title: 'حذف اعلان', okLabel: 'حذف' })) return;
    try {
      await deleteNotification(id);
      toast('اعلان حذف شد');
      emit();
    } catch (error) {
      toast(error.message, 'error', 5000);
    }
  },
};
