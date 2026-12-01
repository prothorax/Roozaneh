/* تنظیمات و مدیریت داده */
import { esc, toFa } from '../util.js';
import { icon, confirmDialog, toast, progress, applyTheme } from '../ui.js';
import { getState, updateSettings, exportJSON, importJSON, resetAll, clearAll, MAX_BACKUP_BYTES } from '../store.js';
import { openProjectModal } from '../forms.js';
import { apiRequest } from '../auth.js';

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
    toast('فایل پشتیبان ساخته شد');
  } catch (e) {
    console.error(e);
    toast('ساخت فایل ممکن نشد', 'error');
  }
}

export const settings = {
  id: 'settings',
  title: 'تنظیمات',
  icon: 'settings',

  render(s, context = {}) {
    const profile = context.profile || null;
    const openCount = s.tasks.filter((t) => t.status !== 'done').length;
    const accountHTML = profile && profile.isDemo ? `<section class="card">
      <div class="card-head"><div class="card-title">${icon('settings', 16)} نسخهٔ آزمایشی</div><div class="card-actions"><span class="chip warn">محلی</span></div></div>
      <div class="card-body">
        <p class="small muted">این نسخه بدون حساب کاربری، پیامک یا همگام‌سازی اجرا می‌شود. تغییرها فقط در همین مرورگر و جدا از داده‌های حساب واقعی نگهداری می‌شوند.</p>
        <button class="btn ghost" type="button" data-act="app:exitDemo">خروج از نسخهٔ آزمایشی</button>
      </div>
    </section>` : profile ? `<section class="card">
      <div class="card-head"><div class="card-title">${icon('settings', 16)} حساب کاربری</div><div class="card-actions">${profile.role === 'admin' ? '<span class="chip on">مدیر</span>' : ''}</div></div>
      <div class="card-body">
        <div class="set-row"><div class="set-label"><strong>ایمیل</strong><span>${esc(profile.email || '—')}</span></div><span class="chip ${profile.emailConfirmed ? 'good' : 'warn'}">${profile.emailConfirmed ? 'تأییدشده' : 'تأییدنشده'}</span></div>
        <div class="set-row"><div class="set-label"><strong>موبایل</strong><span>${esc(profile.phone || '—')}</span></div><span class="chip ${profile.phoneConfirmed ? 'good' : 'warn'}">${profile.phoneConfirmed ? 'تأییدشده' : 'تأییدنشده'}</span></div>
        <label class="field"><span class="field-label">نام نمایشی حساب</span><input id="accountFullName" type="text" maxlength="80" value="${esc(profile.full_name || '')}" autocomplete="name"></label>
        <div class="row wrap"><button class="btn primary" type="button" data-act="account:saveProfile">ذخیرهٔ نام</button><button class="btn ghost" type="button" data-act="app:signout">خروج از حساب</button><span class="small muted">اطلاعات خصوصی فقط برای این حساب قابل دسترسی است.</span></div>
      </div>
    </section>` : '';
    return `
      ${accountHTML}
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div>
          <h2 style="font-size:19px">تنظیمات</h2>
          <p class="small muted">شخصی‌سازی روزانه و مدیریت اطلاعات</p>
        </div>
        <span class="chip">نسخه ۱٫۰</span>
      </div>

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
          }).join('') : '<p class="small muted" style="padding:8px 0">هنوز پروژه‌ای نساخته‌ای. کارها را دسته‌بندی کن تا تمرکز بهتری داشته باشی.</p>'}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${icon('layers', 16)} داده‌ها</div></div>
        <div class="card-body">
          <div class="set-row">
            <div class="set-label"><strong>پشتیبان‌گیری</strong><span>خروجی JSON از همه کارها، عادت‌ها و یادداشت‌ها</span></div>
            <button class="btn ghost sm" data-act="set:export">${icon('download', 15)} خروجی</button>
          </div>
          <div class="set-row">
            <div class="set-label"><strong>بازگردانی</strong><span>بارگذاری فایل پشتیبان قبلی</span></div>
            <button class="btn ghost sm" data-act="set:import">${icon('upload', 15)} ورودی</button>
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
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${icon('sparkles', 16)} درباره روزانه</div></div>
        <div class="card-body">
          <div class="row wrap" style="justify-content:space-between;gap:10px">
            <div class="set-label"><strong>نصب روی دستگاه</strong><span>برای دسترسی سریع از صفحهٔ اصلی دستگاه</span></div>
            <button class="btn primary sm" data-act="app:install">${icon('download', 15)} نصب برنامه</button>
          </div>
          <p class="small muted" style="line-height:2">
            روزانه یک دستیار کامل برای مدیریت کارهای روزمره است: کارها با زیرکار و تکرار، پروژه‌ها، برد کانبان،
            تقویم شمسی، عادت‌ها، تایمر تمرکز، یادداشت‌ها، اهداف و گزارش‌ها. داده‌های حساب به‌صورت جداگانه در
            حساب شما همگام می‌شود و نسخه‌ای محلی نیز روی همین دستگاه نگه داشته می‌شود.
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
        if (!f) return;
        if (f.size > MAX_BACKUP_BYTES) {
          file.value = '';
          toast(`حجم فایل پشتیبان نباید بیشتر از ${toFa(MAX_BACKUP_BYTES / (1024 * 1024))} مگابایت باشد`, 'error');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const saved = importJSON(String(reader.result));
            toast(saved ? 'داده‌ها بازگردانی شد' : 'داده‌ها فقط تا زمان بسته شدن برنامه در دسترس‌اند', saved ? 'success' : 'warn', 5000);
          } catch (e) {
            console.error(e);
            toast('فایل معتبر نیست', 'error');
          } finally {
            file.value = '';
          }
        };
        reader.onerror = () => {
          file.value = '';
          console.error(reader.error);
          toast('خواندن فایل ممکن نشد', 'error');
        };
        reader.onabort = () => {
          file.value = '';
          toast('خواندن فایل لغو شد', 'warn');
        };
        try {
          reader.readAsText(f);
        } catch (e) {
          file.value = '';
          console.error(e);
          toast('خواندن فایل ممکن نشد', 'error');
        }
      });
    }
  },

  actions: {
    'account:saveProfile': async () => {
      const fullName = document.getElementById('accountFullName')?.value.trim() || '';
      if (!fullName || fullName.length > 80) {
        toast('نام باید بین ۱ تا ۸۰ نویسه باشد.', 'error');
        return;
      }
      try {
        const result = await apiRequest('/api/profile', { method: 'PATCH', body: { full_name: fullName } });
        window.dispatchEvent(new CustomEvent('roozaneh:profile-updated', { detail: result.profile }));
        toast('نام حساب ذخیره شد');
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
    'set:export': () => {
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      download(`roozaneh-backup-${stamp}.json`, exportJSON());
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
