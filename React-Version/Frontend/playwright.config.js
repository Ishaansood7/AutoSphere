import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  // Flake policy (ADR-022): retries are disabled so flaky specs fail loudly and are fixed or quarantined.
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    headless: true,
    channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 1280, height: 840 },
    trace: 'retain-on-failure',
  },
});
