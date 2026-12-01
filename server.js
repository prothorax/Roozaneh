'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const { Pool } = require('pg');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const DATABASE_URL = String(process.env.DATABASE_URL || process.env.PG_URI || '').trim();
const APP_SESSION_SECRET = String(process.env.APP_SESSION_SECRET || '');
const APP_ENCRYPTION_KEY = String(process.env.APP_ENCRYPTION_KEY || '');
const INITIAL_ADMIN_EMAIL = String(process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
const APP_BASE_URL = String(process.env.APP_BASE_URL || '').trim().replace(/\/+$/, '');
const GOOGLE_CLIENT_ID = String(process.env.GOOGLE_CLIENT_ID || '').trim();
const GOOGLE_CLIENT_SECRET = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
const GOOGLE_ENABLED = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && APP_BASE_URL);
const pool = DATABASE_URL ? new Pool({
  connectionString: DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
}) : null;
const scryptAsync = promisify(crypto.scrypt);
const MIME = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const rateBuckets = new Map();

class ApiError extends Error {
  constructor(status, message, code = 'request_failed') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  });
  res.end(body);
}

function sendError(res, error) {
  if (res.headersSent) return res.end();
  const status = Number(error && error.status) || 500;
  const message = status >= 500 && !(error instanceof ApiError)
    ? 'خطای داخلی سرور؛ اتصال پایگاه‌داده و راه‌اندازی را بررسی کنید.'
    : String(error && error.message || 'درخواست انجام نشد');
  sendJson(res, status, { error: message, code: error && error.code || 'request_failed' });
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new ApiError(413, 'حجم درخواست بیش از حد مجاز است', 'payload_too_large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'بدنهٔ درخواست JSON معتبر نیست', 'invalid_json');
  }
}

function requireDatabase() {
  if (!pool) throw new ApiError(503, 'پایگاه‌داده تنظیم نشده است؛ راهنمای SETUP.md را دنبال کنید.', 'database_not_configured');
}

function requireAuthConfig() {
  requireDatabase();
  if (APP_SESSION_SECRET.length < 32) {
    throw new ApiError(503, 'کلید نشست سرور باید دست‌کم ۳۲ نویسه داشته باشد.', 'session_secret_not_configured');
  }
}

async function query(text, values = []) {
  requireDatabase();
  try {
    return await pool.query(text, values);
  } catch (error) {
    if (error && error.code === '23505') {
      throw new ApiError(409, 'این ایمیل یا شماره قبلاً ثبت شده است.', 'account_already_exists');
    }
    throw error;
  }
}

function toEnglishDigits(value) {
  return String(value || '').replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'ایمیل معتبر وارد کنید.', 'invalid_email');
  }
  return email;
}

function normalizeIranPhone(value) {
  let phone = toEnglishDigits(value).trim().replace(/[\s()-]/g, '');
  if (/^09\d{9}$/.test(phone)) phone = `+98${phone.slice(1)}`;
  else if (/^989\d{9}$/.test(phone)) phone = `+${phone}`;
  if (!/^\+989\d{9}$/.test(phone)) {
    throw new ApiError(400, 'شمارهٔ همراه ایران را به‌شکل 09xxxxxxxxx وارد کنید.', 'invalid_phone');
  }
  return phone;
}

function normalizeIdentifier(value) {
  const identifier = String(value || '').trim();
  if (!identifier) throw new ApiError(400, 'ایمیل یا شمارهٔ همراه را وارد کنید.', 'missing_identifier');
  if (identifier.includes('@')) return { type: 'email', value: normalizeEmail(identifier) };
  return { type: 'phone', value: normalizeIranPhone(identifier) };
}

function takeRateLimit(req, key, max = 8, windowMs = 10 * 60 * 1000) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucketKey = `${ip}:${key}`;
  const bucket = rateBuckets.get(bucketKey);
  if (!bucket || now - bucket.startedAt > windowMs) {
    rateBuckets.set(bucketKey, { startedAt: now, count: 1 });
    return;
  }
  bucket.count += 1;
  if (bucket.count > max) throw new ApiError(429, 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.', 'rate_limited');
}

function passwordHashKey() {
  return crypto.createHash('sha256').update('roozaneh-sms-config-v1:').update(APP_ENCRYPTION_KEY).digest();
}

