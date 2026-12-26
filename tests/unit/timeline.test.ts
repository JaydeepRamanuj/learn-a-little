import { describe, expect, test } from 'vitest'
import { formatTime, locate, toEpisodeSeconds, totalDuration, type TimelinePart } from '@/lib/timeline'

// Real cuts land on keyframes, so parts are never round lengths.
const parts: TimelinePart[] = [
  { index: 0, startSeconds: 0, durationSeconds: 600.1 },
  { index: 1, startSeconds: 600.1, durationSeconds: 598.2 },
  { index: 2, startSeconds: 1198.3, durationSeconds: 42.7 },
]
const single: TimelinePart[] = [{ index: 0, startSeconds: 0, durationSeconds: 90 }]

describe('finding the part for a time', () => {
  test.each([
    ['the start', 0, 0, 0],
    ['inside the first part', 12.5, 0, 12.5],
    ['just before a join', 600.099, 0, 600.099],
    ['exactly on a join: the later part', 600.1, 1, 0],
    ['just after a join', 600.101, 1, 0.001],
    ['exactly on the second join', 1198.3, 2, 0],
    ['inside the last part', 1200, 2, 1.7],
    ['exactly at the end', 1241, 2, 42.7],
    ['beyond the end', 5000, 2, 42.7],
    ['before the start', -3, 0, 0],
  ])('%s', (_, seconds, partIndex, offset) => {
    const found = locate(parts, seconds)
    expect(found.partIndex).toBe(partIndex)
    expect(found.offsetSeconds).toBeCloseTo(offset, 6)
  })

  test('a single part', () => {
    expect(locate(single, 45)).toEqual({ partIndex: 0, offsetSeconds: 45 })
    expect(locate(single, 90)).toEqual({ partIndex: 0, offsetSeconds: 90 })
    expect(locate(single, 91)).toEqual({ partIndex: 0, offsetSeconds: 90 })
  })

  test('an episode with no parts is a mistake', () => {
    expect(() => locate([], 0)).toThrow()
  })
})

describe('going back to episode time', () => {
  test('adds the start of the part', () => {
    expect(toEpisodeSeconds(parts, 1, 10)).toBe(610.1)
  })
  test('the end of a part is the start of the next, without a rounding error', () => {
    // 600.1 + 598.2 is 1198.3000000000002 in floating point
    expect(toEpisodeSeconds(parts, 1, 598.2)).toBe(1198.3)
    expect(locate(parts, toEpisodeSeconds(parts, 1, 598.2)).partIndex).toBe(2)
  })
  test.each([0, 1, 599.999, 600.1, 600.2, 1198.299, 1198.3, 1240.999, 1241])('%d survives the trip', (seconds) => {
    const { partIndex, offsetSeconds } = locate(parts, seconds)
    expect(toEpisodeSeconds(parts, partIndex, offsetSeconds)).toBe(seconds)
  })
  test('a part that does not exist is a mistake', () => {
    expect(() => toEpisodeSeconds(parts, 3, 0)).toThrow()
  })
})

test('the whole length', () => {
  expect(totalDuration(parts)).toBe(1241)
  expect(totalDuration([])).toBe(0)
})

test.each([
  [0, '0:00'],
  [5, '0:05'],
  [59.999, '0:59'],
  [60, '1:00'],
  [760, '12:40'],
  [3600, '1:00:00'],
  [3723, '1:02:03'],
  [-1, '0:00'],
  [Number.NaN, '0:00'],
])('%d seconds is written %s', (seconds, text) => {
  expect(formatTime(seconds)).toBe(text)
})
