/* بخش اشتراک در مدیریت: کارت به کارت، پلن‌ها، فیش‌های واریزی و اشتراک کاربران */
import { esc, toFa } from '../util.js';
import { icon, toast, confirmDialog, openModal } from '../ui.js';
import { getAppSettings, saveAppSettings, listAccounts, refreshAccounts } from '../auth.js';
import { emit } from '../store.js';
import {
  listPlans, savePlan, deletePlan, listReceipts, approveReceipt, rejectReceipt, deleteReceipt,
  grantPlanManually, revokeSubscription, formatToman, formatDay, isActive, RECEIPT_LABELS, RECEIPT_TONES,
} from '../subscriptions.js';

const fieldValue = (id) => document.getElementById(id)?.value || '';
const fieldChecked = (id) => Boolean(document.getElementById(id)?.checked);
const latinDigits = (text) => String(text || '')
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
const cardGroups = (digits) => String(digits || '').replace(/(\d{4})(?=\d)/g, '$1 ');
const broadcastConfig = (config) => window.dispatchEvent(new CustomEvent('roozaneh:config-updated', { detail: config || getAppSettings() }));
const userLabel = (user) => (user ? (user.full_name || user.identifier) : 'حساب حذف‌شده');

/* برای هر ردیف کاربر در بخش کاربران */
export function subscriptionUserChip(user) {
  if (user.role === 'admin') return '';
  return isActive(user.subscription)
    ? `<span class="chip good">اشتراک تا ${formatDay(user.subscription.expiresAt)}</span>`
    : '<span class="chip warn">بدون اشتراک</span>';
}

export function subscriptionUserButtons(user) {
  if (user.role === 'admin') return '';
  const revoke = isActive(user.subscription)
    ? `<button class="btn ghost sm" type="button" data-act="subs:revoke" data-id="${esc(user.id)}">لغو اشتراک</button>`
    : '';
  return `<button class="btn ghost sm" type="button" data-act="subs:grant" data-id="${esc(user.id)}">اعطای اشتراک</button>${revoke}`;
}

function paymentHTML(settings) {
  const hasCard = Boolean(settings.paymentCardNumber);
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('coffee', 16)} اطلاعات کارت به کارت</div>
      <div class="card-actions"><span class="chip ${hasCard ? 'good' : 'warn'}">${hasCard ? 'ثبت شده' : 'ثبت نشده'}</span></div></div>
    <div class="card-body">
      <div class="form-grid">
        <label class="field"><span class="field-label">نام بانک</span><input id="subsBankName" type="text" maxlength="40" value="${esc(settings.paymentBankName)}"></label>
        <label class="field"><span class="field-label">به نام</span><input id="subsCardHolder" type="text" maxlength="60" value="${esc(settings.paymentCardHolder)}"></label>
        <label class="field"><span class="field-label">شماره کارت (۱۶ رقم)</span><input id="subsCardNumber" type="text" inputmode="numeric" dir="ltr" maxlength="23" value="${esc(cardGroups(settings.paymentCardNumber))}"></label>
        <label class="field"><span class="field-label">شبا (اختیاری)</span><input id="subsIban" type="text" dir="ltr" maxlength="34" value="${esc(settings.paymentIban)}"></label>
        <label class="field full"><span class="field-label">توضیح پرداخت (اختیاری)</span><textarea id="subsNote" rows="2" maxlength="300">${esc(settings.paymentNote)}</textarea></label>
        <label class="toggle admin-toggle full"><input id="subsRequired" type="checkbox" ${settings.subscriptionRequired ? 'checked' : ''}><span class="track"></span><span class="small">استفاده از برنامه فقط با اشتراک فعال (برای کاربران عادی)</span></label>
        <label class="field"><span class="field-label">مدت اشتراک آزمایشی (روز)</span><input id="subsTrialDays" type="text" inputmode="numeric" dir="ltr" maxlength="3" value="${settings.trialDays}"><span class="form-hint">۰ یعنی اشتراک آزمایشی غیرفعال است؛ کاربران جدید برای همین مدت رایگان استفاده می‌کنند.</span></label>
      </div>
      <div class="row wrap"><button class="btn primary" type="button" data-act="subs:savePayment">ذخیرهٔ اطلاعات پرداخت</button>
        <span class="small muted">اطلاعات کارت به کاربرانی که پلن را انتخاب می‌کنند نشان داده می‌شود.</span></div>
    </div>
  </section>`;
}

function plansHTML() {
  const plans = listPlans();
  const rows = plans.map((plan) => `<article class="admin-user">
    <div class="admin-user-info"><strong>${esc(plan.name)}</strong><span>${formatToman(plan.price)} · ${toFa(plan.durationDays)} روز</span>${plan.description ? `<span>${esc(plan.description)}</span>` : ''}</div>
    <div class="admin-user-meta"><span class="chip ${plan.active ? 'good' : ''}">${plan.active ? 'فعال' : 'غیرفعال'}</span></div>
    <div class="admin-user-actions">
      <button class="btn ghost sm" type="button" data-act="subs:editPlan" data-id="${esc(plan.id)}">ویرایش</button>
      <button class="btn ghost sm" type="button" data-act="subs:togglePlan" data-id="${esc(plan.id)}" data-active="${plan.active ? 'false' : 'true'}">${plan.active ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>
      <button class="btn danger sm" type="button" data-act="subs:deletePlan" data-id="${esc(plan.id)}">حذف</button>
    </div>
  </article>`).join('');
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('star', 16)} پلن‌های اشتراک</div>
      <div class="card-actions"><button class="btn primary sm" type="button" data-act="subs:newPlan">${icon('plus', 15)} پلن جدید</button></div></div>
    <div class="card-body">${rows || '<div class="empty">هنوز پلنی تعریف نشده است؛ کاربران فعلاً پلنی برای خرید نمی‌بینند.</div>'}</div>
  </section>`;
}

