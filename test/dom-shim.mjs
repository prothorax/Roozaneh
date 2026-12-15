/* حداقل شبیه‌سازی محیط مرورگر برای آزمون ماژول‌های رابط در Node.
   این فایل آزمون نیست (پسوند .test.mjs ندارد) و خودکار اجرا نمی‌شود.
   هدف: ماژول‌هایی مثل js/store.js که در زمان بارگذاری به localStorage نیاز دارند
   بتوانند در Node وارد شوند تا خروجی‌ها و رندرشان بررسی شود. */
class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(String(key)) ? this.map.get(String(key)) : null; }
  setItem(key, value) { this.map.set(String(key), String(value)); }
  removeItem(key) { this.map.delete(String(key)); }
  clear() { this.map.clear(); }
}

function fakeElement() {
  const el = {
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    children: [],
    hidden: false,
    innerHTML: '',
    textContent: '',
    setAttribute() {},
    removeAttribute() {},
    getAttribute: () => null,
    appendChild(child) { el.children.push(child); return child; },
    insertAdjacentHTML() {},
    addEventListener() {},
    removeEventListener() {},
    remove() {},
    focus() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    matches: () => false,
    getClientRects: () => [],
  };
  return el;
}

export function installDomShim() {
  const g = globalThis;
  if (g.__roozanehShimInstalled) return;
  g.__roozanehShimInstalled = true;

  g.localStorage = new MemoryStorage();
  g.sessionStorage = new MemoryStorage();

  const location = {
    search: '', hash: '', href: 'http://127.0.0.1/', origin: 'http://127.0.0.1',
    pathname: '/', protocol: 'http:', host: '127.0.0.1',
    assign() {}, replace() {}, reload() {}, toString() { return location.href; },
  };
  g.location = location;

  const documentElement = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  const body = fakeElement();
  body.classList.contains = () => false;

  g.document = {
    documentElement,
    body,
    hidden: false,
    visibilityState: 'visible',
    title: '',
    createElement: () => fakeElement(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
  };

  const mediaQuery = { matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };

  g.navigator = {
    userAgent: 'node-test',
    platform: 'node',
    maxTouchPoints: 0,
    language: 'fa-IR',
    serviceWorker: undefined,
  };

  g.matchMedia = () => mediaQuery;

  g.window = {
    location,
    document: g.document,
    navigator: g.navigator,
    localStorage: g.localStorage,
    sessionStorage: g.sessionStorage,
    matchMedia: g.matchMedia,
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    scrollTo() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };

  g.devicePixelRatio = 1;

  if (!g.CustomEvent) {
    g.CustomEvent = class CustomEvent {
      constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
    };
  }
  if (!g.Event) {
    g.Event = class Event { constructor(type) { this.type = type; } };
  }
  if (!g.requestAnimationFrame) {
    g.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
    g.cancelAnimationFrame = (id) => clearTimeout(id);
  }
}