function encryptSmsConfig(value) {
  if (APP_ENCRYPTION_KEY.length < 32) {
    throw new ApiError(503, 'برای ذخیرهٔ امن اطلاعات پنل پیامک، APP_ENCRYPTION_KEY را تنظیم کنید.', 'encryption_key_not_configured');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', passwordHashKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return { v: 1, iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: encrypted.toString('base64') };
}

function decryptSmsConfig(value) {
  if (!value || typeof value !== 'object' || !value.v || APP_ENCRYPTION_KEY.length < 32) return {};
  try {
    if (value.v !== 1 || !value.iv || !value.tag || !value.data) throw new Error('invalid payload');
    const decipher = crypto.createDecipheriv('aes-256-gcm', passwordHashKey(), Buffer.from(value.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(value.tag, 'hex'));
    const decoded = Buffer.concat([
      decipher.update(Buffer.from(value.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function smsProviderReady(provider, config) {
  if (provider === 'sms_ir') return Boolean(config.smsIr && config.smsIr.apiKey && config.smsIr.templateId && config.smsIr.parameterName);
  if (provider === 'meli_payamak') return Boolean(config.meliPayamak && config.meliPayamak.username && config.meliPayamak.password && config.meliPayamak.bodyId);
  if (provider === 'faraz_sms') return Boolean(config.farazSms && config.farazSms.apiKey && config.farazSms.patternCode && config.farazSms.lineNumber && config.farazSms.attributeName);
  return false;
}

async function getAppSettings() {
  const result = await query('SELECT id, app_name, registration_enabled, announcement, sms_provider, sms_config FROM app_settings WHERE id = 1');
  return result.rows[0] || {
    id: 1, app_name: 'روزانه', registration_enabled: true,
    announcement: '', sms_provider: 'none', sms_config: null,
  };
}

function adminSettingsPayload(settings) {
  const provider = ['none', 'sms_ir', 'meli_payamak', 'faraz_sms'].includes(settings.sms_provider)
    ? settings.sms_provider : 'none';
  const config = decryptSmsConfig(settings.sms_config);
  const selected = provider === 'sms_ir' ? config.smsIr || {}
    : provider === 'meli_payamak' ? config.meliPayamak || {}
      : provider === 'faraz_sms' ? config.farazSms || {} : {};
  return {
    appName: settings.app_name || 'روزانه',
    registrationEnabled: settings.registration_enabled !== false,
    announcement: settings.announcement || '',
    smsProvider: provider,
    smsConfigured: smsProviderReady(provider, config),
    smsSaved: {
      apiKey: Boolean(selected.apiKey),
      username: Boolean(selected.username),
      password: Boolean(selected.password),
    },
    smsFields: {
      templateId: selected.templateId || '',
      parameterName: selected.parameterName || 'Code',
      bodyId: selected.bodyId || '',
      patternCode: selected.patternCode || '',
      lineNumber: selected.lineNumber || '',
      attributeName: selected.attributeName || 'var1',
    },
  };
}

function iranianSmsNumber(e164) {
  const digits = e164.replace(/\D/g, '');
  if (!digits.startsWith('98') || digits.length !== 12 || digits[2] !== '9') {
    throw new ApiError(400, 'این پنل پیامکی فقط شماره‌های موبایل ایران را پشتیبانی می‌کند.', 'unsupported_sms_phone');
  }
  return { national: `0${digits.slice(2)}`, mobile: digits.slice(2) };
}

function smsCodeHash(phone, code) {
  return crypto.createHmac('sha256', APP_SESSION_SECRET).update(`${phone}:${code}`).digest('hex');
}

async function sendProviderSms(provider, config, phone, code) {
  const iran = iranianSmsNumber(phone);
  let response;
  let text = '';
  let data = null;
  const request = async (url, options) => {
    try {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(12000) });
      text = await response.text();
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    } catch {
      throw new ApiError(502, 'ارتباط با پنل پیامکی برقرار نشد؛ کلید و دسترسی سرور را بررسی کنید.', 'sms_provider_unreachable');
    }
    if (!response.ok) throw new ApiError(502, 'پنل پیامکی درخواست را نپذیرفت؛ کلید، قالب و اعتبار پنل را بررسی کنید.', 'sms_provider_rejected');
  };

  if (provider === 'sms_ir') {
    const settings = config.smsIr;
    await request('https://api.sms.ir/v1/send/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-KEY': settings.apiKey },
      body: JSON.stringify({
        mobile: iran.mobile,
        templateId: Number(settings.templateId),
        parameters: [{ name: settings.parameterName, value: code }],
      }),
    });
    if (!data || Number(data.status) !== 1) throw new ApiError(502, 'ارسال پیامک ناموفق بود؛ شناسهٔ قالب و متغیر کد را بررسی کنید.', 'sms_provider_rejected');
    return;
  }

  if (provider === 'meli_payamak') {
    const settings = config.meliPayamak;
    await request('https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/plain' },
      body: new URLSearchParams({
        username: settings.username,
        password: settings.password,
        text: code,
        to: iran.national,
        bodyId: String(settings.bodyId),
      }).toString(),
    });
    if (!/^\d{16,}$/.test(text.trim())) throw new ApiError(502, 'ارسال پیامک ناموفق بود؛ اطلاعات پنل و کد متن پیش‌فرض را بررسی کنید.', 'sms_provider_rejected');
    return;
  }

  if (provider === 'faraz_sms') {
    const settings = config.farazSms;
    await request('https://api.iranpayamak.com/ws/v1/sms/pattern', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Api-Key': settings.apiKey },
      body: JSON.stringify({
        code: settings.patternCode,
        attributes: { [settings.attributeName]: code },
        recipient: iran.national,
        line_number: settings.lineNumber,
        number_format: 'english',
      }),
    });
    if (!data || data.success === false || data.error || (data.status !== undefined && ![1, '1', 200, '200', 'success', 'Success', true].includes(data.status))) {
      throw new ApiError(502, 'ارسال پیامک ناموفق بود؛ کلید API، شماره خط و پترن فراز اس‌ام‌اس را بررسی کنید.', 'sms_provider_rejected');
    }
    return;
  }

  throw new ApiError(503, 'پنل پیامکی ایرانی در مدیریت تنظیم نشده است.', 'sms_provider_not_configured');
}

async function hashPassword(password) {
  if (password.length < 8 || password.length > 256) throw new ApiError(400, 'رمز عبور باید بین ۸ تا ۲۵۶ نویسه باشد.', 'weak_password');
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${Buffer.from(derived).toString('base64url')}`;
}

async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || parts[1] !== '16384' || parts[2] !== '8' || parts[3] !== '1') return false;
  try {
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    const actual = Buffer.from(await scryptAsync(password, salt, expected.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }));
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function hmac(value) {
  return crypto.createHmac('sha256', APP_SESSION_SECRET).update(value).digest();
}

function signAccessToken(userId, sessionId, expiresAt) {
  requireAuthConfig();
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: userId, sid: sessionId, exp: expiresAt })).toString('base64url');
  const unsigned = `${header}.${payload}`;
  return `${unsigned}.${hmac(unsigned).toString('base64url')}`;
}

function verifyAccessToken(token) {
  requireAuthConfig();
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new ApiError(401, 'نشست ورود معتبر نیست.', 'invalid_session');
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = hmac(unsigned);
  let supplied;
  try { supplied = Buffer.from(parts[2], 'base64url'); } catch { throw new ApiError(401, 'نشست ورود معتبر نیست.', 'invalid_session'); }
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
    throw new ApiError(401, 'نشست ورود معتبر نیست.', 'invalid_session');
  }
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || !payload.sub || !payload.sid || Number(payload.exp) <= Math.floor(Date.now() / 1000)) {
      throw new Error('invalid token');
    }
    return payload;
  } catch {
    throw new ApiError(401, 'نشست ورود معتبر نیست یا منقضی شده است.', 'invalid_session');
  }
}

function refreshHash(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function publicProfile(user) {
  return {
    id: user.id,
    email: user.email || '',
    emailConfirmed: Boolean(user.email_verified),
    phone: user.phone || '',
    phoneConfirmed: Boolean(user.phone_verified),
    full_name: user.full_name || '',
    role: user.role || 'user',
    is_active: user.is_active !== false,
    created_at: user.created_at || '',
  };
}

async function createSession(user, executor = pool) {
  requireAuthConfig();
  const sessionId = crypto.randomUUID();
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60;
  const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await executor.query(
    'INSERT INTO sessions (id, user_id, refresh_hash, expires_at) VALUES ($1, $2, $3, $4)',
    [sessionId, user.id, refreshHash(refreshToken), refreshExpiresAt],
  );
  return {
    access_token: signAccessToken(user.id, sessionId, expiresAt),
    refresh_token: refreshToken,
    expires_in: 15 * 60,
    expires_at: expiresAt,
    token_type: 'bearer',
    user: { id: user.id, email: user.email || '', phone: user.phone || '' },
  };
}

function bearer(req) {
  const match = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : '';
}

async function authenticate(req, { admin = false } = {}) {
  const payload = verifyAccessToken(bearer(req));
  const result = await query(
    `SELECT u.* FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()
     LIMIT 1`,
    [payload.sid, payload.sub],
  );
  const user = result.rows[0];
  if (!user) throw new ApiError(401, 'نشست ورود معتبر نیست یا منقضی شده است.', 'invalid_session');
  if (!user.is_active) throw new ApiError(403, 'دسترسی این حساب توسط مدیر غیرفعال شده است.', 'account_disabled');
  if (admin && user.role !== 'admin') throw new ApiError(403, 'این بخش فقط برای مدیران است.', 'admin_required');
  return { user, profile: publicProfile(user), sessionId: payload.sid };
}

async function createPasswordUser({ email = null, phone = null, fullName, passwordHash: encodedPassword, executor = pool }) {
  const id = crypto.randomUUID();
  const result = await executor.query(
    `INSERT INTO users (id, email, phone, password_hash, full_name, role, is_active)
     VALUES ($1, $2, $3, $4, $5, 'user', true)
     RETURNING *`,
    [id, email, phone, encodedPassword, fullName],
  );
  return result.rows[0];
}

function phoneCodeStateMatches(expectedHash, actualHash) {
  const expected = Buffer.from(String(expectedHash || ''), 'hex');
  const actual = Buffer.from(String(actualHash || ''), 'hex');
  return expected.length === actual.length && expected.length > 0 && crypto.timingSafeEqual(expected, actual);
}

function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function googleRedirectUri() {
  if (!APP_BASE_URL) throw new ApiError(503, 'دامنهٔ عمومی برنامه برای Google Login تنظیم نشده است.', 'google_not_configured');
  try { return new URL('/api/auth/google/callback', APP_BASE_URL).toString(); }
  catch { throw new ApiError(503, 'APP_BASE_URL معتبر نیست.', 'google_not_configured'); }
}

function makeOAuthState() {
  const issuedAt = Date.now().toString();
  const nonce = crypto.randomBytes(24).toString('base64url');
  const message = `${issuedAt}.${nonce}`;
  return `${message}.${hmac(message).toString('base64url')}`;
}

function validOAuthState(state) {
  const parts = String(state || '').split('.');
  if (parts.length !== 3 || !/^\d+$/.test(parts[0]) || Date.now() - Number(parts[0]) > 10 * 60 * 1000) return false;
  const message = `${parts[0]}.${parts[1]}`;
  const expected = hmac(message);
  const supplied = Buffer.from(parts[2], 'base64url');
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function cookieValue(req, name) {
  const cookies = String(req.headers.cookie || '').split(';');
  const prefix = `${name}=`;
  const item = cookies.map((value) => value.trim()).find((value) => value.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : '';
}

function oauthCookie(state, maxAge = 600) {
  return `roozaneh_google_state=${encodeURIComponent(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function redirectOAuthError(res, code) {
  if (!APP_BASE_URL) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('Google sign-in is not configured.');
  }
  const target = new URL('/', APP_BASE_URL);
  target.hash = new URLSearchParams({ error: code }).toString();
  res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store', 'Set-Cookie': oauthCookie('', 0) });
  return res.end();
}

async function googleUserFromCode(code) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: googleRedirectUri(),
      grant_type: 'authorization_code',
    }).toString(),
    signal: AbortSignal.timeout(12000),
  });
  const tokens = await response.json().catch(() => ({}));
  if (!response.ok || !tokens.access_token) throw new ApiError(502, 'ورود Google کامل نشد؛ تنظیمات OAuth را بررسی کنید.', 'google_token_exchange_failed');
  const userResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  const user = await userResponse.json().catch(() => ({}));
  if (!userResponse.ok || !user.sub || !user.email || user.email_verified !== true) {
    throw new ApiError(401, 'Google حساب را تأیید نکرد؛ یک حساب Google معتبر انتخاب کنید.', 'google_identity_invalid');
  }
  return {
    sub: String(user.sub),
    email: normalizeEmail(user.email),
    fullName: String(user.name || user.given_name || '').trim().slice(0, 80),
  };
}

