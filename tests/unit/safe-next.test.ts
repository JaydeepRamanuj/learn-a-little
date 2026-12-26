import { expect, test } from 'vitest'
import { safeNext } from '@/lib/safe-next'

test.each([
  ['/', '/'],
  ['/series/how-ai-works', '/series/how-ai-works'],
  ['/watch/abc?t=90#notes', '/watch/abc?t=90#notes'],
])('goes back to %s after signing in', (next, expected) => expect(safeNext(next)).toBe(expected))

test.each([
  undefined,
  '',
  'series/x',
  'https://evil.example',
  '//evil.example',
  '///evil.example',
  '/\\evil.example',
  '/\t/evil.example',
  '/\n/evil.example',
  '/.//evil.example',
  '/x/..//evil.example',
  'javascript:alert(1)',
  '/login',
  '/login?next=/login',
])('goes to the library instead of %j', (next) => expect(safeNext(next)).toBe('/'))

test('goes to the library when next is given more than once', () => expect(safeNext(['/a', '/b'])).toBe('/'))
