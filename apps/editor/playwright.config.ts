import { defineConfig, devices } from '@playwright/test';

// own port so an open `pnpm dev` is not reused
const PORT = 5183;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // the CI runner is much slower than a local machine: tests that build video (test.slow = 3x) exceeded 90 s
  timeout: process.env.CI ? 60_000 : 30_000,
  // there the screen can also take more than 5 s to answer after a video is rebuilt
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
