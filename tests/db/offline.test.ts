import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import * as capture from '@/app/api/capture/route'
import { GET } from '@/app/api/offline/route'
import * as progress from '@/app/api/progress/route'
import type { DeviceCopy } from '@/lib/offline/copy'
import { getSeries } from '@/server/library'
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

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
const as = (client: Client) => void (request.client = client)

let owner: Person
let second: Person
let slug: string
let episode: string

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  const series = await createSeries(owner, 'Agents')
  slug = series.slug
  episode = await createEpisode(owner, series.id, [60, 40], 'Tools')
  must(
    await admin
      .from('episode_origins')
      .insert({ episode_id: episode, owner_id: owner.id, google_account: 'secret account', prompt: 'secret prompt' })
      .select(),
  )
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('notes').delete().eq('episode_id', episode).select())
  must(await admin.from('progress').delete().eq('episode_id', episode).select())
  must(await admin.from('watch_log').delete().eq('episode_id', episode).select())
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const get = (query: string) => GET(new Request(`http://localhost/api/offline?${query}`))
const read = (query: string) => capture.GET(new Request(`http://localhost/api/capture?${query}`))
const post = (route: typeof capture.POST, body: unknown, query = '') =>
  route(new Request(`http://localhost/api/x${query}`, { method: 'POST', body: JSON.stringify(body) }))
const note = (id: string, body = 'On the train') => ({
  put: { type: 'note', id, episodeId: episode, kind: 'note', at: 5, body, frame: null },
})

describe('what a device gets to keep', () => {
  test('an episode with its files, sizes and notes, and not where it came from', async () => {
    await post(capture.POST, note(randomUUID()))
    const response = await get(`episodes=${episode}`)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const text = await response.text()
    expect(text).not.toContain('secret')
    const [copy] = JSON.parse(text) as DeviceCopy[]
    expect(copy).toMatchObject({
      title: 'Tools',
      number: 1,
      series: { slug },
      captured: [{ body: 'On the train' }],
      isOwn: true,
    })
    expect(copy!.parts).toHaveLength(2)
    const size = copy!.parts.reduce((sum, { bytes }) => sum + bytes, 0)
    expect(size).toBeGreaterThan(0)
    // What the page says before the download starts.
    expect((await getSeries(slug))!.episodes[0]!.bytes).toBe(size)
  })

  test('nothing for someone else, for nobody, or for nonsense', async () => {
    as(second.client)
    expect(await (await get(`episodes=${episode}`)).json()).toEqual([])
    expect(await (await read(`episodes=${episode}`)).json()).toEqual({ items: [], missing: [episode] })
    as(signedOut())
    expect((await get(`episodes=${episode}`)).status).toBe(401)
    expect((await read(`episodes=${episode}`)).status).toBe(401)
    as(owner.client)
    for (const query of ['', 'episodes=', 'episodes=one', `episodes=${episode},x`]) {
      expect((await get(query)).status, query).toBe(400)
      expect((await read(query)).status, query).toBe(400)
    }
  })
})

describe('what comes back from a device', () => {
  test('a note that is sent twice is one note', async () => {
    const id = randomUUID()
    const answers = await Promise.all([post(capture.POST, note(id)), post(capture.POST, note(id))])
    await post(capture.POST, note(id))
    expect(answers.map(({ status }) => status)).toEqual([204, 204])
    expect(await (await read(`episodes=${episode}`)).json()).toMatchObject({
      items: [{ id, body: 'On the train' }],
      missing: [],
    })
  })

  test('isn’t taken for someone else who signed in meanwhile', async () => {
    as(second.client)
    const whose = `?person=${owner.id}`
    // Not "refused", or the device would set it aside.
    expect((await post(capture.POST, note(randomUUID()), whose)).status).toBe(401)
    expect((await post(progress.POST, { episodeId: episode, position: 1, age: 0, watched: 0 }, whose)).status).toBe(401)
    expect((await read(`person=${owner.id}&episodes=${episode}`)).status).toBe(401)
    expect((await get(`person=${owner.id}&episodes=${episode}`)).status).toBe(401)
    as(owner.client)
    expect((await post(capture.POST, note(randomUUID()), whose)).status).toBe(204)
  })

  test('a place whose sender takes long to be recognised doesn’t replace one that arrived after it', async () => {
    const place = (position: number) =>
      post(progress.POST, {
        episodeId: episode,
        position,
        age: 0,
        watched: 0,
        tab: '7f6f4a50-2c0c-4d1e-9f5e-0a6b1c2d3e4f',
      })
    // Only the first request waits before it is told who asks.
    const { client } = owner
    let waits = true
    as({
      ...client,
      from: client.from.bind(client),
      rpc: client.rpc.bind(client),
      auth: {
        getClaims: async () => {
          if (waits) {
            waits = false
            await new Promise((resolve) => setTimeout(resolve, 500))
          }
          return client.auth.getClaims()
        },
      },
    } as unknown as Client)
    const first = place(10)
    await new Promise((resolve) => setTimeout(resolve, 50))
    await Promise.all([first, place(20)])
    expect(
      must(await admin.from('progress').select('position_seconds').eq('episode_id', episode).single()).position_seconds,
    ).toBe(20)
  })

  test('an older place doesn’t replace a newer one, a newer one does, and both count for the week', async () => {
    const hour = 3_600_000
    const place = (position: number, age: number, rest: object = {}) =>
      post(progress.POST, { episodeId: episode, position, age, watched: 10, known: null, ...rest })
    const saved = async () =>
      must(await admin.from('progress').select('position_seconds').eq('episode_id', episode))[0]!.position_seconds
    // On another device, an hour ago.
    await place(50, hour, { tab: randomUUID() })
    expect((await place(20, 2 * hour)).status).toBe(204)
    expect(await saved()).toBe(50)
    expect((await place(80, hour / 2)).status).toBe(204)
    expect(await saved()).toBe(80)
    const watched = must(await admin.from('watch_log').select('seconds_watched').eq('episode_id', episode))
    expect(watched.reduce((sum, { seconds_watched }) => sum + seconds_watched, 0)).toBe(30)
  })
})
