import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { PlayerState } from '@/components/player/controller'
import { ProgressSaver, type Outcome, type Place, type Save } from '@/lib/progress/saver'

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00Z') }))
afterEach(() => void vi.useRealTimers())

const at = (seconds: number, status: PlayerState['status'] = 'playing', rate = 1): PlayerState => ({
  status,
  seconds,
  duration: 100,
  rate,
})

/** Someone at `seconds`, paused, whose saves arrive unless `answers` says otherwise. */
function open({
  seconds = 0,
  finished = false,
  answers = [] as (Outcome | Promise<Outcome>)[],
  beacons = true,
  stays = false,
} = {}) {
  const saves: Save[] = []
  const beaconed: Save[] = []
  const failing: boolean[] = []
  const finishes: boolean[] = []
  const places: Place[] = []
  const saver: ProgressSaver = new ProgressSaver({
    episodeId: 'episode',
    tab: 'laptop',
    known: null,
    finished,
    state: at(seconds, 'paused'),
    send: async (save) => {
      saves.push(save)
      return answers.shift() ?? 'saved'
    },
    beacon: (save) => {
      if (beacons) beaconed.push(save)
      return beacons
    },
    onFinished: (value) => finishes.push(value),
    onFailing: (value) => failing.push(value),
    onElsewhere: (place) => {
      places.push(place)
      if (stays) return null
      // As the player does: it stops first, and then moves.
      show({ ...here, status: 'paused' })
      show({ ...here, status: 'loading', seconds: place.position })
      return here
    },
  })
  let here = at(seconds, 'paused')
  const show = (next: PlayerState) => saver.follow((here = next))
  /** Real seconds going by while it plays, with a report four times a second, as browsers do. */
  const watch = async (time: number, rate = 1) => {
    if (here.status !== 'playing') show({ ...here, status: 'playing', rate })
    const from = here.seconds
    for (let step = 1; step <= time * 4; step++) {
      await vi.advanceTimersByTimeAsync(250)
      show(at(from + (step / 4) * rate, 'playing', rate))
    }
  }
  const settle = () => vi.advanceTimersByTimeAsync(0)
  return { saver, saves, beaconed, failing, finishes, places, show, watch, settle, here: () => here }
}

test('opening an episode saves nothing', async () => {
  const { saver, saves, beaconed } = open({ seconds: 40 })
  saver.hide()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(await saver.leave()).toBe(false)
  expect([...saves, ...beaconed]).toEqual([])
})

test('while playing, the place is saved every 10 seconds, with the time spent', async () => {
  const { saves, watch } = open({ seconds: 20 })
  await watch(9.75)
  expect(saves).toEqual([])
  await watch(11)
  expect(saves.map((save) => save.position)).toEqual([30, 40])
  expect(saves[0]).toEqual({ episodeId: 'episode', tab: 'laptop', known: null, position: 30, age: 0, watched: 10 })
  expect(saves[1]!.watched).toBeCloseTo(10)
})

test('pausing saves at once, and staying paused saves no more', async () => {
  const { saves, watch, show, here, settle } = open()
  await watch(3)
  show({ ...here(), status: 'paused' })
  await settle()
  expect(saves).toEqual([{ episodeId: 'episode', tab: 'laptop', known: null, position: 3, age: 0, watched: 3 }])
  await vi.advanceTimersByTimeAsync(60_000)
  expect(saves).toHaveLength(1)
})

test('several quick seeks are one save, of the last place', async () => {
  const { saves, show } = open()
  for (const seconds of [10, 40, 25]) {
    show(at(seconds, 'paused'))
    await vi.advanceTimersByTimeAsync(100)
  }
  expect(saves).toEqual([])
  await vi.advanceTimersByTimeAsync(1000)
  expect(saves).toHaveLength(1)
  expect(saves[0]).toMatchObject({ position: 25, watched: 0 })
})

test('at double speed the real time counts, not the video time', async () => {
  const { saves, watch, show, here, settle } = open()
  await watch(5, 2)
  show({ ...here(), status: 'paused' })
  await settle()
  expect(saves[0]).toMatchObject({ position: 10, watched: 5 })
})

