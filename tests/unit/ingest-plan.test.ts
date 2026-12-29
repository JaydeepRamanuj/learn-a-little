import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { mediaIn, partLengths, stillGood, stepsFor, table } from '../../scripts/ingest/plan'
import { loadState, saveState, STATE_FILE } from '../../scripts/ingest/state'

test('files go in the order a person would count them, and what can’t be played is left out by name', () => {
  expect(
    mediaIn(['10 - Ten.mp4', '2 - Two.MP4', '.hidden.mp4', '._2 - Two.mp4', 'notes.pdf', '1.m4a', 'old.avi']),
  ).toEqual({
    media: ['1.m4a', '2 - Two.MP4', '10 - Ten.mp4'],
    others: ['notes.pdf', 'old.avi'],
  })
})

describe('what happens to a file', () => {
  const file = { name: 'a.mp4', bytes: 100, hasPicture: true }
  test('at the limit it goes as it is, over it is made smaller', () => {
    expect(stepsFor(file, 100)).toEqual({ kind: 'video', convert: false })
    expect(stepsFor({ ...file, bytes: 101 }, 100)).toEqual({ kind: 'video', convert: true })
  })
  test('what is inside decides, not the name', () => {
    expect(stepsFor({ ...file, hasPicture: false }, 100)).toEqual({ kind: 'audio', convert: true })
    expect(stepsFor({ ...file, name: 'a.m4a' }, 100)).toEqual({ kind: 'video', convert: true })
    expect(stepsFor({ name: 'a.mp3', bytes: 1, hasPicture: false }, 100)).toEqual({ kind: 'audio', convert: false })
  })
})

test('part lengths shrink to 70% each time and never go under the shortest', () => {
  const lengths = partLengths(600, 30)
  expect(lengths.slice(0, 3)).toEqual([600, 420, 294])
  expect(lengths.at(-1)).toBeGreaterThanOrEqual(30)
  expect(lengths.at(-1)! * 0.7).toBeLessThan(30)
  expect(partLengths(20, 30)).toEqual([])
})

test('parts sent earlier count only while the file is cut in the same way', () => {
  const sent = [{ storageId: 'a', bytes: 10, seconds: 5 }]
  expect(
    stillGood(sent, [
      { bytes: 10, seconds: 5.001 },
      { bytes: 7, seconds: 3 },
    ]),
  ).toEqual(sent)
  expect(stillGood(sent, [{ bytes: 11, seconds: 5 }])).toEqual([])
  expect(stillGood([...sent, ...sent], [{ bytes: 10, seconds: 5 }])).toEqual([])
})

test('the table lines up', () => {
  expect(
    table([
      { name: 'a.mp4', result: 'uploaded', note: '3 parts' },
      { name: 'longer.mp4', result: 'failed', note: 'Damaged' },
    ]),
  ).toBe('uploaded  a.mp4       3 parts\nfailed    longer.mp4  Damaged')
})

describe('the state file', () => {
  let folder: string
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'state-'))))
  afterEach(() => rm(folder, { recursive: true }))
  const state = {
    version: 1 as const,
    files: {
      'ध्यान "1".mp4': { size: 1, modified: 2, seriesId: 's', parts: [{ storageId: 'x', bytes: 1, seconds: 2 }] },
    },
  }

  test('comes back as it was, and leaves nothing beside it', async () => {
    expect(await loadState(folder)).toEqual({ state: { version: 1, files: {} }, damaged: false })
    await saveState(folder, state)
    expect(await loadState(folder)).toEqual({ state, damaged: false })
    expect(await readdir(folder)).toEqual([STATE_FILE])
  })

  test('a damaged one is kept beside the new one, not trusted', async () => {
    await writeFile(join(folder, STATE_FILE), '{"version":1,"fil')
    expect(await loadState(folder)).toEqual({ state: { version: 1, files: {} }, damaged: true })
    expect(await readFile(join(folder, `${STATE_FILE}.damaged`), 'utf8')).toContain('"fil')
  })
})
