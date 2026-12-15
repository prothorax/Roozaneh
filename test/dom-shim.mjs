/* حداقل شبیه‌سازی محیط مرورگر برای آزمون ماژول‌های رابط در Node.
   این فایل آزمون نیست (پسوند .test.mjs ندارد) و خودکار اجرا نمی‌شود.
   هدف: ماژول‌هایی مثل js/store.js که در زمان بارگذاری به localStorage نیاز دارند
   بتوانند در Node وارد شوند تا صادرات و رندرشان بررسی شود. */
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

/* در Node چند نام سراسری فقط خواندنی‌اند (navigator از Node 21 به بعد).
   تعریف دوباره با defineProperty کار می‌کند و اگر نشد، بی‌صدا رد می‌شود. */
function define(target, name, value) {
  try {
    Object.defineProperty(target, name, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  } catch {
    try { target[name] = value; } catch { /* در این محیط قابل تغییر نیست */ }
  }
}

export function installDomShim() {
  const g = globalThis;
  if (g.__roozanehShimInstalled) return;
  define(g, '__roozanehShimInstalled', true);

  const storage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();

  const location = {
    search: '', hash: '', href: 'http://127.0.0.1/', origin: 'http://127.0.0.1',
    pathname: '/', protocol: 'http:', host: '127.0.0.1',
    assign() {}, replace() {}, reload() {}, toString() { return location.href; },
  };

  const documentElement = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  const body = fakeElement();
  body.classList.contains = () => false;

  const document = {
    documentElement,
    body,
    hidden: false,
    visibilityState: 'visible',
    title: '',
    activeElement: null,
    createElement: () => fakeElement(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
  };

  const mediaQuery = { matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
  const matchMedia = () => mediaQuery;

  const navigator = {
    userAgent: 'node-test',
    platform: 'node',
    maxTouchPoints: 0,
    language: 'fa-IR',
    serviceWorker: undefined,
    clipboard: { writeText: async () => {} },
  };

  const win = {
    location,
    document,
    navigator,
    localStorage: storage,
    sessionStorage,
    matchMedia,
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    scrollTo() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };

  define(g, 'localStorage', storage);
  define(g, 'sessionStorage', sessionStorage);
  define(g, 'location', location);
  define(g, 'document', document);
  define(g, 'navigator', navigator);
  define(g, 'matchMedia', matchMedia);
  define(g, 'window', win);
  define(g, 'devicePixelRatio', 1);

  if (!g.CustomEvent) {
    define(g, 'CustomEvent', class CustomEvent {
      constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
    });
  }
  if (!g.Event) {
    define(g, 'Event', class Event { constructor(type) { this.type = type; } });
  }
  if (!g.requestAnimationFrame) {
    define(g, 'requestAnimationFrame', (fn) => setTimeout(() => fn(Date.now()), 0));
    define(g, 'cancelAnimationFrame', (id) => clearTimeout(id));
  }
}