test('time spent waiting for the network, or with the laptop asleep, is not time spent learning', async () => {
  const { saver, saves, watch, show, here } = open()
  await watch(2)
  show({ ...here(), status: 'loading' })
  await vi.advanceTimersByTimeAsync(5000)
  show({ ...here(), status: 'playing' })
  await watch(1)
  await vi.advanceTimersByTimeAsync(3_600_000)
  show(at(3.2))
  await saver.leave()
  expect(saves.reduce((sum, save) => sum + save.watched, 0)).toBeCloseTo(3.2)
})

test('a phone that reports rarely in the background still counts everything it played', async () => {
  const { saver, saves, show } = open()
  show(at(0))
  await vi.advanceTimersByTimeAsync(40_000)
  show(at(40))
  await saver.leave()
  expect(saves.reduce((sum, save) => sum + save.watched, 0)).toBeCloseTo(40)
})

test('hiding the page saves on the way out, and only what is new', async () => {
  const { saver, saves, beaconed, watch } = open()
  await watch(12)
  saver.hide()
  saver.hide()
  expect(saves).toHaveLength(1)
  expect(beaconed).toEqual([{ episodeId: 'episode', tab: 'laptop', known: null, position: 12, age: 0, watched: 2 }])
})

test('when the browser refuses to save on the way out, nothing is lost', async () => {
  const { saver, saves, watch } = open({ beacons: false })
  await watch(4)
  saver.hide()
  await saver.leave()
  expect(saves).toEqual([{ episodeId: 'episode', tab: 'laptop', known: null, position: 4, age: 0, watched: 4 }])
})

test('a failed save goes along with the next one, and says so meanwhile', async () => {
  const { saves, failing, watch } = open({ answers: ['failed'] })
  await watch(20)
  expect(saves).toHaveLength(2)
  expect(saves[0]).toMatchObject({ position: 10, watched: 10 })
  expect(saves[1]!.position).toBeGreaterThan(19)
  expect(saves[1]!.watched).toBe(saves[1]!.position)
  expect(failing).toEqual([true, false])
})

test('a failed save is tried again while paused, and knows how old it is', async () => {
  const { saves, watch, show, here } = open({ answers: ['failed'] })
  await watch(3)
  show({ ...here(), status: 'paused' })
  await vi.advanceTimersByTimeAsync(10_000)
  expect(saves).toHaveLength(2)
  // On another device someone may have gone on in the meantime. The age lets the server see that this is older.
  expect(saves[1]).toEqual({ episodeId: 'episode', tab: 'laptop', known: null, position: 3, age: 10_000, watched: 3 })
})

test('a tab that wakes up with something unsaved doesn’t pretend it is new', async () => {
  const { saver, beaconed, show } = open()
  show(at(30, 'paused'))
  vi.setSystemTime(Date.now() + 7_200_000)
  saver.hide()
  expect(beaconed[0]).toMatchObject({ position: 30, age: 7_200_000 })
})

test('what the server will never take is not sent again', async () => {
  const { saves, watch, show, here } = open({ answers: ['refused'] })
  await watch(3)
  show({ ...here(), status: 'paused' })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(saves).toHaveLength(1)
})

test('one save at a time: what happens meanwhile goes in the next', async () => {
  let answer: (outcome: Outcome) => void = () => {}
  const { saves, watch, show, here, settle } = open({ answers: [new Promise((resolve) => (answer = resolve))] })
  await watch(13)
  show({ ...here(), status: 'paused' })
  await settle()
  expect(saves).toHaveLength(1)
  answer('saved')
  await settle()
  expect(saves[1]).toMatchObject({ position: 13, watched: 3 })
})

test('playing past 90% finishes the episode, once', async () => {
  const { saves, finishes, watch } = open({ seconds: 88 })
  await watch(1.75)
  expect(finishes).toEqual([])
  await watch(0.5)
  expect(finishes).toEqual([true])
  expect(saves[0]).toMatchObject({ position: 90, complete: true })
  await watch(10)
  expect(finishes).toEqual([true])
  expect(saves[1]!.complete).toBeUndefined()
})