async function findOrCreateGoogleUser(identity, allowRegistration) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let found = await client.query('SELECT * FROM users WHERE google_sub = $1 LIMIT 1 FOR UPDATE', [identity.sub]);
    let user = found.rows[0] || null;
    if (!user) {
      found = await client.query('SELECT * FROM users WHERE lower(email) = lower($1) LIMIT 1 FOR UPDATE', [identity.email]);
      user = found.rows[0] || null;
    }

    if (user) {
      if (user.google_sub && user.google_sub !== identity.sub) {
        throw new ApiError(409, 'این ایمیل به حساب Google دیگری پیوند خورده است.', 'google_account_conflict');
      }
      const role = identity.email === INITIAL_ADMIN_EMAIL ? 'admin' : user.role;
      const updated = await client.query(
        `UPDATE users SET google_sub = $1, email_verified = true,
         full_name = CASE WHEN full_name = '' THEN $2 ELSE full_name END,
         role = $3 WHERE id = $4 RETURNING *`,
        [identity.sub, identity.fullName, role, user.id],
      );
      user = updated.rows[0];
    } else {
      if (!allowRegistration) throw new ApiError(403, 'ثبت‌نام کاربران جدید غیرفعال است.', 'registration_closed');
      const role = identity.email === INITIAL_ADMIN_EMAIL ? 'admin' : 'user';
      const created = await client.query(
        `INSERT INTO users (id, email, google_sub, full_name, email_verified, role, is_active)
         VALUES ($1, $2, $3, $4, true, $5, true) RETURNING *`,
        [crypto.randomUUID(), identity.email, identity.sub, identity.fullName, role],
      );
      user = created.rows[0];
    }
    await client.query('COMMIT');
    return user;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error && error.code === '23505') throw new ApiError(409, 'این ایمیل قبلاً به حساب دیگری پیوند خورده است.', 'account_already_exists');
    throw error;
  } finally {
    client.release();
  }
}

