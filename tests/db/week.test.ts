import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest'
import { saveWeeklyGoal } from '@/server/settings'
import { secondsThisWeek } from '@/server/week'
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
vi.mock('next/navigation', () => ({ redirect: () => {} }))
const as = (client: Client) => void (request.client = client)

let owner: Person
let second: Person
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  const series = await createSeries(owner)
  const episodes = [await createEpisode(owner, series.id), await createEpisode(owner, series.id)]
  // Monday the 14th of December 2026 to Sunday the 20th, and a day on either side.
  const watched: [episode: number, day: string, seconds: number][] = [
    [0, '2026-12-13', 1000],
    [0, '2026-12-14', 60],
    [1, '2026-12-14', 30.5],
    [0, '2026-12-20', 200],
    [0, '2026-12-21', 7],
  ]
  must(
    await admin
      .from('watch_log')
      .insert(
        watched.map(([episode, day, seconds_watched]) => ({
          owner_id: owner.id,
          episode_id: episodes[episode]!,
          day,
          seconds_watched,
        })),
      )
      .select(),
  )
  must(await admin.from('user_settings').insert({ owner_id: owner.id, timezone: 'Asia/Kolkata' }).select())
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})
afterEach(() => vi.useRealTimers())
const at = (moment: string) => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(moment) })

test('the week goes on until Sunday midnight where the person is, and then begins at nothing', async () => {
  as(owner.client)
  // Kolkata is five and a half hours ahead: Monday begins there while UTC has Sunday evening.
  at('2026-12-20T18:29:59Z')
  expect(await secondsThisWeek()).toBe(290.5)
  at('2026-12-20T18:30:00Z')
  expect(await secondsThisWeek()).toBe(7)
  at('2026-12-13T18:30:00Z')
  expect(await secondsThisWeek()).toBe(290.5)
})

test('someone else’s time doesn’t count', async () => {
  as(second.client)
  at('2026-12-16T12:00:00Z')
  expect(await secondsThisWeek()).toBe(0)
})

test('the goal is kept, also for someone without settings, and only in the steps of the slider', async () => {
  as(second.client)
  expect(await saveWeeklyGoal(150)).toEqual({ ok: true, data: undefined })
  const goal = async () =>
    must(await admin.from('user_settings').select('weekly_goal_minutes').eq('owner_id', second.id).single())
      .weekly_goal_minutes
  expect(await goal()).toBe(150)
  for (const wrong of [0, 15, 100, 315, NaN, '90' as unknown as number])
    expect(await saveWeeklyGoal(wrong)).toMatchObject({ ok: false })
  as(signedOut())
  expect(await saveWeeklyGoal(90)).toMatchObject({ ok: false })
  expect(await goal()).toBe(150)
})