function receiptsHTML() {
  const receipts = listReceipts();
  const users = new Map(listAccounts().map((user) => [user.id, user]));
  const pending = receipts.filter((item) => item.status === 'pending').length;
  const rows = receipts.map((item) => {
    const isPending = item.status === 'pending';
    return `<article class="admin-user">
      <button class="receipt-thumb" type="button" data-act="subs:view" data-id="${esc(item.id)}" aria-label="نمایش فیش">${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" decoding="async">` : ''}</button>
      <div class="admin-user-info">
        <strong>${esc(userLabel(users.get(item.accountId)))}</strong>
        <span>${esc(item.planName)} · ${formatToman(item.price)}</span>
        <span>${formatDay(item.createdAt)}${item.trackingCode ? ` · کد پیگیری: <bdi dir="ltr">${esc(item.trackingCode)}</bdi>` : ''}</span>
        ${item.rejectReason ? `<span>دلیل رد: ${esc(item.rejectReason)}</span>` : ''}
      </div>
      <div class="admin-user-meta"><span class="chip ${RECEIPT_TONES[item.status]}">${RECEIPT_LABELS[item.status]}</span></div>
      <div class="admin-user-actions">
        ${isPending ? `<button class="btn primary sm" type="button" data-act="subs:approve" data-id="${esc(item.id)}">تأیید و فعال‌سازی</button>
        <button class="btn ghost sm" type="button" data-act="subs:reject" data-id="${esc(item.id)}">رد</button>` : ''}
        <button class="btn danger sm" type="button" data-act="subs:deleteReceipt" data-id="${esc(item.id)}">حذف</button>
      </div>
    </article>`;
  }).join('');
  return `<section class="card">
    <div class="card-head"><div class="card-title">${icon('inbox', 16)} فیش‌های واریزی</div>
      <div class="card-actions"><span class="chip ${pending ? 'warn' : ''}">${toFa(pending)} در انتظار</span></div></div>
    <div class="card-body">
      <p class="small muted">تصویر فیش را بزرگ کنید، مبلغ و کد پیگیری را بررسی کنید و سپس تأیید کنید. با تأیید، اشتراک کاربر فعال و به او اعلان داده می‌شود.</p>
      ${rows || '<div class="empty">فیشی ثبت نشده است.</div>'}
    </div>
  </section>`;
}

export function subscriptionsAdminHTML(settings) {
  return `${paymentHTML(settings)}${plansHTML()}${receiptsHTML()}`;
}

function openPlanModal(plan = null) {
  openModal({
    title: plan ? 'ویرایش پلن' : 'پلن جدید',
    body: `<div class="form-grid">
      <label class="field"><span class="field-label">نام پلن</span><input id="planName" type="text" maxlength="60" value="${esc(plan ? plan.name : '')}"></label>
      <label class="field"><span class="field-label">قیمت (تومان)</span><input id="planPrice" type="text" inputmode="numeric" dir="ltr" value="${plan ? plan.price : ''}"></label>
      <label class="field"><span class="field-label">مدت اشتراک (روز)</span><input id="planDays" type="text" inputmode="numeric" dir="ltr" value="${plan ? plan.durationDays : 30}"></label>
      <label class="toggle admin-toggle"><input id="planActive" type="checkbox" ${!plan || plan.active ? 'checked' : ''}><span class="track"></span><span class="small">فعال برای خرید</span></label>
      <label class="field full"><span class="field-label">توضیح کوتاه (اختیاری)</span><input id="planDesc" type="text" maxlength="200" value="${esc(plan ? plan.description : '')}"></label>
    </div>`,
    footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">انصراف</button><button class="btn primary" data-save type="button">ذخیره</button>',
    onInit(root, close) {
      root.querySelector('[data-save]').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await savePlan({
            id: plan ? plan.id : '',
            name: root.querySelector('#planName').value,
            price: root.querySelector('#planPrice').value,
            durationDays: root.querySelector('#planDays').value,
            description: root.querySelector('#planDesc').value,
            active: root.querySelector('#planActive').checked,
          });
          close();
          toast('پلن ذخیره شد');
          emit();
        } catch (error) {
          toast(error.message, 'error', 5000);
          button.disabled = false;
        }
      });
    },
  });
}

function openRejectModal(id) {
  openModal({
    title: 'رد فیش',
    body: '<label class="field"><span class="field-label">دلیل رد (اختیاری)</span><input id="rejectReason" type="text" maxlength="200"></label>',
    footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">انصراف</button><button class="btn danger" data-save type="button">رد فیش</button>',
    onInit(root, close) {
      root.querySelector('[data-save]').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await rejectReceipt(id, root.querySelector('#rejectReason').value);
          close();
          toast('فیش رد شد');
          emit();
        } catch (error) {
          toast(error.message, 'error', 5000);
          button.disabled = false;
        }
      });
    },
  });
}

function openReceiptModal(receipt, user) {
  openModal({
    title: 'فیش واریزی',
    wide: true,
    body: `${receipt.image ? `<img class="receipt-full" src="${esc(receipt.image)}" alt="فیش واریزی">` : '<p class="small muted">تصویری ثبت نشده است.</p>'}
      <p class="small muted">${esc(userLabel(user))} · ${esc(receipt.planName)} · ${formatToman(receipt.price)}</p>
      ${receipt.trackingCode ? `<p class="small">کد پیگیری: <bdi dir="ltr">${esc(receipt.trackingCode)}</bdi></p>` : ''}`,
    footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">بستن</button>',
  });
}

function openGrantModal(accountId) {
  const plans = listPlans({ activeOnly: true });
  if (!plans.length) {
    toast('ابتدا یک پلن فعال تعریف کنید', 'warn');
    return;
  }
  openModal({
    title: 'اعطای اشتراک',
    body: `<label class="field"><span class="field-label">پلن</span><select id="grantPlan">${plans.map((plan) => `<option value="${esc(plan.id)}">${esc(plan.name)} · ${formatToman(plan.price)} · ${toFa(plan.durationDays)} روز</option>`).join('')}</select></label>
      <p class="small muted">مدت پلن به اشتراک فعلی کاربر اضافه می‌شود؛ اگر اشتراکی ندارد، از همین حالا شروع می‌شود.</p>`,
    footer: '<span class="grow"></span><button class="btn ghost" data-close type="button">انصراف</button><button class="btn primary" data-save type="button">اعطا کن</button>',
    onInit(root, close) {
      root.querySelector('[data-save]').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await grantPlanManually(accountId, root.querySelector('#grantPlan').value);
          await refreshAccounts();
          close();
          toast('اشتراک اعطا شد');
          emit();
        } catch (error) {
          toast(error.message, 'error', 5000);
          button.disabled = false;
        }
      });
    },
  });
}

export const subscriptionAdminActions = {
  'subs:savePayment': async () => {
    const digits = latinDigits(fieldValue('subsCardNumber')).replace(/\D/g, '');
    if (digits && digits.length !== 16) {
      toast('شماره کارت باید ۱۶ رقم باشد.', 'error', 5000);
      return;
    }
    const trialDays = latinDigits(fieldValue('subsTrialDays')).replace(/\D/g, '');
    if (trialDays !== '' && (Number(trialDays) < 0 || Number(trialDays) > 365)) {
      toast('مدت آزمایشی باید بین ۰ تا ۳۶۵ روز باشد.', 'error', 5000);
      return;
    }
    try {
      const config = await saveAppSettings({
        paymentBankName: fieldValue('subsBankName'),
        paymentCardHolder: fieldValue('subsCardHolder'),
        paymentCardNumber: digits,
        paymentIban: fieldValue('subsIban'),
        paymentNote: fieldValue('subsNote'),
        subscriptionRequired: fieldChecked('subsRequired'),
        trialDays: trialDays === '' ? 0 : Number(trialDays),
      });
      broadcastConfig(config);
      toast('اطلاعات پرداخت ذخیره شد');
      emit();
    } catch (error) { toast(error.message, 'error', 5000); }
  },
  'subs:newPlan': () => openPlanModal(),
  'subs:editPlan': ({ id }) => {
    const plan = listPlans().find((item) => item.id === id);
    if (plan) openPlanModal(plan);
  },
  'subs:togglePlan': async ({ id, active }) => {
    const plan = listPlans().find((item) => item.id === id);
    if (!plan) return;
    try {
      await savePlan({ ...plan, active: active === 'true' });
      toast(active === 'true' ? 'پلن برای خرید فعال شد' : 'پلن غیرفعال شد');
      emit();
    } catch (error) { toast(error.message, 'error', 5000); }
  },
  'subs:deletePlan': async ({ id }) => {
    const plan = listPlans().find((item) => item.id === id);
    const label = plan ? plan.name : 'این پلن';
    if (!await confirmDialog(`پلن ${label} حذف شود؟ اشتراک‌های فعالِ کاربران تغییر نمی‌کند.`, { title: 'حذف پلن', okLabel: 'حذف' })) return;
    try {
      await deletePlan(id);
      toast('پلن حذف شد');
      emit();
    } catch (error) { toast(error.message, 'error', 5000); }
  },
  'subs:view': ({ id }) => {
    const receipt = listReceipts().find((item) => item.id === id);
    if (!receipt) return;
    openReceiptModal(receipt, listAccounts().find((user) => user.id === receipt.accountId));
  },
  'subs:approve': async ({ id }) => {
    try {
      await approveReceipt(id);
      await refreshAccounts();
      toast('فیش تأیید شد و اشتراک کاربر فعال شد');
      emit();
    } catch (error) { toast(error.message, 'error', 5000); }
  },
  'subs:reject': ({ id }) => openRejectModal(id),
  'subs:deleteReceipt': async ({ id }) => {
    if (!await confirmDialog('این فیش حذف شود؟', { title: 'حذف فیش', okLabel: 'حذف' })) return;
    try {
      await deleteReceipt(id);
      toast('فیش حذف شد');
      emit();
    } catch (error) { toast(error.message, 'error', 5000); }
  },
  'subs:grant': ({ id }) => openGrantModal(id),
  'subs:revoke': async ({ id }) => {
    const user = listAccounts().find((item) => item.id === id);
    if (!await confirmDialog(`اشتراک ${userLabel(user)} لغو شود؟`, { title: 'لغو اشتراک', okLabel: 'لغو' })) return;
    try {
      await revokeSubscription(id);
      await refreshAccounts();
      toast('اشتراک لغو شد');
      emit();
    } catch (error) { toast(error.message, 'error', 5000); }
  },
};
