import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { AssetNotFoundError, storage, type AssetKind } from '@/lib/storage'
import { deleteEpisode, renameEpisode, reorderEpisodes, saveEpisode, saveOrigin } from '@/server/episodes'
import { getSeries, listSeries } from '@/server/library'
import { createSeries, deleteSeries, reorderSeries, updateSeries } from '@/server/series'
import { createUpload, processDueDeletions } from '@/server/uploads'
import { makeAudio, makeImage, makeVideo } from '../helpers/media'
import { admin, createPerson, must, removePerson, signedOut, type Client, type Person } from './helpers'

// The actions run as they do in the app, except that the session comes from here instead of a cookie.
const request = vi.hoisted(() => ({ client: null as unknown, afterwards: [] as Array<() => Promise<unknown>> }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => request.afterwards.push(work) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const as = (client: Client) => void (request.client = client)
const runAfterwards = async () => {
  for (const work of request.afterwards.splice(0)) await work()
}

let owner: Person
let second: Person
let folder: string
let video: string

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'library-'))
  video = makeVideo(folder)
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
beforeEach(() => as(owner.client))
afterAll(async () => {
  for (const person of [owner, second]) {
    if (!person) continue
    await admin.auth.admin.deleteUser(person.id)
    await admin
      .from('storage_deletions')
      .update({ not_before: new Date(0).toISOString() })
      .eq('owner_id', person.id)
    await processDueDeletions(person.id)
  }
  rmSync(folder, { recursive: true, force: true })
})

async function good<T>(result: Promise<{ ok: true; data: T } | { ok: false; message: string }>): Promise<T> {
  const answer = await result
  if (!answer.ok) throw new Error(answer.message)
  return answer.data
}
const refused = { ok: false, message: expect.any(String) }

async function upload(person: Person, path = video, kind: AssetKind = 'video', contentType = 'video/mp4') {
  const ticket = await good(createUpload(person.id, { kind, contentType, bytes: 1000 }))
  await storage.uploadFile({ path, kind, storageId: ticket.storageId })
  return ticket.storageId
}
const isStored = (storageId: string) =>
  storage.confirmUpload(storageId).then(
    () => true,
    (error) => {
      if (error instanceof AssetNotFoundError) return false
      throw error
    },
  )
const addEpisode = async (seriesId: string, title: string, before?: string) =>
  (await good(saveEpisode({ seriesId, title, kind: 'video', storageIds: [await upload(owner)], before }))).id
const titles = async (slug: string) => (await getSeries(slug))!.episodes.map((episode) => episode.title)

