import { expect, test } from 'vitest'
import { parseEnv } from '@/lib/env'

const needed = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'publishable',
  SUPABASE_SECRET_KEY: 'very-private-value',
  STORAGE_DRIVER: 'local',
}

test('works without the optional keys, also when they are left empty as in .env.example', () => {
  const env = parseEnv({ ...needed, GEMINI_API_KEY: '', CRON_SECRET: '' })
  expect(env.GEMINI_API_KEY).toBeUndefined()
  expect(env.CRON_SECRET).toBeUndefined()
})

test('names what is missing or wrong, and never repeats a value', () => {
  const wrong = { ...needed, NEXT_PUBLIC_SUPABASE_URL: 'very-private-value', STORAGE_DRIVER: 'very-private-value' }
  const parse = () => parseEnv({ ...wrong, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: undefined })
  expect(parse).toThrow(/NEXT_PUBLIC_SUPABASE_URL.*NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.*STORAGE_DRIVER/s)
  expect(parse).not.toThrow(/very-private-value/)
})
