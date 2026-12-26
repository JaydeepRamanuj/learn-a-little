import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { AssetNotFoundError, storage, type AssetKind } from '@/lib/storage'
import { getSeries } from '@/server/library'
import { addMaterial, changeMaterial, deleteMaterial } from '@/server/materials'
import { createUpload, processDueDeletions } from '@/server/uploads'
import { getEpisode } from '@/server/watch'
import { makeImage, makePdf } from '../helpers/media'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  pendingUpload,
  signedOut,
  type Client,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown, afterwards: [] as Array<() => Promise<unknown>> }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => request.afterwards.push(work) }))
const as = (client: Client) => void (request.client = client)
const runAfterwards = async () => {
  for (const work of request.afterwards.splice(0)) await work()
}

let owner: Person
let second: Person
let folder: string
let series: { id: string; slug: string }
let episode: string
let other: string

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'materials-'))
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('series').delete().eq('owner_id', owner.id).select())
  series = await createSeries(owner, 'Agents')
  episode = await createEpisode(owner, series.id, [60], 'Tools')
  other = await createEpisode(owner, series.id, [30], 'Memory')
})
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

async function upload(person: Person, kind: AssetKind, path: string, contentType: string) {
  const ticket = await createUpload(person.id, { kind, contentType, bytes: 1000 })
  if (!ticket.ok) throw new Error(ticket.message)
  await storage.uploadFile({ path, kind, storageId: ticket.data.storageId })
  return ticket.data.storageId
}
const uploadPdf = (person = owner) => upload(person, 'pdf', makePdf(folder), 'application/pdf')
const isStored = (storageId: string) =>
  storage.confirmUpload(storageId).then(
    () => true,
    (error) => {
      if (error instanceof AssetNotFoundError) return false
      throw error
    },
  )
const rows = async (ownerId = owner.id) =>
  must(await admin.from('materials').select().eq('owner_id', ownerId).order('created_at'))
const link = (rest = {}) => ({
  id: randomUUID(),
  episodeId: episode,
  kind: 'link' as const,
  title: 'A paper',
  url: 'https://example.com/paper',
  ...rest,
})
const refused = { ok: false, message: expect.any(String) }
const fine = { ok: true, data: undefined }

