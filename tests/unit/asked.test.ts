import { expect, test } from 'vitest'
import { AskedBefore, stillThere, type Asked } from '@/lib/asked'

function device() {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}
const one = (id: string, change: Partial<Asked> = {}): Asked => ({
  id,
  question: `${id}?`,
  text: 'Yes',
  moments: [{ episodeId: 'e1', at: 5 }],
  ...change,
})
const ids = (asked: Asked[]) => asked.map(({ id }) => id)

test('questions are there after a reload, the newest first, and only the last twenty', () => {
  const storage = device()
  const asked = new AskedBefore('me', 'agents', storage)
  asked.open()
  for (let i = 1; i <= 25; i++) asked.add(one(`q${i}`))
  const again = new AskedBefore('me', 'agents', storage)
  expect(again.getState()).toEqual([])
  again.open()
  expect(again.getState()).toHaveLength(20)
  expect(ids(again.getState()).slice(0, 2)).toEqual(['q25', 'q24'])
})

test('each person and each series has its own, and forgetting forgets', () => {
  const storage = device()
  const asked = new AskedBefore('me', 'agents', storage)
  asked.add(one('mine'))
  for (const [person, series] of [
    ['you', 'agents'],
    ['me', 'maths'],
  ] as const) {
    const other = new AskedBefore(person, series, storage)
    other.open()
    expect(other.getState()).toEqual([])
  }
  asked.clear()
  expect(asked.getState()).toEqual([])
  expect(storage.items.size).toBe(0)
})

test('two tabs don’t lose each other’s questions', () => {
  const storage = device()
  const [left, right] = [new AskedBefore('me', 'agents', storage), new AskedBefore('me', 'agents', storage)]
  left.open()
  right.open()
  left.add(one('left'))
  right.add(one('right'))
  expect(ids(right.getState())).toEqual(['right', 'left'])
})

test('without storage, or with something else in it, asking still works', () => {
  const none = new AskedBefore('me', 'agents', undefined)
  none.open()
  none.add(one('a'))
  none.add(one('b'))
  expect(ids(none.getState())).toEqual(['b', 'a'])
  const storage = device()
  storage.setItem('learn-a-little:asked:me:agents', '{"not":"a list"}')
  const odd = new AskedBefore('me', 'agents', storage)
  odd.open()
  expect(odd.getState()).toEqual([])
})

test('an answer is never shown without a moment it came from', () => {
  const gone = { episodeId: 'gone', at: 1 }
  const here = { episodeId: 'e1', at: 5 }
  expect(
    stillThere(
      [
        one('both', { moments: [gone, here] }),
        one('deleted', { moments: [gone] }),
        one('uncovered', { text: '', moments: [] }),
        one('changed by hand', { moments: [] }),
      ],
      new Set(['e1']),
    ),
  ).toEqual([
    one('both', { moments: [here] }),
    one('uncovered', { text: '', moments: [] }),
    one('changed by hand', { text: '', moments: [] }),
  ])
})
