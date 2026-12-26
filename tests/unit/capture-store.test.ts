import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Change, Item, Mark, Note } from '@/lib/capture/items'
import { CaptureStore, type Answer } from '@/lib/capture/store'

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

/** A server that remembers, and that can be slow or away. */
function server(items: Item[] = []) {
  const rows = new Map(items.map((item) => [item.id, item]))
  const sent: Change[] = []
  const waiting: (() => void)[] = []
  const it = {
    rows,
    sent,
    answer: 'saved' as Answer | 'throws',
    slow: false,
    /** Lets everything that is on its way arrive. */
    async arrive() {
      for (const go of waiting.splice(0)) go()
      await vi.advanceTimersByTimeAsync(0)
    },
    send: async (change: Change): Promise<Answer> => {
      sent.push(change)
      if (it.slow) await new Promise<void>((go) => waiting.push(go))
      if (it.answer === 'throws') throw new Error('No network')
      if (it.answer !== 'saved') return it.answer
      if ('put' in change) rows.set(change.put.id, change.put)
      else rows.delete(change.remove.id)
      return 'saved'
    },
  }
  return it
}

class Memory implements Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'> {
  private readonly items = new Map<string, string>()
  get length() {
    return this.items.size
  }
  key = (index: number) => [...this.items.keys()][index] ?? null
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
  removeItem = (key: string) => void this.items.delete(key)
}

let memory: Memory
const open = (
  api: ReturnType<typeof server>,
  { items = [...api.rows.values()], person = 'me', episodes = ['one'] } = {},
) => {
  let made = 0
  const store = new CaptureStore({
    personId: person,
    episodeIds: episodes,
    items,
    send: api.send,
    device: memory,
    newId: () => `new ${++made}`,
  })
  store.open()
  return store
}
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  memory = new Memory()
})
afterEach(() => void vi.useRealTimers())

describe('saving', () => {
  test('a new note shows at once and is sent at once', async () => {
    const api = server()
    const store = open(api)
    store.put(note('First'))
    expect(store.getState().notes).toEqual([note('First')])
    expect(store.getState().status.n1).toBe('saving')
    await wait()
    expect(api.rows.get('n1')).toEqual(note('First'))
    expect(store.getState().status.n1).toBe('saved')
    await wait(5000)
    expect(store.getState().status.n1).toBeUndefined()
    expect(memory.length).toBe(0)
  })

  test('while typing it is sent once, 800 ms after the last key', async () => {
    const api = server([note('')])
    const store = open(api)
    for (const body of ['a', 'ab', 'abc']) {
      store.put(note(body), { later: true })
      await wait(500)
    }
    expect(api.sent).toEqual([])
    await wait(299)
    expect(api.sent).toEqual([])
    await wait(1)
    expect(api.sent).toEqual([{ put: note('abc') }])
  })

  test('leaving the box sends it at once, and once', async () => {
    const api = server([note('a')])
    const store = open(api)
    store.put(note('ab'), { later: true })
    store.put(note('ab'))
    await wait(2000)
    expect(api.sent).toEqual([{ put: note('ab') }])
  })

  test('nothing is sent when nothing changed', async () => {
    const api = server([note('a')])
    const store = open(api)
    store.put(note('a'))
    store.put(note('ab'), { later: true })
    store.put(note('a'), { later: true })
    await wait(2000)
    expect(api.sent).toEqual([])
    expect(store.getState().status.n1).toBeUndefined()
  })

  test('typing on while a save is slow sends the last words after it, never beside it', async () => {
    const api = server([note('a')])
    const store = open(api)
    api.slow = true
    store.put(note('ab'))
    store.put(note('abc'))
    store.put(note('abcd'))
    await wait(2000)
    expect(api.sent).toHaveLength(1)
    await api.arrive()
    expect(api.sent).toHaveLength(2)
    await api.arrive()
    expect(api.rows.get('n1')).toEqual(note('abcd'))
    expect(api.sent).toHaveLength(2)
  })

  test('notes and marks are listed by time', () => {
    const store = open(server([note('late', { id: 'b', at: 30 }), note('early', { id: 'a', at: 3 })]))
    store.put(note('between', { id: 'c', at: 9 }))
    store.put(mark())
    expect(store.getState().notes.map(({ body }) => body)).toEqual(['early', 'between', 'late'])
    expect(store.getState().marks).toEqual([mark()])
  })

  test('someone listening hears about changes, and gets the same lists while nothing changes', () => {
    const store = open(server([note('a')]))
    const heard = vi.fn()
    const stop = store.subscribe(heard)
    expect(store.getState()).toBe(store.getState())
    store.put(note('b'), { later: true })
    expect(heard).toHaveBeenCalledTimes(1)
    stop()
    store.put(note('c'), { later: true })
    expect(heard).toHaveBeenCalledTimes(1)
  })
})

