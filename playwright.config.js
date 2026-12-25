// Browser tests. They use the Chrome that is installed on this computer.
// For another one: TEST_BROWSER=msedge npm run test:browser
import { defineConfig } from '@playwright/test';

const PORT = '3210';
const url = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  // Long enough for a slow computer. Tests that pass don't take longer because of it.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: url,
    channel: process.env.TEST_BROWSER ?? 'chrome',
    locale: 'en-IN',
    // Only the offline tests need the copy of the site that a browser keeps.
    serviceWorkers: 'block',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'node tests/browser/server.js',
    url: `${url}/api/health`,
    env: { PORT },
  },
});
