import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { admin, createEpisode, createPerson, createSeries, must, removePerson, type Person } from './helpers'

let owner: Person
let second: Person
let seriesId: string
let episodeId: string
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  seriesId = (await createSeries(owner)).id
})
beforeEach(async () => {
  episodeId = await createEpisode(owner, seriesId, [60, 40])
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString()
const save = (position: number, recordedAt: string, complete?: boolean, person = owner) =>
  person.client.rpc('save_progress', {
    p_episode_id: episodeId,
    p_position: position,
    p_recorded_at: recordedAt,
    ...(complete === undefined ? {} : { p_complete: complete }),
  })
const saved = async () => must(await admin.from('progress').select().eq('episode_id', episodeId))[0]

describe('save_progress', () => {
  test('a newer position replaces an older one', async () => {
    must(await save(10, ago(20)))
    must(await save(35.5, ago(10)))
    expect(await saved()).toMatchObject({ position_seconds: 35.5, owner_id: owner.id, completed_at: null })
  })

  test('an old tab waking up does not overwrite where the phone left off', async () => {
    must(await save(50, ago(10)))
    must(await save(5, ago(600), true))
    expect(await saved()).toMatchObject({ position_seconds: 50, completed_at: null })
  })

  test('a position outside the episode is moved to its nearest end', async () => {
    must(await save(-5, ago(20)))
    expect((await saved())!.position_seconds).toBe(0)
    must(await save(5000, ago(10)))
    expect((await saved())!.position_seconds).toBe(100)
  })

  test('a time far in the future is refused, because it would block every later save', async () => {
    must(await save(10, ago(10)))
    expect((await save(20, ago(-6 * 60))).error).not.toBeNull()
    expect((await saved())!.position_seconds).toBe(10)
    // A clock that is slightly ahead is normal.
    must(await save(30, ago(-4 * 60)))
    expect((await saved())!.position_seconds).toBe(30)
  })

  test('a missing position is refused, not saved as the beginning', async () => {
    must(await save(40, ago(10)))
    expect((await save(null as never, ago(5))).error).not.toBeNull()
    expect((await save(20, null as never)).error).not.toBeNull()
    expect((await saved())!.position_seconds).toBe(40)
  })

  test('a finished episode stays finished when it is watched again', async () => {
    must(await save(95, ago(30), true))
    const first = (await saved())!.completed_at
    expect(first).not.toBeNull()
    must(await save(10, ago(20)))
    must(await save(92, ago(15), true))
    expect(await saved()).toMatchObject({ position_seconds: 92, completed_at: first })
  })

  test('"Mark as not finished" clears it', async () => {
    must(await save(95, ago(30), true))
    must(await save(95, ago(20), false))
    expect((await saved())!.completed_at).toBeNull()
  })

  test("someone else can't save progress on an episode they can't see", async () => {
    expect((await save(10, ago(10), undefined, second)).error?.code).toBe('42501')
    expect(await saved()).toBeUndefined()
  })
})

describe('watching in two places', () => {
  const from = (tab: string, position: number, known: string | null, complete?: boolean, recordedAt = ago(0)) =>
    owner.client.rpc('save_progress', {
      p_episode_id: episodeId,
      p_position: position,
      p_recorded_at: recordedAt,
      p_complete: complete,
      p_tab: tab,
      p_known: known ?? undefined,
    })
  const laptop = randomUUID()
  const phone = randomUUID()

  test('a tab that knows nothing of the newer place is told it, and changes nothing', async () => {
    expect(must(await from(laptop, 10, null))).toEqual([])
    const known = (await saved())!.recorded_at
    expect(must(await from(phone, 60, known))).toEqual([])
    const newer = await saved()
    // The laptop wakes up and plays on: its save is the newest, but it comes from an old place.
    expect(must(await from(laptop, 11, null))).toEqual([
      { position_seconds: 60, recorded_at: newer!.recorded_at, finished: false },
    ])
    expect(await saved()).toEqual(newer)
    // Now it knows, and may go on from there.
    expect(must(await from(laptop, 61, newer!.recorded_at))).toEqual([])
    expect(await saved()).toMatchObject({ position_seconds: 61 })
  })

  test('a tab doesn’t stand in its own way when the answer to a save was lost', async () => {
    must(await from(laptop, 10, null, undefined, ago(5)))
    expect(must(await from(laptop, 20, null))).toEqual([])
    expect(must(await from(laptop, 15, null, undefined, ago(3)))).toEqual([])
    expect(await saved()).toMatchObject({ position_seconds: 20 })
  })

  test('finishing from an old place counts, but keeps the newer place', async () => {
    must(await from(phone, 60, null))
    expect(must(await from(laptop, 10, null, true))).toMatchObject([{ position_seconds: 60, finished: true }])
    expect((await saved())!.completed_at).not.toBeNull()
    expect(must(await from(laptop, 10, null, false))).toMatchObject([{ finished: false }])
    // Said before the phone went on: that is over.
    expect(must(await from(laptop, 10, null, true, ago(60)))).toMatchObject([{ finished: false }])
    expect(await saved()).toMatchObject({ position_seconds: 60, completed_at: null })
  })

  test('someone else learns nothing about the place', async () => {
    must(await from(phone, 60, null))
    const { data, error } = await second.client.rpc('save_progress', {
      p_episode_id: episodeId,
      p_position: 1,
      p_recorded_at: ago(0),
      p_tab: laptop,
    })
    expect([data, error?.code]).toEqual([null, '42501'])
  })
})

describe('log_watch', () => {
  const log = (day: string, seconds: number, person = owner) =>
    person.client.rpc('log_watch', { p_episode_id: episodeId, p_day: day, p_seconds: seconds })
  const logged = async () =>
    must(await admin.from('watch_log').select('day, seconds_watched').eq('episode_id', episodeId).order('day'))

  test('adds up within a day and keeps days apart', async () => {
    // At the same time, as when a tab closes while a save is on its way.
    for (const result of await Promise.all([log('2026-01-05', 10), log('2026-01-05', 2.5), log('2026-01-06', 7)]))
      must(result)
    expect(await logged()).toEqual([
      { day: '2026-01-05', seconds_watched: 12.5 },
      { day: '2026-01-06', seconds_watched: 7 },
    ])
  })

  test('refuses negative time, more than a day, and days that have not come yet', async () => {
    expect((await log('2026-01-05', -1)).error).not.toBeNull()
    expect((await log('2026-01-05', 86_401)).error).not.toBeNull()
    expect((await log('2999-01-01', 5)).error).not.toBeNull()
    expect(await logged()).toEqual([])
  })

  test("someone else can't log time on an episode they can't see", async () => {
    expect((await log('2026-01-05', 5, second)).error?.code).toBe('42501')
  })
})

describe('user_settings', () => {
  beforeAll(async () => void must(await admin.from('user_settings').delete().eq('owner_id', second.id).select()))
  test('nobody can make themselves the owner of the app', async () => {
    const table = second.client.from('user_settings')
    expect((await table.insert({ is_owner: true })).error?.code).toBe('42501')
    must(await table.insert({ timezone: 'Asia/Kolkata' }).select())
    expect((await table.update({ is_owner: true }).eq('owner_id', second.id)).error?.code).toBe('42501')
    must(await table.update({ playback_speed: 1.5 }).eq('owner_id', second.id).select())
    expect(must(await admin.from('user_settings').select().eq('owner_id', second.id).single())).toMatchObject({
      is_owner: false,
      playback_speed: 1.5,
    })
  })
})
