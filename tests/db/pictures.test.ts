import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { AssetNotFoundError, storage, type AssetKind } from '@/lib/storage'
import { discover } from '@/server/discover'
import { getSeries, listSeries } from '@/server/library'
import { changePicture, removePicture } from '@/server/pictures'
import { createUpload, processDueDeletions } from '@/server/uploads'
import { getEpisode } from '@/server/watch'
import { makeImage, makePdf } from '../helpers/media'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  letIn,
  must,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

/** Pictures of one's own series and episodes: changed, seen by everyone who may watch, removed, and nobody else's. */
const request = vi.hoisted(() => ({ client: null as unknown, afterwards: [] as Array<() => Promise<unknown>> }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => request.afterwards.push(work) }))
const as = (client: Client) => void (request.client = client)
const runAfterwards = async () => {
  for (const work of request.afterwards.splice(0)) await work()
}

let owner: Person
let viewer: Person
let stranger: Person
let folder: string
let series: { id: string; slug: string }
let episode: string

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'pictures-'))
  ;[owner, viewer, stranger] = await Promise.all([
    createPerson('owner'),
    createPerson('viewer'),
    createPerson('stranger'),
  ])
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('series').delete().eq('owner_id', owner.id).select())
  series = await createSeries(owner, 'Rivers')
  episode = await createEpisode(owner, series.id, [60], 'Deltas')
  await letIn(owner, series.id, viewer)
})
afterAll(async () => {
  for (const person of [owner, viewer, stranger]) {
    if (!person) continue
    await admin
      .from('storage_deletions')
      .update({ not_before: new Date(0).toISOString() })
      .eq('owner_id', person.id)
    await processDueDeletions(person.id)
    await removePerson(person)
  }
  rmSync(folder, { recursive: true, force: true })
})

async function upload(person: Person, kind: AssetKind = 'image') {
  const [path, contentType] = kind === 'pdf' ? [makePdf(folder), 'application/pdf'] : [makeImage(folder), 'image/png']
  const ticket = await createUpload(person.id, { kind, contentType, bytes: 1000 })
  if (!ticket.ok) throw new Error(ticket.message)
  await storage.uploadFile({ path, kind, storageId: ticket.data.storageId })
  return ticket.data.storageId
}
const isStored = (storageId: string) =>
  storage.confirmUpload(storageId).then(
    () => true,
    (error) => {
      if (error instanceof AssetNotFoundError) return false
      throw error
    },
  )
const cover = async () =>
  must(await admin.from('series').select('cover_storage_id').eq('id', series.id).single()).cover_storage_id
const poster = async () =>
  must(await admin.from('episodes').select('poster_storage_id').eq('id', episode).single()).poster_storage_id
const fine = { ok: true, data: undefined }
const refused = { ok: false, message: expect.any(String) }

describe('a series', () => {
  test('gets a picture its viewers see too, and a new one deletes the old file', async () => {
    const first = await upload(owner)
    expect(await changePicture({ of: 'series', id: series.id, storageId: first })).toEqual(fine)
    expect(await cover()).toBe(first)
    const url = storage.playbackUrl(first)
    expect((await getSeries(series.slug))!.coverUrl).toBe(url)
    expect((await listSeries()).find(({ id }) => id === series.id)!.coverUrl).toBe(url)
    as(viewer.client)
    expect((await getSeries(series.slug))!.coverUrl).toBe(url)
    expect((await listSeries()).find(({ id }) => id === series.id)!.coverUrl).toBe(url)

    as(owner.client)
    const second = await upload(owner)
    expect(await changePicture({ of: 'series', id: series.id, storageId: second })).toEqual(fine)
    // Sending the same again, after an answer that was lost, is fine.
    expect(await changePicture({ of: 'series', id: series.id, storageId: second })).toEqual(fine)
    await runAfterwards()
    expect(await isStored(first)).toBe(false)
    expect(await isStored(second)).toBe(true)
  })

  test('goes back to its drawing when the picture is removed, and the file is deleted', async () => {
    const picture = await upload(owner)
    await changePicture({ of: 'series', id: series.id, storageId: picture })
    expect(await removePicture({ of: 'series', id: series.id })).toEqual(fine)
    await runAfterwards()
    expect(await cover()).toBeNull()
    expect((await getSeries(series.slug))!.coverUrl).toBeNull()
    expect(await isStored(picture)).toBe(false)
  })

  test('shows its picture in Discover once it is shared with everyone', async () => {
    const picture = await upload(owner)
    await changePicture({ of: 'series', id: series.id, storageId: picture })
    must(await owner.client.from('series').update({ visibility: 'public' }).eq('id', series.id).select('id'))
    const username = must(await admin.from('profiles').select('username').eq('owner_id', owner.id).single()).username
    as(stranger.client)
    const { series: found } = await discover({ query: username })
    expect(found.find(({ id }) => id === series.id)!.coverUrl).toBe(storage.playbackUrl(picture))
  })
})

describe('an episode', () => {
  test('gets a picture its viewers see, and loses it again', async () => {
    const picture = await upload(owner)
    expect(await changePicture({ of: 'episode', id: episode, storageId: picture })).toEqual(fine)
    expect(await poster()).toBe(picture)
    as(viewer.client)
    expect((await getEpisode(episode))!.posterUrl).toBe(storage.playbackUrl(picture))
    as(owner.client)
    expect(await removePicture({ of: 'episode', id: episode })).toEqual(fine)
    await runAfterwards()
    expect(await poster()).toBeNull()
    expect(await isStored(picture)).toBe(false)
  })
})

describe('refused', () => {
  test('for someone who may only watch, or not even that, and nothing changes', async () => {
    const before = await upload(owner)
    await changePicture({ of: 'series', id: series.id, storageId: before })
    for (const person of [viewer, stranger]) {
      as(person.client)
      const theirs = await upload(person)
      expect(await changePicture({ of: 'series', id: series.id, storageId: theirs })).toEqual(refused)
      expect(await changePicture({ of: 'episode', id: episode, storageId: theirs })).toEqual(refused)
      expect(await removePicture({ of: 'series', id: series.id })).toEqual(refused)
    }
    expect(await cover()).toBe(before)
    expect(await poster()).toBeNull()
  })

  test('in the database too, past the server', async () => {
    const theirs = await upload(stranger)
    for (const person of [viewer, stranger]) {
      await person.client.from('series').update({ cover_storage_id: theirs }).eq('id', series.id)
      await person.client.from('episodes').update({ poster_storage_id: theirs }).eq('id', episode)
      await person.client.from('series').update({ cover_storage_id: null }).eq('id', series.id)
    }
    expect(await cover()).toBeNull()
    expect(await poster()).toBeNull()
  })

  test('for a file that is someone else’s upload, or isn’t a picture', async () => {
    const theirs = await upload(stranger)
    expect(await changePicture({ of: 'series', id: series.id, storageId: theirs })).toEqual(refused)
    expect(await changePicture({ of: 'episode', id: episode, storageId: await upload(owner, 'pdf') })).toEqual({
      ok: false,
      message: "This file isn't a picture. Choose another one.",
    })
    expect(await cover()).toBeNull()
    expect(await poster()).toBeNull()
  })

  test('for someone signed out', async () => {
    as(signedOut())
    expect(await changePicture({ of: 'series', id: series.id, storageId: 'local/x.png' })).toEqual(refused)
    expect(await removePicture({ of: 'episode', id: episode })).toEqual(refused)
  })
})
