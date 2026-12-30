import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  outputDir: '.local/tests',
  reporter: [['list']],
  workers: 1,
  fullyParallel: false,
  timeout: 90000,
  expect: { timeout: 10000 },
  use: { actionTimeout: 10000, navigationTimeout: 20000 }
})
