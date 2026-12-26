import { expect, test } from 'vitest'
import { Draft } from '@/lib/capture/draft'

function device() {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

test('what was typed is there after a reload, with its time', () => {
  const storage = device()
  const draft = new Draft('me', 'one', storage)
  draft.open()
  expect(draft.getState()).toEqual({ text: '', at: null })
  draft.set({ text: 'Half a tho', at: 12.5 })
  const again = new Draft('me', 'one', storage)
  // Not before, because the server's version of the page knows nothing of it.
  expect(again.getState()).toEqual({ text: '', at: null })
  again.open()
  expect(again.getState()).toEqual({ text: 'Half a tho', at: 12.5 })
})

test('each person and each episode has its own', () => {
  const storage = device()
  new Draft('me', 'one', storage).set({ text: 'Mine', at: 1 })
  for (const [person, episode] of [
    ['you', 'one'],
    ['me', 'two'],
  ] as const) {
    const other = new Draft(person, episode, storage)
    other.open()
    expect(other.getState().text).toBe('')
  }
})

test('nothing is left behind once it is empty, and a time alone isn’t kept', () => {
  const storage = device()
  const draft = new Draft('me', 'one', storage)
  draft.set({ text: 'x', at: 1 })
  draft.set({ text: '', at: 1 })
  expect(draft.getState()).toEqual({ text: '', at: 1 })
  expect(storage.items.size).toBe(0)
})

test('works without storage, and past nonsense in it', () => {
  const storage = device()
  new Draft('me', 'one', storage).set({ text: 'x', at: 1 })
  for (const nonsense of ['{', 'null', '{"text":5,"at":1}', '{"text":"x","at":"y"}']) {
    storage.items.set([...storage.items.keys()][0]!, nonsense)
    const draft = new Draft('me', 'one', storage)
    draft.open()
    expect(draft.getState()).toEqual({ text: '', at: null })
  }
  const none = new Draft('me', 'one', undefined)
  none.open()
  none.set({ text: 'x', at: 1 })
  expect(none.getState().text).toBe('x')
})