describe('adding', () => {
  test('all four kinds, to an episode or to a series, and each shows where it belongs', async () => {
    const [pdf, image] = [await uploadPdf(), await upload(owner, 'image', makeImage(folder), 'image/png')]
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const
    expect(
      await addMaterial({ id: ids[0], episodeId: episode, kind: 'pdf', title: ' Paper ', storageId: pdf }),
    ).toEqual(fine)
    expect(
      await addMaterial({ id: ids[1], episodeId: other, kind: 'image', title: 'Drawing', storageId: image }),
    ).toEqual(fine)
    expect(await addMaterial(link({ id: ids[2], episodeId: undefined, seriesId: series.id }))).toEqual(fine)
    expect(
      await addMaterial({ id: ids[3], episodeId: episode, kind: 'markdown', title: 'Summary', body: '# Tools\n' }),
    ).toEqual(fine)

    const paper = {
      ...{ id: ids[0], episodeId: episode, kind: 'pdf', title: 'Paper' },
      ...{ url: storage.playbackUrl(pdf), body: null },
    }
    const summary = {
      ...{ id: ids[3], episodeId: episode, kind: 'markdown', title: 'Summary' },
      ...{ url: null, body: '# Tools\n' },
    }
    const site = {
      ...{ id: ids[2], episodeId: null, kind: 'link', title: 'A paper' },
      ...{ url: 'https://example.com/paper', body: null },
    }
    // The episode's own come first, then those of the series.
    expect((await getEpisode(episode))!.materials).toEqual([paper, summary, site])
    // On the series: its own first, then by episode.
    const all = (await getSeries(series.slug))!.materials
    expect(all.map(({ id }) => id)).toEqual([ids[2], ids[0], ids[3], ids[1]])
  })

  test('sending the same again after a lost answer makes no second one', async () => {
    const paper = {
      id: randomUUID(),
      episodeId: episode,
      kind: 'pdf' as const,
      title: 'Paper',
      storageId: await uploadPdf(),
    }
    for (const material of [link(), paper]) {
      expect(await addMaterial(material)).toEqual(fine)
      expect(await addMaterial(material)).toEqual(fine)
    }
    expect(await rows()).toHaveLength(2)
  })

  test.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)//https://example.com',
    'data:text/html,<p>',
    'file:///etc/passwd',
    'example.com',
    '',
  ])('a link to %s is refused, by the database too', async (url) => {
    expect(await addMaterial(link({ url }))).toEqual(refused)
    const { error } = await owner.client
      .from('materials')
      .insert({ episode_id: episode, kind: 'link', title: 'Bad', url })
    expect(error?.code).toBe('23514')
    expect(await rows()).toEqual([])
  })

  test('without a title, without words, or too long is refused', async () => {
    const text = { id: randomUUID(), episodeId: episode, kind: 'markdown' as const, title: 'Summary', body: 'x' }
    for (const wrong of [
      link({ title: '  ' }),
      link({ title: 'x'.repeat(301) }),
      link({ url: `https://example.com/${'x'.repeat(2000)}` }),
      { ...text, body: ' \n' },
      { ...text, body: 'x'.repeat(50_001) },
    ])
      expect(await addMaterial(wrong)).toEqual(refused)
    expect(await rows()).toEqual([])
  })

  test('a file is taken for what it is, not for what it is said to be', async () => {
    const picture = await upload(owner, 'image', makeImage(folder), 'image/png')
    const base = { id: randomUUID(), episodeId: episode, title: 'Paper' }
    expect(await addMaterial({ ...base, kind: 'pdf', storageId: picture })).toEqual(refused)
    const never = await createUpload(owner.id, { kind: 'pdf', contentType: 'application/pdf', bytes: 1000 })
    expect(await addMaterial({ ...base, kind: 'pdf', storageId: never.ok ? never.data.storageId : '' })).toEqual(
      refused,
    )
    expect(await addMaterial({ ...base, kind: 'pdf', storageId: await uploadPdf(second) })).toEqual(refused)
    expect(await rows()).toEqual([])
  })

  test('over 10 MB gets no permission to upload', async () => {
    for (const [kind, contentType, name] of [
      ['pdf', 'application/pdf', 'PDF'],
      ['image', 'image/png', 'picture'],
    ] as const)
      expect(await createUpload(owner.id, { kind, contentType, bytes: 10_000_001 })).toEqual({
        ok: false,
        message: `This ${name} is over 10 MB, which is the most that can be stored.`,
      })
  })
})

