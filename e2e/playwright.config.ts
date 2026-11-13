import { defineConfig, devices } from '@playwright/test';

/**
 * E2E de KanimaSave. Requiere infraestructura (Postgres + MinIO), API con seed de demo y los dos
 * frontends en marcha (`pnpm dev`). En CI se arrancan con `webServer`.
 */
const chromiumArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  },
  projects: [
    {
      name: 'web',
      testMatch: /web\..*spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:4210',
        viewport: { width: 1440, height: 900 },
        launchOptions: { args: chromiumArgs },
      },
    },
    {
      name: 'pwa',
      testMatch: /pwa\..*spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:4310',
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
        launchOptions: { args: chromiumArgs },
      },
    },
  ],
  webServer: process.env['CI']
    ? [
        {
          command: 'pnpm --filter api start',
          url: 'http://localhost:3100/api/v1/health/ready',
          reuseExistingServer: false,
          timeout: 120_000,
          cwd: '..',
        },
        {
          command: 'pnpm --filter admin-web dev',
          url: 'http://localhost:4210',
          reuseExistingServer: false,
          timeout: 180_000,
          cwd: '..',
        },
        {
          command: 'pnpm --filter field-pwa dev',
          url: 'http://localhost:4310',
          reuseExistingServer: false,
          timeout: 180_000,
          cwd: '..',
        },
      ]
    : undefined,
});