async function protectLastAdmin(targetId, nextRole, nextActive) {
  const result = await query('SELECT role, is_active FROM users WHERE id = $1 LIMIT 1', [targetId]);
  const current = result.rows[0];
  if (!current) throw new ApiError(404, 'کاربر پیدا نشد.', 'user_not_found');
  const willRemoveAdmin = current.role === 'admin' && current.is_active && (nextRole === 'user' || nextActive === false);
  if (!willRemoveAdmin) return;
  const admins = await query("SELECT count(*)::int AS count FROM users WHERE role = 'admin' AND is_active = true");
  if (admins.rows[0].count <= 1) throw new ApiError(409, 'آخرین مدیر فعال را نمی‌توان حذف یا غیرفعال کرد.', 'last_admin');
}

async function handleApi(req, res, url) {
  const route = url.pathname;
  const method = req.method || 'GET';

  if (route === '/api/health' && method === 'GET') {
    if (!pool) return sendJson(res, 200, { ok: true, configured: false });
    try {
      await query('SELECT 1');
      return sendJson(res, 200, { ok: true, configured: APP_SESSION_SECRET.length >= 32 });
    } catch {
      return sendJson(res, 200, { ok: false, configured: false });
    }
  }

  if (route === '/api/config' && method === 'GET') {
    const configured = Boolean(pool && APP_SESSION_SECRET.length >= 32 && INITIAL_ADMIN_EMAIL);
    if (!configured) {
      return sendJson(res, 200, {
        configured: false,
        appName: 'روزانه',
        registrationEnabled: true,
        googleEnabled: false,
        error: 'پایگاه‌داده و کلید نشست سرور هنوز کامل تنظیم نشده‌اند. راهنمای SETUP.md را دنبال کنید.',
      });
    }
    try {
      const settings = await getAppSettings();
      return sendJson(res, 200, {
        configured: true,
        appName: settings.app_name || 'روزانه',
        registrationEnabled: settings.registration_enabled !== false,
        announcement: settings.announcement || '',
        googleEnabled: GOOGLE_ENABLED,
        smsConfigured: smsProviderReady(settings.sms_provider, decryptSmsConfig(settings.sms_config)),
      });
    } catch {
      return sendJson(res, 200, {
        configured: false,
        appName: 'روزانه',
        registrationEnabled: true,
        googleEnabled: false,
        error: 'ساختار پایگاه‌داده آماده نیست؛ فایل database/schema.sql را روی PostgreSQL اجرا کنید.',
      });
    }
  }

  if (route === '/api/auth/google' && method === 'GET') {
    requireAuthConfig();
    if (!GOOGLE_ENABLED) throw new ApiError(503, 'ورود Google هنوز پیکربندی نشده است.', 'google_not_configured');
    const state = makeOAuthState();
    const target = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    target.search = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: googleRedirectUri(),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    }).toString();
    res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store', 'Set-Cookie': oauthCookie(state) });
    return res.end();
  }

  if (route === '/api/auth/google/callback' && method === 'GET') {
    requireAuthConfig();
    if (!GOOGLE_ENABLED) return redirectOAuthError(res, 'google_not_configured');
    const state = String(url.searchParams.get('state') || '');
    if (!state || state !== cookieValue(req, 'roozaneh_google_state') || !validOAuthState(state)) {
      return redirectOAuthError(res, 'google_state_invalid');
    }
    const providerError = url.searchParams.get('error');
    if (providerError) return redirectOAuthError(res, 'google_login_cancelled');
    const code = String(url.searchParams.get('code') || '');
    if (!code) return redirectOAuthError(res, 'google_code_missing');
    try {
      const identity = await googleUserFromCode(code);
      const settings = await getAppSettings();
      const user = await findOrCreateGoogleUser(identity, settings.registration_enabled !== false);
      if (!user.is_active) return redirectOAuthError(res, 'account_disabled');
      const session = await createSession(user);
      const target = new URL('/', APP_BASE_URL);
      target.hash = new URLSearchParams({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_in: String(session.expires_in),
        token_type: session.token_type,
      }).toString();
      res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store', 'Set-Cookie': oauthCookie('', 0) });
      return res.end();
    } catch (error) {
      const codeName = error instanceof ApiError ? error.code : 'google_login_failed';
      return redirectOAuthError(res, codeName);
    }
  }

  if (route === '/api/auth/signup' && method === 'POST') {
    requireAuthConfig();
    takeRateLimit(req, 'signup', 5);
    const settings = await getAppSettings();
    if (settings.registration_enabled === false) throw new ApiError(403, 'ثبت‌نام جدید موقتاً توسط مدیر بسته شده است.', 'registration_closed');
    const body = await readJson(req);
    const identifier = normalizeIdentifier(body.identifier);
    const fullName = String(body.full_name || '').trim();
    if (!fullName || fullName.length > 80) throw new ApiError(400, 'نام باید بین ۱ تا ۸۰ نویسه باشد.', 'invalid_name');
    const encodedPassword = await hashPassword(String(body.password || ''));

    if (identifier.type === 'email') {
      const user = await createPasswordUser({ email: identifier.value, fullName, passwordHash: encodedPassword });
      return sendJson(res, 200, await createSession(user));
    }

    const existing = await query('SELECT id FROM users WHERE phone = $1 LIMIT 1', [identifier.value]);
    if (existing.rows.length) throw new ApiError(409, 'این شماره قبلاً ثبت شده است.', 'account_already_exists');
    const config = decryptSmsConfig(settings.sms_config);
    const provider = settings.sms_provider || 'none';
    if (!smsProviderReady(provider, config)) {
      throw new ApiError(503, 'برای ثبت‌نام با شماره، مدیر باید یک پنل پیامکی ایرانی را در تنظیمات مدیریت فعال کند؛ یا با ایمیل ثبت‌نام کنید.', 'sms_provider_not_configured');
    }
    const prior = await query('SELECT created_at FROM phone_verifications WHERE phone = $1 LIMIT 1', [identifier.value]);
    if (prior.rows[0] && Date.now() - Date.parse(prior.rows[0].created_at) < 60 * 1000) {
      throw new ApiError(429, 'برای ارسال دوبارهٔ کد، یک دقیقه صبر کنید.', 'sms_cooldown');
    }
    const code = String(crypto.randomInt(100000, 1000000));
    await query(
      `INSERT INTO phone_verifications (phone, code_hash, expires_at, attempts, payload, created_at)
       VALUES ($1, $2, $3, 0, $4::jsonb, now())
       ON CONFLICT (phone) DO UPDATE SET code_hash = EXCLUDED.code_hash,
       expires_at = EXCLUDED.expires_at, attempts = 0, payload = EXCLUDED.payload, created_at = now()`,
      [identifier.value, smsCodeHash(identifier.value, code), new Date(Date.now() + 5 * 60 * 1000), JSON.stringify({ fullName, passwordHash: encodedPassword })],
    );
    try {
      await sendProviderSms(provider, config, identifier.value, code);
    } catch (error) {
      await query('DELETE FROM phone_verifications WHERE phone = $1', [identifier.value]).catch(() => {});
      throw error;
    }
    return sendJson(res, 200, { requiresPhoneVerification: true, phone: identifier.value });
  }

  if (route === '/api/auth/phone/verify-signup' && method === 'POST') {
    requireAuthConfig();
    takeRateLimit(req, 'phone-verify', 10);
    const body = await readJson(req);
    const phone = normalizeIranPhone(body.phone);
    const code = toEnglishDigits(body.token).trim();
    if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'کد تأیید باید ۶ رقم باشد.', 'invalid_sms_code');
    const client = await pool.connect();
    let user;
    try {
      await client.query('BEGIN');
      const result = await client.query('SELECT * FROM phone_verifications WHERE phone = $1 FOR UPDATE', [phone]);
      const challenge = result.rows[0];
      if (!challenge) throw new ApiError(400, 'برای این شماره کد فعالی پیدا نشد؛ ثبت‌نام را دوباره آغاز کنید.', 'sms_challenge_missing');
      if (Date.parse(challenge.expires_at) <= Date.now()) {
        await client.query('DELETE FROM phone_verifications WHERE phone = $1', [phone]);
        await client.query('COMMIT');
        throw new ApiError(400, 'زمان کد به پایان رسیده است؛ ثبت‌نام را دوباره آغاز کنید.', 'sms_code_expired');
      }
      const attempts = Number(challenge.attempts) || 0;
      if (attempts >= 5) {
        await client.query('DELETE FROM phone_verifications WHERE phone = $1', [phone]);
        await client.query('COMMIT');
        throw new ApiError(429, 'تعداد تلاش‌ها تمام شد؛ ثبت‌نام را دوباره آغاز کنید.', 'sms_attempts_exceeded');
      }
      if (!phoneCodeStateMatches(challenge.code_hash, smsCodeHash(phone, code))) {
        if (attempts + 1 >= 5) await client.query('DELETE FROM phone_verifications WHERE phone = $1', [phone]);
        else await client.query('UPDATE phone_verifications SET attempts = attempts + 1 WHERE phone = $1', [phone]);
        await client.query('COMMIT');
        throw new ApiError(400, attempts + 1 >= 5 ? 'کد نادرست است؛ ثبت‌نام را دوباره آغاز کنید.' : 'کد تأیید نادرست است.', 'invalid_sms_code');
      }
      const payload = challenge.payload || {};
      const duplicate = await client.query('SELECT id FROM users WHERE phone = $1 LIMIT 1', [phone]);
      if (duplicate.rows.length) throw new ApiError(409, 'این شماره قبلاً ثبت شده است.', 'account_already_exists');
      const resultUser = await client.query(
        `INSERT INTO users (id, phone, password_hash, full_name, phone_verified, role, is_active)
         VALUES ($1, $2, $3, $4, true, 'user', true) RETURNING *`,
        [crypto.randomUUID(), phone, payload.passwordHash, String(payload.fullName || '').slice(0, 80)],
      );
      user = resultUser.rows[0];
      await client.query('DELETE FROM phone_verifications WHERE phone = $1', [phone]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error && error.code === '23505') throw new ApiError(409, 'این شماره قبلاً ثبت شده است.', 'account_already_exists');
      throw error;
    } finally {
      client.release();
    }
    return sendJson(res, 200, await createSession(user));
  }

  if (route === '/api/auth/signin' && method === 'POST') {
    requireAuthConfig();
    takeRateLimit(req, 'signin', 12);
    const body = await readJson(req);
    const identifier = normalizeIdentifier(body.identifier);
    const password = String(body.password || '');
    if (!password || password.length > 256) throw new ApiError(400, 'ایمیل/شماره و رمز عبور را وارد کنید.', 'missing_credentials');
    const field = identifier.type === 'email' ? 'lower(email) = lower($1)' : 'phone = $1';
    const result = await query(`SELECT * FROM users WHERE ${field} LIMIT 1`, [identifier.value]);
    const user = result.rows[0];
    if (!user || !await verifyPassword(password, user.password_hash)) {
      throw new ApiError(401, 'ایمیل یا شماره و رمز عبور درست نیست.', 'invalid_credentials');
    }
    if (!user.is_active) throw new ApiError(403, 'دسترسی این حساب توسط مدیر غیرفعال شده است.', 'account_disabled');
    return sendJson(res, 200, await createSession(user));
  }

  if (route === '/api/auth/refresh' && method === 'POST') {
    requireAuthConfig();
    const body = await readJson(req);
    const refreshToken = String(body.refresh_token || '');
    if (!refreshToken) throw new ApiError(400, 'نشست ورود منقضی شده است؛ دوباره وارد شوید.', 'missing_refresh_token');
    const client = await pool.connect();
    let session;
    const rotatedToken = crypto.randomBytes(48).toString('base64url');
    const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60;
    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT s.id AS session_id, u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.refresh_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
         LIMIT 1 FOR UPDATE OF s`,
        [refreshHash(refreshToken)],
      );
      session = result.rows[0];
      if (!session) throw new ApiError(401, 'نشست ورود منقضی شده است؛ دوباره وارد شوید.', 'invalid_refresh_token');
      if (!session.is_active) throw new ApiError(403, 'دسترسی این حساب توسط مدیر غیرفعال شده است.', 'account_disabled');
      await client.query(
        'UPDATE sessions SET refresh_hash = $1, expires_at = $2 WHERE id = $3',
        [refreshHash(rotatedToken), refreshExpiresAt, session.session_id],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    return sendJson(res, 200, {
      access_token: signAccessToken(session.id, session.session_id, expiresAt),
      refresh_token: rotatedToken,
      expires_in: 15 * 60,
      expires_at: expiresAt,
      token_type: 'bearer',
      user: { id: session.id, email: session.email || '', phone: session.phone || '' },
    });
  }

  if (route === '/api/auth/logout' && method === 'POST') {
    requireDatabase();
    const body = await readJson(req);
    const refreshToken = String(body.refresh_token || '');
    if (refreshToken) {
      await query('UPDATE sessions SET revoked_at = now() WHERE refresh_hash = $1 AND revoked_at IS NULL', [refreshHash(refreshToken)]);
    } else if (bearer(req)) {
      const identity = await authenticate(req);
      await query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [identity.sessionId]);
    }
    return sendJson(res, 200, { signedOut: true });
  }

  if (route === '/api/me' && method === 'GET') {
    const identity = await authenticate(req);
    return sendJson(res, 200, {
      user: {
        id: identity.user.id,
        email: identity.user.email || '',
        emailConfirmed: Boolean(identity.user.email_verified),
        phoneConfirmed: Boolean(identity.user.phone_verified),
        phone: identity.user.phone || '',
      },
      profile: identity.profile,
    });
  }

  if (route === '/api/profile' && method === 'PATCH') {
    const identity = await authenticate(req);
    const body = await readJson(req);
    const fullName = String(body.full_name || '').trim();
    if (!fullName || fullName.length > 80) throw new ApiError(400, 'نام باید بین ۱ تا ۸۰ نویسه باشد.', 'invalid_name');
    const result = await query('UPDATE users SET full_name = $1 WHERE id = $2 RETURNING *', [fullName, identity.user.id]);
    return sendJson(res, 200, { profile: publicProfile(result.rows[0]) });
  }

  if (route === '/api/auth/user' && method === 'PUT') {
    const identity = await authenticate(req);
    const body = await readJson(req);
    const password = String(body.password || '');
    const encodedPassword = await hashPassword(password);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [encodedPassword, identity.user.id]);
    return sendJson(res, 200, { updated: true });
  }

  if (route === '/api/state' && method === 'GET') {
    const identity = await authenticate(req);
    const result = await query('SELECT state, updated_at FROM user_data WHERE user_id = $1 LIMIT 1', [identity.user.id]);
    const row = result.rows[0];
    return sendJson(res, 200, { state: row ? row.state : null, updatedAt: row ? row.updated_at : null });
  }

  if (route === '/api/state' && method === 'PUT') {
    const identity = await authenticate(req);
    const body = await readJson(req);
    const state = body.state;
    if (!state || typeof state !== 'object' || state.version !== 1
      || !['projects', 'tasks', 'habits', 'notes', 'goals', 'sessions'].every((key) => Array.isArray(state[key]))) {
      throw new ApiError(400, 'ساختار دادهٔ برنامه معتبر نیست.', 'invalid_state');
    }
    if (Buffer.byteLength(JSON.stringify(state), 'utf8') > MAX_BODY_BYTES - 1024) {
      throw new ApiError(413, 'حجم داده‌ها بیش از حد مجاز است.', 'state_too_large');
    }
    await query(
      `INSERT INTO user_data (user_id, state, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [identity.user.id, JSON.stringify(state)],
    );
    return sendJson(res, 200, { saved: true });
  }

  if (route === '/api/admin/users' && method === 'GET') {
    await authenticate(req, { admin: true });
    const page = Math.max(1, Math.min(1000, Number(url.searchParams.get('page')) || 1));
    const result = await query(
      `SELECT id, email, phone, email_verified, phone_verified, full_name, role, is_active, created_at
       FROM users ORDER BY created_at DESC LIMIT 100 OFFSET $1`,
      [(page - 1) * 100],
    );
    const identity = await authenticate(req, { admin: true });
    return sendJson(res, 200, {
      page,
      users: result.rows.map((user) => ({
        id: user.id,
        email: user.email || '',
        phone: user.phone || '',
        emailConfirmed: Boolean(user.email_verified),
        phoneConfirmed: Boolean(user.phone_verified),
        fullName: user.full_name || '',
        role: user.role || 'user',
        active: user.is_active !== false,
        createdAt: user.created_at || '',
      })),
      currentUserId: identity.user.id,
    });
  }

  const adminUserMatch = route.match(/^\/api\/admin\/users\/([0-9a-f-]+)$/i);
  if (adminUserMatch && method === 'PATCH') {
    const identity = await authenticate(req, { admin: true });
    const id = adminUserMatch[1];
    if (!validUuid(id)) throw new ApiError(400, 'شناسهٔ کاربر معتبر نیست.', 'invalid_user_id');
    if (id === identity.user.id) throw new ApiError(400, 'مدیریت حساب مدیر جاری از این بخش ممکن نیست.', 'self_change_blocked');
    const body = await readJson(req);
    const currentResult = await query('SELECT id FROM users WHERE id = $1', [id]);
    if (!currentResult.rows.length) throw new ApiError(404, 'کاربر پیدا نشد.', 'user_not_found');
    const patch = {};
    if (body.role !== undefined) {
      if (!['admin', 'user'].includes(body.role)) throw new ApiError(400, 'نقش معتبر نیست.', 'invalid_role');
      patch.role = body.role;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') throw new ApiError(400, 'وضعیت حساب معتبر نیست.', 'invalid_status');
      patch.is_active = body.active;
    }
    if (body.full_name !== undefined) {
      const name = String(body.full_name).trim();
      if (name.length > 80) throw new ApiError(400, 'نام بیش از حد طولانی است.', 'invalid_name');
      patch.full_name = name;
    }
    if (!Object.keys(patch).length) throw new ApiError(400, 'تغییری برای ذخیره وجود ندارد.', 'empty_update');
    await protectLastAdmin(id, patch.role, patch.is_active);
    const columns = Object.keys(patch);
    const values = columns.map((key) => patch[key]);
    const assignments = columns.map((key, index) => `${key} = $${index + 1}`).join(', ');
    values.push(id);
    const result = await query(`UPDATE users SET ${assignments} WHERE id = $${values.length} RETURNING *`, values);
    return sendJson(res, 200, { profile: publicProfile(result.rows[0]) });
  }

  if (adminUserMatch && method === 'DELETE') {
    const identity = await authenticate(req, { admin: true });
    const id = adminUserMatch[1];
    if (!validUuid(id)) throw new ApiError(400, 'شناسهٔ کاربر معتبر نیست.', 'invalid_user_id');
    if (id === identity.user.id) throw new ApiError(400, 'نمی‌توانید حساب مدیر جاری را حذف کنید.', 'self_delete_blocked');
    await protectLastAdmin(id, 'user', false);
    const result = await query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    if (!result.rows.length) throw new ApiError(404, 'کاربر پیدا نشد.', 'user_not_found');
    return sendJson(res, 200, { deleted: true });
  }

  if (route === '/api/admin/settings' && method === 'GET') {
    await authenticate(req, { admin: true });
    return sendJson(res, 200, adminSettingsPayload(await getAppSettings()));
  }

  if (route === '/api/admin/settings' && method === 'PATCH') {
    await authenticate(req, { admin: true });
    const body = await readJson(req);
    const current = await getAppSettings();
    const updates = {};
    if (body.appName !== undefined) {
      const appName = String(body.appName).trim();
      if (!appName || appName.length > 40) throw new ApiError(400, 'نام برنامه باید بین ۱ تا ۴۰ نویسه باشد.', 'invalid_app_name');
      updates.app_name = appName;
    }
    if (body.registrationEnabled !== undefined) {
      if (typeof body.registrationEnabled !== 'boolean') throw new ApiError(400, 'وضعیت ثبت‌نام معتبر نیست.', 'invalid_registration_status');
      updates.registration_enabled = body.registrationEnabled;
    }
    if (body.announcement !== undefined) {
      const announcement = String(body.announcement).trim();
      if (announcement.length > 300) throw new ApiError(400, 'پیام برنامه حداکثر ۳۰۰ نویسه است.', 'announcement_too_long');
      updates.announcement = announcement;
    }
    if (body.smsProvider !== undefined || body.smsConfig !== undefined || body.clearSmsCredentials !== undefined) {
      const provider = body.smsProvider === undefined ? (current.sms_provider || 'none') : String(body.smsProvider);
      if (!['none', 'sms_ir', 'meli_payamak', 'faraz_sms'].includes(provider)) {
        throw new ApiError(400, 'ارائه‌دهندهٔ پیامک معتبر نیست.', 'invalid_sms_provider');
      }
      const config = decryptSmsConfig(current.sms_config);
      const input = body.smsConfig && typeof body.smsConfig === 'object' && !Array.isArray(body.smsConfig) ? body.smsConfig : {};
      const cleanText = (value, label, max, pattern) => {
        const text = String(value || '').trim();
        if (text.length > max || (text && pattern && !pattern.test(text))) throw new ApiError(400, `${label} معتبر نیست.`, 'invalid_sms_setting');
        return text;
      };
      if (provider === 'sms_ir') {
        const next = { ...(config.smsIr || {}) };
        const apiKey = cleanText(input.apiKey, 'کلید API', 500);
        const templateId = cleanText(input.templateId, 'شناسهٔ قالب', 12, /^\d+$/);
        const parameterName = cleanText(input.parameterName || 'Code', 'نام متغیر قالب', 40, /^[A-Za-z][A-Za-z0-9_]*$/);
        if (apiKey) next.apiKey = apiKey;
        if (templateId) next.templateId = templateId;
        next.parameterName = parameterName;
        if (body.clearSmsCredentials === true) delete next.apiKey;
        config.smsIr = next;
      } else if (provider === 'meli_payamak') {
        const next = { ...(config.meliPayamak || {}) };
        const username = cleanText(input.username, 'نام کاربری', 100);
        const password = cleanText(input.password, 'رمز عبور یا کلید API', 500);
        const bodyId = cleanText(input.bodyId, 'شناسهٔ متن پیش‌فرض', 12, /^\d+$/);
        if (username) next.username = username;
        if (password) next.password = password;
        if (bodyId) next.bodyId = bodyId;
        if (body.clearSmsCredentials === true) { delete next.username; delete next.password; }
        config.meliPayamak = next;
      } else if (provider === 'faraz_sms') {
        const next = { ...(config.farazSms || {}) };
        const apiKey = cleanText(input.apiKey, 'کلید API', 500);
        const patternCode = cleanText(input.patternCode, 'کد پترن', 100, /^[A-Za-z0-9_-]+$/);
        const lineNumber = cleanText(input.lineNumber, 'شمارهٔ خط', 30, /^[0-9]+$/);
        const attributeName = cleanText(input.attributeName || 'var1', 'نام متغیر پترن', 40, /^[A-Za-z][A-Za-z0-9_]*$/);
        if (apiKey) next.apiKey = apiKey;
        if (patternCode) next.patternCode = patternCode;
        if (lineNumber) next.lineNumber = lineNumber;
        next.attributeName = attributeName;
        if (body.clearSmsCredentials === true) delete next.apiKey;
        config.farazSms = next;
      }
      updates.sms_provider = provider;
      updates.sms_config = encryptSmsConfig(config);
    }
    if (!Object.keys(updates).length) throw new ApiError(400, 'تغییری برای ذخیره وجود ندارد.', 'empty_update');
    const columns = Object.keys(updates);
    const values = columns.map((key) => updates[key]);
    const assignments = columns.map((key, index) => `${key} = $${index + 1}`).join(', ');
    const result = await query(`UPDATE app_settings SET ${assignments}, updated_at = now() WHERE id = 1 RETURNING *`, values);
    if (!result.rows[0]) throw new ApiError(500, 'تنظیمات برنامه ذخیره نشد.', 'settings_save_failed');
    return sendJson(res, 200, adminSettingsPayload(result.rows[0]));
  }

  throw new ApiError(404, 'مسیر پیدا نشد.', 'not_found');
}

function staticFile(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
    return res.end();
  }
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch {
    res.writeHead(400); return res.end('Bad Request');
  }
  if (decoded === '/') decoded = '/index.html';
  const target = path.resolve(ROOT, `.${decoded}`);
  if (!target.startsWith(`${ROOT}${path.sep}`) && target !== path.join(ROOT, 'index.html')) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.stat(target, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': path.extname(target) === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(target).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url || '/', 'http://localhost'); } catch {
    return sendJson(res, 400, { error: 'نشانی درخواست معتبر نیست.', code: 'invalid_url' });
  }
  if (url.pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, url);
    } catch (error) {
      if (error instanceof ApiError && error.status >= 500) console.error(error.code, error.message);
      sendError(res, error);
    }
    return;
  }
  staticFile(req, res, url.pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Roozaneh server listening on 0.0.0.0:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => {
      if (pool) pool.end().finally(() => process.exit(0));
      else process.exit(0);
    });
  });
}
