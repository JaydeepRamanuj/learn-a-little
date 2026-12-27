import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')

// These tests make and delete people and rows. They must never run against a real project.
const database = process.env.NEXT_PUBLIC_SUPABASE_URL
if (database && !['127.0.0.1', 'localhost'].includes(new URL(database).hostname))
  throw new Error('Browser tests only run against local Supabase.')

const port = 3100 // not 3000, so that it can run beside `pnpm dev`

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  // The service worker keeps the whole app in every new browser, which only the tests about it need (offline.spec.ts).
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'off', serviceWorkers: 'block' },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `pnpm build && pnpm start --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}/login`,
    // Not a key, so that no test can ask Google anything. Answers are given by the test itself.
    env: { STORAGE_DRIVER: 'local', GEMINI_API_KEY: 'not-a-key' },
    timeout: 180_000,
  },
})
