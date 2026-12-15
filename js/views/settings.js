/* تنظیمات، حساب، اعلان‌ها و مدیریت داده */
import { esc, toFa } from '../util.js';
import { icon, confirmDialog, toast, progress, applyTheme, openModal } from '../ui.js';
import {
  getState, updateSettings, exportJSON, exportCSV, importJSON, backupSummary,
  resetAll, clearAll, MAX_BACKUP_BYTES, REMINDER_OFFSETS, deleteAccountStorage,
} from '../store.js';
import { openProjectModal } from '../forms.js';
import { buildICS } from '../ics.js';
import { isPreview } from '../preview.js';
import { updateProfileName, changePassword, getSession, signOutOtherDevices, deleteAccount } from '../auth.js';
import { subscriptionSummary, currentAccess } from '../subscriptions.js';
import {
  notificationPermission, enableNotifications, disableNotifications,
} from '../notifications.js';

const ACCENTS = [
  { key: 'mint', color: '#2dd4a7', label: 'نعنایی' },
  { key: 'iris', color: '#8b7bff', label: 'بنفش' },
  { key: 'amber', color: '#f0a93d', label: 'کهربایی' },
  { key: 'rose', color: '#ff6f91', label: 'گلی' },
  { key: 'sky', color: '#3fb6f5', label: 'آبی' },
];

const THEMES = [
  { key: 'dark', label: 'تیره' },
  { key: 'light', label: 'روشن' },
  { key: 'system', label: 'هماهنگ با سیستم' },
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

const PERMISSION_LABELS = {
  granted: 'اجازه داده شده',
  denied: 'اجازه داده نشده',
  default: 'هنوز انتخاب نشده',
  unsupported: 'پشتیبانی نمی‌شود',
};

function download(name, text, type = 'application/json;charset=utf-8') {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('فایل ساخته شد');
  } catch (e) {
    console.error(e);
    toast('ساخت فایل ممکن نشد', 'error');
  }
}

