import { defineConfig, devices } from '@playwright/test'

// T48: E2E tài khoản và khám phá (UC01–UC07) qua UI thật → API thật → MySQL test (dulich_t50_test).
// Khác T50 (API giả lập): cần MySQL đã init + seed và backend/.env.test.local (xem docs/testing/T48/README.md).
const apiPort = Number(process.env.T48_API_PORT || 3101)
const webPort = Number(process.env.T48_WEB_PORT || 4175)

export default defineConfig({
  testDir: './e2e-real',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  globalSetup: './e2e-real/t48-global-setup.js',
  reporter: [['list'], ['json', { outputFile: 'test-results/t48-report.json' }]],
  outputDir: 'test-results/t48',
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      command: 'node --env-file=.env.test.local scripts/t50/start-test-server.js',
      cwd: '../backend',
      url: `http://127.0.0.1:${apiPort}/api/health`,
      env: { PORT: String(apiPort) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${webPort} --strictPort`,
      url: `http://127.0.0.1:${webPort}`,
      env: { API_PROXY_TARGET: `http://127.0.0.1:${apiPort}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