describe('deleting', () => {
  test('wins from an autosave that was about to go', async () => {
    const api = server([note('a')])
    const store = open(api)
    store.put(note('ab'), { later: true })
    store.remove(note('ab'))
    expect(store.getState().notes).toEqual([])
    await wait(2000)
    expect(api.sent).toEqual([{ remove: { type: 'note', id: 'n1' } }])
    expect(api.rows.size).toBe(0)
  })

  test('wins from an autosave that is on its way', async () => {
    const api = server([note('a')])
    const store = open(api)
    api.slow = true
    store.put(note('ab'))
    store.remove(note('ab'))
    await api.arrive()
    await api.arrive()
    expect(api.rows.size).toBe(0)
    expect(memory.length).toBe(0)
  })

  test('undone, it is back with the same id, also when the delete is still on its way', async () => {
    const api = server([note('a')])
    const store = open(api)
    store.remove(note('a'))
    await wait()
    store.put(note('a'))
    await wait()
    expect([...api.rows.values()]).toEqual([note('a')])

    api.slow = true
    store.remove(note('a'))
    store.put(note('a'))
    await api.arrive()
    await api.arrive()
    expect([...api.rows.values()]).toEqual([note('a')])
    expect(store.getState().notes).toEqual([note('a')])
  })
})

describe('when saving fails', () => {
  test.each(['failed', 'throws'] as const)('it says so, keeps the words and tries again (%s)', async (answer) => {
    const api = server()
    const store = open(api)
    api.answer = answer
    store.put(note('Precious'))
    await wait()
    expect(store.getState().status.n1).toBe('failing')
    expect(store.getState().notes).toEqual([note('Precious')])
    await wait(60_000)
    expect(store.getState().status.n1).toBe('failing')
    // Not in a hurry: a server in trouble gets room.
    expect(api.sent.length).toBeGreaterThan(2)
    expect(api.sent.length).toBeLessThan(10)
    api.answer = 'saved'
    await wait(35_000)
    expect(api.rows.get('n1')).toEqual(note('Precious'))
    expect(store.getState().status.n1).toBeUndefined()
  })

  test('it tries at once when the network is back', async () => {
    const api = server()
    const store = open(api)
    api.answer = 'failed'
    store.put(note('Precious'))
    await wait(60_000)
    api.answer = 'saved'
    store.retry()
    await wait()
    expect(api.rows.size).toBe(1)
  })

  test('refused for good, it stops trying and still keeps the words', async () => {
    const api = server()
    const store = open(api)
    api.answer = 'refused'
    store.put(note('Precious'))
    await wait(60_000)
    expect(api.sent).toHaveLength(1)
    expect(store.getState().status.n1).toBe('refused')
    expect(store.getState().notes).toEqual([note('Precious')])
  })
})

