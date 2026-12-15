import { defineConfig } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

// No webServer: the tested product is opened directly from disk.
process.env.SHIJU_OFFLINE_URL ||= pathToFileURL(resolve('../../03_课堂演示/识局-单文件离线版.html')).href
export default defineConfig({
  testDir: './tests/browser', testMatch: ['journeys.spec.ts', 'toolbox.spec.ts', 'toolbox-safety.spec.ts', 'file-check.spec.ts', 'toolbox-delivery.spec.ts', 'onboarding.spec.ts', 'keys.spec.ts', 'order.spec.ts', 'rental-3d.spec.ts'],
  timeout: 60000, expect: { timeout: 8000 }, workers: 1, retries: 0,
  outputDir: 'qa/offline-browser-results',
  reporter: [['list'], ['json', { outputFile: 'qa/offline-browser-results.json' }]],
  use: { headless: true, viewport: { width: 1366, height: 900 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [{ name:'offline-edge', use:{channel:'msedge'} }, { name:'offline-chrome', use:{channel:'chrome'} }],
})
