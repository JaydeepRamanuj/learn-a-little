import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { USUAL } from '@/lib/prefs'
import { POST } from '@/app/api/progress/route'
import { currentSettings } from '@/server/person'
import { getSeries, listSeries } from '@/server/library'
import { noticeTimeZone, saveSpeed, saveTimeZone } from '@/server/settings'
import { freshParts } from '@/server/episodes'
import { getEpisode } from '@/server/watch'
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
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/server', () => ({ after: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
const as = (client: Client) => void (request.client = client)

let owner: Person
let second: Person
let seriesId: string
let slug: string
let first: string
let next: string

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('series').delete().eq('owner_id', owner.id).select())
  // Only the owner of the app can make a series.
  must(await admin.from('user_settings').upsert({ owner_id: owner.id, is_owner: true }).select())
  ;({ id: seriesId, slug } = await createSeries(owner, 'Agents'))
  first = await createEpisode(owner, seriesId, [60, 40], 'Tools')
  next = await createEpisode(owner, seriesId, [30], 'Memory')
  must(await admin.from('user_settings').delete().in('owner_id', [owner.id, second.id]).select())
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/progress', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
const save = (rest: object = {}) => post({ episodeId: first, position: 42, age: 0, watched: 10, ...rest })
const progressOf = async (person = owner) =>
  must(await admin.from('progress').select().eq('episode_id', first).eq('owner_id', person.id))
const watchedOf = async (person = owner) =>
  must(await admin.from('watch_log').select('day, seconds_watched').eq('owner_id', person.id).order('day'))

describe('saving a place', () => {
  test('keeps the place and the time spent', async () => {
    expect((await save()).status).toBe(204)
    expect((await save({ position: 50, watched: 8 })).status).toBe(204)
    expect(await progressOf()).toMatchObject([{ position_seconds: 50, completed_at: null }])
    expect(await watchedOf()).toMatchObject([{ seconds_watched: 18 }])
  })

  test('time counts for the person’s own day', async () => {
    // One of these is always on another day than the server, whatever the time is now.
    for (const [timezone, offset] of [
      ['Pacific/Kiritimati', 14],
      ['Etc/GMT+12', -12],
    ] as const) {
      must(await admin.from('user_settings').upsert({ owner_id: owner.id, timezone }).select())
      await save()
      const day = new Date(Date.now() + offset * 3_600_000).toISOString().slice(0, 10)
      expect((await watchedOf()).map((row) => row.day)).toContain(day)
    }
  })

  test('a tab that wakes up doesn’t undo what was watched elsewhere since', async () => {
    await save({ position: 70 })
    expect((await save({ position: 12, age: 3_600_000, watched: 0 })).status).toBe(204)
    expect(await progressOf()).toMatchObject([{ position_seconds: 70 }])
  })

  test('a tab that plays on from an old place gets the newer one as its answer', async () => {
    const [laptop, phone] = [randomUUID(), randomUUID()]
    await save({ position: 10, tab: laptop, known: null })
    const { recordedAt } = (await getEpisode(first))!
    await save({ position: 70, tab: phone, known: recordedAt })
    const answer = await save({ position: 11, tab: laptop, known: null })
    expect(answer.status).toBe(409)
    const place = await answer.json()
    expect(place).toEqual({ position: 70, finished: false, recordedAt: (await getEpisode(first))!.recordedAt })
    expect(await progressOf()).toMatchObject([{ position_seconds: 70 }])
    expect((await save({ position: 71, tab: laptop, known: place.recordedAt })).status).toBe(204)
    // The time was spent all the same.
    expect(await watchedOf()).toMatchObject([{ seconds_watched: 40 }])
  })

  test('an episode is finished, stays finished when watched again, and can be made unfinished', async () => {
    await save({ position: 90, complete: true })
    const [finished] = await progressOf()
    expect(finished!.completed_at).not.toBeNull()
    await save({ position: 5 })
    expect(await progressOf()).toMatchObject([{ position_seconds: 5, completed_at: finished!.completed_at }])
    await save({ position: 5, complete: false })
    expect(await progressOf()).toMatchObject([{ completed_at: null }])
  })

  test('nothing is written to the log when no time was spent', async () => {
    await save({ watched: 0 })
    expect(await watchedOf()).toEqual([])
  })

  test('nonsense is refused', async () => {
    for (const wrong of [
      { episodeId: 'x' },
      { position: -1 },
      { position: 'a' },
      { age: -5 },
      { watched: -1 },
      { watched: 90_000 },
      { complete: 'yes' },
      { tab: 'x' },
      { known: 'yesterday' },
    ])
      expect((await save(wrong)).status, JSON.stringify(wrong)).toBe(400)
    expect((await post('not json')).status).toBe(400)
    expect(await progressOf()).toEqual([])
  })

  test('someone else can’t save a place in it, and a visitor can’t at all', async () => {
    as(second.client)
    expect((await save()).status).toBe(404)
    as(signedOut())
    expect((await save()).status).toBe(401)
    expect(await progressOf()).toEqual([])
    expect(await progressOf(second)).toEqual([])
    expect(await watchedOf(second)).toEqual([])
  })
})