function stamp() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function accountHTML(profile) {
  if (!profile) return '';
  const access = currentAccess();
  const trial = access.subscription && access.subscription.source === 'trial';
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('settings', 16)} حساب کاربری</div>
      <div class="card-actions">${profile.role === 'admin' ? '<span class="chip on">مدیر</span>' : ''}${trial ? '<span class="chip warn">اشتراک آزمایشی</span>' : ''}</div></div>
    <div class="card-body">
      <div class="set-row"><div class="set-label"><strong>ایمیل</strong><span dir="ltr">${esc(profile.email || '—')}</span></div><span class="chip">روی سرور</span></div>
      <div class="set-row"><div class="set-label"><strong>موبایل</strong><span dir="ltr">${esc(profile.phone || '—')}</span></div><span class="chip">روی سرور</span></div>
      <div class="set-row"><div class="set-label"><strong>اشتراک</strong><span>${esc(subscriptionSummary())}</span></div><a class="btn ghost sm" href="#/subscription">مدیریت</a></div>
      <label class="field"><span class="field-label">نام نمایشی حساب</span><input id="accountFullName" type="text" maxlength="80" value="${esc(profile.full_name || '')}" autocomplete="name"></label>
      <div class="row wrap">
        <button class="btn primary" type="button" data-act="account:saveProfile">ذخیرهٔ نام</button>
        <button class="btn ghost" type="button" data-act="account:changePassword">تغییر رمز عبور</button>
        <button class="btn ghost" type="button" data-act="account:signOutOthers">خروج از سایر دستگاه‌ها</button>
        <button class="btn ghost" type="button" data-act="app:signout">خروج از حساب</button>
        <button class="btn danger" type="button" data-act="account:delete">حذف حساب</button>
      </div>
      <p class="small muted">اطلاعات شما روی سرور ذخیره می‌شود؛ با هر دستگاه دیگری هم وارد شوید همان کارها و عادت‌ها را می‌بینید.</p>
    </div>
  </section>`;
}

function notificationsHTML(s) {
  const permission = notificationPermission();
  const supported = permission !== 'unsupported';
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('clock', 16)} یادآوری و اعلان</div>
      <div class="card-actions"><span class="chip ${permission === 'granted' ? 'good' : permission === 'denied' ? 'danger' : 'warn'}">${esc(PERMISSION_LABELS[permission])}</span></div></div>
    <div class="card-body">
      <div class="set-row">
        <div class="set-label"><strong>اعلان مرورگر</strong><span>یادآوری کارها حتی وقتی برنامه بسته است</span></div>
        ${permission === 'granted'
    ? '<button class="btn ghost sm" type="button" data-act="notif:disable">خاموش کردن</button>'
    : `<button class="btn primary sm" type="button" data-act="notif:enable" ${supported ? '' : 'disabled'}>روشن کردن</button>`}
      </div>
      ${supported ? '' : '<p class="small muted">این مرورگر اعلان برنامه را پشتیبانی نمی‌کند؛ یادآوری‌ها فقط وقتی برنامه باز است نمایش داده می‌شوند.</p>'}
      <div class="set-row">
        <div class="set-label"><strong>یادآوری پیش‌فرض کارهای تازه</strong><span>چند دقیقه قبل از ساعت کار</span></div>
        <div class="field" style="width:190px">
          <select id="setDefaultReminder">${REMINDER_OFFSETS.map((item) => `<option value="${item.value}" ${Number(s.settings.defaultReminder) === item.value ? 'selected' : ''}>${item.label}</option>`).join('')}</select>
        </div>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>یادآوری‌ها فعال باشند</strong><span>اعلان و پیام درون‌برنامه‌ای برای کارهای دارای ساعت</span></div>
        <label class="toggle"><input id="setRemindersEnabled" type="checkbox" ${s.settings.remindersEnabled ? 'checked' : ''}><span class="track"></span><span class="small muted">فعال</span></label>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>ساعت سکوت</strong><span>در این بازه اعلانی نمایش داده نمی‌شود</span></div>
        <label class="toggle"><input id="setQuietHours" type="checkbox" ${s.settings.quietHours ? 'checked' : ''}><span class="track"></span><span class="small muted">فعال</span></label>
      </div>
      <div class="set-row set-row-controls">
        <div class="set-label"><strong>بازهٔ ساعت سکوت</strong><span>از ساعت شروع تا ساعت پایان</span></div>
        <div class="quiet-time-fields">
          <div class="field"><input id="setQuietStart" type="time" dir="ltr" aria-label="آغاز ساعت سکوت" value="${esc(s.settings.quietStart)}"></div>
          <div class="field"><input id="setQuietEnd" type="time" dir="ltr" aria-label="پایان ساعت سکوت" value="${esc(s.settings.quietEnd)}"></div>
        </div>
      </div>
    </div>
  </section>`;
}

