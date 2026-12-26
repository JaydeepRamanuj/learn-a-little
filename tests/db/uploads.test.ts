import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { AssetNotFoundError, storage, type AssetKind } from '@/lib/storage'
import { confirmUpload, createUpload, processDueDeletions } from '@/server/uploads'
import { makeAudio, makeImage, makeVideo } from '../helpers/media'
import { admin, createPerson, createSeries, must, removePerson, type Person } from './helpers'

let owner: Person
let second: Person
let folder: string
let video: string

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'uploads-'))
  video = makeVideo(folder)
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
afterAll(async () => {
  // Leaves nothing in .local-storage either.
  for (const person of [owner, second]) {
    if (!person) continue
    await admin.auth.admin.deleteUser(person.id)
    await makeDue(person.id)
    await processDueDeletions(person.id)
  }
  rmSync(folder, { recursive: true, force: true })
})

const pendingRows = async (ownerId: string) =>
  must(await admin.from('storage_deletions').select().eq('owner_id', ownerId).order('created_at'))
const makeDue = async (ownerId: string) =>
  must(
    await admin
      .from('storage_deletions')
      .update({ not_before: new Date(Date.now() - 1000).toISOString() })
      .eq('owner_id', ownerId)
      .select(),
  )

/** Asks for a ticket and sends the file. */
async function upload(person: Person, path = video, kind: AssetKind = 'video', contentType = 'video/mp4') {
  const ticket = await createUpload(person.id, { kind, contentType, bytes: 1000 })
  if (!ticket.ok) throw new Error(ticket.message)
  await storage.uploadFile({ path, kind, storageId: ticket.data.storageId })
  return ticket.data.storageId
}

const saveEpisode = async (person: Person, seriesId: string, storageId: string) => {
  const asset = await confirmUpload(person.id, storageId, 'video')
  if (!asset.ok) throw new Error(asset.message)
  return person.client.rpc('create_episode', {
    p_series_id: seriesId,
    p_title: 'An episode',
    p_kind: 'video',
    p_parts: [{ storage_id: storageId, duration_seconds: asset.data.durationSeconds, bytes: asset.data.bytes }],
  })
}

const isStored = (storageId: string) =>
  storage.confirmUpload(storageId).then(
    () => true,
    (error) => {
      if (error instanceof AssetNotFoundError) return false
      throw error
    },
  )

describe('asking to upload', () => {
  test('remembers the file for a day, for the person who asked', async () => {
    const person = await createPerson('asks')
    try {
      const ticket = await createUpload(person.id, { kind: 'video', contentType: 'video/mp4', bytes: 1000 })
      const rows = await pendingRows(person.id)
      expect(rows.map((row) => row.storage_id)).toEqual([ticket.ok && ticket.data.storageId])
      const hours = (Date.parse(rows[0]!.not_before) - Date.now()) / 3_600_000
      expect(hours).toBeGreaterThan(23.9)
      expect(hours).toBeLessThan(24.1)
    } finally {
      await removePerson(person)
    }
  })

  test('says why a file can’t be added, and remembers nothing', async () => {
    const person = await createPerson('refused')
    try {
      expect(await createUpload(person.id, { kind: 'video', contentType: 'video/mp4', bytes: 100_000_001 })).toEqual({
        ok: false,
        message: 'This video is over 100 MB, which is the most that can be stored.',
      })
      expect((await createUpload(person.id, { kind: 'video', contentType: 'text/html', bytes: 1 })).ok).toBe(false)
      expect(await pendingRows(person.id)).toEqual([])
    } finally {
      await removePerson(person)
    }
  })
})

