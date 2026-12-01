'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const INITIAL_ADMIN_EMAIL = String(process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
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
  const status = Number(error && error.status) || 500;
  const message = status >= 500 && !(error instanceof ApiError)
    ? 'خطای داخلی سرور؛ تنظیمات و اتصال پایگاه‌داده را بررسی کنید.'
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

function requireSupabase(admin = false) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || (admin && !SUPABASE_SERVICE_ROLE_KEY)) {
    throw new ApiError(503, 'تنظیمات Supabase کامل نیست؛ راهنمای SETUP.md را دنبال کنید.', 'backend_not_configured');
  }
}

function authHeaders({ token = '', admin = false } = {}) {
  requireSupabase(admin);
  const key = admin ? SUPABASE_SERVICE_ROLE_KEY : SUPABASE_ANON_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (admin) headers.Authorization = `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`;
  else if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function supabaseRequest(pathname, { method = 'GET', body, token = '', admin = false, prefer = '' } = {}) {
  const headers = authHeaders({ token, admin });
  if (prefer) headers.Prefer = prefer;
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}${pathname}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(502, 'اتصال به Supabase برقرار نشد', 'supabase_unreachable');
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 500) }; }
  }
  if (!response.ok) {
    const message = data && (data.msg || data.message || data.error_description || data.error)
      || 'درخواست به Supabase ناموفق بود';
    throw new ApiError(response.status, String(message).slice(0, 500), data && data.code || 'supabase_error');
  }
  return { status: response.status, data };
}

function queryPath(table, query) {
  const params = new URLSearchParams(query);
  return `/rest/v1/${table}?${params.toString()}`;
}

async function database(table, query, options = {}) {
  return supabaseRequest(queryPath(table, query), { ...options, admin: true });
}

async function getAppSettings() {
  const result = await database('app_settings', {
    select: 'id,app_name,registration_enabled,announcement,sms_provider,sms_config', id: 'eq.1', limit: '1',
  });
  return Array.isArray(result.data) && result.data[0]
    ? result.data[0]
    : { id: 1, app_name: 'روزانه', registration_enabled: true, announcement: '', sms_provider: 'supabase', sms_config: null };
}

async function getProfile(id) {
  const result = await database('profiles', {
    select: 'id,full_name,phone,phone_verified,role,is_active,created_at', id: `eq.${id}`, limit: '1',
  });
  return Array.isArray(result.data) ? result.data[0] || null : null;
}

async function patchProfile(id, patch) {
  const result = await database('profiles', { id: `eq.${id}` }, {
    method: 'PATCH', body: patch, prefer: 'return=representation',
  });
  return Array.isArray(result.data) ? result.data[0] || null : null;
}