describe('series', () => {
  test('get an address from their title with an ending, unique across everyone', async () => {
    const title = `Agents ${randomUUID()}`
    const first = await good(createSeries({ title, description: ' About agents ' }))
    const again = await good(createSeries({ title, description: '' }))
    const name = title.toLowerCase().replace(' ', '-')
    expect(first.slug).toMatch(new RegExp(`^${name}-[a-z2-9]{4}$`))
    expect(again.slug).toMatch(new RegExp(`^${name}-[a-z2-9]{4}$`))
    expect(again.slug).not.toBe(first.slug)
    expect(await getSeries(first.slug)).toMatchObject({ title, description: 'About agents', episodes: [] })
    // Someone else with the same title gets another address, and can't take this one.
    as(second.client)
    expect((await good(createSeries({ title, description: '' }))).slug).not.toBe(first.slug)
    const taken = await second.client.from('series').insert({ title, slug: first.slug })
    expect(taken.error?.code).toBe('23505')
  })

  test('made at the same moment with the same title all get their own address', async () => {
    const title = `Together ${randomUUID()}`
    const made = await Promise.all([1, 2, 3, 4].map(() => good(createSeries({ title, description: '' }))))
    expect(new Set(made.map((one) => one.slug)).size).toBe(4)
  })

  test('without Latin letters in the title still get an address', async () => {
    expect((await good(createSeries({ title: 'इतिहास', description: '' }))).slug).toMatch(/^series-[a-z2-9]{4}$/)
  })

  test('keep their address when renamed', async () => {
    const { id, slug } = await good(createSeries({ title: 'Old name', description: '' }))
    await good(updateSeries({ id, title: 'New name', description: 'More' }))
    expect(await getSeries(slug)).toMatchObject({ title: 'New name', description: 'More' })
  })

  test('need a title that isn’t too long', async () => {
    expect(await createSeries({ title: '   ', description: '' })).toEqual({
      ok: false,
      message: 'Give the series a title.',
    })
    expect(await createSeries({ title: 'x'.repeat(301), description: '' })).toEqual(refused)
    expect(await createSeries({ title: 'Fine', description: 'x'.repeat(5001) })).toEqual(refused)
  })

  test('are listed in the order chosen', async () => {
    const person = await createPerson('orders')
    try {
      as(person.client)
      const ids: string[] = []
      for (const title of ['A', 'B', 'C']) ids.push((await good(createSeries({ title, description: '' }))).id)
      await good(reorderSeries([ids[2]!, ids[0]!, ids[1]!]))
      expect((await listSeries()).map((one) => one.title)).toEqual(['C', 'A', 'B'])
      expect(await reorderSeries([ids[0]!, ids[1]!])).toEqual(refused)
      expect(await reorderSeries(['not an id'])).toEqual(refused)
      expect((await listSeries()).map((one) => one.title)).toEqual(['C', 'A', 'B'])
    } finally {
      await removePerson(person)
    }
  })

  test('take their files with them when deleted', async () => {
    const { id, slug } = await good(createSeries({ title: 'To delete', description: '' }))
    const storageId = await upload(owner)
    const posterStorageId = await upload(owner, makeImage(folder, 'p.jpg'), 'image', 'image/jpeg')
    await good(saveEpisode({ seriesId: id, title: 'One', kind: 'video', storageIds: [storageId], posterStorageId }))
    expect((await getSeries(slug))!.episodes[0]!.posterUrl).toBeTruthy()
    await expect(deleteSeries(id)).rejects.toThrow('redirect /')
    expect(await getSeries(slug)).toBeNull()
    await runAfterwards()
    expect([await isStored(storageId), await isStored(posterStorageId)]).toEqual([false, false])
  })
})

