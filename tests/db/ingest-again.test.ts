import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test, vi } from 'vitest'
import { storage } from '@/lib/storage'
import { STATE_FILE } from '../../scripts/ingest/state'
import { ingestFolder, SPLIT } from '../helpers/ingest-folder'
import { makeVideo } from '../helpers/media'
import { admin, must } from './helpers'

const here = ingestFolder()
const { run, results, episodes } = here
/** Counts what is sent, without changing it. */
const uploads = () => vi.spyOn(storage, 'uploadFile')

describe('running it again', () => {
  test('sends nothing and adds nothing', async () => {
    here.put('1.mp4')
    here.put('2.mp4')
    await run()
    const sent = uploads()
    expect(await results()).toEqual([
      ['1.mp4', 'skipped'],
      ['2.mp4', 'skipped'],
    ])
    expect(sent).not.toHaveBeenCalled()
    expect(await episodes()).toHaveLength(2)
  })

  test('without the state file it goes by title and length, once for each episode', async () => {
    here.put('1 - Intro.mp4')
    await run()
    rmSync(join(here.folder, STATE_FILE))
    // Another file with the same title and length is another episode.
    here.put('2 - Intro.mp4')
    const rows = await run()
    expect(rows.map((row) => row.result)).toEqual(['skipped', 'uploaded'])
    expect(rows[0]!.note).toMatch(/title and length/)
    expect(await episodes()).toHaveLength(2)
    expect(await results()).toEqual([
      ['1 - Intro.mp4', 'skipped'],
      ['2 - Intro.mp4', 'skipped'],
    ])
  })

  test('after stopping halfway it goes on from the first missing part, and puts the episode in its place', async () => {
    here.put('1 - busy.mp4', here.busy)
    here.put('2 - small.mp4')
    const real = storage.uploadFile
    let count = 0
    const sent = uploads().mockImplementation(async (input) => {
      if (++count === 2) throw new TypeError('fetch failed')
      return real(input)
    })
    const rows = await run(SPLIT)
    expect(rows.map((row) => row.result)).toEqual(['failed', 'uploaded'])
    expect(rows[0]!.note).toMatch(/again/)
    expect((await episodes()).map((one) => one.title)).toEqual(['small'])
    const [first] = JSON.parse(readFileSync(join(here.folder, STATE_FILE), 'utf8')).files['1 - busy.mp4'].parts

    sent.mockClear().mockImplementation(real)
    expect(await results(SPLIT)).toEqual([
      ['1 - busy.mp4', 'uploaded'],
      ['2 - small.mp4', 'skipped'],
    ])
    const [episode, other] = await episodes()
    expect([episode!.title, other!.title]).toEqual(['busy', 'small'])
    expect(episode!.episode_parts[0]!.storage_id).toBe(first.storageId)
    // Every part but the first, and the picture.
    expect(sent).toHaveBeenCalledTimes(episode!.episode_parts.length)
  })

  test('a part that waited too long to be used is sent again', async () => {
    here.put('1 - busy.mp4', here.busy)
    const real = storage.uploadFile
    let count = 0
    const sent = uploads().mockImplementation(async (input) => {
      if (++count === 2) throw new TypeError('fetch failed')
      return real(input)
    })
    await run(SPLIT)
    sent.mockImplementation(real)
    const [waiting] = must(
      await admin
        .from('storage_deletions')
        .update({ not_before: new Date().toISOString() })
        .eq('owner_id', here.person.id)
        .select(),
    )
    expect(waiting).toBeDefined()
    expect(await results(SPLIT)).toEqual([['1 - busy.mp4', 'uploaded']])
    const ids = (await episodes())[0]!.episode_parts.map((part) => part.storage_id)
    expect(ids).not.toContain(waiting!.storage_id)
  })

  test('an episode that was saved just before the script stopped is found again', async () => {
    here.put('1 - Intro.mp4')
    await run()
    const state = JSON.parse(readFileSync(join(here.folder, STATE_FILE), 'utf8'))
    delete state.files['1 - Intro.mp4'].episodeId
    writeFileSync(join(here.folder, STATE_FILE), JSON.stringify(state))
    // Renamed in the app meanwhile, so the title no longer helps.
    await admin.from('episodes').update({ title: 'Another title' }).eq('series_id', here.series.id)
    expect(await results()).toEqual([['1 - Intro.mp4', 'skipped']])
    expect(await episodes()).toHaveLength(1)
  })

  test('an episode that was deleted in the app is added again, and a changed file is a new one', async () => {
    here.put('1.mp4')
    await run()
    await admin.from('episodes').delete().eq('series_id', here.series.id)
    expect(await results()).toEqual([['1.mp4', 'uploaded']])
    makeVideo(here.folder, { name: '1.mp4', seconds: 5 })
    expect(await results()).toEqual([['1.mp4', 'uploaded']])
    expect(await episodes()).toHaveLength(2)
  })
})
