import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  use: {
    channel: 'chrome',
    baseURL: process.env.TEST_URL || 'http://127.0.0.1:5173/',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  timeout: 90000,
  expect: { timeout: 8500 },
  webServer: process.env.TEST_URL
    ? undefined
    : { command: 'npm run dev', url: 'http://127.0.0.1:5173/', reuseExistingServer: true },
})
