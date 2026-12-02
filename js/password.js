/* قدرت رمز عبور: قوانین، نمایش لحظه‌ای در فرم‌ها و کنترل پیش از ذخیره */

import { toFa } from './util.js';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_HINT = `دست‌کم ${toFa(PASSWORD_MIN_LENGTH)} نویسه با حرف بزرگ و کوچک انگلیسی، عدد و یک نماد.`;

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', 'password123!', 'passw0rd', 'qwerty123', 'qwerty123!',
  'qwertyuiop', 'iloveyou1', 'admin1234', 'admin12345', 'letmein123', 'welcome123',
  '1q2w3e4r5t', 'abcd1234', 'abc123456', '12345678', '123456789', '1234567890',
]);

const RULES = [
  { key: 'length', label: `دست‌کم ${toFa(PASSWORD_MIN_LENGTH)} نویسه`, test: (p) => p.length >= PASSWORD_MIN_LENGTH },
  { key: 'lower', label: 'حرف کوچک انگلیسی (a تا z)', test: (p) => /[a-z]/.test(p) },
  { key: 'upper', label: 'حرف بزرگ انگلیسی (A تا Z)', test: (p) => /[A-Z]/.test(p) },
  { key: 'digit', label: 'عدد (۰ تا ۹)', test: (p) => /[0-9۰-۹]/.test(p) },
  { key: 'symbol', label: 'نماد، مثل ! @ # $', test: (p) => /[^\p{L}\p{N}\s]/u.test(p) },
  { key: 'space', label: 'بدون فاصله', test: (p) => !/\s/u.test(p) },
  { key: 'common', label: 'عبارت رایج یا حدسی نباشد', test: (p) => !COMMON_PASSWORDS.has(p.toLowerCase()) },
];

const LEVEL_LABELS = { empty: '', weak: 'ضعیف', medium: 'متوسط', strong: 'قوی' };

export function evaluatePassword(password = '') {
  const value = String(password);
  const rules = RULES.map((rule) => ({ key: rule.key, label: rule.label, ok: value.length > 0 && rule.test(value) }));
  const passed = rules.filter((rule) => rule.ok).length;
  const strong = passed === RULES.length;
  let level = 'empty';
  if (value) level = strong ? 'strong' : (passed >= RULES.length - 2 ? 'medium' : 'weak');
  return { rules, passed, total: RULES.length, strong, level };
}

/* برای ساخت یا تغییر رمز: اگر رمز قوی نباشد، خطای فارسی با موارد کم‌بود می‌دهد. */
export function assertStrongPassword(password) {
  const value = String(password || '');
  if (!value) throw new Error('رمز عبور را وارد کنید.');
  const result = evaluatePassword(value);
  if (result.strong) return;
  const missing = result.rules.filter((rule) => !rule.ok).map((rule) => rule.label);
  throw new Error(`رمز عبور قوی نیست؛ این موارد لازم است: ${missing.join('، ')}.`);
}

function meterFor(input) {
  const next = input.nextElementSibling;
  if (next && next.classList.contains('pw-meter')) return next;
  const meter = document.createElement('div');
  meter.className = 'pw-meter';
  meter.innerHTML = '<div class="pw-bar"><span></span></div><div class="pw-level"></div><ul class="pw-rules"></ul>';
  input.insertAdjacentElement('afterend', meter);
  return meter;
}

function renderMeter(input) {
  const result = evaluatePassword(input.value);
  const meter = meterFor(input);
  meter.dataset.level = result.level;
  meter.querySelector('.pw-bar span').style.width = `${Math.round((result.passed / result.total) * 100)}%`;
  meter.querySelector('.pw-level').textContent = result.level === 'empty'
    ? 'رمز عبور را وارد کنید'
    : `قدرت رمز: ${LEVEL_LABELS[result.level]}`;
  meter.querySelector('.pw-rules').innerHTML = result.rules
    .map((rule) => `<li class="${rule.ok ? 'ok' : ''}">${rule.label}</li>`)
    .join('');
}

function scopeOf(input) {
  return input.closest('form') || input.closest('.modal-body') || document;
}

function renderMatch(confirmInput) {
  const source = scopeOf(confirmInput).querySelector('[data-pw-check]');
  if (!source) return;
  let note = confirmInput.nextElementSibling;
  if (!note || !note.classList.contains('pw-match')) {
    note = document.createElement('span');
    note.className = 'pw-match';
    confirmInput.insertAdjacentElement('afterend', note);
  }
  if (!confirmInput.value) {
    note.textContent = '';
    note.removeAttribute('data-state');
    return;
  }
  const same = source.value === confirmInput.value;
  note.dataset.state = same ? 'ok' : 'bad';
  note.textContent = same ? 'رمز و تکرار آن یکسان است' : 'رمز و تکرار آن یکسان نیست';
}

/* یک‌بار در آغاز برنامه صدا زده می‌شود؛ چون با رویداد سطح سند کار می‌کند،
   با بازرسم فرم‌ها هم درست می‌ماند. */
export function initPasswordMeters() {
  document.addEventListener('focusin', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.hasAttribute('data-pw-check')) renderMeter(target);
  });
  document.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== 'password') return;
    if (target.hasAttribute('data-pw-check')) {
      renderMeter(target);
      const confirm = scopeOf(target).querySelector('[data-pw-confirm]');
      if (confirm && confirm.value) renderMatch(confirm);
    } else if (target.hasAttribute('data-pw-confirm')) {
      renderMatch(target);
    }
  });
}