describe('leaving and coming back', () => {
  test('leaving sends what is waiting, and says whether anything was saved', async () => {
    const api = server([note('a')])
    expect(await open(api).close()).toBe(false)
    const store = open(api)
    store.put(note('ab'), { later: true })
    expect(await store.close()).toBe(true)
    expect(api.rows.get('n1')).toEqual(note('ab'))
  })

  test('leaving waits for a slow save', async () => {
    const api = server()
    const store = open(api)
    api.slow = true
    store.put(mark())
    const closed = store.close()
    await api.arrive()
    expect(await closed).toBe(true)
  })

  test('what wasn’t saved is there after a reload, and is saved then', async () => {
    const api = server([note('old', { id: 'n2', at: 5 })])
    const store = open(api)
    api.answer = 'throws'
    store.put(note('New words'))
    store.put(note('old, changed', { id: 'n2', at: 5 }), { later: true })
    store.put(mark())
    await store.close()
    await wait(60_000)

    api.answer = 'saved'
    const again = open(api)
    expect(again.getState().notes.map(({ body }) => body)).toEqual(['old, changed', 'New words'])
    expect(again.getState().marks).toEqual([mark()])
    await wait()
    expect([...api.rows.values()]).toHaveLength(3)
    expect(memory.length).toBe(0)
  })

  test('opened again without a reload, as going back and forth does, it goes on with what wasn’t saved', async () => {
    const api = server()
    const store = open(api)
    api.answer = 'failed'
    store.put(note('Precious'))
    await store.close()
    api.answer = 'saved'
    store.open()
    await wait()
    expect(api.rows.size).toBe(1)
  })

  test('a delete that wasn’t saved is done after a reload', async () => {
    const api = server([note('a')])
    const store = open(api)
    api.answer = 'failed'
    store.remove(note('a'))
    await store.close()
    api.answer = 'saved'
    expect(open(api).getState().notes).toEqual([])
    await wait()
    expect(api.rows.size).toBe(0)
  })

  test('a save whose answer never came isn’t sent again', async () => {
    const api = server()
    const store = open(api)
    api.slow = true
    store.put(note('a'))
    api.rows.set('n1', note('a'))
    api.sent.length = 0
    expect(open(api).getState().notes).toEqual([note('a')])
    await wait(2000)
    expect(api.sent).toEqual([])
    expect(memory.length).toBe(0)
  })

  test('words that were changed on another device meanwhile stay, and the unsaved ones become a note beside them', async () => {
    const api = server([note('a')])
    const store = open(api)
    api.answer = 'failed'
    store.put(note('a from the laptop'))
    await store.close()
    api.answer = 'saved'
    api.rows.set('n1', note('a from the phone'))
    const again = open(api)
    await wait()
    expect(
      again
        .getState()
        .notes.map(({ body }) => body)
        .toSorted(),
    ).toEqual(['a from the laptop', 'a from the phone'])
    expect([...api.rows.keys()]).toEqual(['n1', 'new 1'])
    expect(memory.length).toBe(0)
  })

  test('of two notes made that way, the one on the server keeps the picture', async () => {
    const api = server([note('a', { frame: 'image/1' })])
    const store = open(api)
    api.answer = 'failed'
    store.put(note('a from the laptop', { frame: 'image/1' }))
    await store.close()
    api.answer = 'saved'
    api.rows.set('n1', note('a from the phone', { frame: 'image/1' }))
    open(api)
    await wait()
    expect([...api.rows.values()]).toMatchObject([
      { body: 'a from the phone', frame: 'image/1' },
      { body: 'a from the laptop', frame: null },
    ])
  })

  test('a delete that wasn’t saved doesn’t take words written since', async () => {
    const api = server([note('a')])
    const store = open(api)
    api.answer = 'failed'
    store.remove(note('a'))
    await store.close()
    api.answer = 'saved'
    api.rows.set('n1', note('a, and more'))
    expect(open(api).getState().notes).toEqual([note('a, and more')])
    await wait()
    expect(api.rows.size).toBe(1)
  })

  test('someone else on this device, or another episode, doesn’t get them', async () => {
    const api = server()
    const store = open(api)
    api.answer = 'failed'
    store.put(note('Private'))
    await store.close()
    api.answer = 'saved'
    expect(open(api, { person: 'you' }).getState().notes).toEqual([])
    expect(open(api, { episodes: ['two'] }).getState().notes).toEqual([])
    expect(open(api, { episodes: ['two', 'one'] }).getState().notes).toHaveLength(1)
  })

  test('works without storage, and past nonsense in it', async () => {
    const api = server()
    memory.setItem('learn-a-little:unsaved:me:one:n1', '{"wanted":5')
    memory.setItem('learn-a-little:unsaved:me:one:n2', '{"type":"note","id":"n2","base":null,"wanted":5}')
    expect(open(api).getState().notes).toEqual([])
    memory.setItem = memory.getItem = () => {
      throw new Error('Storage is full')
    }
    const store = open(api)
    store.put(note('a'))
    await wait()
    expect(api.rows.size).toBe(1)
  })
})

describe('when the page brings a newer list', () => {
  test('it is taken over, but never over what was done here', async () => {
    const api = server([note('a'), note('b', { id: 'n2', at: 30 }), note('c', { id: 'n3', at: 40 })])
    const store = open(api)
    store.put(note('a, changed'))
    store.remove(note('c', { id: 'n3', at: 40 }))
    store.put(mark())
    await wait()
    // Read by the server before those changes got there.
    store.receive([note('a'), note('c', { id: 'n3', at: 40 }), note('d', { id: 'n4', at: 50 })])
    expect(store.getState().notes.map(({ body }) => body)).toEqual(['a, changed', 'd'])
    expect(store.getState().marks).toEqual([mark()])
  })
})