describe('saving what was uploaded', () => {
  test('takes the size and length from storage, and the file is kept', async () => {
    const series = await createSeries(owner)
    const storageId = await upload(owner)
    const id = must(await saveEpisode(owner, series.id, storageId))
    const part = must(await admin.from('episode_parts').select().eq('episode_id', id).single())
    // The ticket was for 1000 bytes.
    expect(part.bytes).toBeGreaterThan(1000)
    expect(part.duration_seconds).toBeCloseTo(2, 1)

    await makeDue(owner.id).catch(() => null)
    await processDueDeletions(owner.id)
    expect(await isStored(storageId)).toBe(true)
  })

  test('refuses another person’s upload', async () => {
    const storageId = await upload(owner)
    expect(await confirmUpload(second.id, storageId, 'video')).toEqual({ ok: false, message: expect.any(String) })
    expect((await confirmUpload(owner.id, storageId, 'video')).ok).toBe(true)
  })

  test('refuses a file that already belongs to an episode', async () => {
    const series = await createSeries(owner)
    const storageId = await upload(owner)
    must(await saveEpisode(owner, series.id, storageId))
    expect((await confirmUpload(owner.id, storageId, 'video')).ok).toBe(false)
    expect((await confirmUpload(second.id, storageId, 'video')).ok).toBe(false)
  })

  test('refuses an upload that never arrived, came too late, or is another kind of file', async () => {
    const never = await createUpload(owner.id, { kind: 'video', contentType: 'video/mp4', bytes: 1000 })
    expect(await confirmUpload(owner.id, never.ok ? never.data.storageId : '', 'video')).toEqual({
      ok: false,
      message: "This file didn't finish uploading. Try it again.",
    })
    const sound = await upload(owner, makeAudio(folder), 'audio', 'audio/mp4')
    expect((await confirmUpload(owner.id, sound, 'video')).ok).toBe(false)
    const picture = await upload(second, makeImage(folder), 'image', 'image/png')
    await makeDue(second.id)
    expect((await confirmUpload(second.id, picture, 'image')).ok).toBe(false)
  })
})

describe('files that nothing points to', () => {
  test('an upload that is never saved goes once its day has passed, and not before', async () => {
    const storageId = await upload(second)
    await processDueDeletions(second.id)
    expect(await isStored(storageId)).toBe(true)
    await makeDue(second.id)
    await processDueDeletions(second.id)
    expect(await isStored(storageId)).toBe(false)
    expect(await pendingRows(second.id)).toEqual([])
  })

  test('deleting a series deletes its files', async () => {
    const series = await createSeries(second)
    const storageId = await upload(second)
    must(await saveEpisode(second, series.id, storageId))
    must(await second.client.from('series').delete().eq('id', series.id).select())
    expect(await isStored(storageId)).toBe(true)
    expect((await processDueDeletions(second.id)).deleted).toBeGreaterThan(0)
    expect(await isStored(storageId)).toBe(false)
  })

  test('one person’s clean-up leaves another’s alone', async () => {
    const person = await createPerson('bystander')
    try {
      const storageId = await upload(person)
      await makeDue(person.id)
      await processDueDeletions(second.id)
      expect(await isStored(storageId)).toBe(true)
      await processDueDeletions(person.id)
      expect(await isStored(storageId)).toBe(false)
    } finally {
      await removePerson(person)
    }
  })

  test('a failure is written down, doesn’t stop the others, and is tried again', async () => {
    const person = await createPerson('failure')
    try {
      const [bad, good] = [await upload(person), await upload(person)]
      await makeDue(person.id)
      const remove = storage.remove
      const spy = vi.spyOn(storage, 'remove').mockImplementation(async (id) => {
        if (id === bad) throw new Error('The provider is away')
        return remove(id)
      })
      expect(await processDueDeletions(person.id)).toEqual({ deleted: 1, failed: 1 })
      spy.mockRestore()
      expect(await isStored(good)).toBe(false)
      expect(await pendingRows(person.id)).toMatchObject([
        { storage_id: bad, attempts: 1, last_error: 'The provider is away' },
      ])
      expect(await processDueDeletions(person.id)).toEqual({ deleted: 1, failed: 0 })
      expect(await isStored(bad)).toBe(false)
    } finally {
      await removePerson(person)
    }
  })

  test('a file that is already gone counts as deleted', async () => {
    const person = await createPerson('gone')
    try {
      must(
        await admin
          .from('storage_deletions')
          .insert({
            storage_id: `local/${randomUUID()}.mp4`,
            owner_id: person.id,
            not_before: new Date(0).toISOString(),
          })
          .select(),
      )
      expect(await processDueDeletions(person.id)).toEqual({ deleted: 1, failed: 0 })
    } finally {
      await removePerson(person)
    }
  })
})
