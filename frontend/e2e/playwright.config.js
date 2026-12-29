import { defineConfig } from '@playwright/test'

export const portal = 'http://127.0.0.1:' + Number(process.env.PC_PORTAL_PORT || 3000)
export const admin = 'http://127.0.0.1:' + Number(process.env.ADMIN_PORT || 3001)

const browserName = process.env.PLAYWRIGHT_BROWSER || 'chromium'

export default defineConfig({
  testDir: './specs',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL: portal,
    browserName,
    channel: browserName === 'chromium' ? process.env.PLAYWRIGHT_CHANNEL || 'chrome' : undefined,
    headless: true,
    locale: 'zh-CN',
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 840 },
    actionTimeout: 12_000,
    trace: 'off',
  },
})
