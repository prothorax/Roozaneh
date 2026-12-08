import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 8201);

export default defineConfig({
  testDir: 'e2e',
  timeout: 60000,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'fa-IR',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node server/index.js',
    url: `http://127.0.0.1:${PORT}/api/health`,
    env: { PORT: String(PORT), NODE_ENV: 'test' },
    timeout: 60000,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
