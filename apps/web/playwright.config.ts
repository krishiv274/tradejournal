import { defineConfig, devices } from '@playwright/test';

// Isolated ports so e2e never collides with `pnpm dev` (3000/4000).
const WEB_PORT = 3100;
const API_PORT = 4100;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const API_URL = `http://localhost:${API_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Every test signs up a fresh user; password hashing on one API process saturates
  // beyond ~4 parallel workers on a dev machine and pages time out.
  workers: process.env.CI ? undefined : 4,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  // Production builds of both apps, so e2e catches build-only issues. Needs Postgres
  // with migrations applied (docker compose locally, a service container in CI).
  webServer: [
    {
      command: 'pnpm --filter @tradejournal/api build && node ../api/dist/server.js',
      url: `${API_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        API_PORT: String(API_PORT),
        APP_URL: WEB_URL,
        CORS_ORIGIN: WEB_URL,
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: `pnpm build && pnpm exec next start --port ${WEB_PORT}`,
      url: `${WEB_URL}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: { API_URL },
    },
  ],
});