describe('episodes', () => {
  test('take their length from the stored file, and stand in the order asked for', async () => {
    const { id, slug } = await good(createSeries({ title: 'Ordered', description: '' }))
    const third = await addEpisode(id, 'Three')
    const first = await addEpisode(id, 'One', third)
    await addEpisode(id, 'Two', third)
    expect(await titles(slug)).toEqual(['One', 'Two', 'Three'])
    expect((await getSeries(slug))!.episodes[0]!.duration).toBeCloseTo(2, 1)

    await good(reorderEpisodes({ seriesId: id, ids: [third, first].concat(await idOf('Two')) }))
    expect(await titles(slug)).toEqual(['Three', 'One', 'Two'])
    expect(await reorderEpisodes({ seriesId: id, ids: [third, first] })).toEqual(refused)
    expect(await titles(slug)).toEqual(['Three', 'One', 'Two'])

    async function idOf(title: string) {
      return (await getSeries(slug))!.episodes.find((episode) => episode.title === title)!.id
    }
  })

  test('go last when the one they should come before is gone', async () => {
    const { id, slug } = await good(createSeries({ title: 'Gone', description: '' }))
    await addEpisode(id, 'One')
    await addEpisode(id, 'Two', randomUUID())
    expect(await titles(slug)).toEqual(['One', 'Two'])
  })

  test('saving the same upload twice, after a lost answer, gives one episode', async () => {
    const { id, slug } = await good(createSeries({ title: 'Twice', description: '' }))
    const input = { seriesId: id, title: 'Only one', kind: 'video' as const, storageIds: [await upload(owner)] }
    const saved = await good(saveEpisode(input))
    expect(await good(saveEpisode(input))).toEqual(saved)
    expect(await titles(slug)).toEqual(['Only one'])
  })

  test('are saved without a picture when the picture is no good', async () => {
    const { id, slug } = await good(createSeries({ title: 'No picture', description: '' }))
    const never = await good(createUpload(owner.id, { kind: 'image', contentType: 'image/jpeg', bytes: 10 }))
    await good(
      saveEpisode({
        seriesId: id,
        title: 'Plain',
        kind: 'video',
        storageIds: [await upload(owner)],
        posterStorageId: never.storageId,
      }),
    )
    expect((await getSeries(slug))!.episodes).toMatchObject([{ title: 'Plain', posterUrl: null }])
  })

  test('are refused when the file is another kind, someone else’s, or never arrived', async () => {
    const { id, slug } = await good(createSeries({ title: 'Refused', description: '' }))
    const save = (storageId: string) =>
      saveEpisode({ seriesId: id, title: 'No', kind: 'video', storageIds: [storageId] })
    expect(await save(await upload(owner, makeAudio(folder), 'audio', 'audio/mp4'))).toEqual(refused)
    expect(await save(await upload(second))).toEqual(refused)
    expect(await save('made/up')).toEqual(refused)
    expect(await titles(slug)).toEqual([])
  })

  test('made smaller in parts are saved once, with the parts in order and their lengths added up', async () => {
    const { id, slug } = await good(createSeries({ title: 'In parts', description: '' }))
    const parts = [await upload(owner), await upload(owner, makeVideo(folder, { name: 'three.mp4', seconds: 3 }))]
    const input = { seriesId: id, title: 'Long one', kind: 'video' as const, storageIds: parts }
    const episode = await good(saveEpisode(input))
    // A lost answer, and the same parts sent again, still give one episode.
    expect(await good(saveEpisode(input))).toEqual(episode)
    expect((await getSeries(slug))!.episodes).toMatchObject([{ title: 'Long one', duration: expect.closeTo(5, 1) }])
    const rows = must(
      await admin
        .from('episode_parts')
        .select('storage_id, start_seconds')
        .eq('episode_id', episode.id)
        .order('part_index'),
    )
    expect(rows.map((row) => row.storage_id)).toEqual(parts)
    expect(Number(rows[1]!.start_seconds)).toBeCloseTo(2, 1)
  })

  test('in parts are refused whole when one part is someone else’s, another kind, or never arrived', async () => {
    const { id, slug } = await good(createSeries({ title: 'Mixed parts', description: '' }))
    const mine = await upload(owner)
    const save = (storageIds: string[]) => saveEpisode({ seriesId: id, title: 'No', kind: 'video', storageIds })
    expect(await save([mine, await upload(second)])).toEqual(refused)
    expect(await save([mine, await upload(owner, makeAudio(folder), 'audio', 'audio/mp4')])).toEqual(refused)
    expect(await save([mine, 'made/up'])).toEqual(refused)
    expect(await save([mine, mine])).toEqual(refused)
    expect(await save([])).toEqual(refused)
    expect(await titles(slug)).toEqual([])
    // My own part wasn't taken by any of these: it can still become an episode.
    await good(save([mine]))
  })

  test('can be renamed and deleted, and the file goes too', async () => {
    const { id, slug } = await good(createSeries({ title: 'Changing', description: '' }))
    const storageId = await upload(owner)
    const episode = await good(saveEpisode({ seriesId: id, title: 'Before', kind: 'video', storageIds: [storageId] }))
    await good(renameEpisode({ id: episode.id, title: ' After ' }))
    expect(await titles(slug)).toEqual(['After'])
    expect(await renameEpisode({ id: episode.id, title: ' ' })).toEqual(refused)
    await good(deleteEpisode(episode.id))
    expect(await titles(slug)).toEqual([])
    await runAfterwards()
    expect(await isStored(storageId)).toBe(false)
    expect(await deleteEpisode(episode.id)).toEqual(refused)
  })
})

