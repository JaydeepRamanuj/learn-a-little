import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { makeBusyVideo } from '../helpers/media'

if (!process.env.NEXT_PUBLIC_SUPABASE_URL) process.loadEnvFile('.env.local')
const ready = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'].every(
  (name) => process.env[name],
)

let folder: string
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'live-ingest-'))
  vi.stubEnv('STORAGE_DRIVER', 'cloudinary')
  vi.stubEnv('CLOUDINARY_FOLDER', 'learn-a-little-test')
})
afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(folder, { recursive: true, force: true })
})

// The rows go to local Supabase; only the files are real.
test.skipIf(!ready)(
  'the laptop script splits a video, sends it to Cloudinary, and sends nothing the second time',
  async () => {
    const { admin, createPerson, createSeries, must, removePerson } = await import('../db/helpers')
    const { storage } = await import('@/lib/storage')
    const { ingest } = await import('../../scripts/ingest/run')
    makeBusyVideo(folder, '1 - Busy.mp4', 22)
    const person = await createPerson('live')
    try {
      const series = await createSeries(person)
      const run = () =>
        ingest({
          ...{ folder, ownerId: person.id, seriesId: series.id, say: () => {} },
          ...{ limit: 200_000, firstPart: 20, shortestPart: 5 },
        })
      expect(await run()).toMatchObject([{ result: 'uploaded', note: expect.stringContaining('parts') }])
      const episode = must(
        await admin
          .from('episodes')
          .select('duration_seconds, poster_storage_id, episode_parts (storage_id, bytes)')
          .eq('series_id', series.id)
          .single(),
      )
      expect(episode.poster_storage_id).toMatch(/^image\/learn-a-little-test\//)
      expect(Math.abs(episode.duration_seconds - 22)).toBeLessThan(0.5)
      const answer = await fetch(storage.playbackUrl(episode.episode_parts[1]!.storage_id))
      expect((await answer.arrayBuffer()).byteLength).toBe(episode.episode_parts[1]!.bytes)
      const sent = vi.spyOn(storage, 'uploadFile')
      expect(await run()).toMatchObject([{ result: 'skipped' }])
      expect(sent).not.toHaveBeenCalled()
    } finally {
      await admin.from('series').delete().eq('owner_id', person.id)
      const files = must(await admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id))
      const removed = await Promise.all(files.map((file) => storage.remove(file.storage_id)))
      await removePerson(person)
      expect(removed.every((result) => result === 'deleted')).toBe(true)
    }
  },
)
