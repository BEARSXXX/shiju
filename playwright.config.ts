import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/browser', timeout: 60000, expect: { timeout: 8000 },
  workers: 1, retries: 0, outputDir: 'qa/browser-results',
  reporter: [['list'], ['json', { outputFile: 'qa/browser-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:18766', channel: 'chrome', headless: true,
    viewport: { width: 1366, height: 900 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
})