describe('where an episode came from', () => {
  const origin = {
    googleAccount: 'Account 1',
    notebookUrl: 'https://example.com/notebook',
    prompt: 'Explain it\nslowly',
    generatedAt: '2026-12-20',
  }

  test('is saved, changed and emptied', async () => {
    const { id, slug } = await good(createSeries({ title: 'Origins', description: '' }))
    const episodeId = await addEpisode(id, 'One')
    const saved = async () => (await getSeries(slug))!.episodes[0]!.origin
    expect(await saved()).toEqual({ googleAccount: '', notebookUrl: '', prompt: '', generatedAt: '' })
    await good(saveOrigin({ episodeId, ...origin, wholeSeries: false }))
    expect(await saved()).toEqual(origin)
    await good(saveOrigin({ episodeId, ...origin, notebookUrl: '', generatedAt: '', wholeSeries: false }))
    expect(await saved()).toEqual({ ...origin, notebookUrl: '', generatedAt: '' })
  })

  test('can be given to the whole series, and to no other', async () => {
    const { id, slug } = await good(createSeries({ title: 'Whole', description: '' }))
    const other = await good(createSeries({ title: 'Other', description: '' }))
    const episodeId = await addEpisode(id, 'One')
    await addEpisode(id, 'Two')
    await addEpisode(other.id, 'Elsewhere')
    await good(saveOrigin({ episodeId, ...origin, wholeSeries: true }))
    expect((await getSeries(slug))!.episodes.map((episode) => episode.origin)).toEqual([origin, origin])
    expect((await getSeries(other.slug))!.episodes[0]!.origin.prompt).toBe('')
  })

  test('takes only web links and real dates', async () => {
    const { id } = await good(createSeries({ title: 'Links', description: '' }))
    const input = { episodeId: await addEpisode(id, 'One'), ...origin, wholeSeries: false }
    for (const notebookUrl of ['javascript:alert(1)', 'example.com', 'ftp://example.com'])
      expect(await saveOrigin({ ...input, notebookUrl })).toEqual({
        ok: false,
        message: 'Use a full link to the notebook, starting with https://',
      })
    expect(await saveOrigin({ ...input, generatedAt: '2026-02-31' })).toEqual({
      ok: false,
      message: "This date doesn't exist.",
    })
  })
})

describe('someone else', () => {
  test('can’t see or change anything, and a signed-out visitor can’t either', async () => {
    const title = `Private ${randomUUID()}`
    const { id, slug } = await good(createSeries({ title, description: '' }))
    const episodeId = await addEpisode(id, 'Mine')
    const storageId = await upload(second)

    for (const client of [second.client, signedOut()]) {
      as(client)
      expect(await getSeries(slug)).toBeNull()
      expect((await listSeries()).filter((one) => one.id === id)).toEqual([])
      const attempts = [
        updateSeries({ id, title: 'Taken', description: '' }),
        deleteSeries(id),
        reorderSeries([id]),
        saveEpisode({ seriesId: id, title: 'Slipped in', kind: 'video', storageIds: [storageId] }),
        renameEpisode({ id: episodeId, title: 'Taken' }),
        deleteEpisode(episodeId),
        reorderEpisodes({ seriesId: id, ids: [episodeId] }),
        saveOrigin({ episodeId, googleAccount: 'x', notebookUrl: '', prompt: '', generatedAt: '', wholeSeries: true }),
      ]
      for (const answer of await Promise.all(attempts)) expect(answer).toEqual(refused)
    }
    as(signedOut())
    expect(await createSeries({ title: 'No one’s', description: '' })).toEqual(refused)

    expect(must(await admin.from('series').select().eq('id', id).single()).title).toBe(title)
    expect(must(await admin.from('episodes').select().eq('series_id', id)).map((row) => row.title)).toEqual(['Mine'])
    expect(must(await admin.from('episode_origins').select().eq('episode_id', episodeId))).toEqual([])
  })
})
