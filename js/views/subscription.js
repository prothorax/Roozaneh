/* اشتراک کاربر: وضعیت، پلن‌ها، پرداخت کارت به کارت، ارسال فیش و نتیجهٔ بررسی */
import { esc, toFa } from '../util.js';
import { icon, toast } from '../ui.js';
import { getAppSettings } from '../auth.js';
import { emit } from '../store.js';
import {
  listPlans, myReceipts, currentAccess, submitReceipt, compressReceipt,
  formatToman, formatDay, RECEIPT_LABELS, RECEIPT_TONES,
} from '../subscriptions.js';

let selectedPlanId = '';

const cardGroups = (digits) => String(digits || '').replace(/(\d{4})(?=\d)/g, '$1 ');

function statusHTML(access) {
  if (access.account && access.account.role === 'admin') {
    return '<span class="chip on">مدیر</span><p class="small muted">حساب مدیر به اشتراک نیاز ندارد.</p>';
  }
  if (access.subscription) {
    return `<span class="chip good">فعال</span><p class="small">پلن ${esc(access.subscription.planName)} تا ${formatDay(access.subscription.expiresAt)}</p>`;
  }
  const hint = access.required
    ? 'برای استفاده از برنامه یک پلن را خریداری کنید؛ پس از تأیید فیش توسط مدیر، حساب شما فعال می‌شود.'
    : 'استفاده از برنامه الزامی نیست؛ در صورت تمایل می‌توانید پلن بخرید.';
  return `<span class="chip warn">بدون اشتراک فعال</span><p class="small muted">${hint}</p>`;
}

function paymentHTML(plan, settings) {
  if (!settings.paymentCardNumber) {
    return `<section class="card pay-card"><div class="card-body">
      <p class="small muted">اطلاعات کارت هنوز توسط مدیر ثبت نشده است؛ بعداً دوباره تلاش کنید.</p>
      <button class="btn ghost" type="button" data-act="subs:closePay">بستن</button>
    </div></section>`;
  }
  return `<section class="card pay-card">
    <div class="card-head"><div class="card-title">${icon('coffee', 16)} پرداخت ${esc(plan.name)}</div></div>
    <div class="card-body">
      <dl class="pay-info">
        <div><dt>مبلغ</dt><dd>${formatToman(plan.price)}</dd></div>
        ${settings.paymentBankName ? `<div><dt>بانک</dt><dd>${esc(settings.paymentBankName)}</dd></div>` : ''}
        ${settings.paymentCardHolder ? `<div><dt>به نام</dt><dd>${esc(settings.paymentCardHolder)}</dd></div>` : ''}
        <div><dt>شماره کارت</dt><dd dir="ltr">${esc(cardGroups(settings.paymentCardNumber))}</dd></div>
        ${settings.paymentIban ? `<div><dt>شبا</dt><dd dir="ltr">${esc(settings.paymentIban)}</dd></div>` : ''}
      </dl>
      <div class="row wrap"><button class="btn ghost sm" type="button" data-act="subs:copyCard" data-value="${esc(settings.paymentCardNumber)}">کپی شماره کارت</button></div>
      ${settings.paymentNote ? `<p class="small muted">${esc(settings.paymentNote)}</p>` : ''}
      <p class="small muted">مبلغ را واریز کنید، سپس تصویر فیش را در کادر زیر بفرستید.</p>
      <label class="receipt-box">
        <input id="subsReceiptFile" class="file-sr" type="file" accept="image/jpeg,image/png,image/webp,image/gif">
        ${icon('upload', 22)}
        <span id="subsReceiptName">تصویر فیش را انتخاب کنید</span>
      </label>
      <label class="field"><span class="field-label">کد پیگیری یا شماره تراکنش (اختیاری)</span><input id="subsTracking" type="text" maxlength="40" dir="ltr" autocomplete="off"></label>
      <div class="row wrap">
        <button class="btn primary" type="button" data-act="subs:submit">ارسال فیش</button>
        <button class="btn ghost" type="button" data-act="subs:closePay">انصراف</button>
      </div>
    </div>
  </section>`;
}