function dataHTML(s) {
  const openCount = s.tasks.filter((t) => t.status !== 'done').length;
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('layers', 16)} داده‌ها و پشتیبان</div>
      <div class="card-actions"><span class="chip">${toFa(s.tasks.length)} کار · ${toFa(s.notes.length)} یادداشت</span></div></div>
    <div class="card-body">
      <div class="set-row">
        <div class="set-label"><strong>پشتیبان کامل (JSON)</strong><span>همهٔ کارها، عادت‌ها، یادداشت‌ها و تنظیم‌های شخصی</span></div>
        <button class="btn ghost sm" data-act="set:export">${icon('download', 15)} خروجی</button>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>خروجی صفحه‌گسترده (CSV)</strong><span>کارها برای باز کردن در اکسل یا گوگل‌شیت</span></div>
        <button class="btn ghost sm" data-act="set:exportCsv">${icon('download', 15)} خروجی CSV</button>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>خروجی تقویم (ICS)</strong><span>کارهای باز دارای موعد برای تقویم گوشی، گوگل و اپل</span></div>
        <button class="btn ghost sm" data-act="set:exportIcs">${icon('calendar', 15)} خروجی ICS</button>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>بازگردانی پشتیبان</strong><span>پیش از اعمال، خلاصهٔ فایل نشان داده می‌شود</span></div>
        <button class="btn ghost sm" data-act="set:import">${icon('upload', 15)} انتخاب فایل</button>
        <input id="importFile" type="file" accept="application/json,.json" hidden>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>بارگذاری داده‌های نمونه</strong><span>همه اطلاعات فعلی با نمونه جایگزین می‌شود</span></div>
        <button class="btn ghost sm" data-act="set:reset">${icon('reset', 15)} نمونه</button>
      </div>
      <div class="set-row">
        <div class="set-label"><strong>پاک کردن همه داده‌ها</strong><span>شروع از یک فضای خالی (${toFa(openCount)} کار باز فعلی)</span></div>
        <button class="btn danger sm" data-act="set:clear">${icon('trash', 15)} پاک کردن</button>
      </div>
    </div>
  </section>`;
}

export const settings = {
  id: 'settings',
  title: 'تنظیمات',
  icon: 'settings',

  render(s, context = {}) {
    const profile = context.profile || getSession() || null;
    return `
      ${isPreview ? '' : accountHTML(profile)}
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">تنظیمات</h2>
          <p class="small muted">شخصی‌سازی روزانه و مدیریت اطلاعات</p>
        </div>
        <span class="chip">نسخه ۲٫۰</span>
      </div>

      ${isPreview ? '' : notificationsHTML(s)}

      <section class="card">
        <div class="card-head"><div class="card-title">${icon('settings', 16)} عمومی</div></div>
        <div class="card-body">
          <div class="set-row">
            <div class="set-label"><strong>نام شما</strong><span>در پیام خوش‌آمد داشبورد استفاده می‌شود</span></div>
            <div class="field" style="width:180px">
              <input id="setName" type="text" value="${esc(s.settings.name)}" placeholder="مثلاً: سارا" maxlength="24">
            </div>
          </div>
          <div class="set-row set-row-controls">
            <div class="set-label"><strong>تم برنامه</strong><span>حالت تیره، روشن یا هماهنگ با سیستم</span></div>
            <div class="chips">
              ${THEMES.map((t) => `<label class="chip-radio" data-act="set:theme" data-theme="${t.key}"><input type="radio" name="theme" ${s.settings.theme === t.key ? 'checked' : ''}><span>${t.label}</span></label>`).join('')}
            </div>
          </div>
          <div class="set-row set-row-controls">
            <div class="set-label"><strong>رنگ اصلی</strong><span>رنگ تاکید دکمه‌ها و نمودارها</span></div>
            <div class="swatches">
              ${ACCENTS.map((a) => `<button class="swatch" data-act="set:accent" data-accent="${a.key}" style="--c:${a.color};border:none;background:none;padding:0;cursor:pointer" aria-label="${a.label}">
                <span style="${s.settings.accent === a.key ? `box-shadow:0 0 0 2.5px var(--surface), 0 0 0 4.5px ${a.color}` : ''}"></span>
              </button>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${icon('book', 16)} ظاهر نوشته‌ها</div></div>
        <div class="card-body">
          <div class="set-row set-row-controls">
            <div class="set-label"><strong>فونت فارسی</strong><span>وزیرمتن برای خوانایی بهتر متن فارسی</span></div>
            <div class="field" style="width:220px;max-width:100%">
              <select id="setFontFamily" aria-label="فونت فارسی">
                <option value="vazirmatn" ${s.settings.fontFamily === 'vazirmatn' ? 'selected' : ''}>وزیرمتن</option>
                <option value="system" ${s.settings.fontFamily === 'system' ? 'selected' : ''}>فونت پیش‌فرض دستگاه</option>
              </select>
            </div>
          </div>
          <div class="set-row set-row-controls">
            <div class="set-label"><strong>اندازه نوشته</strong><span>تنظیم متن تمام بخش‌های برنامه</span></div>
            <div class="chips">
              ${FONT_SCALES.map((size) => `<label class="chip-radio" data-act="set:fontScale" data-scale="${size.value}"><input type="radio" name="fontScale" ${Number(s.settings.fontScale) === size.value ? 'checked' : ''}><span>${size.label}</span></label>`).join('')}
            </div>
          </div>
          <div class="set-row set-row-controls">
            <div class="set-label"><strong>فاصلهٔ خطوط</strong><span>فشرده‌تر یا راحت‌تر برای مطالعه</span></div>
            <div class="chips">
              ${LINE_SPACINGS.map((spacing) => `<label class="chip-radio" data-act="set:lineSpacing" data-spacing="${spacing.key}"><input type="radio" name="lineSpacing" ${s.settings.lineSpacing === spacing.key ? 'checked' : ''}><span>${spacing.label}</span></label>`).join('')}
            </div>
          </div>
          <p class="small muted">پیش‌نمایش: روزانه، ساده‌تر و خواناتر</p>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${icon('timer', 16)} تمرکز</div></div>
        <div class="card-body">
          <div class="set-row">
            <div class="set-label"><strong>زمان تمرکز</strong><span>دقیقه برای هر جلسه پومودورو</span></div>
            <div class="field" style="width:96px"><input id="setWork" type="number" min="1" max="180" value="${Number(s.settings.pomodoroWork) || 25}"></div>
          </div>
          <div class="set-row">
            <div class="set-label"><strong>استراحت کوتاه</strong><span>دقیقه استراحت بعد از هر جلسه</span></div>
            <div class="field" style="width:96px"><input id="setBreak" type="number" min="1" max="60" value="${Number(s.settings.pomodoroBreak) || 5}"></div>
          </div>
          <div class="set-row">
            <div class="set-label"><strong>استراحت بلند</strong><span>برای بعد از چند جلسه پیوسته</span></div>
            <div class="field" style="width:96px"><input id="setLong" type="number" min="1" max="90" value="${Number(s.settings.pomodoroLong) || 15}"></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div class="card-title">${icon('folder', 16)} پروژه‌ها</div>
          <div class="card-actions">
            <a class="btn ghost sm" href="#/projects">همهٔ پروژه‌ها</a>
            <button class="btn ghost sm" data-act="set:addProject">${icon('plus', 15)} پروژه جدید</button>
          </div>
        </div>
        <div class="card-body">
          ${s.projects.length ? s.projects.map((p) => {
    const tasks = s.tasks.filter((t) => t.projectId === p.id);
    const done = tasks.filter((t) => t.status === 'done').length;
    return `<div class="set-row" style="padding:9px 0">
              <span class="legend-dot" style="background:${esc(p.color)}"></span>
              <div class="set-label"><strong>${esc(p.name)}</strong><span>${toFa(done)} از ${toFa(tasks.length)} کار انجام شده</span></div>
              <div class="project-progress">${progress(done, tasks.length || 1)}</div>
              <button class="icon-btn sm plain" data-act="set:editProject" data-id="${esc(p.id)}" aria-label="ویرایش">${icon('edit', 15)}</button>
            </div>`;
  }).join('') : '<p class="small muted" style="padding:8px 0">هنوز پروژه‌ای نساخته‌اید. کارها را دسته‌بندی کنید تا تمرکز بهتری داشته باشید.</p>'}
        </div>
      </section>

      ${dataHTML(s)}

      <section class="card">
        <div class="card-head"><div class="card-title">${icon('sparkles', 16)} درباره روزانه</div></div>
        <div class="card-body">
          ${isPreview ? '' : `<div class="row wrap" style="justify-content:space-between;gap:10px">
            <div class="set-label"><strong>نصب روی دستگاه</strong><span>برای دسترسی سریع از صفحهٔ اصلی دستگاه</span></div>
            <button class="btn primary sm" data-act="app:install">${icon('download', 15)} نصب برنامه</button>
          </div>`}
          ${!isPreview && profile && profile.role === 'admin' ? `<div class="set-row">
            <div class="set-label"><strong>یادداشت تحویل فنی</strong><span>وضعیت تغییرات و نکته‌های ادامهٔ کار</span></div>
            <a class="btn ghost sm" href="/api/admin/handover">${icon('download', 15)} دریافت فایل</a>
          </div>` : ''}
          <p class="small muted" style="line-height:2">
            روزانه یک دستیار کامل برای مدیریت کارهای روزمره است: کارها با زیرکار، وابستگی و یادآوری، پروژه‌ها،
            برد کانبان، تقویم شمسی، عادت‌ها، تایمر تمرکز، یادداشت‌ها، اهداف و گزارش‌ها.
            ${isPreview ? 'تغییرات پیش‌نمایش فقط در همین مرورگر ذخیره می‌شوند.' : 'حساب شما روی سرور نگه داشته می‌شود و با هر دستگاهی همگام می‌ماند؛ تغییرها بی‌درنگ ذخیره و در نبود اینترنت روی دستگاه نگه داشته می‌شوند.'}
          </p>
          <div class="divider"></div>
          <div class="row wrap" style="gap:10px">
            <span class="small muted">کلیدهای میان‌بر:</span>
            <span class="row" style="gap:4px"><span class="kbd">N</span><span class="tiny muted">کار جدید</span></span>
            <span class="row" style="gap:4px"><span class="kbd">/</span><span class="tiny muted">جست‌وجو</span></span>
            <span class="row" style="gap:4px"><span class="kbd">⌘K</span><span class="tiny muted">جست‌وجوی سریع</span></span>
            <span class="row" style="gap:4px"><span class="kbd">Esc</span><span class="tiny muted">بستن پنجره</span></span>
          </div>
        </div>
      </section>
    `;
  },

  mount(root) {
    const name = root.querySelector('#setName');
    if (name) {
      name.addEventListener('change', () => updateSettings({ name: name.value.trim() }));
    }
    const fontFamily = root.querySelector('#setFontFamily');
    if (fontFamily) {
      fontFamily.addEventListener('change', () => updateSettings({ fontFamily: fontFamily.value }));
    }
    const defaultReminder = root.querySelector('#setDefaultReminder');
    if (defaultReminder) {
      defaultReminder.addEventListener('change', () => updateSettings({ defaultReminder: Number(defaultReminder.value) }));
    }
    const bindToggle = (id, key) => {
      const el = root.querySelector(`#${id}`);
      if (el) el.addEventListener('change', () => updateSettings({ [key]: el.checked }));
    };
    bindToggle('setRemindersEnabled', 'remindersEnabled');
    bindToggle('setQuietHours', 'quietHours');
    const bindTime = (id, key) => {
      const el = root.querySelector(`#${id}`);
      if (el) el.addEventListener('change', () => updateSettings({ [key]: el.value || '00:00' }));
    };
    bindTime('setQuietStart', 'quietStart');
    bindTime('setQuietEnd', 'quietEnd');

    const bindNumber = (id, key, min, max) => {
      const el = root.querySelector(`#${id}`);
      if (!el) return;
      el.addEventListener('change', () => {
        const v = Math.max(min, Math.min(max, Number(el.value) || min));
        updateSettings({ [key]: v });
      });
    };
    bindNumber('setWork', 'pomodoroWork', 1, 180);
    bindNumber('setBreak', 'pomodoroBreak', 1, 60);
    bindNumber('setLong', 'pomodoroLong', 1, 90);

    const file = root.querySelector('#importFile');
    if (file) {
      file.addEventListener('change', () => {
        const f = file.files && file.files[0];
        file.value = '';
        if (!f) return;
        if (f.size > MAX_BACKUP_BYTES) {
          toast(`حجم فایل پشتیبان نباید بیشتر از ${toFa(MAX_BACKUP_BYTES / (1024 * 1024))} مگابایت باشد`, 'error');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => openImportDialog(String(reader.result), f.name);
        reader.onerror = () => toast('خواندن فایل ممکن نشد', 'error');
        reader.readAsText(f);
      });
    }
  },

  actions: {
    'account:saveProfile': async () => {
      const fullName = document.getElementById('accountFullName')?.value.trim() || '';
      try {
        const profile = await updateProfileName(fullName);
        window.dispatchEvent(new CustomEvent('roozaneh:profile-updated', { detail: profile }));
        toast('نام حساب ذخیره شد');
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'account:signOutOthers': async () => {
      if (!await confirmDialog('همهٔ دستگاه‌های دیگر خارج می‌شوند؛ این دستگاه وارد باقی می‌ماند.', { title: 'خروج از سایر دستگاه‌ها', okLabel: 'خروج', danger: false })) return;
      try {
        const count = await signOutOtherDevices();
        toast(count ? `${toFa(count)} نشست دیگر بسته شد` : 'نشست دیگری برای بستن نبود');
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'account:delete': () => {
      openModal({
        title: 'حذف حساب',
        body: `<p class="confirm-text">همهٔ کارها، عادت‌ها، یادداشت‌ها و اطلاعات حساب شما برای همیشه پاک می‌شود. این کار برگشت‌پذیر نیست.</p>
          <label class="field"><span class="field-label">رمز عبور برای تأیید</span><input id="delPassword" type="password" autocomplete="current-password" maxlength="256" dir="ltr"></label>`,
        footer: `<span class="grow"></span>
          <button class="btn ghost" data-close type="button">انصراف</button>
          <button class="btn danger" data-confirm-delete type="button">حذف حساب</button>`,
        onInit(root, close) {
          const button = root.querySelector('[data-confirm-delete]');
          button.addEventListener('click', async () => {
            const password = root.querySelector('#delPassword').value;
            if (!password) { toast('رمز عبور را وارد کنید', 'warn'); return; }
            button.disabled = true;
            try {
              const accountId = getSession() ? getSession().id : '';
              await deleteAccount(password);
              deleteAccountStorage(accountId);
              close();
              toast('حساب شما حذف شد');
              window.dispatchEvent(new CustomEvent('roozaneh:account-deleted'));
            } catch (error) {
              toast(error.message, 'error', 6000);
              button.disabled = false;
            }
          });
        },
      });
    },
    'account:changePassword': () => {
      openModal({
        title: 'تغییر رمز عبور',
        body: `<label class="field"><span class="field-label">رمز عبور فعلی</span><input id="pwCurrent" type="password" autocomplete="current-password" maxlength="256" dir="ltr"></label>
          <label class="field"><span class="field-label">رمز عبور تازه</span><input id="pwNew" type="password" autocomplete="new-password" maxlength="256" dir="ltr" data-pw-check></label>
          <label class="field"><span class="field-label">تکرار رمز تازه</span><input id="pwNewConfirm" type="password" autocomplete="new-password" maxlength="256" dir="ltr" data-pw-confirm></label>
          <p class="form-hint">پس از تغییر رمز، دستگاه‌های دیگر باید دوباره وارد شوند.</p>`,
        footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">انصراف</button><button class="btn primary" data-save type="button">ذخیرهٔ رمز</button>',
        onInit(root, close) {
          root.querySelector('[data-save]').addEventListener('click', async (event) => {
            const button = event.currentTarget;
            const currentPassword = root.querySelector('#pwCurrent').value;
            const newPassword = root.querySelector('#pwNew').value;
            if (newPassword !== root.querySelector('#pwNewConfirm').value) {
              toast('رمز و تکرار آن یکسان نیستند', 'error');
              return;
            }
            button.disabled = true;
            try {
              await changePassword({ currentPassword, newPassword });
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
    'notif:enable': async () => {
      try {
        await enableNotifications();
        toast('اعلان‌ها روشن شد');
        window.location.reload();
      } catch (error) { toast(error.message, 'error', 6000); }
    },
    'notif:disable': async () => {
      try {
        await disableNotifications();
        toast('اعلان‌ها خاموش شد');
        window.location.reload();
      } catch (error) { toast(error.message, 'error', 5000); }
    },
    'set:theme': ({ theme }) => {
      applyTheme({ ...getState().settings, theme });
      updateSettings({ theme });
    },
    'set:fontScale': ({ scale }) => updateSettings({ fontScale: Number(scale) }),
    'set:lineSpacing': ({ spacing }) => updateSettings({ lineSpacing: spacing }),
    'set:accent': ({ accent }) => {
      applyTheme({ ...getState().settings, accent });
      updateSettings({ accent });
    },
    'set:addProject': () => openProjectModal(),
    'set:editProject': ({ id }) => {
      const p = getState().projects.find((x) => x.id === id);
      if (p) openProjectModal(p);
    },
    'set:export': () => download(`roozaneh-backup-${stamp()}.json`, exportJSON()),
    'set:exportCsv': () => download(`roozaneh-tasks-${stamp()}.csv`, exportCSV(), 'text/csv;charset=utf-8'),
    'set:exportIcs': () => {
      const st = getState();
      const names = new Map(st.projects.map((p) => [p.id, p.name]));
      const ics = buildICS(st.tasks, { projectName: (id) => names.get(id) || '' });
      if (!ics.includes('BEGIN:VEVENT')) { toast('کار بازِ دارای موعدی برای خروجی نیست', 'warn'); return; }
      download(`roozaneh-calendar-${stamp()}.ics`, ics, 'text/calendar;charset=utf-8');
    },
    'set:import': () => {
      const el = document.getElementById('importFile');
      if (el) el.click();
    },
    'set:reset': async () => {
      if (await confirmDialog('داده‌های نمونه بازگردانی شود؟ همه اطلاعات فعلی جایگزین می‌شوند.', { okLabel: 'بازگردانی' })) {
        resetAll();
        toast('داده‌های نمونه بارگذاری شد');
      }
    },
    'set:clear': async () => {
      if (await confirmDialog('همه کارها، عادت‌ها، یادداشت‌ها و اهداف پاک شوند؟ این کار برگشت‌پذیر نیست.', { okLabel: 'پاک کن' })) {
        clearAll();
        toast('همه داده‌ها پاک شدند');
      }
    },
  },
};

function openImportDialog(text, fileName) {
  let summary;
  try {
    summary = backupSummary(text);
  } catch (error) {
    toast(error.message, 'error', 6000);
    return;
  }
  const rows = [
    ['کارها', summary.counts.tasks],
    ['پروژه‌ها', summary.counts.projects],
    ['عادت‌ها', summary.counts.habits],
    ['یادداشت‌ها', summary.counts.notes],
    ['اهداف', summary.counts.goals],
    ['جلسه‌های تمرکز', summary.counts.sessions],
  ];
  openModal({
    title: 'بازگردانی پشتیبان',
    body: `<p class="small">فایل <bdi dir="ltr">${esc(fileName)}</bdi> خوانده شد:</p>
      <dl class="pay-info">${rows.map(([label, count]) => `<div><dt>${label}</dt><dd>${toFa(count)}</dd></div>`).join('')}</dl>
      <p class="small muted">«جایگزینی» اطلاعات فعلی را با این فایل عوض می‌کند. «ادغام» فقط موارد تازه یا تغییرکرده را اضافه می‌کند و چیزی را پاک نمی‌کند.</p>`,
    footer: `<span class="grow"></span>
      <button class="btn ghost" data-close type="button">انصراف</button>
      <button class="btn ghost" data-merge type="button">ادغام</button>
      <button class="btn primary" data-replace type="button">جایگزینی</button>`,
    onInit(root, close) {
      const run = (merge) => {
        try {
          importJSON(text, { merge });
          close();
          toast(merge ? 'پشتیبان با اطلاعات فعلی ادغام شد' : 'اطلاعات بازگردانی شد');
        } catch (error) {
          toast(error.message || 'فایل معتبر نیست', 'error', 6000);
        }
      };
      root.querySelector('[data-merge]').addEventListener('click', () => run(true));
      root.querySelector('[data-replace]').addEventListener('click', () => run(false));
    },
  });
}
