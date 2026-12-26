import { expect, test } from 'vitest'
import { isSameSecret } from '@/lib/same-secret'

test('only the same secret is the same', () => {
  expect(isSameSecret('abc', 'abc')).toBe(true)
  for (const given of ['abd', 'ab', 'abcd', '', null, undefined]) expect(isSameSecret(given, 'abc')).toBe(false)
})
test('no secret at all is never right', () => {
  expect(isSameSecret('', '')).toBe(false)
  expect(isSameSecret('', undefined)).toBe(false)
  expect(isSameSecret(undefined, undefined)).toBe(false)
  expect(isSameSecret('undefined', undefined)).toBe(false)
})
