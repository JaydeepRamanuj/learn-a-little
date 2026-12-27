import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { getSeries } from '@/server/library'
import { deleteTag, listTags, renameTag, tagEpisode, untagEpisode } from '@/server/tags'
import { admin, createEpisode, createPerson, createSeries, must, removePerson, signedOut, type Person } from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/server', () => ({ after: () => {} }))

let owner: Person
let second: Person
let series: { id: string; slug: string }
let one: string
let two: string
const refused = { ok: false, message: expect.any(String) }
const fine = { ok: true, data: undefined }

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
beforeEach(async () => {
  request.client = owner.client
  must(await admin.from('series').delete().eq('owner_id', owner.id).select())
  must(await admin.from('tags').delete().in('owner_id', [owner.id, second.id]).select())
  series = await createSeries(owner, 'Agents')
  one = await createEpisode(owner, series.id, [60], 'Tools')
  two = await createEpisode(owner, series.id, [60], 'Memory')
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const tagsOf = async (id: string) => (await getSeries(series.slug))!.episodes.find((e) => e.id === id)!.tags
const names = async (id: string) => (await tagsOf(id)).map((tag) => tag.name)

test('a tag is made by using it, and used again whatever its capitals', async () => {
  expect(await tagEpisode({ episodeId: one, name: '  RAG ' })).toEqual(fine)
  expect(await tagEpisode({ episodeId: two, name: 'rag' })).toEqual(fine)
  expect(await tagEpisode({ episodeId: two, name: 'rag' })).toEqual(fine)
  expect(await tagEpisode({ episodeId: two, name: 'एजेंट' })).toEqual(fine)
  expect(await names(one)).toEqual(['RAG'])
  expect(await names(two)).toEqual(['RAG', 'एजेंट'])
  expect(await listTags()).toEqual([
    { id: expect.any(String), name: 'RAG', episodes: 2 },
    { id: expect.any(String), name: 'एजेंट', episodes: 1 },
  ])
})

test('an empty and a far too long name are refused, by the app and by the database', async () => {
  for (const name of ['', '   ', 'x'.repeat(51)]) {
    expect(await tagEpisode({ episodeId: one, name })).toEqual(refused)
    expect((await owner.client.from('tags').insert({ name })).error?.code).toBe('23514')
  }
  expect((await owner.client.from('tags').insert({ name: ' spaces ' })).error?.code).toBe('23514')
  expect(await listTags()).toEqual([])
})

test('a name is the same however its letters are put together', async () => {
  // One letter with its dot, or a letter and a dot.
  await tagEpisode({ episodeId: one, name: '\u095bरूरी' })
  await tagEpisode({ episodeId: two, name: '\u091c\u093cरूरी' })
  expect(await listTags()).toHaveLength(1)
  must(await owner.client.rpc('tag_episode', { p_episode_id: two, p_name: '\u095bरूरी' }))
  expect(await listTags()).toHaveLength(1)
  expect((await owner.client.from('tags').insert({ name: '\u095bऔर' })).error?.code).toBe('23514')
})

test('two people may have a tag with the same name, and one person may not have it twice', async () => {
  must(await owner.client.from('tags').insert({ name: 'Basics' }).select())
  must(await second.client.from('tags').insert({ name: 'Basics' }).select())
  expect((await owner.client.from('tags').insert({ name: 'BASICS' })).error?.code).toBe('23505')
})

test('taking a tag off one episode leaves the other, and the tag', async () => {
  await tagEpisode({ episodeId: one, name: 'RAG' })
  await tagEpisode({ episodeId: two, name: 'RAG' })
  const [tag] = await tagsOf(one)
  expect(await untagEpisode({ episodeId: one, tagId: tag!.id })).toEqual(fine)
  // Twice is the same as once.
  expect(await untagEpisode({ episodeId: one, tagId: tag!.id })).toEqual(fine)
  expect(await names(one)).toEqual([])
  expect(await names(two)).toEqual(['RAG'])
  await untagEpisode({ episodeId: two, tagId: tag!.id })
  expect(await listTags()).toEqual([{ id: tag!.id, name: 'RAG', episodes: 0 }])
})

test('a new name shows everywhere, may differ only in capitals, and may not be one that exists', async () => {
  await tagEpisode({ episodeId: one, name: 'RAG' })
  await tagEpisode({ episodeId: one, name: 'Tools' })
  const rag = (await tagsOf(one)).find((tag) => tag.name === 'RAG')!
  expect(await renameTag({ id: rag.id, name: 'rag' })).toEqual(fine)
  expect(await renameTag({ id: rag.id, name: ' Retrieval ' })).toEqual(fine)
  expect(await names(one)).toEqual(['Retrieval', 'Tools'])
  const taken = await renameTag({ id: rag.id, name: 'TOOLS' })
  expect(taken).toEqual({ ok: false, message: expect.stringContaining('already') })
  expect(await names(one)).toEqual(['Retrieval', 'Tools'])
})

test('deleting a tag takes it off every episode and deletes no episode', async () => {
  await tagEpisode({ episodeId: one, name: 'RAG' })
  await tagEpisode({ episodeId: two, name: 'RAG' })
  const [tag] = await tagsOf(one)
  expect(await deleteTag(tag!.id)).toEqual(fine)
  expect(await deleteTag(tag!.id)).toEqual(refused)
  expect(await names(one)).toEqual([])
  expect((await getSeries(series.slug))!.episodes).toHaveLength(2)
})

test("someone else can't tag the owner's episode, use, see, rename or delete the owner's tag", async () => {
  await tagEpisode({ episodeId: one, name: 'RAG' })
  const [tag] = await tagsOf(one)
  request.client = second.client
  expect(await tagEpisode({ episodeId: one, name: 'Mine' })).toEqual(refused)
  // Nothing is left behind by the attempt.
  expect(await listTags()).toEqual([])
  expect(await renameTag({ id: tag!.id, name: 'Taken' })).toEqual(refused)
  expect(await deleteTag(tag!.id)).toEqual(refused)
  await untagEpisode({ episodeId: one, tagId: tag!.id })
  // On an episode of their own, but with the owner's tag.
  const theirs = await createEpisode(second, (await createSeries(second)).id)
  const { error } = await second.client.from('episode_tags').insert({ episode_id: theirs, tag_id: tag!.id })
  expect(error?.code).toBe('42501')
  request.client = owner.client
  expect(await names(one)).toEqual(['RAG'])
})

test('a signed-out visitor can do nothing with tags', async () => {
  request.client = signedOut()
  expect(await tagEpisode({ episodeId: one, name: 'RAG' })).toEqual(refused)
  expect(await untagEpisode({ episodeId: one, tagId: randomUUID() })).toEqual(refused)
  expect(await renameTag({ id: randomUUID(), name: 'RAG' })).toEqual(refused)
  expect(await deleteTag(randomUUID())).toEqual(refused)
  expect((await signedOut().rpc('tag_episode', { p_episode_id: one, p_name: 'RAG' })).error?.code).toBe('42501')
})
