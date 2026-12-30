import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { discover, PAGE } from '@/server/discover'
import { admin, createEpisode, createGuest, createSeries, must, removePerson, type Person } from './helpers'

/** Discover lists what others shared with everyone, the most recently shared first, in pages. */
const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))

let sharer: Person
let looker: Person
let username: string
const ids: string[] = []

beforeAll(async () => {
  ;[sharer, looker] = await Promise.all([createGuest('many'), createGuest('looker')])
  username = must(await admin.from('profiles').select('username').eq('owner_id', sharer.id).single()).username
  for (let index = 0; index < PAGE + 1; index++) {
    const series = await createSeries(sharer, index === 0 ? 'Glaciers of the north' : `Series ${index}`)
    ids.push(series.id)
    must(await sharer.client.from('series').update({ visibility: 'public' }).eq('id', series.id).select('id'))
  }
  await createEpisode(sharer, ids[0]!, [600, 30])
  await createEpisode(sharer, ids[0]!, [90])
  // Not public: never listed.
  await createSeries(sharer, 'Glaciers, private')
})
afterAll(async () => {
  await removePerson(sharer)
  await removePerson(looker)
})

test('shows 24 at a time, the most recently shared first, and says when there are more', async () => {
  request.client = looker.client
  const first = await discover({ query: username })
  expect(first.series).toHaveLength(PAGE)
  expect(first.more).toBe(true)
  expect(first.series.map(({ id }) => id)).toEqual(ids.toReversed().slice(0, PAGE))
  const second = await discover({ query: username, page: 1 })
  expect(second).toEqual({ series: [expect.objectContaining({ id: ids[0] })], more: false })
})

test('finds by words of the title and the username together, and counts episodes and their length', async () => {
  request.client = looker.client
  const { series } = await discover({ query: `GLACIERS ${username.slice(0, 8)}` })
  expect(series).toEqual([
    {
      ...{ id: ids[0], slug: expect.any(String), title: 'Glaciers of the north', username },
      // Without a picture of its own, it has its drawing.
      ...{ episodes: 2, duration: 720, coverUrl: null },
    },
  ])
  expect((await discover({ query: 'glaciers private' })).series).toEqual([])
})

test('leaves out the series of whoever is looking', async () => {
  request.client = sharer.client
  expect((await discover({ query: username })).series).toEqual([])
})

test('a series of an account the admin turned off is no longer found or watched, until it is on again', async () => {
  request.client = looker.client
  const off = async (at: string | null) =>
    must(await admin.from('profiles').update({ disabled_at: at }).eq('owner_id', sharer.id).select('owner_id'))
  await off(new Date().toISOString())
  try {
    expect((await discover({ query: username })).series).toEqual([])
    expect(must(await looker.client.rpc('can_view_series', { series_id: ids[0]! }))).toBe(false)
    expect(must(await looker.client.from('episodes').select('id').eq('series_id', ids[0]!))).toEqual([])
  } finally {
    await off(null)
  }
  expect((await discover({ query: username })).series).toHaveLength(PAGE)
})
