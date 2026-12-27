import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Change, Item, Mark, Note } from '@/lib/capture/items'
import { CaptureStore, type Answer } from '@/lib/capture/store'
import { Places } from '@/lib/offline/places'
import { setAside, forgetSetAside } from '@/lib/capture/device'
import { sync } from '@/lib/offline/sync'
import type { Outcome, Save } from '@/lib/progress/saver'
import { Memory } from '../helpers/memory'

const note = (body: string, rest: Partial<Note> = {}): Note => ({
  type: 'note',
  id: 'n1',
  episodeId: 'one',
  kind: 'note',
  at: 10,
  body,
  frame: null,
  ...rest,
})
const mark = (rest: Partial<Mark> = {}): Mark => ({
  type: 'mark',
  id: 'm1',
  episodeId: 'one',
  at: 20,
  reason: '',
  cleared: false,
  ...rest,
})
const save = (rest: Partial<Save> = {}): Save => ({
  episodeId: 'one',
  position: 60,
  age: 0,
  watched: 10,
  tab: 'tab',
  known: 'then',
  ...rest,
})

const MINUTE = 60_000
let memory: Memory
let places: Places
/** What the server has, and what it was sent. */
let rows: Map<string, Item>
let changes: Change[]
let saves: Save[]
let answer: Answer
let outcome: Outcome | 'throws'
let ids: number

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00Z') })
  memory = new Memory()
  places = new Places('me', memory)
  rows = new Map()
  changes = []
  saves = []
  answer = 'saved'
  outcome = 'saved'
  ids = 0
})
afterEach(() => void vi.useRealTimers())

/** Writes something down while nothing can be sent. */
async function offline(...items: Item[]) {
  const store = new CaptureStore({
    personId: 'me',
    episodeIds: ['one', 'two'],
    items: [...rows.values()],
    send: async () => 'failed',
    device: memory,
  })
  store.open()
  for (const item of items) store.put(item)
  await store.close()
}
const back = (rest: Partial<Parameters<typeof sync>[0]> = {}) =>
  sync({
    personId: 'me',
    device: memory,
    places,
    inUse: async () => [],
    read: async (episodes) => ({
      items: [...rows.values()].filter(({ episodeId }) => episodes.includes(episodeId)),
      missing: [],
    }),
    sendChange: async (change) => {
      changes.push(change)
      if (answer === 'saved') {
        if ('put' in change) rows.set(change.put.id, change.put)
        else rows.delete(change.remove.id)
      }
      return answer
    },
    sendPlace: async (one) => {
      saves.push(one)
      if (outcome === 'throws') throw new Error('No network')
      return outcome
    },
    newId: () => `new ${++ids}`,
    ...rest,
  })

describe('notes and unclear moments made offline', () => {
  test('are sent when there is a connection, and once', async () => {
    await offline(note('On the train'), mark({ episodeId: 'two' }))
    expect(await back()).toMatchObject({ sent: true })
    expect([...rows.values()]).toEqual([note('On the train'), mark({ episodeId: 'two' })])
    await back()
    expect(changes).toHaveLength(2)
    expect(memory.length).toBe(0)
  })

  test('are one note when the answer to the first try was lost', async () => {
    await offline(note('On the train'))
    rows.set('n1', note('On the train'))
    await back()
    expect(changes).toEqual([])
    expect(memory.length).toBe(0)
  })

  test('wait when the server can’t be reached, or someone else is signed in', async () => {
    await offline(note('On the train'))
    await back({ read: async () => null })
    expect(changes).toEqual([])
    answer = 'failed'
    await back()
    expect(changes).toHaveLength(1)
    answer = 'saved'
    await back()
    expect(rows.get('n1')).toEqual(note('On the train'))
  })

  test('stay out of the way of a page that has the episode open', async () => {
    await offline(note('Here'), note('There', { id: 'n2', episodeId: 'two' }))
    await back({ inUse: async () => ['one'] })
    expect([...rows.keys()]).toEqual(['n2'])
  })

  test('are kept beside what was written on another device meanwhile', async () => {
    rows.set('n1', note('Before'))
    await offline(note('Changed on the train'))
    rows.set('n1', note('Changed at home'))
    await back()
    expect([...rows.values()]).toEqual([note('Changed at home'), note('Changed on the train', { id: 'new 1' })])
    expect(memory.length).toBe(0)
  })

  test('are set aside when their episode is gone, shown, and not sent again', async () => {
    await offline(note('Worth keeping'))
    answer = 'refused'
    expect(await back()).toMatchObject({ sent: false })
    expect(setAside(memory, 'me').map(({ item }) => item)).toEqual([note('Worth keeping')])
    expect(setAside(memory, 'someone else')).toEqual([])
    await back()
    expect(changes).toHaveLength(1)
    forgetSetAside(memory, setAside(memory, 'me')[0]!.key)
    expect(memory.length).toBe(0)
  })

  test('from more episodes than the server answers for at once are all sent', async () => {
    const ids = Array.from({ length: 101 }, (_, index) => `episode ${index}`)
    const store = new CaptureStore({
      personId: 'me',
      episodeIds: ids,
      items: [],
      send: async () => 'failed',
      device: memory,
    })
    for (const id of ids) store.put(note('Written', { id: `n ${id}`, episodeId: id }))
    await store.close()
    const asked: number[] = []
    await back({
      read: async (episodes) => {
        asked.push(episodes.length)
        return { items: [], missing: [] }
      },
    })
    expect(asked).toEqual([100, 1])
    expect(rows.size).toBe(101)
  })

  test('are set aside without a try when the person may not see the episode any more, also a change to an old one', async () => {
    rows.set('m1', mark())
    rows.set('n2', note('Old', { id: 'n2' }))
    await offline(
      mark({ reason: 'Thought of on the train' }),
      note('New'),
      note('Elsewhere', { id: 'n3', episodeId: 'two' }),
    )
    const store = new CaptureStore({
      personId: 'me',
      episodeIds: ['one'],
      items: [note('Old', { id: 'n2' })],
      send: async () => 'failed',
      device: memory,
    })
    store.remove(note('Old', { id: 'n2' }))
    await store.close()
    const { confirmed } = await back({ read: async () => ({ items: [], missing: ['one'] }) })
    // A delete has no words to lose, so only the others are shown.
    expect(setAside(memory, 'me').map(({ item }) => item)).toEqual([
      mark({ reason: 'Thought of on the train' }),
      note('New'),
    ])
    expect(changes).toEqual([{ put: note('Elsewhere', { id: 'n3', episodeId: 'two' }) }])
    expect([...confirmed.keys()]).toEqual(['two'])
    await back()
    expect(changes).toHaveLength(1)
  })

  test('that are gone from the server too are nobody’s worry', async () => {
    rows.set('n1', note('Old'))
    const store = new CaptureStore({
      personId: 'me',
      episodeIds: ['one'],
      items: [note('Old')],
      send: async () => 'failed',
      device: memory,
    })
    store.open()
    store.remove(note('Old'))
    await store.close()
    rows.clear()
    await back()
    expect(setAside(memory, 'me')).toEqual([])
    expect(memory.length).toBe(0)
  })

  test('tell what the server has now, for the copy on the device', async () => {
    rows.set('n0', note('From home', { id: 'n0' }))
    await offline(note('On the train'))
    const { confirmed } = await back()
    expect(confirmed.get('one')).toEqual([note('From home', { id: 'n0' }), note('On the train')])
  })
})

