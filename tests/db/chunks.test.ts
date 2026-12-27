import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { direction } from '../helpers/vectors'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

let owner: Person
let second: Person
let series: string
let episode: string
let otherSeries: string
let otherEpisode: string
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  series = (await createSeries(owner)).id
  episode = await createEpisode(owner, series, [100])
  otherSeries = (await createSeries(owner)).id
  otherEpisode = await createEpisode(owner, otherSeries, [100])
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const transcribed = async (episodeId = episode) => {
  must(
    await admin.rpc('replace_transcript', {
      p_owner_id: owner.id,
      p_episode_id: episodeId,
      p_segments: [{ start_seconds: 1, end_seconds: 2, text: 'A line' }],
    }),
  )
  return must(await admin.from('transcript_segments').select('created_at').eq('episode_id', episodeId).single())
    .created_at
}
const chunk = (start: number, angle: number, text = `From ${start}`) => ({
  start_seconds: start,
  end_seconds: start + 60,
  text,
  embedding: direction(angle),
})
const replace = (at: string, chunks: unknown[], { ownerId = owner.id, episodeId = episode, client = admin } = {}) =>
  client.rpc('replace_chunks', {
    p_owner_id: ownerId,
    p_episode_id: episodeId,
    p_transcript_at: at,
    p_chunks: chunks as never,
  })
const starts = async (episodeId = episode) =>
  must(
    await admin.from('transcript_chunks').select('start_seconds').eq('episode_id', episodeId).order('start_seconds'),
  ).map((row) => row.start_seconds)
const match = (client: Client, seriesId = series, limit = 8) =>
  client.rpc('match_chunks', {
    p_series_id: seriesId,
    p_embedding: JSON.stringify(direction(0)),
    p_limit: limit,
  })

let at: string
beforeEach(async () => {
  at = await transcribed()
})

test('the nearest pieces of this series come first, with how far they are', async () => {
  must(await replace(at, [chunk(0, 90), chunk(60, 10), chunk(120, 45)]))
  must(await replace(await transcribed(otherEpisode), [chunk(5, 0)], { episodeId: otherEpisode }))
  const found = must(await match(owner.client))
  expect(found.map((one) => one.start_seconds)).toEqual([60, 120, 0])
  expect(found[0]).toMatchObject({ episode_id: episode, end_seconds: 120, text: 'From 60' })
  expect(found.map((one) => one.distance)).toEqual([
    expect.closeTo(1 - Math.cos((10 * Math.PI) / 180), 4),
    expect.closeTo(1 - Math.cos((45 * Math.PI) / 180), 4),
    expect.closeTo(1, 4),
  ])
  expect(must(await match(owner.client, series, 1))).toHaveLength(1)
})

test('nobody else finds anything, reads a piece, or puts one there', async () => {
  must(await replace(at, [chunk(0, 0)]))
  expect(must(await match(second.client))).toEqual([])
  expect((await match(signedOut())).error?.code).toBe('42501')
  for (const client of [owner.client, second.client, signedOut()])
    expect((await replace(at, [chunk(1, 0)], { client })).error?.code).toBe('42501')
  // The script working for someone else.
  expect((await replace(at, [chunk(1, 0)], { ownerId: second.id })).error?.code).toBe('42501')
  expect(await starts()).toEqual([0])
})

test('new pieces replace the old ones, and a new transcript takes them along', async () => {
  must(await replace(at, [chunk(0, 0), chunk(60, 0)]))
  must(await replace(at, [chunk(30, 0)]))
  expect(await starts()).toEqual([30])
  await transcribed()
  expect(await starts()).toEqual([])
})

test('pieces of a transcript that was replaced meanwhile are refused', async () => {
  await transcribed()
  expect((await replace(at, [chunk(0, 0)])).error?.code).toBe('55000')
  expect(await starts()).toEqual([])
})

test('a vector of another size changes nothing', async () => {
  must(await replace(at, [chunk(0, 0)]))
  expect((await replace(at, [{ ...chunk(9, 0), embedding: [1, 2, 3] }])).error).toBeTruthy()
  expect(await starts()).toEqual([0])
})
