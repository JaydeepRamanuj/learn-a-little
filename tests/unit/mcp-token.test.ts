import { expect, test } from 'vitest'
import { bearerOf, newToken } from '@/lib/mcp/token'
import { hashOf } from '@/lib/token-hash'

test('a token is lal_ and 32 random bytes, and only its hash and last four are kept', () => {
  const { token, row } = newToken()
  expect(token).toMatch(/^lal_[\w-]{43}$/)
  expect(newToken().token).not.toBe(token)
  expect(row).toEqual({ token_hash: hashOf(token), last_four: token.slice(-4) })
  expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/)
})

test.each([
  ['Bearer', (token: string) => `Bearer ${token}`, true],
  ['bearer in small letters', (token: string) => `bearer ${token}`, true],
  ['no scheme', (token: string) => token, false],
  ['another scheme', (token: string) => `Basic ${token}`, false],
  ['something after it', (token: string) => `Bearer ${token} x`, false],
  ['a token of another app', () => 'Bearer sk_live_something', false],
])('a header with %s', (_, header, works) => {
  const { token } = newToken()
  expect(bearerOf(header(token))).toBe(works ? token : null)
})

test('no header is no token', () => expect(bearerOf(null)).toBeNull())
