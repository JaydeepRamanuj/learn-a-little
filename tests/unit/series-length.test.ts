import { describe, expect, test } from 'vitest'
import { seriesLength } from '@/lib/library/length'

describe('how long a series is, said in a few words', () => {
  test.each([
    [0, 0, 'No episodes yet'],
    [1, 20, '1 episode · 1 min'],
    [1, 89, '1 episode · 1 min'],
    [3, 45 * 60 + 29, '3 episodes · 45 min'],
    [2, 3600, '2 episodes · 1 h'],
    [12, 3600 + 20 * 60 + 40, '12 episodes · 1 h 21 min'],
    [40, 30 * 3600, '40 episodes · 30 h'],
  ])('%i episodes and %i seconds: %s', (episodes, seconds, said) => {
    expect(seriesLength(episodes, seconds)).toBe(said)
  })
})
