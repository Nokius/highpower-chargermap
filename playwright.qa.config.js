import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/qa-automated',
  timeout: 30000,
  reporter: [['list'], ['html', { outputFolder: './playwright-qa-report' }]],
  use: {
    baseURL: 'http://localhost:8080',
    headless: true,
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
  webServer: {
    command: 'node app/server.js',
    port: 8080,
    reuseExistingServer: true,
  },
});
