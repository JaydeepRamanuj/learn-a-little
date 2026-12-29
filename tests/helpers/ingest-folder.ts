import { copyFileSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import { storage } from '@/lib/storage'
import { ingest, type IngestOptions } from '../../scripts/ingest/run'
import { admin, createPerson, createSeries, must, removePerson, type Person } from '../db/helpers'
import { makeBusyVideo, makeVideo } from './media'

/** Compressing the busy video gives about 0.3 MB, so this needs several parts, and the first two lengths are too long. */
export const SPLIT = { limit: 200_000, firstPart: 20, shortestPart: 5 }

/** For tests of the laptop script: a person with a series, an empty folder for each test, and videos to put in it. */
export function ingestFolder() {
  const here = {} as {
    person: Person
    series: { id: string; slug: string }
    folder: string
    /** 2 seconds. */
    small: string
    /** 22 seconds, and large for its length. */
    busy: string
    busyBytes: number
    /** Puts a copy in the folder. */
    put: (name: string, from?: string) => void
    /** What the script keeps in the system's folder for temporary files. Other programs use that too. */
    temporaryFiles: () => string[]
  }
  // Making videos smaller takes long on a busy machine.
  vi.setConfig({ testTimeout: 60_000 })
  let made: string
  let temporary: string

  async function clearUp() {
    must(await admin.from('series').delete().eq('owner_id', here.person.id).select())
    const waiting = must(await admin.from('storage_deletions').select('storage_id').eq('owner_id', here.person.id))
    await Promise.all(waiting.map((row) => storage.remove(row.storage_id)))
    must(await admin.from('storage_deletions').delete().eq('owner_id', here.person.id).select())
  }

  beforeAll(async () => {
    made = mkdtempSync(join(tmpdir(), 'ingest-made-'))
    here.person = await createPerson('laptop')
    here.small = makeVideo(made, { name: 'small.mp4', seconds: 2 })
    here.busy = makeBusyVideo(made, 'busy.mp4', 22)
    here.busyBytes = statSync(here.busy).size
    here.put = (name, from = here.small) => copyFileSync(from, join(here.folder, name))
    here.temporaryFiles = () =>
      readdirSync(temporary, { recursive: true, encoding: 'utf8' }).filter((name) => name.startsWith('learn-a-little-'))
  })
  beforeEach(async () => {
    here.folder = mkdtempSync(join(tmpdir(), 'ingest-'))
    temporary = mkdtempSync(join(tmpdir(), 'ingest-temporary-'))
    vi.stubEnv('TMPDIR', temporary)
    here.series = await createSeries(here.person, 'Agents')
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    const left = here.temporaryFiles()
    for (const path of [here.folder, temporary]) rmSync(path, { recursive: true, force: true })
    await clearUp()
    // Whatever happened, nothing is left behind.
    expect(left).toEqual([])
  })
  afterAll(async () => {
    await removePerson(here.person)
    rmSync(made, { recursive: true, force: true })
  })

  const run = (options: Partial<IngestOptions> = {}) =>
    ingest({ folder: here.folder, ownerId: here.person.id, seriesId: here.series.id, say: () => {}, ...options })
  const results = async (options?: Partial<IngestOptions>) =>
    (await run(options)).map(({ name, result }) => [name, result])
  const episodes = async () =>
    must(
      await admin
        .from('episodes')
        .select(
          'id, title, kind, duration_seconds, poster_storage_id, episode_parts (part_index, storage_id, bytes, duration_seconds)',
        )
        .eq('series_id', here.series.id)
        .order('position')
        .order('part_index', { referencedTable: 'episode_parts' }),
    )
  return Object.assign(here, { run, results, episodes })
}