async function ensureProfile(user) {
  let profile = await getProfile(user.id);
  if (!profile) {
    const metadata = user.user_metadata || {};
    await supabaseRequest('/rest/v1/profiles', {
      method: 'POST', admin: true,
      body: {
        id: user.id,
        full_name: String(metadata.full_name || '').slice(0, 80),
        phone: String(metadata.phone || '').slice(0, 32),
        phone_verified: false,
        role: 'user',
        is_active: true,
      },
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
    profile = await getProfile(user.id);
  }

  if (!profile) throw new ApiError(503, 'پروفایل ساخته نشد؛ فایل supabase/schema.sql را اجرا کنید.', 'profile_missing');

  const patch = {};
  if (INITIAL_ADMIN_EMAIL && String(user.email || '').trim().toLowerCase() === INITIAL_ADMIN_EMAIL && profile.role !== 'admin') {
    patch.role = 'admin';
  }
  if (user.phone_confirmed_at && user.phone && (!profile.phone_verified || profile.phone !== user.phone)) {
    patch.phone = user.phone;
    patch.phone_verified = true;
  }
  if (Object.keys(patch).length) profile = (await patchProfile(user.id, patch)) || { ...profile, ...patch };
  return profile;
}

function bearer(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : '';
}

function verificationState(user) {
  return {
    emailConfirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
    phoneConfirmed: Boolean(user.phone_confirmed_at),
  };
}

async function authenticate(req, { verified = false, admin = false } = {}) {
  const token = bearer(req);
  if (!token) throw new ApiError(401, 'برای ادامه وارد حساب شوید', 'not_signed_in');
  const result = await supabaseRequest('/auth/v1/user', { token });
  const user = result.data;
  if (!user || !user.id) throw new ApiError(401, 'نشست ورود معتبر نیست', 'invalid_session');
  const profile = await ensureProfile(user);
  if (!profile.is_active) throw new ApiError(403, 'دسترسی این حساب توسط مدیر غیرفعال شده است', 'account_disabled');
  const checks = verificationState(user);
  if (verified && (!checks.emailConfirmed || !checks.phoneConfirmed)) {
    throw new ApiError(403, 'برای ادامه ایمیل و شمارهٔ موبایل را تأیید کنید', 'verification_required');
  }
  if (admin && profile.role !== 'admin') throw new ApiError(403, 'این بخش فقط برای مدیران است', 'admin_required');
  return { token, user, profile, ...checks };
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

function smsEncryptionKey() {
  if (!SUPABASE_SERVICE_ROLE_KEY) throw new ApiError(503, 'کلید سروری Supabase تنظیم نشده است.', 'backend_not_configured');
  return crypto.createHash('sha256').update('roozaneh-sms-config-v1:').update(SUPABASE_SERVICE_ROLE_KEY).digest();
}

function encryptSmsConfig(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', smsEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return { v: 1, iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: encrypted.toString('base64') };
}

function decryptSmsConfig(value) {
  if (!value || typeof value !== 'object' || !value.v) return {};
  try {
    if (value.v !== 1 || !value.iv || !value.tag || !value.data) throw new Error('invalid payload');
    const decipher = crypto.createDecipheriv('aes-256-gcm', smsEncryptionKey(), Buffer.from(value.iv, 'hex'));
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
  return provider === 'supabase';
}

function adminSettingsPayload(settings) {
  const provider = ['supabase', 'sms_ir', 'meli_payamak', 'faraz_sms'].includes(settings.sms_provider)
    ? settings.sms_provider : 'supabase';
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

function normalizeE164(value) {
  const phone = String(value || '').trim().replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new ApiError(400, 'شماره را با کد کشور وارد کنید؛ نمونه: +989123456789', 'invalid_phone');
  return phone;
}

function iranianSmsNumber(e164) {
  const digits = e164.replace(/\D/g, '');
  if (!digits.startsWith('98') || digits.length !== 12 || digits[2] !== '9') {
    throw new ApiError(400, 'این پنل پیامکی فقط شماره‌های موبایل ایران را پشتیبانی می‌کند.', 'unsupported_sms_phone');
  }
  const national = `0${digits.slice(2)}`;
  return { national, mobile: digits.slice(2) };
}

function smsCodeHash(userId, phone, code) {
  return crypto.createHmac('sha256', SUPABASE_SERVICE_ROLE_KEY).update(`${userId}:${phone}:${code}`).digest('hex');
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
      throw new ApiError(502, 'ارتباط با پنل پیامکی برقرار نشد؛ تنظیمات API و دسترسی سرور را بررسی کنید.', 'sms_provider_unreachable');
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
    if (!/^\d{16,}$/.test(text.trim())) throw new ApiError(502, 'ارسال پیامک ناموفق بود؛ نام کاربری، کلید API و کد متن پیش‌فرض را بررسی کنید.', 'sms_provider_rejected');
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

  throw new ApiError(503, 'ارائه‌دهندهٔ پیامک پیکربندی نشده است.', 'sms_provider_not_configured');
}

async function authProxy(req, res, endpoint, { method = 'POST', body, token = '' } = {}) {
  const response = await supabaseRequest(`/auth/v1/${endpoint}`, { method, body, token });
  sendJson(res, response.status, response.data || {});
}

function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function protectLastAdmin(targetId, nextRole, nextActive) {
  const current = await getProfile(targetId);
  if (!current) throw new ApiError(404, 'کاربر پیدا نشد', 'user_not_found');
  const willRemoveAdmin = current.role === 'admin' && current.is_active && (nextRole === 'user' || nextActive === false);
  if (!willRemoveAdmin) return;
  const result = await database('profiles', {
    select: 'id', role: 'eq.admin', is_active: 'eq.true', id: `neq.${targetId}`,
  });
  if (!Array.isArray(result.data) || result.data.length === 0) {
    throw new ApiError(409, 'آخرین مدیر فعال را نمی‌توان حذف یا غیرفعال کرد', 'last_admin');
  }
}

async function handleApi(req, res, url) {
  const route = url.pathname;
  const method = req.method || 'GET';

  if (route === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, configured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY) });
  }

  if (route === '/api/config' && method === 'GET') {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY || !INITIAL_ADMIN_EMAIL) {
      return sendJson(res, 200, {
        configured: false,
        appName: 'روزانه',
        error: 'سامانهٔ حساب کاربری هنوز پیکربندی نشده است. مدیر باید کلیدهای Supabase و ایمیل مدیر اولیه را وارد کند.',
      });
    }
    const settings = await getAppSettings();
    return sendJson(res, 200, {
      configured: true,
      appName: settings.app_name || 'روزانه',
      registrationEnabled: settings.registration_enabled !== false,
      announcement: settings.announcement || '',
    });
  }

  if (route === '/api/auth/signup' && method === 'POST') {
    takeRateLimit(req, 'signup', 5);
    const settings = await getAppSettings();
    if (settings.registration_enabled === false) throw new ApiError(403, 'ثبت‌نام جدید موقتاً توسط مدیر بسته شده است', 'registration_closed');
    const body = await readJson(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const fullName = String(body.full_name || '').trim();
    const phone = String(body.phone || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'ایمیل معتبر وارد کنید', 'invalid_email');
    if (password.length < 8) throw new ApiError(400, 'رمز عبور باید دست‌کم ۸ نویسه باشد', 'weak_password');
    if (!fullName || fullName.length > 80) throw new ApiError(400, 'نام باید بین ۱ تا ۸۰ نویسه باشد', 'invalid_name');
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new ApiError(400, 'شماره را با کد کشور وارد کنید؛ نمونه: +989123456789', 'invalid_phone');
    return authProxy(req, res, 'signup', {
      body: { email, password, data: { full_name: fullName, phone } },
    });
  }

  if (route === '/api/auth/signin' && method === 'POST') {
    takeRateLimit(req, 'signin', 12);
    const body = await readJson(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) throw new ApiError(400, 'ایمیل و رمز عبور را وارد کنید', 'missing_credentials');
    return authProxy(req, res, 'token?grant_type=password', { body: { email, password } });
  }

  if (route === '/api/auth/refresh' && method === 'POST') {
    const body = await readJson(req);
    const refreshToken = String(body.refresh_token || '');
    if (!refreshToken) throw new ApiError(400, 'نشست ورود منقضی شده است؛ دوباره وارد شوید', 'missing_refresh_token');
    return authProxy(req, res, 'token?grant_type=refresh_token', { body: { refresh_token: refreshToken } });
  }

  if (route === '/api/auth/verify' && method === 'POST') {
    takeRateLimit(req, 'verify', 10);
    const body = await readJson(req);
    if (!['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email', 'sms', 'phone_change'].includes(body.type)) {
      throw new ApiError(400, 'نوع تأیید معتبر نیست', 'invalid_verification_type');
    }
    return authProxy(req, res, 'verify', {
      body: {
        type: body.type,
        ...(body.phone ? { phone: String(body.phone) } : {}),
        ...(body.email ? { email: String(body.email).trim().toLowerCase() } : {}),
        ...(body.token ? { token: String(body.token) } : {}),
        ...(body.token_hash ? { token_hash: String(body.token_hash) } : {}),
      },
    });
  }

  if (route === '/api/auth/resend' && method === 'POST') {
    takeRateLimit(req, 'resend', 4);
    const body = await readJson(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, 'ایمیل را وارد کنید', 'invalid_email');
    return authProxy(req, res, 'resend', { body: { type: 'signup', email } });
  }

  if (route === '/api/auth/phone/send' && method === 'POST') {
    const identity = await authenticate(req);
    if (!identity.emailConfirmed) throw new ApiError(403, 'ابتدا ایمیل خود را تأیید کنید.', 'email_verification_required');
    takeRateLimit(req, `phone-sms:${identity.user.id}`, 3);
    const body = await readJson(req);
    const phone = normalizeE164(body.phone);
    const settings = await getAppSettings();
    const provider = settings.sms_provider || 'supabase';
    if (provider === 'supabase') {
      return authProxy(req, res, 'user', { method: 'PUT', token: identity.token, body: { phone } });
    }
    const config = decryptSmsConfig(settings.sms_config);
    if (!smsProviderReady(provider, config)) {
      throw new ApiError(503, 'تنظیمات پنل پیامکی کامل نیست؛ مدیر باید اطلاعات پنل و قالب کد را در مدیریت ذخیره کند.', 'sms_provider_not_configured');
    }
    const existingResult = await database('phone_verifications', {
      select: 'created_at', user_id: `eq.${identity.user.id}`, limit: '1',
    });
    const existing = Array.isArray(existingResult.data) ? existingResult.data[0] : null;
    if (existing && Date.now() - Date.parse(existing.created_at) < 60 * 1000) {
      throw new ApiError(429, 'برای ارسال دوبارهٔ کد، یک دقیقه صبر کنید.', 'sms_cooldown');
    }
    const code = String(crypto.randomInt(100000, 1000000));
    await supabaseRequest('/rest/v1/phone_verifications?on_conflict=user_id', {
      method: 'POST', admin: true,
      body: {
        user_id: identity.user.id,
        phone,
        code_hash: smsCodeHash(identity.user.id, phone, code),
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        attempts: 0,
        created_at: new Date().toISOString(),
      },
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    try {
      await sendProviderSms(provider, config, phone, code);
    } catch (error) {
      await database('phone_verifications', { user_id: `eq.${identity.user.id}` }, { method: 'DELETE' }).catch(() => {});
      throw error;
    }
    return sendJson(res, 200, { sent: true });
  }

  if (route === '/api/auth/phone/verify' && method === 'POST') {
    const identity = await authenticate(req);
    if (!identity.emailConfirmed) throw new ApiError(403, 'ابتدا ایمیل خود را تأیید کنید.', 'email_verification_required');
    const body = await readJson(req);
    const phone = normalizeE164(body.phone);
    const code = String(body.token || '').trim();
    if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'کد تأیید باید ۶ رقم باشد.', 'invalid_sms_code');
    const settings = await getAppSettings();
    const provider = settings.sms_provider || 'supabase';
    if (provider === 'supabase') {
      return authProxy(req, res, 'verify', { body: { type: 'phone_change', phone, token: code } });
    }
    const result = await database('phone_verifications', {
      select: 'phone,code_hash,expires_at,attempts', user_id: `eq.${identity.user.id}`, limit: '1',
    });
    const challenge = Array.isArray(result.data) ? result.data[0] : null;
    if (!challenge || challenge.phone !== phone) throw new ApiError(400, 'برای این شماره کد فعالی پیدا نشد؛ کد تازه درخواست کنید.', 'sms_challenge_missing');
    if (Date.parse(challenge.expires_at) <= Date.now()) {
      await database('phone_verifications', { user_id: `eq.${identity.user.id}` }, { method: 'DELETE' });
      throw new ApiError(400, 'زمان کد به پایان رسیده است؛ کد تازه درخواست کنید.', 'sms_code_expired');
    }
    const attempts = Number(challenge.attempts) || 0;
    if (attempts >= 5) {
      await database('phone_verifications', { user_id: `eq.${identity.user.id}` }, { method: 'DELETE' });
      throw new ApiError(429, 'تعداد تلاش‌ها تمام شد؛ کد تازه درخواست کنید.', 'sms_attempts_exceeded');
    }
    const expected = Buffer.from(challenge.code_hash, 'hex');
    const actual = Buffer.from(smsCodeHash(identity.user.id, phone, code), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= 5) await database('phone_verifications', { user_id: `eq.${identity.user.id}` }, { method: 'DELETE' });
      else await database('phone_verifications', { user_id: `eq.${identity.user.id}` }, { method: 'PATCH', body: { attempts: nextAttempts } });
      throw new ApiError(400, nextAttempts >= 5 ? 'کد نادرست است؛ کد تازه درخواست کنید.' : 'کد تأیید نادرست است.', 'invalid_sms_code');
    }
    await supabaseRequest(`/auth/v1/admin/users/${encodeURIComponent(identity.user.id)}`, {
      method: 'PUT', admin: true, body: { phone, phone_confirm: true },
    });
    await database('phone_verifications', { user_id: `eq.${identity.user.id}` }, { method: 'DELETE' });
    return sendJson(res, 200, { verified: true });
  }

  if (route === '/api/auth/recover' && method === 'POST') {
    takeRateLimit(req, 'recover', 4);
    const body = await readJson(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, 'ایمیل را وارد کنید', 'invalid_email');
    return authProxy(req, res, 'recover', { body: { email } });
  }

  if (route === '/api/auth/user' && (method === 'GET' || method === 'PUT')) {
    const token = bearer(req);
    if (!token) throw new ApiError(401, 'برای ادامه وارد حساب شوید', 'not_signed_in');
    if (method === 'GET') return authProxy(req, res, 'user', { method, token });
    const body = await readJson(req);
    if (body.phone) {
      throw new ApiError(400, 'برای تغییر شماره، کد را از مسیر تأیید موبایل درخواست کنید.', 'phone_flow_required');
    }
    if (body.password && String(body.password).length >= 8) {
      return authProxy(req, res, 'user', { method, token, body: { password: String(body.password) } });
    }
    throw new ApiError(400, 'درخواست تغییر حساب معتبر نیست', 'invalid_update');
  }

  if (route === '/api/auth/logout' && method === 'POST') {
    const token = bearer(req);
    if (token) return authProxy(req, res, 'logout', { method, token });
    return sendJson(res, 204, {});
  }

  if (route === '/api/me' && method === 'GET') {
    const identity = await authenticate(req);
    return sendJson(res, 200, {
      user: {
        id: identity.user.id,
        email: identity.user.email || '',
        emailConfirmed: identity.emailConfirmed,
        phoneConfirmed: identity.phoneConfirmed,
        phone: identity.user.phone || identity.profile.phone || '',
      },
      profile: identity.profile,
    });
  }

  if (route === '/api/profile' && method === 'PATCH') {
    const identity = await authenticate(req, { verified: true });
    const body = await readJson(req);
    const fullName = String(body.full_name || '').trim();
    if (!fullName || fullName.length > 80) throw new ApiError(400, 'نام باید بین ۱ تا ۸۰ نویسه باشد', 'invalid_name');
    const profile = await patchProfile(identity.user.id, { full_name: fullName });
    return sendJson(res, 200, { profile });
  }

  if (route === '/api/state' && method === 'GET') {
    const identity = await authenticate(req, { verified: true });
    const result = await database('user_data', {
      select: 'state,updated_at', user_id: `eq.${identity.user.id}`, limit: '1',
    });
    const row = Array.isArray(result.data) ? result.data[0] : null;
    return sendJson(res, 200, { state: row ? row.state : null, updatedAt: row ? row.updated_at : null });
  }

  if (route === '/api/state' && method === 'PUT') {
    const identity = await authenticate(req, { verified: true });
    const body = await readJson(req);
    const state = body.state;
    if (!state || typeof state !== 'object' || state.version !== 1
      || !['projects', 'tasks', 'habits', 'notes', 'goals', 'sessions'].every((key) => Array.isArray(state[key]))) {
      throw new ApiError(400, 'ساختار دادهٔ برنامه معتبر نیست', 'invalid_state');
    }
    const encoded = JSON.stringify(state);
    if (Buffer.byteLength(encoded, 'utf8') > MAX_BODY_BYTES - 1024) {
      throw new ApiError(413, 'حجم داده‌ها بیش از حد مجاز است', 'state_too_large');
    }
    await supabaseRequest('/rest/v1/user_data?on_conflict=user_id', {
      method: 'POST', admin: true,
      body: { user_id: identity.user.id, state, updated_at: new Date().toISOString() },
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    return sendJson(res, 200, { saved: true });
  }

  if (route === '/api/admin/users' && method === 'GET') {
    const identity = await authenticate(req, { verified: true, admin: true });
    const page = Math.max(1, Math.min(1000, Number(url.searchParams.get('page')) || 1));
    const result = await supabaseRequest(`/auth/v1/admin/users?page=${page}&per_page=100`, { admin: true });
    const users = Array.isArray(result.data && result.data.users) ? result.data.users : [];
    const ids = users.map((user) => user.id).filter(validUuid);
    let profiles = [];
    if (ids.length) {
      const idFilter = `in.(${ids.join(',')})`;
      const profileResult = await database('profiles', {
        select: 'id,full_name,phone,phone_verified,role,is_active,created_at', id: idFilter,
      });
      profiles = Array.isArray(profileResult.data) ? profileResult.data : [];
    }
    const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
    return sendJson(res, 200, {
      page,
      users: users.map((user) => {
        const profile = profileById.get(user.id) || {};
        return {
          id: user.id,
          email: user.email || '',
          emailConfirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
          phone: user.phone || profile.phone || '',
          phoneConfirmed: Boolean(user.phone_confirmed_at),
          fullName: profile.full_name || (user.user_metadata && user.user_metadata.full_name) || '',
          role: profile.role || 'user',
          active: profile.is_active !== false,
          createdAt: user.created_at || '',
        };
      }),
      currentUserId: identity.user.id,
    });
  }

  const adminUserMatch = route.match(/^\/api\/admin\/users\/([0-9a-f-]+)$/i);
  if (adminUserMatch && method === 'PATCH') {
    const identity = await authenticate(req, { verified: true, admin: true });
    const id = adminUserMatch[1];
    if (!validUuid(id)) throw new ApiError(400, 'شناسهٔ کاربر معتبر نیست', 'invalid_user_id');
    if (id === identity.user.id) throw new ApiError(400, 'مدیریت حساب مدیر جاری از این بخش ممکن نیست', 'self_change_blocked');
    const body = await readJson(req);
    const current = await getProfile(id);
    if (!current) throw new ApiError(404, 'کاربر پیدا نشد', 'user_not_found');
    const patch = {};
    if (body.role !== undefined) {
      if (!['admin', 'user'].includes(body.role)) throw new ApiError(400, 'نقش معتبر نیست', 'invalid_role');
      patch.role = body.role;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') throw new ApiError(400, 'وضعیت حساب معتبر نیست', 'invalid_status');
      patch.is_active = body.active;
    }
    if (body.full_name !== undefined) {
      const name = String(body.full_name).trim();
      if (name.length > 80) throw new ApiError(400, 'نام بیش از حد طولانی است', 'invalid_name');
      patch.full_name = name;
    }
    if (!Object.keys(patch).length) throw new ApiError(400, 'تغییری برای ذخیره وجود ندارد', 'empty_update');
    await protectLastAdmin(id, patch.role, patch.is_active);
    const profile = await patchProfile(id, patch);
    return sendJson(res, 200, { profile });
  }

  if (adminUserMatch && method === 'DELETE') {
    const identity = await authenticate(req, { verified: true, admin: true });
    const id = adminUserMatch[1];
    if (!validUuid(id)) throw new ApiError(400, 'شناسهٔ کاربر معتبر نیست', 'invalid_user_id');
    if (id === identity.user.id) throw new ApiError(400, 'نمی‌توانید حساب مدیر جاری را از این بخش حذف کنید', 'self_delete_blocked');
    const current = await getProfile(id);
    if (!current) throw new ApiError(404, 'کاربر پیدا نشد', 'user_not_found');
    await protectLastAdmin(id, 'user', false);
    await supabaseRequest(`/auth/v1/admin/users/${id}`, {
      method: 'DELETE', admin: true, body: { should_soft_delete: false },
    });
    return sendJson(res, 200, { deleted: true });
  }

  if (route === '/api/admin/settings' && method === 'GET') {
    await authenticate(req, { verified: true, admin: true });
    const settings = await getAppSettings();
    return sendJson(res, 200, adminSettingsPayload(settings));
  }

  if (route === '/api/admin/settings' && method === 'PATCH') {
    await authenticate(req, { verified: true, admin: true });
    const body = await readJson(req);
    const patch = {};
    if (body.appName !== undefined) {
      const appName = String(body.appName).trim();
      if (!appName || appName.length > 40) throw new ApiError(400, 'نام برنامه باید بین ۱ تا ۴۰ نویسه باشد', 'invalid_app_name');
      patch.app_name = appName;
    }
    if (body.registrationEnabled !== undefined) {
      if (typeof body.registrationEnabled !== 'boolean') throw new ApiError(400, 'وضعیت ثبت‌نام معتبر نیست', 'invalid_registration_status');
      patch.registration_enabled = body.registrationEnabled;
    }
    if (body.announcement !== undefined) {
      const announcement = String(body.announcement).trim();
      if (announcement.length > 300) throw new ApiError(400, 'پیام برنامه حداکثر ۳۰۰ نویسه است', 'announcement_too_long');
      patch.announcement = announcement;
    }
    if (body.smsProvider !== undefined || body.smsConfig !== undefined || body.clearSmsCredentials !== undefined) {
      const settingsNow = await getAppSettings();
      const provider = body.smsProvider === undefined ? (settingsNow.sms_provider || 'supabase') : String(body.smsProvider);
      if (!['supabase', 'sms_ir', 'meli_payamak', 'faraz_sms'].includes(provider)) {
        throw new ApiError(400, 'ارائه‌دهندهٔ پیامک معتبر نیست.', 'invalid_sms_provider');
      }
      const currentConfig = decryptSmsConfig(settingsNow.sms_config);
      const input = body.smsConfig && typeof body.smsConfig === 'object' && !Array.isArray(body.smsConfig) ? body.smsConfig : {};
      const cleanText = (value, label, max, pattern) => {
        const text = String(value || '').trim();
        if (text.length > max || (text && pattern && !pattern.test(text))) throw new ApiError(400, `${label} معتبر نیست.`, 'invalid_sms_setting');
        return text;
      };
      if (provider === 'sms_ir') {
        const previous = currentConfig.smsIr || {};
        const next = { ...previous };
        const apiKey = cleanText(input.apiKey, 'کلید API', 500);
        if (apiKey) next.apiKey = apiKey;
        const templateId = cleanText(input.templateId, 'شناسهٔ قالب', 12, /^\d+$/);
        const parameterName = cleanText(input.parameterName || 'Code', 'نام متغیر قالب', 40, /^[A-Za-z][A-Za-z0-9_]*$/);
        if (templateId) next.templateId = templateId;
        next.parameterName = parameterName;
        if (body.clearSmsCredentials === true) delete next.apiKey;
        currentConfig.smsIr = next;
      } else if (provider === 'meli_payamak') {
        const previous = currentConfig.meliPayamak || {};
        const next = { ...previous };
        const username = cleanText(input.username, 'نام کاربری', 100);
        const password = cleanText(input.password, 'رمز عبور یا کلید API', 500);
        if (username) next.username = username;
        if (password) next.password = password;
        const bodyId = cleanText(input.bodyId, 'شناسهٔ متن پیش‌فرض', 12, /^\d+$/);
        if (bodyId) next.bodyId = bodyId;
        if (body.clearSmsCredentials === true) {
          delete next.username;
          delete next.password;
        }
        currentConfig.meliPayamak = next;
      } else if (provider === 'faraz_sms') {
        const previous = currentConfig.farazSms || {};
        const next = { ...previous };
        const apiKey = cleanText(input.apiKey, 'کلید API', 500);
        if (apiKey) next.apiKey = apiKey;
        const patternCode = cleanText(input.patternCode, 'کد پترن', 100, /^[A-Za-z0-9_-]+$/);
        const lineNumber = cleanText(input.lineNumber, 'شمارهٔ خط', 30, /^[0-9]+$/);
        const attributeName = cleanText(input.attributeName || 'var1', 'نام متغیر پترن', 40, /^[A-Za-z][A-Za-z0-9_]*$/);
        if (patternCode) next.patternCode = patternCode;
        if (lineNumber) next.lineNumber = lineNumber;
        next.attributeName = attributeName;
        if (body.clearSmsCredentials === true) delete next.apiKey;
        currentConfig.farazSms = next;
      }
      patch.sms_provider = provider;
      patch.sms_config = encryptSmsConfig(currentConfig);
    }
    if (!Object.keys(patch).length) throw new ApiError(400, 'تغییری برای ذخیره وجود ندارد', 'empty_update');
    const result = await database('app_settings', { id: 'eq.1' }, {
      method: 'PATCH', body: patch, prefer: 'return=representation',
    });
    const settings = Array.isArray(result.data) ? result.data[0] : null;
    if (!settings) throw new ApiError(500, 'تنظیمات برنامه ذخیره نشد', 'settings_save_failed');
    return sendJson(res, 200, adminSettingsPayload(settings));
  }

  throw new ApiError(404, 'مسیر پیدا نشد', 'not_found');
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
    return sendJson(res, 400, { error: 'نشانی درخواست معتبر نیست', code: 'invalid_url' });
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