describe('the database', () => {
  const row = { kind: 'link', title: 'A paper', url: 'https://example.com' }
  test('wants a series or an episode: not both, and not neither', async () => {
    for (const parents of [{}, { series_id: series.id, episode_id: episode }]) {
      // With the secret key, so that only the rule itself can refuse it.
      expect((await admin.from('materials').insert({ ...row, ...parents, owner_id: owner.id })).error?.code).toBe(
        '23514',
      )
      expect((await owner.client.from('materials').insert({ ...row, ...parents })).error).not.toBeNull()
    }
    expect(await rows()).toEqual([])
  })

  test('wants what belongs to the kind, and nothing else', async () => {
    for (const wrong of [
      { kind: 'link', url: null },
      { kind: 'link', body_md: 'Words' },
      { kind: 'markdown' },
      { kind: 'markdown', url: null },
      { kind: 'pdf', url: null },
      { kind: 'pdf', storage_id: await pendingUpload(owner.id) },
      { kind: 'poem' },
    ])
      expect((await owner.client.from('materials').insert({ ...row, episode_id: episode, ...wrong })).error?.code).toBe(
        '23514',
      )
  })

  test('refuses a file that isn’t the person’s own upload', async () => {
    const theirs = await uploadPdf()
    must(
      await owner.client
        .from('materials')
        .insert({ episode_id: episode, kind: 'pdf', title: 'Paper', storage_id: theirs })
        .select(),
    )
    const mine = await createSeries(second)
    for (const storage_id of [theirs, await pendingUpload(owner.id)])
      expect(
        (await second.client.from('materials').insert({ series_id: mine.id, kind: 'pdf', title: 'Taken', storage_id }))
          .error,
      ).not.toBeNull()
    expect(await rows(second.id)).toEqual([])
  })

  test('refuses someone who puts the owner’s episode beside a series of their own', async () => {
    const mine = await createSeries(second)
    const { error } = await second.client.from('materials').insert({ ...row, series_id: mine.id, episode_id: episode })
    expect(error).not.toBeNull()
    expect((await second.client.from('materials').insert({ ...row, episode_id: episode })).error?.code).toBe('42501')
    expect((await second.client.from('materials').insert({ ...row, series_id: series.id })).error?.code).toBe('42501')
  })

  test('keeps a material where it is, with its owner, kind and file', async () => {
    const mine = link()
    await addMaterial(mine)
    for (const change of [
      { episode_id: other },
      { episode_id: null, series_id: series.id },
      { owner_id: second.id },
      { kind: 'pdf' },
      { storage_id: 'x' },
    ])
      expect((await owner.client.from('materials').update(change).eq('id', mine.id)).error?.code).toBe('42501')
  })
})

describe('changing and deleting', () => {
  test('a text and a link can be changed', async () => {
    const [site, text] = [
      link(),
      { id: randomUUID(), seriesId: series.id, kind: 'markdown' as const, title: 'Summary', body: 'Old' },
    ]
    await addMaterial(site)
    await addMaterial(text)
    expect(await changeMaterial({ id: site.id, kind: 'link', title: 'New', url: 'http://example.com' })).toEqual(fine)
    expect(await changeMaterial({ id: text.id, kind: 'markdown', title: 'New', body: 'New\n' })).toEqual(fine)
    expect(await rows()).toMatchObject([
      { title: 'New', url: 'http://example.com' },
      { title: 'New', body_md: 'New\n' },
    ])
    expect(await changeMaterial({ id: site.id, kind: 'link', title: 'New', url: 'javascript:1' })).toEqual(refused)
    // Said to be something it isn't.
    expect(await changeMaterial({ id: site.id, kind: 'markdown', title: 'New', body: 'Words' })).toEqual(refused)
  })

  test('deleting one deletes its file at once', async () => {
    const storageId = await uploadPdf()
    const id = randomUUID()
    await addMaterial({ id, episodeId: episode, kind: 'pdf', title: 'Paper', storageId })
    expect(await deleteMaterial(id)).toEqual(fine)
    await runAfterwards()
    expect(await isStored(storageId)).toBe(false)
    expect(await deleteMaterial(id)).toEqual(refused)
  })

  test('deleting the episode deletes the files beside it', async () => {
    const storageId = await uploadPdf()
    await addMaterial({ id: randomUUID(), episodeId: episode, kind: 'pdf', title: 'Paper', storageId })
    must(await owner.client.from('episodes').delete().eq('id', episode).select())
    await processDueDeletions(owner.id)
    expect(await isStored(storageId)).toBe(false)
  })
})

test('someone else, or nobody, can do nothing with them', async () => {
  const mine = link()
  await addMaterial(mine)
  const before = await rows()
  for (const client of [second.client, signedOut()]) {
    as(client)
    expect(await addMaterial(link())).toEqual(refused)
    // The answer to a repeated request must not say that the id exists.
    expect(await addMaterial(mine)).toEqual(refused)
    expect(await addMaterial(link({ episodeId: undefined, seriesId: series.id }))).toEqual(refused)
    expect(await changeMaterial({ id: mine.id, kind: 'link', title: 'Taken', url: mine.url })).toEqual(refused)
    expect(await deleteMaterial(mine.id)).toEqual(refused)
  }
  expect(await rows()).toEqual(before)
})