export const subscription = {
  id: 'subscription',
  title: 'اشتراک',
  icon: 'star',

  render() {
    const access = currentAccess();
    const settings = getAppSettings();
    const plans = listPlans({ activeOnly: true });
    const receipts = myReceipts();
    const selected = plans.find((plan) => plan.id === selectedPlanId) || null;

    const plansHTML = plans.length
      ? `<div class="plan-grid">${plans.map((plan) => {
        const on = plan.id === selectedPlanId;
        return `<article class="plan-card ${on ? 'on' : ''}">
          <strong>${esc(plan.name)}</strong>
          <span class="plan-price">${formatToman(plan.price)}</span>
          <span class="tiny muted">مدت ${toFa(plan.durationDays)} روز</span>
          ${plan.description ? `<p class="small muted">${esc(plan.description)}</p>` : ''}
          <button class="btn ${on ? 'ghost' : 'primary'} block" type="button" data-act="subs:buy" data-id="${esc(plan.id)}">${on ? 'در حال پرداخت' : 'خرید این پلن'}</button>
        </article>`;
      }).join('')}</div>`
      : '<div class="empty">هنوز پلنی برای خرید فعال نشده است؛ بعداً دوباره سر بزنید.</div>';

    const receiptsHTML = receipts.length
      ? receipts.map((item) => `<div class="receipt-row">
          <div class="grow">
            <strong>${esc(item.planName)}</strong>
            <span class="tiny muted">${formatToman(item.price)} · ${formatDay(item.createdAt)}</span>
            ${item.trackingCode ? `<span class="tiny muted">کد پیگیری: <bdi dir="ltr">${esc(item.trackingCode)}</bdi></span>` : ''}
            ${item.rejectReason ? `<span class="tiny" style="color:var(--danger)">دلیل رد: ${esc(item.rejectReason)}</span>` : ''}
          </div>
          <span class="chip ${RECEIPT_TONES[item.status]}">${RECEIPT_LABELS[item.status]}</span>
        </div>`).join('')
      : '<p class="small muted">هنوز فیشی ارسال نکرده‌اید.</p>';

    return `
      <div class="row wrap" style="justify-content:space-between;gap:10px">
        <div><h2 style="font-size:19px">اشتراک</h2><p class="small muted">خرید پلن با کارت به کارت و فعال‌سازی پس از تأیید فیش</p></div>
      </div>
      <section class="card"><div class="card-head"><div class="card-title">${icon('star', 16)} وضعیت اشتراک</div></div>
        <div class="card-body">${statusHTML(access)}</div></section>
      <section class="card"><div class="card-head"><div class="card-title">${icon('layers', 16)} پلن‌ها</div></div>
        <div class="card-body">${plansHTML}</div></section>
      ${selected ? paymentHTML(selected, settings) : ''}
      <section class="card"><div class="card-head"><div class="card-title">${icon('inbox', 16)} فیش‌های من</div></div>
        <div class="card-body">${receiptsHTML}</div></section>`;
  },

  mount(root) {
    const input = root.querySelector('#subsReceiptFile');
    const name = root.querySelector('#subsReceiptName');
    if (input && name) {
      input.addEventListener('change', () => {
        name.textContent = input.files && input.files[0] ? input.files[0].name : 'تصویر فیش را انتخاب کنید';
      });
    }
  },

  actions: {
    'subs:buy': ({ id }) => {
      selectedPlanId = id;
      emit();
    },
    'subs:closePay': () => {
      selectedPlanId = '';
      emit();
    },
    'subs:copyCard': async ({ value }) => {
      try {
        await navigator.clipboard.writeText(value);
        toast('شماره کارت کپی شد');
      } catch {
        toast('کپی انجام نشد؛ شماره کارت را دستی یادداشت کنید', 'warn', 4000);
      }
    },
    'subs:submit': async (_data, element) => {
      if (!selectedPlanId) return;
      const file = document.getElementById('subsReceiptFile')?.files?.[0];
      if (!file) {
        toast('تصویر فیش را انتخاب کنید', 'error');
        return;
      }
      const tracking = document.getElementById('subsTracking')?.value || '';
      if (element) element.disabled = true;
      try {
        const image = await compressReceipt(file);
        await submitReceipt({ planId: selectedPlanId, image, trackingCode: tracking });
        selectedPlanId = '';
        toast('فیش ارسال شد؛ پس از تأیید مدیر، اشتراک فعال می‌شود');
        emit();
      } catch (error) {
        toast(error.message, 'error', 6000);
        if (element) element.disabled = false;
      }
    },
  },
};