test('jumping past 90% doesn’t finish it, nor does jumping to the very end', async () => {
  const { saves, finishes, watch, show } = open({ seconds: 10 })
  await watch(1)
  show(at(95))
  await watch(2)
  show(at(100))
  show(at(100, 'ended'))
  await vi.advanceTimersByTimeAsync(1000)
  expect(finishes).toEqual([])
  expect(saves.some((save) => save.complete)).toBe(false)
})

test('playing on to the end finishes it, even when 90% was skipped over', async () => {
  const { finishes, watch, show } = open({ seconds: 85 })
  await watch(1)
  show(at(96))
  await watch(4)
  show(at(100, 'ended'))
  expect(finishes).toEqual([true])
})

test('an episode that was finished before isn’t finished again', async () => {
  const { saves, finishes, watch } = open({ seconds: 85, finished: true })
  await watch(11)
  expect(finishes).toEqual([])
  expect(saves[0]!.complete).toBeUndefined()
})

test('“Finish” and “not finished” are saved at once, and a failure doesn’t lose them', async () => {
  const { saver, saves, finishes, settle } = open({ seconds: 30, answers: ['failed'] })
  saver.finish(true)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(saves.map(({ position, complete }) => [position, complete])).toEqual([
    [30, true],
    [30, true],
  ])
  saver.finish(false)
  await settle()
  expect(saves[2]).toMatchObject({ position: 30, complete: false })
  expect(finishes).toEqual([true, false])
})

test('changing one’s mind while a save fails keeps the last word', async () => {
  let answer: (outcome: Outcome) => void = () => {}
  const { saver, saves, settle } = open({ answers: [new Promise((resolve) => (answer = resolve))] })
  saver.finish(true)
  saver.finish(false)
  answer('failed')
  await settle()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(saves.at(-1)!.complete).toBe(false)
})

test('leaving the page saves what is left, and says whether anything changed', async () => {
  const { saver, saves, watch } = open({ answers: ['saved', 'failed'] })
  await watch(12)
  expect(await saver.leave()).toBe(true)
  expect(saves.map((save) => save.position)).toEqual([10, 12])
  // Nobody is watching any more, so it doesn't go on trying for ever.
  await vi.advanceTimersByTimeAsync(60_000)
  expect(saves).toHaveLength(2)
})

const elsewhere: Place = { position: 70, finished: false, recordedAt: '2026-12-26T13:00:00+00:00' }

test('a laptop that wakes up asks at once, and goes to where the phone left off without saving that as its own', async () => {
  const { saver, saves, beaconed, places, watch, show, settle, here } = open({ answers: ['saved', elsewhere] })
  await watch(12)
  vi.setSystemTime(Date.now() + 7_200_000)
  show(at(12.2))
  await settle()
  expect(saves).toHaveLength(2)
  expect(places).toEqual([elsewhere])
  // The file has loaded, a hair away from what was asked for.
  show(at(70.004, 'paused'))
  await vi.advanceTimersByTimeAsync(60_000)
  saver.hide()
  expect([saves.length, beaconed.length]).toEqual([2, 0])
  expect(here().seconds).toBe(70.004)

  await watch(1)
  await saver.leave()
  expect(saves[2]).toMatchObject({ known: elsewhere.recordedAt })
  expect(saves[2]!.position).toBeGreaterThan(70)
})

test('a paused tab that is played again asks at once', async () => {
  const { saves, places, watch, show, here, settle } = open({ answers: ['saved', elsewhere] })
  await watch(3)
  show({ ...here(), status: 'paused' })
  await vi.advanceTimersByTimeAsync(600_000)
  await watch(0.25)
  await settle()
  expect(saves).toHaveLength(2)
  expect(places).toHaveLength(1)
})

test('finishing it elsewhere finishes it here, without saying so again', async () => {
  const { saves, finishes, watch } = open({ answers: [{ ...elsewhere, finished: true }] })
  await watch(10)
  await watch(25)
  expect(finishes).toEqual([true])
  expect(saves.slice(1).every((save) => save.complete === undefined)).toBe(true)
})

test('a tab that stays where it is goes on being told', async () => {
  const { saver, saves, places, settle } = open({ answers: [elsewhere, elsewhere], stays: true })
  saver.finish(true)
  await settle()
  saver.finish(false)
  await settle()
  expect(places).toHaveLength(2)
  expect(saves.map((save) => save.known)).toEqual([null, null])
})
