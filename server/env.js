/* خواندن .env.local و .env برای اجرای محلی؛ مقدارهای محیطی موجود همیشه برنده‌اند */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['.env.local', '.env'];

function parse(content) {
  const out = {};
  String(content).split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const index = line.indexOf('=');
    if (index <= 0) return;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value.replace(/\\n/g, '\n');
  });
  return out;
}

const loaded = [];

if (process.env.ROOZANEH_SKIP_DOTENV !== '1') {
  for (const file of FILES) {
    try {
      const full = path.join(ROOT, file);
      if (!fs.existsSync(full)) continue;
      const values = parse(fs.readFileSync(full, 'utf8'));
      let used = false;
      Object.entries(values).forEach(([key, value]) => {
        if (process.env[key] === undefined || process.env[key] === '') {
          process.env[key] = value;
          used = true;
        }
      });
      if (used) loaded.push(file);
    } catch (error) {
      console.warn(`خواندن ${file} ممکن نشد:`, error.message);
    }
  }
}

export const dotenvFiles = loaded;
