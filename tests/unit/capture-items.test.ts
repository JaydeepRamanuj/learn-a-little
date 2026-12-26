import { expect, test } from 'vitest'
import { markNear, placeOf, rewatchFrom, type Mark } from '@/lib/capture/items'

const mark = (at: number, rest: Partial<Mark> = {}): Mark => ({
  type: 'mark',
  id: `at ${at}`,
  episodeId: 'one',
  at,
  reason: '',
  cleared: false,
  ...rest,
})

test('an unclear moment opens 15 seconds earlier, and never before the start', () => {
  expect(rewatchFrom(40)).toBe(25)
  expect(rewatchFrom(15.004)).toBe(0.004)
  expect(rewatchFrom(15)).toBe(0)
  expect(rewatchFrom(14.999)).toBe(0)
  expect(rewatchFrom(0)).toBe(0)
  expect(placeOf(mark(40))).toBe(25)
})

test('a note opens at its own moment', () =>
  expect(placeOf({ type: 'note', id: 'a', episodeId: 'one', kind: 'note', at: 40, body: 'x', frame: null })).toBe(40))

test('pressing again within 3 seconds, before or after, is the same moment', () => {
  const marks = [mark(10), mark(20)]
  expect(markNear(marks, 13)?.at).toBe(10)
  expect(markNear(marks, 13.001)).toBeUndefined()
  expect(markNear(marks, 17)?.at).toBe(20)
  expect(markNear(marks, 16.999)).toBeUndefined()
  expect(markNear([mark(10), mark(12)], 11.5)?.at).toBe(12)
})

test('a moment that became clear can be unclear again', () =>
  expect(markNear([mark(10, { cleared: true })], 10)).toBeUndefined())
