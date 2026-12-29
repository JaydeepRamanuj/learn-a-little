import { expect, test } from 'vitest'
import { dayIn } from '@/lib/progress/day'
import { mondayOf, weekShown } from '@/lib/progress/week'

test.each([
  ['2026-12-28', '2026-12-28'], // a Monday
  ['2026-12-27', '2026-12-21'], // a Sunday
  ['2026-12-23', '2026-12-21'],
  ['2027-01-01', '2026-12-28'], // over the new year
  ['2024-03-03', '2024-02-26'], // over the 29th of February
])('the week of %s began on %s', (day, monday) => expect(mondayOf(day)).toBe(monday))

test('Sunday night ahead of UTC is still Sunday until midnight there, and then a new week', () => {
  const monday = (moment: string, zone: string) => mondayOf(dayIn(zone, new Date(moment)))
  // Midnight in Kolkata is 18:30 UTC.
  expect(monday('2026-12-27T18:29:59Z', 'Asia/Kolkata')).toBe('2026-12-21')
  expect(monday('2026-12-27T18:30:00Z', 'Asia/Kolkata')).toBe('2026-12-28')
  // The same moment is still Sunday afternoon in New York, and stays in the old week when UTC is on Monday.
  expect(monday('2026-12-28T03:00:00Z', 'America/New_York')).toBe('2026-12-21')
})

test('the bar stays full past the goal, and the number goes on', () => {
  expect(weekShown(52 * 60 + 59, 90)).toEqual({ minutes: 52, percent: 57 })
  expect(weekShown(0, 90)).toEqual({ minutes: 0, percent: 0 })
  expect(weekShown(200 * 60, 90)).toEqual({ minutes: 200, percent: 100 })
  // Not full before it is reached.
  expect(weekShown(89 * 60 + 59, 90)).toEqual({ minutes: 89, percent: 98 })
})
