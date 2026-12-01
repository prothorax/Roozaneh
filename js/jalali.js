/* تبدیل و قالب‌بندی تاریخ شمسی (بر پایه الگوریتم jalaali) */
import { toFa } from './util.js';

const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
const idiv = (a, b) => ~~(a / b);
const imod = (a, b) => a - ~~(a / b) * b;
const pad = (n, l = 2) => String(n).padStart(l, '0');

export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
export const WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

export function jalCal(jy) {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  if (jy < jp || jy >= BREAKS[bl - 1]) throw new Error(`سال شمسی نامعتبر: ${jy}`);
  for (let i = 1; i < bl; i += 1) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += idiv(jump, 33) * 8 + idiv(imod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += idiv(n, 33) * 8 + idiv(imod(n, 33) + 3, 4);
  if (imod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = idiv(gy, 4) - idiv((idiv(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + idiv(jump + 4, 33) * 33;
  let leap = imod(imod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

export function g2d(gy, gm, gd) {
  // شماره روز میلادی بر مبنای ثابت ۳۲۰۴۴ (هم‌خوان با d2g)
  const a = idiv(14 - gm, 12);
  const y = gy + 4800 - a;
  const m = gm + 12 * a - 3;
  return gd + idiv(153 * m + 2, 5) + 365 * y + idiv(y, 4) - idiv(y, 100) + idiv(y, 400) - 32045;
}

export function d2g(jdn) {
  // تبدیل شماره روز (که g2d می‌سازد) به تاریخ میلادی — همان مبنای g2d
  const a = jdn + 32044;
  const b = idiv(4 * a + 3, 146097);
  const c = a - idiv(146097 * b, 4);
  const d = idiv(4 * c + 3, 1461);
  const e = c - idiv(1461 * d, 4);
  const m = idiv(5 * e + 2, 153);
  return {
    gy: 100 * b + d - 4800 + idiv(m, 10),
    gm: m + 3 - 12 * idiv(m, 10),
    gd: e - idiv(153 * m + 2, 5) + 1,
  };
}

export function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - idiv(jm, 7) * (jm - 7) + jd - 1;
}

export function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      return { jy, jm: 1 + idiv(k, 31), jd: imod(k, 31) + 1 };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + idiv(k, 30), jd: imod(k, 30) + 1 };
}

/* ---------- لایه کار با رشته تاریخ (YYYY-MM-DD میلادی برای ذخیره) ---------- */

export function jdnFromIso(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return g2d(y, m, d);
}

export function isValidIso(iso) {
  const s = String(iso || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2100) return false;
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > 31) return false;
  const gregorian = new Date(Date.UTC(y, m - 1, d));
  if (gregorian.getUTCFullYear() !== y || gregorian.getUTCMonth() !== m - 1 || gregorian.getUTCDate() !== d) return false;
  try {
    const j = d2j(g2d(y, m, d));
    return j.jm >= 1 && j.jm <= 12 && j.jd >= 1 && j.jd <= 31;
  } catch (e) {
    return false;
  }
}

export function isoFromJdn(jdn) {
  const { gy, gm, gd } = d2g(jdn);
  return `${pad(gy, 4)}-${pad(gm)}-${pad(gd)}`;
}

export function isoOf(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const todayIso = () => isoOf(new Date());
export const addDays = (iso, n) => isoFromJdn(jdnFromIso(isValidIso(iso) ? iso : todayIso()) + n);
export const jalaliOf = (iso) => {
  const safe = isValidIso(iso) ? iso : todayIso();
  return d2j(jdnFromIso(safe));
};
export const dayOfWeek = (iso) => imod(jdnFromIso(iso) + 2, 7); // ۰ = شنبه
export const dayDiff = (a, b) => jdnFromIso(a) - jdnFromIso(b);

export function isLeapJalali(jy) {
  try { return jalCal(jy).leap === 0; } catch (e) { return false; }
}

export function jalaliMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalali(jy) ? 30 : 29;
}

export function faDate(iso, opts = {}) {
  if (!iso) return '';
  const { jy, jm, jd } = jalaliOf(iso);
  const base = `${toFa(jd)} ${MONTHS[jm - 1]} ${toFa(jy)}`;
  return opts.weekday ? `${WEEKDAYS[dayOfWeek(iso)]}، ${base}` : base;
}

export function faDateShort(iso) {
  if (!iso) return '';
  const { jm, jd } = jalaliOf(iso);
  return `${toFa(jd)} ${MONTHS[jm - 1]}`;
}

export function faMonthYear(jy, jm) {
  return `${MONTHS[jm - 1]} ${toFa(jy)}`;
}

export function relLabel(iso) {
  if (!iso) return 'بدون موعد';
  const t = todayIso();
  if (iso === t) return 'امروز';
  if (iso === addDays(t, 1)) return 'فردا';
  if (iso === addDays(t, -1)) return 'دیروز';
  const diff = dayDiff(iso, t);
  if (diff > 1 && diff <= 6) return WEEKDAYS[dayOfWeek(iso)];
  return faDateShort(iso);
}

export function shiftMonth(jy, jm, delta) {
  let y = jy;
  let m = jm + delta;
  while (m > 12) { m -= 12; y += 1; }
  while (m < 1) { m += 12; y -= 1; }
  return { jy: y, jm: m };
}

export function addJalaliMonths(iso, n) {
  const { jy, jm, jd } = jalaliOf(iso);
  const t = shiftMonth(jy, jm, n);
  const len = jalaliMonthLength(t.jy, t.jm);
  return isoFromJdn(j2d(t.jy, t.jm, Math.min(jd, len)));
}

export function monthGrid(jy, jm) {
  const startJdn = j2d(jy, jm, 1);
  const days = jalaliMonthLength(jy, jm);
  const lead = imod(startJdn + 2, 7);
  const total = Math.ceil((lead + days) / 7) * 7;
  const today = todayIso();
  const cells = [];
  for (let i = 0; i < total; i += 1) {
    const jdn = startJdn - lead + i;
    const j = d2j(jdn);
    const iso = isoFromJdn(jdn);
    cells.push({
      iso,
      jd: j.jd,
      jy: j.jy,
      jm: j.jm,
      inMonth: j.jm === jm && j.jy === jy,
      isToday: iso === today,
    });
  }
  return cells;
}

export function weekStartIso(iso = todayIso()) {
  return addDays(iso, -dayOfWeek(iso));
}

export function weekDays(fromIso) {
  return Array.from({ length: 7 }, (_, i) => addDays(fromIso, i));
}

export function lastNDays(n, endIso = todayIso()) {
  return Array.from({ length: n }, (_, i) => addDays(endIso, -(n - 1 - i)));
}
