import { defineConfig } from '@playwright/test'
import path from 'path'

const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:3100'

export default defineConfig({
  testDir: './src/tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 4 : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
  ],

  use: {
    baseURL: API_BASE_URL,
    trace: 'retain-on-failure',
  },

  // Declare a browser-free project for pure API tests.
  // No `use.browserName` means Playwright will NOT launch a browser —
  // only the `request` fixture is available. When we add hybrid UI+API
  // tests in Layer 16, we'll add a browser project alongside this one.
  projects: [
    {
      name: 'api',
    },
  ],

  webServer: {
    command: `node ${path.join(__dirname, 'apps/api/dist/index.js')}`,
    url: `${API_BASE_URL}/health`,
    reuseExistingServer: true,
    env: {
      ...process.env as Record<string, string>,
      NODE_ENV: 'test',
      PORT: '3100',
      // Higher rate limits for the test environment only. The limiter stays on in the API
      // (Layer 11 tests it); a full suite simply needs more than 10 /auth requests per run.
      AUTH_RATE_LIMIT_MAX: '1000',
      RATE_LIMIT_MAX: '10000',
    },
    timeout: 30_000,
  },
})
