import { describe, expect, test } from 'vitest'
import { continueWatching, nextInSeries, seriesProgress, startAt, type Watched } from '@/lib/progress/rules'
import { dayIn } from '@/lib/progress/day'

const episode = (id: string, position = 0, day = 0, finished = false): Watched => ({
  id,
  duration: 100,
  position,
  finished,
  recordedAt: day ? `2026-12-${String(day).padStart(2, '0')}T10:00:00+00:00` : null,
})
const done = (id: string, day: number) => episode(id, 100, day, true)
const inSeries = (...episodes: Watched[]) => ({ episodes })
const chosen = (...series: { episodes: Watched[] }[]) => continueWatching(series)?.episode.id

describe('what to continue with', () => {
  test('nothing, when there is nothing to watch', () => {
    expect(chosen()).toBeUndefined()
    expect(chosen(inSeries())).toBeUndefined()
  })
  test('the first episode, when nothing was ever watched', () => {
    expect(chosen(inSeries(), inSeries(episode('a1'), episode('a2')), inSeries(episode('b1')))).toBe('a1')
  })
  test('the one watched last', () => {
    expect(chosen(inSeries(episode('a1', 50, 3)), inSeries(episode('b1', 20, 5), episode('b2', 20, 4)))).toBe('b1')
  })
  test('the next one, when the one watched last is finished', () => {
    expect(chosen(inSeries(episode('a1', 50, 3)), inSeries(done('b1', 5), episode('b2')))).toBe('b2')
  })
  test('the next unfinished one, past any that were finished before', () => {
    expect(chosen(inSeries(done('a1', 5), done('a2', 2), episode('a3', 10, 1)))).toBe('a3')
  })
  test('one that was skipped, when all after it are finished', () => {
    expect(chosen(inSeries(episode('a1'), episode('a2', 30, 1), done('a3', 5)))).toBe('a1')
  })
  test('something from another series, when this one is finished', () => {
    expect(chosen(inSeries(done('a1', 5)), inSeries(episode('b1', 5, 1)), inSeries(episode('c1', 5, 2)))).toBe('c1')
    expect(chosen(inSeries(done('a1', 5)), inSeries(episode('b1')))).toBe('b1')
  })
  test('nothing, when everything is finished', () => {
    expect(chosen(inSeries(done('a1', 5), done('a2', 6)))).toBeUndefined()
  })
  test('it comes with its series and number', () => {
    const series = inSeries(done('a1', 5), episode('a2'))
    expect(continueWatching([series])).toEqual({ series, episode: series.episodes[1], number: 2 })
  })
})

test('a finished series starts again from its first episode', () => {
  expect(nextInSeries([done('a1', 5), done('a2', 6)])?.id).toBe('a1')
  expect(nextInSeries([])).toBeUndefined()
})

describe('progress of a series', () => {
  test('a finished episode counts in full, the others up to where they are', () => {
    expect(seriesProgress([episode('a', 40, 1, true), episode('b', 50, 1), episode('c')])).toBe(0.5)
  })
  test('longer episodes weigh more', () => {
    expect(seriesProgress([{ ...episode('a', 0, 1, true), duration: 300 }, episode('b')])).toBe(0.75)
  })
  test('a series without episodes has none', () => {
    expect(seriesProgress([])).toBeNull()
  })
})

describe('where an episode opens', () => {
  const at = (rest: Partial<Parameters<typeof startAt>[0]>) =>
    startAt({ position: 40, finished: false, duration: 100, ...rest })
  test('where it was left', () => expect(at({})).toBe(40))
  test('at the beginning, once finished', () => expect(at({ finished: true })).toBe(0))
  test('at the beginning, when it was left at the very end', () => {
    expect(at({ position: 100 })).toBe(0)
    expect(at({ position: 98.9 })).toBe(98.9)
  })
  test('at the time in the address, which wins over both', () => {
    expect(at({ t: '12.5' })).toBe(12.5)
    expect(at({ t: '0' })).toBe(0)
    expect(at({ t: '70', finished: true })).toBe(70)
  })
  test('a time past the end stops short of it, so that the next episode doesn’t start at once', () => {
    expect(at({ t: '500' })).toBe(99)
  })
  test('a time that makes no sense is ignored', () => {
    for (const t of ['', 'abc', '-5', 'Infinity', 'NaN', ['1', '2']]) expect(at({ t })).toBe(40)
  })
})

describe('which day it is', () => {
  const lateEvening = new Date('2026-12-26T19:00:00Z')
  test('is the person’s own', () => {
    expect(dayIn('Asia/Kolkata', lateEvening)).toBe('2026-12-27')
    expect(dayIn('America/New_York', lateEvening)).toBe('2026-12-26')
  })
  test('changes at their midnight', () => {
    expect(dayIn('Asia/Kolkata', new Date('2026-12-26T18:29:59Z'))).toBe('2026-12-26')
    expect(dayIn('Asia/Kolkata', new Date('2026-12-26T18:30:00Z'))).toBe('2026-12-27')
  })
  test('is that of UTC until their time zone is known, or when it can’t be understood', () => {
    expect(dayIn(null, lateEvening)).toBe('2026-12-26')
    expect(dayIn('Nowhere/Land', lateEvening)).toBe('2026-12-26')
  })
})
