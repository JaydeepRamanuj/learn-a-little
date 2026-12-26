import { spawnSync } from 'node:child_process'
import { copyFileSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { STATE_FILE } from '../../scripts/ingest/state'
import { ingestFolder, SPLIT } from '../helpers/ingest-folder'
import { makeAudio } from '../helpers/media'
import { admin, must } from './helpers'

const here = ingestFolder()
const { run, results, episodes } = here

describe('a folder becomes a series', () => {
  test('in natural order, with titles and pictures, whatever the names contain', async () => {
    const names = ['10 - Last.mp4', `2 - It's "quoted" $(touch x) %d; &.mp4`, '1 - ध्यान कैसे काम करता है.mp4', '3 -rf.mp4']
    for (const name of names) here.put(name)
    makeAudio(here.folder, '4 - Talk.m4a')
    writeFileSync(join(here.folder, 'notes.txt'), 'x')
    const before = readFileSync(join(here.folder, names[1]!))
    expect((await results()).every(([, result]) => result === 'uploaded')).toBe(true)
    const all = await episodes()
    expect(all.map((one) => [one.title, one.kind])).toEqual([
      ['ध्यान कैसे काम करता है', 'video'],
      [`It's "quoted" $(touch x) %d; &`, 'video'],
      ['rf', 'video'],
      ['Talk', 'audio'],
      ['Last', 'video'],
    ])
    expect(all.map((one) => !!one.poster_storage_id)).toEqual([true, true, true, false, true])
    expect(all[0]!.duration_seconds).toBeCloseTo(2, 0)
    // Originals are never changed.
    expect(readFileSync(join(here.folder, names[1]!)).equals(before)).toBe(true)
    // Everything that was sent belongs to an episode.
    expect(must(await admin.from('storage_deletions').select().eq('owner_id', here.person.id))).toEqual([])
  })

  test('a file at the limit goes as it is; one byte over is compressed, and the picture never enlarged', async () => {
    here.put('busy.mp4', here.busy)
    expect(await results({ limit: here.busyBytes })).toEqual([['busy.mp4', 'uploaded']])
    expect((await episodes())[0]!.episode_parts).toMatchObject([{ bytes: here.busyBytes }])
    renameSync(join(here.folder, 'busy.mp4'), join(here.folder, 'other.mp4'))
    await run({ limit: here.busyBytes - 1 })
    const [part, ...rest] = (await episodes())[1]!.episode_parts
    expect(rest).toEqual([])
    expect(part!.bytes).toBeLessThan(here.busyBytes * 0.7)
    const file = await fetchStored(part!.storage_id)
    expect(sizeOfPicture(file)).toBe('96x54')
  })

  test('one that is still too large is split until every part fits, and the parts add up', async () => {
    here.put('busy.mp4', here.busy)
    const [row] = await run(SPLIT)
    expect(row).toMatchObject({ result: 'uploaded', note: expect.stringMatching(/\d parts/) })
    const [episode] = await episodes()
    expect(episode!.episode_parts.length).toBeGreaterThan(1)
    for (const part of episode!.episode_parts) expect(part.bytes).toBeLessThanOrEqual(SPLIT.limit)
    expect(Math.abs(episode!.duration_seconds - 22)).toBeLessThan(0.5)
  })

  test('sound that is too large is made smaller and split too', async () => {
    makeAudio(here.folder, 'talk.wav', 40)
    expect(await results({ limit: 300_000, firstPart: 30, shortestPart: 5 })).toEqual([['talk.wav', 'uploaded']])
    const [episode] = await episodes()
    expect(episode).toMatchObject({ kind: 'audio' })
    expect(episode!.episode_parts.length).toBeGreaterThan(1)
    expect(Math.abs(episode!.duration_seconds - 40)).toBeLessThan(0.5)
  })

  test('one that can’t be cut small enough fails with a reason, and so does a damaged one; the others go on', async () => {
    here.put('1.mp4')
    writeFileSync(join(here.folder, '2 broken.mp4'), 'not a video')
    here.put('3 busy.mp4', here.busy)
    here.put('4.mp4')
    const rows = await run({ limit: 40_000, firstPart: 20, shortestPart: 15 })
    expect(rows.map((row) => row.result)).toEqual(['uploaded', 'failed', 'failed', 'uploaded'])
    expect(rows[1]!.note).toMatch(/damaged/)
    expect(rows[2]!.note).toMatch(/15 seconds/)
    expect(await episodes()).toHaveLength(2)
  })
})

test('a dry run says what would happen and changes nothing', async () => {
  here.put('1.mp4')
  here.put('2 busy.mp4', here.busy)
  const rows = await run({ dryRun: true, limit: here.busyBytes - 1 })
  expect(rows.map((row) => row.result)).toEqual(['planned', 'planned'])
  expect(rows[0]!.note).toMatch(/as it is/)
  expect(rows[1]!.note).toMatch(/smaller/)
  expect(await episodes()).toEqual([])
  expect(readdirSync(here.folder).sort()).toEqual(['1.mp4', '2 busy.mp4'])
})

test('nothing secret is in the state file', async () => {
  here.put('1.mp4')
  await run()
  const text = readFileSync(join(here.folder, STATE_FILE), 'utf8')
  for (const secret of [process.env.SUPABASE_SECRET_KEY!, here.person.email, here.person.id, 'signature'])
    expect(text).not.toContain(secret)
})

async function fetchStored(storageId: string) {
  const path = join(here.folder, 'stored.mp4')
  copyFileSync(join(process.cwd(), '.local-storage', storageId.replace('local/', '')), path)
  return path
}
const sizeOfPicture = (path: string) =>
  spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', path],
    {
      encoding: 'utf8',
    },
  ).stdout.trim()