describe('opening an episode', () => {
  test('gives its files in order, its place among the others, and how far it is', async () => {
    await save({ position: 61.5 })
    const episode = (await getEpisode(first))!
    expect(episode).toMatchObject({
      id: first,
      title: 'Tools',
      kind: 'video',
      duration: 100,
      position: 61.5,
      finished: false,
      number: 1,
      count: 2,
      next: { id: next, title: 'Memory' },
      series: { id: seriesId, slug, title: 'Agents' },
    })
    expect(episode.parts).toEqual([
      { index: 0, startSeconds: 0, durationSeconds: 60, bytes: 1000, url: expect.stringContaining('signature=') },
      { index: 1, startSeconds: 60, durationSeconds: 40, bytes: 1000, url: expect.stringContaining('signature=') },
    ])
    expect(await getEpisode(next)).toMatchObject({ number: 2, next: null, position: 0 })
  })

  test('someone else, a visitor and a wrong address find nothing, and get no file', async () => {
    expect(await getEpisode('nonsense')).toBeNull()
    for (const client of [second.client, signedOut()]) {
      as(client)
      expect(await getEpisode(first)).toBeNull()
      expect(await freshParts(first)).toMatchObject({ ok: false })
    }
  })

  test('new addresses for the same files can be had after a failure', async () => {
    const parts = await freshParts(first)
    expect(parts).toEqual({ ok: true, data: (await getEpisode(first))!.parts })
  })
})

test('the library knows how far everything is, for the person looking', async () => {
  await save({ position: 100, complete: true })
  const [series] = await listSeries()
  expect(series).toMatchObject({ title: 'Agents', onlyAudio: false })
  expect(series!.episodes).toMatchObject([
    { id: first, title: 'Tools', finished: true, position: 100, duration: 100, recordedAt: expect.any(String) },
    { id: next, title: 'Memory', finished: false, position: 0, recordedAt: null },
  ])
  expect((await getSeries(slug))!.episodes[0]).toMatchObject({ finished: true, recordedAt: expect.any(String) })
})

describe('settings', () => {
  test('are the usual ones until something is changed', async () => {
    expect(await currentSettings()).toEqual({
      timeZone: null,
      speed: 1,
      pauseWhileTyping: false,
      weeklyGoalMinutes: 90,
      prefs: USUAL,
      displayName: '',
      avatar: null,
    })
  })

  test('the speed is remembered, and only one that exists', async () => {
    expect(await saveSpeed(1.5)).toMatchObject({ ok: true })
    expect(await saveSpeed(1.75)).toMatchObject({ ok: true })
    expect(await saveSpeed(3)).toMatchObject({ ok: false })
    expect(await currentSettings()).toMatchObject({ speed: 1.75 })
  })

  test('the time zone is noticed once, and not changed by travelling', async () => {
    await noticeTimeZone('Nowhere/Land')
    expect(await currentSettings()).toMatchObject({ timeZone: null })
    await noticeTimeZone('Asia/Kolkata')
    await noticeTimeZone('Europe/Paris')
    expect(await currentSettings()).toMatchObject({ timeZone: 'Asia/Kolkata' })
  })

  test('the time zone can be changed by hand, and then stays', async () => {
    await noticeTimeZone('Asia/Kolkata')
    expect(await saveTimeZone('Europe/Paris')).toMatchObject({ ok: true })
    expect(await saveTimeZone('Nowhere/Land')).toMatchObject({ ok: false })
    await noticeTimeZone('Asia/Kolkata')
    expect(await currentSettings()).toMatchObject({ timeZone: 'Europe/Paris' })
    as(second.client)
    expect(await saveTimeZone('Asia/Tokyo')).toMatchObject({ ok: true })
    as(owner.client)
    expect(await currentSettings()).toMatchObject({ timeZone: 'Europe/Paris' })
  })

  test('nothing claims to be saved when the settings couldn’t be made', async () => {
    const from = owner.client.from.bind(owner.client)
    const spy = vi
      .spyOn(owner.client, 'from')
      .mockImplementation(((name: 'user_settings') =>
        Object.assign(from(name), { upsert: async () => ({ error: new Error('no') }) })) as never)
    expect(await saveTimeZone('Asia/Tokyo')).toMatchObject({ ok: false })
    expect(await saveSpeed(2)).toMatchObject({ ok: false })
    spy.mockRestore()
  })

  test('noticing the time zone leaves the owner the owner', async () => {
    must(await admin.from('user_settings').insert({ owner_id: owner.id, is_owner: true }).select())
    await noticeTimeZone('Asia/Kolkata')
    expect(must(await admin.from('user_settings').select().eq('owner_id', owner.id).single())).toMatchObject({
      is_owner: true,
      timezone: 'Asia/Kolkata',
    })
  })

  test('a visitor can’t save any', async () => {
    as(signedOut())
    expect(await saveSpeed(2)).toMatchObject({ ok: false })
    expect(await noticeTimeZone('Asia/Kolkata')).toMatchObject({ ok: false })
    expect(await saveTimeZone('Asia/Kolkata')).toMatchObject({ ok: false })
  })
})