describe('places from offline', () => {
  test('are sent with how long ago they were true', async () => {
    places.add(save())
    vi.advanceTimersByTime(5 * 60 * MINUTE)
    await back()
    expect(saves).toMatchObject([{ episodeId: 'one', position: 60, watched: 10, age: 5 * 60 * MINUTE }])
    await back()
    expect(saves).toHaveLength(1)
  })

  test('don’t say which place they knew, so that the time alone decides which one is newer', async () => {
    places.add(save())
    await back()
    expect(saves[0]).toMatchObject({ tab: undefined, known: null })
  })

  test('become one save for a quarter of an hour, with all that was watched', async () => {
    places.add(save({ position: 60 }))
    vi.advanceTimersByTime(MINUTE)
    places.add(save({ position: 120, watched: 50, complete: true }))
    vi.advanceTimersByTime(MINUTE)
    places.add(save({ position: 130, watched: 5 }))
    await back()
    expect(saves).toMatchObject([{ position: 130, watched: 65, complete: true, age: 0 }])
  })

  test('before and after midnight are two saves, oldest first, also half an hour off the hour', async () => {
    // 18:30 UTC is midnight in India, and 18:15 in Nepal.
    vi.setSystemTime(new Date('2026-12-26T18:14:50Z'))
    places.add(save({ position: 1 }))
    vi.setSystemTime(new Date('2026-12-26T18:15:10Z'))
    places.add(save({ position: 2 }))
    vi.setSystemTime(new Date('2026-12-26T18:30:10Z'))
    places.add(save({ position: 3 }))
    await back()
    expect(saves.map(({ position }) => position)).toEqual([1, 2, 3])
    expect(saves.map(({ age }) => age)).toEqual([920_000, 900_000, 0])
  })

  test('that were already a while old count from when they were true', async () => {
    vi.setSystemTime(new Date('2026-12-26T18:15:05Z'))
    places.add(save({ age: 10_000 }))
    places.add(save({ age: 0 }))
    await back()
    expect(saves).toHaveLength(2)
  })

  test('stay when the server can’t be reached, in their order', async () => {
    places.add(save({ episodeId: 'one' }))
    vi.advanceTimersByTime(20 * MINUTE)
    places.add(save({ episodeId: 'two' }))
    outcome = 'throws'
    await back()
    outcome = 'failed'
    await back()
    expect(saves.map(({ episodeId }) => episodeId)).toEqual(['one', 'one'])
    outcome = 'saved'
    await back()
    expect(saves.slice(2).map(({ episodeId }) => episodeId)).toEqual(['one', 'two'])
  })

  test('are dropped when the server has a newer one, or the episode is gone', async () => {
    places.add(save({ episodeId: 'one' }))
    outcome = { position: 5, finished: false, recordedAt: 'later' }
    await back()
    places.add(save({ episodeId: 'two' }))
    outcome = 'refused'
    await back()
    expect(memory.length).toBe(0)
  })

  test('what is watched while one is on its way isn’t lost, nor counted twice', async () => {
    places.add(save({ watched: 10 }))
    await back({
      sendPlace: async (one) => {
        saves.push(one)
        if (saves.length === 1) places.add(save({ position: 70, watched: 7 }))
        return 'saved'
      },
    })
    await back()
    expect(saves.map(({ watched }) => watched)).toEqual([10, 7])
    expect(memory.length).toBe(0)
  })

  test('say so when the device has no room for them', () => {
    memory.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    expect(places.add(save())).toBe(false)
  })

  test('belong to one person, and nonsense in storage is passed over', async () => {
    new Places('someone else', memory).add(save())
    memory.setItem('learn-a-little:place:me:one:1', '{"position":"far"}')
    await back()
    expect(saves).toEqual([])
  })
})
