/* رمزنگاری رمز عبور، توکن نشست و محدودیت درخواست */
import crypto from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
export const PASSWORD_MIN_LENGTH = 10;

/* قالب: scrypt$N$r$p$salt$hash (هر دو بخش base64) */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, KEY_LEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 96 * 1024 * 1024,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltB64, hashB64] = parts;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(String(password), salt, expected.length, {
      N: Number(n), r: Number(r), p: Number(p), maxmem: 96 * 1024 * 1024,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function passwordProblem(password) {
  const value = String(password || '');
  if (value.length < PASSWORD_MIN_LENGTH) return `رمز عبور باید دست‌کم ${PASSWORD_MIN_LENGTH} نویسه باشد.`;
  if (value.length > 256) return 'رمز عبور بیش از حد بلند است.';
  const missing = [];
  if (!/[a-z]/.test(value)) missing.push('حرف کوچک انگلیسی');
  if (!/[A-Z]/.test(value)) missing.push('حرف بزرگ انگلیسی');
  if (!/[0-9۰-۹]/.test(value)) missing.push('عدد');
  if (!/[^\p{L}\p{N}\s]/u.test(value)) missing.push('نماد');
  if (/\s/u.test(value)) missing.push('بدون فاصله');
  if (missing.length) return `رمز عبور قوی نیست؛ این موارد لازم است: ${missing.join('، ')}.`;
  return '';
}

export const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(5).toString('hex')}`;

export function createToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const index = part.indexOf('=');
    if (index < 0) return;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  });
  return out;
}

export function normalizeIdentifier(raw) {
  const value = String(raw || '').trim();
  if (!value) return { error: 'ایمیل یا شمارهٔ همراه را وارد کنید.' };
  if (value.includes('@')) {
    const email = value.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return { error: 'ایمیل معتبر نیست.' };
    return { kind: 'email', value: email };
  }
  let phone = value
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s()-]/g, '');
  if (phone.startsWith('+98')) phone = `0${phone.slice(3)}`;
  else if (phone.startsWith('0098')) phone = `0${phone.slice(4)}`;
  else if (/^98\d{10}$/.test(phone)) phone = `0${phone.slice(2)}`;
  else if (/^9\d{9}$/.test(phone)) phone = `0${phone}`;
  if (!/^09\d{9}$/.test(phone)) return { error: 'شمارهٔ همراه معتبر نیست؛ قالب 09xxxxxxxxx را وارد کنید.' };
  return { kind: 'phone', value: phone };
}

/* محدودیت سادهٔ تلاش ورود در حافظه؛ برای یک نمونهٔ سرور کافی است */
const attempts = new Map();

export function tooManyAttempts(key, limit = 12, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.start > windowMs) {
    attempts.set(key, { count: 1, start: now });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

export function clearAttempts(key) {
  attempts.delete(key);
}

setInterval(() => {
  const now = Date.now();
  attempts.forEach((entry, key) => {
    if (now - entry.start > 30 * 60 * 1000) attempts.delete(key);
  });
}, 10 * 60 * 1000).unref?.();
