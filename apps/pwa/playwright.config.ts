import { defineConfig, devices } from '@playwright/test';

// A dedicated port, so end-to-end runs never clash with a dev server on the default one.
const port = Number(process.env.E2E_PORT ?? 5273);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'on-first-retry',
  },
  projects: [
    // Uses the Chrome installed on the machine (also available on GitHub's runners),
    // so no browser has to be downloaded.
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
  ],
  webServer: {
    // The production build is what ships, and it avoids dev-server flakiness on a cold start.
    command: 'pnpm build && pnpm start',
    env: { PORT: String(port) },
    url: `http://localhost:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
