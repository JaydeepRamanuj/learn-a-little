import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
  // This package throws outside a server build. Tests run on the server side anyway.
  'server-only': fileURLToPath(new URL('./tests/server-only.ts', import.meta.url)),
}

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: 'unit', include: ['tests/unit/**/*.test.{ts,tsx}'] } },
      {
        resolve: { alias },
        test: {
          name: 'db',
          include: ['tests/db/**/*.test.ts'],
          setupFiles: ['tests/db/setup.ts'],
          testTimeout: 20_000,
          hookTimeout: 30_000,
        },
      },
      { resolve: { alias }, test: { name: 'live', include: ['tests/live/**/*.test.ts'], testTimeout: 60_000 } },
    ],
  },
})
