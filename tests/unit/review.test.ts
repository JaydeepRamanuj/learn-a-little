import { describe, expect, test } from 'vitest'
import { addDays, fromToday, leftToAsk, nextReview, whenTheyReturn, type ReviewState, type Step } from '@/lib/review'

import { shuffled } from '@/lib/review/ask'
const state = (step: Step, dueOn: string, finished = false): ReviewState => ({ step, dueOn, finished })
const TODAY = '2026-01-05'

describe('the table in the spec', () => {
  test.each<[string, ReviewState | null, boolean, ReviewState | null]>([
    ['first answer right: not in review', null, true, null],
    ['first answer wrong: due tomorrow', null, false, state(1, '2026-01-06')],
    ['due at step 1, right: in 7 days', state(1, TODAY), true, state(7, '2026-01-12')],
    ['due at step 7, right: in 30 days', state(7, TODAY), true, state(30, '2026-02-04')],
    ['due at step 30, right: finished', state(30, TODAY), true, state(30, TODAY, true)],
    ['due at step 1, wrong', state(1, TODAY), false, state(1, '2026-01-06')],
    ['due at step 7, wrong', state(7, TODAY), false, state(1, '2026-01-06')],
    ['due at step 30, wrong', state(30, TODAY), false, state(1, '2026-01-06')],
    ['wrong before it is due', state(30, '2026-01-20'), false, state(1, '2026-01-06')],
    ['wrong after finishing', state(30, '2025-12-01', true), false, state(1, '2026-01-06')],
    ['right after finishing: still finished', state(30, '2025-12-01', true), true, state(30, '2025-12-01', true)],
    ['right, a day before it is due: unchanged', state(1, '2026-01-06'), true, state(1, '2026-01-06')],
    ['right, long before it is due: unchanged', state(7, '2026-01-12'), true, state(7, '2026-01-12')],
    ['step 1, weeks overdue: counts from today', state(1, '2025-12-10'), true, state(7, '2026-01-12')],
    ['step 7, a year overdue: counts from today', state(7, '2025-01-05'), true, state(30, '2026-02-04')],
    ['step 30, overdue: finished', state(30, '2025-12-10'), true, state(30, '2025-12-10', true)],
  ])('%s', (_, before, correct, after) => expect(nextReview(before, correct, TODAY)).toEqual(after))
})

test.each([
  ['2026-01-31', 1, '2026-02-01'],
  ['2026-12-31', 1, '2027-01-01'],
  ['2026-12-26', 7, '2027-01-02'],
  ['2026-02-28', 1, '2026-03-01'],
  ['2028-02-28', 1, '2028-02-29'],
  ['2026-01-30', 30, '2026-03-01'],
  // The clocks change in Europe and America within these.
  ['2026-03-28', 1, '2026-03-29'],
  ['2026-03-07', 7, '2026-03-14'],
  ['2026-10-24', 7, '2026-10-31'],
])('%s and %i days is %s', (day, days, then) => expect(addDays(day, days)).toBe(then))

test('says when a day is', () => {
  expect(fromToday('2026-01-06', TODAY)).toBe('tomorrow')
  expect(fromToday('2026-02-04', TODAY)).toBe('in 30 days')
  expect(fromToday(TODAY, TODAY)).toBe('today')
  expect(fromToday('2025-12-01', TODAY)).toBe('today')
})

test.each<[string, (ReviewState | null)[], string]>([
  ['nothing in review', [null, null], 'None of them needs to come back.'],
  ['finished', [state(30, TODAY, true)], 'It doesn’t need to come back.'],
  ['the only one', [state(1, '2026-01-06')], 'It comes back tomorrow.'],
  ['all on one day', [state(1, '2026-01-06'), state(1, '2026-01-06')], 'They come back tomorrow.'],
  ['one of several', [null, state(1, '2026-01-06')], '1 comes back tomorrow.'],
  ['two of several', [null, state(7, '2026-01-12'), state(7, '2026-01-12')], '2 come back in 7 days.'],
  [
    'several days, soonest first',
    [state(30, '2026-02-04'), state(7, '2026-01-12'), state(1, '2026-01-06'), state(1, '2026-01-06'), null],
    '2 come back tomorrow, 1 in 7 days and 1 in 30 days.',
  ],
  [
    'left halfway, with two that are overdue since different days',
    [state(1, '2026-01-02'), state(1, '2026-01-04'), state(1, '2026-01-06')],
    '2 come back today and 1 tomorrow.',
  ],
])('the end of a round: %s', (_, states, text) => expect(whenTheyReturn(states, TODAY)).toBe(text))

test('a quiz goes on with what was never answered, and otherwise starts again', () => {
  const [right, wrong, fresh] = [{ lastCorrect: true }, { lastCorrect: false }, { lastCorrect: null }]
  expect(leftToAsk([right, fresh, wrong, fresh])).toEqual([fresh, fresh])
  expect(leftToAsk([fresh, fresh])).toEqual([fresh, fresh])
  expect(leftToAsk([right, wrong])).toEqual([right, wrong])
  expect(leftToAsk([])).toEqual([])
})

describe('options', () => {
  test('come in every order, none more often than the others', () => {
    const seen = new Map<string, number>()
    // Every way the two choices for three things can fall.
    for (const first of [0, 1, 2])
      for (const second of [0, 1]) {
        const draws = [first / 3 + 0.01, second / 2 + 0.01]
        const order = shuffled(['a', 'b', 'c'], () => draws.shift()!).join('')
        seen.set(order, (seen.get(order) ?? 0) + 1)
      }
    expect([...seen.keys()].toSorted()).toEqual(['abc', 'acb', 'bac', 'bca', 'cab', 'cba'])
  })

  test('keep the place they were saved in, and the list given stays as it was', () => {
    const options = [0, 1, 2, 3].map((place) => ({ place: String(place), text: `Option ${place}` }))
    const before = structuredClone(options)
    expect(shuffled(options, () => 0).toSorted((a, b) => a.place.localeCompare(b.place))).toEqual(before)
    expect(shuffled(options, () => 0)).not.toEqual(before)
    expect(options).toEqual(before)
  })
})
