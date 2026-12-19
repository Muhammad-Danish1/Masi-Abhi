import { defineConfig, devices } from '@playwright/test';

/**
 * Admin E2E. Runs against a dev server on :3000 (reused when already up) backed by
 * the local Postgres seeded with `pnpm db:reset`. Screenshots of every flow land in
 * e2e/.out/shots so they can be compared with the design boards.
 */
const port = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.out/results',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    viewport: { width: 1440, height: 900 },
    locale: 'en-PK',
    timezoneId: 'Asia/Karachi',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `pnpm next dev --port ${port}`,
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
