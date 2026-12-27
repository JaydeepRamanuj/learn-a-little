import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { getTranscript } from '@/server/transcript'
import { admin, createEpisode, createPerson, createSeries, must, removePerson, signedOut, type Person } from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))

let owner: Person
let second: Person
let episode: string
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  episode = await createEpisode(owner, (await createSeries(owner)).id, [100])
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const line = (start: number, text = `Line at ${start}`, end = start + 1) => ({
  start_seconds: start,
  end_seconds: end,
  text,
})
const replace = (lines: unknown[], ownerId = owner.id) =>
  admin.rpc('replace_transcript', { p_owner_id: ownerId, p_episode_id: episode, p_segments: lines as never })
const read = async (client = owner.client) => {
  request.client = client
  const result = await getTranscript(episode)
  if (!result.ok) throw new Error(result.message)
  return result.data
}

test('a new transcript replaces the old one as a whole, and comes back in order', async () => {
  must(await replace([line(5), line(1), line(3)]))
  expect(await read()).toEqual([
    { start: 1, end: 2, text: 'Line at 1' },
    { start: 3, end: 4, text: 'Line at 3' },
    { start: 5, end: 6, text: 'Line at 5' },
  ])
  must(await replace([line(2.5)]))
  expect((await read()).map((one) => one.start)).toEqual([2.5])
})

test.each([
  ['a line that ends before it starts', [line(1), line(9, 'x', 8)]],
  ['a line without words', [line(1), line(9, '  ')]],
  ['a time before the beginning', [line(-1)]],
  ['no lines at all', []],
])('%s changes nothing', async (_, lines) => {
  must(await replace([line(7)]))
  expect((await replace(lines)).error).toBeTruthy()
  expect((await read()).map((one) => one.start)).toEqual([7])
})

test('two runs at once leave one transcript, not both', async () => {
  const lines = Array.from({ length: 300 }, (_, index) => line(index))
  await Promise.all([replace(lines).then(must), replace(lines).then(must), replace(lines).then(must)])
  expect(await read()).toHaveLength(300)
})

test('a transcript longer than one answer of the database comes whole', async () => {
  const lines = Array.from({ length: 2345 }, (_, index) => line(index))
  must(await replace(lines))
  const all = await read()
  expect(all).toHaveLength(2345)
  expect(all.map((one) => one.start)).toEqual(lines.map((one) => one.start_seconds))
})

test('nobody else can read, write or replace it', async () => {
  must(await replace([line(7)]))
  expect(await read(second.client)).toEqual([])
  for (const client of [owner.client, second.client, signedOut()])
    expect(
      (await client.rpc('replace_transcript', { p_owner_id: owner.id, p_episode_id: episode, p_segments: [line(1)] }))
        .error?.code,
    ).toBe('42501')
  // The script working for someone else.
  expect((await replace([line(1)], second.id)).error?.code).toBe('42501')
  expect((await read()).map((one) => one.start)).toEqual([7])
})

test('deleting the episode takes its transcript along', async () => {
  const other = await createEpisode(owner, (await createSeries(owner)).id)
  must(await admin.rpc('replace_transcript', { p_owner_id: owner.id, p_episode_id: other, p_segments: [line(1)] }))
  must(await owner.client.from('episodes').delete().eq('id', other).select('id'))
  expect(must(await admin.from('transcript_segments').select('id').eq('episode_id', other))).toEqual([])
})
