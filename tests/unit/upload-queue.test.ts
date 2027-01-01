import { describe, expect, test, vi } from 'vitest'
import { CannotShrink } from '@/lib/uploads/plan'
import { UploadQueue, type QueueSteps, type SaveInput, type ShrinkProgress } from '@/lib/uploads/queue'
import { NotSaved, UploadRefused } from '@/lib/uploads/send'

const series = { id: 'series-1', slug: 'agents', title: 'Agents' }
const file = (name: string, size = 1000) => ({ name, size, type: '' }) as File

/** A queue whose uploads finish when the test says so. */
function setUp(steps: Partial<QueueSteps> = {}) {
  const sending = new Map<
    string,
    { done: () => void; fail: (error: Error) => void; progress: (part: number) => void; signal: AbortSignal }
  >()
  const saved: SaveInput[] = []
  const send = vi.fn<QueueSteps['send']>(
    (blob, _, { signal, onProgress }) =>
      new Promise((resolve, reject) => {
        // Files here, and parts made smaller are named after them.
        const sent = blob as File
        signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
        sending.set(sent.name, {
          done: () => (sending.delete(sent.name), resolve(`stored/${sent.name}`)),
          fail: (error) => (sending.delete(sent.name), reject(error)),
          progress: onProgress,
          signal,
        })
      }),
  )
  const queue = new UploadQueue({
    send,
    picture: async () => undefined,
    shrink: () => {
      throw new Error('Not in this test')
    },
    save: async (input) => {
      saved.push(input)
      return `episode ${input.title}`
    },
    ...steps,
  })
  const states = () => Object.fromEntries(queue.items.map((item) => [item.name, item.status]))
  return { queue, sending, saved, send, states }
}
const settle = () => vi.waitFor(() => new Promise((resolve) => setTimeout(resolve, 0)))

test('sends two files at a time, in name order, and starts the next when one is done', async () => {
  const { queue, sending, states } = setUp()
  queue.add([file('10.mp4'), file('2.mp4'), file('1.mp4')], series)
  await settle()
  expect(queue.items.map((item) => item.name)).toEqual(['1.mp4', '2.mp4', '10.mp4'])
  expect(states()).toEqual({ '1.mp4': 'sending', '2.mp4': 'sending', '10.mp4': 'waiting' })
  sending.get('2.mp4')!.done()
  await settle()
  expect(states()).toEqual({ '1.mp4': 'sending', '2.mp4': 'done', '10.mp4': 'sending' })
})

test('puts each episode in name order, whatever finishes first', async () => {
  const { queue, sending, saved } = setUp()
  queue.add([file('1.mp4'), file('2.mp4'), file('3.mp4')], series)
  for (const name of ['2.mp4', '3.mp4', '1.mp4']) {
    await vi.waitFor(() => expect(sending.has(name)).toBe(true))
    sending.get(name)!.done()
    await settle()
  }
  expect(saved.map(({ title, before }) => [title, before])).toEqual([
    ['2', undefined],
    ['3', undefined],
    ['1', 'episode 2'],
  ])
  expect(saved[0]).toMatchObject({ seriesId: 'series-1', kind: 'video', storageIds: ['stored/2.mp4'] })
})

test('saves one at a time, so that the order is right when two finish together', async () => {
  const saving: Array<{ input: SaveInput; done: () => void }> = []
  const { queue, sending } = setUp({
    save: (input) => new Promise((resolve) => saving.push({ input, done: () => resolve(`episode ${input.title}`) })),
  })
  queue.add([file('1.mp4'), file('2.mp4')], series)
  await settle()
  sending.get('2.mp4')!.done()
  sending.get('1.mp4')!.done()
  await settle()
  expect(saving.map((one) => one.input.title)).toEqual(['2'])
  saving[0]!.done()
  await settle()
  expect(saving[1]!.input).toMatchObject({ title: '1', before: 'episode 2' })
})

test('files for different series don’t affect each other’s order', async () => {
  const { queue, sending, saved } = setUp()
  queue.add([file('2.mp4')], series)
  await settle()
  sending.get('2.mp4')!.done()
  await settle()
  queue.add([file('1.mp4')], { id: 'series-2', slug: 'other', title: 'Other' })
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  expect(saved[1]).toMatchObject({ seriesId: 'series-2', before: undefined })
})

test('a file over the limit is never sent as it is, and one at the limit is', async () => {
  const { queue, send, states } = setUp()
  queue.add([file('big.mp4', 300_000_001), file('fits.mp4', 100_000_000)], series)
  await settle()
  expect(states()).toEqual({ 'big.mp4': 'large', 'fits.mp4': 'sending' })
  expect(send.mock.calls.map(([sent]) => (sent as File).name)).toEqual(['fits.mp4'])
  expect(queue.busy).toBe(true)
})

test('a file of another type is never sent', async () => {
  const { queue, send, states } = setUp()
  queue.add([file('notes.pdf')], series)
  await settle()
  expect(states()).toEqual({ 'notes.pdf': 'refused' })
  expect(send).not.toHaveBeenCalled()
  expect(queue.busy).toBe(false)
})

test('shows how far each upload is', async () => {
  const { queue, sending } = setUp()
  const seen = vi.fn()
  queue.subscribe(seen)
  queue.add([file('1.mp4')], series)
  await settle()
  const before = queue.items
  seen.mockClear()
  sending.get('1.mp4')!.progress(0.42)
  expect(queue.items[0]!.progress).toBe(0.42)
  expect(queue.items).not.toBe(before)
  expect(seen).toHaveBeenCalledOnce()
})

test('cancelling stops the upload, takes it off the list and starts the next', async () => {
  const { queue, sending, states, saved } = setUp()
  queue.add([file('1.mp4'), file('2.mp4'), file('3.mp4')], series)
  await settle()
  const { signal } = sending.get('1.mp4')!
  queue.remove(queue.items[0]!.id)
  await settle()
  expect(signal.aborted).toBe(true)
  expect(states()).toEqual({ '2.mp4': 'sending', '3.mp4': 'sending' })
  expect(saved).toEqual([])
})

test('an episode that is being saved can’t be cancelled any more', async () => {
  const { queue, sending, states } = setUp({ save: () => new Promise(() => {}) })
  queue.add([file('1.mp4')], series)
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  queue.remove(queue.items[0]!.id)
  expect(states()).toEqual({ '1.mp4': 'saving' })
})

test('a failed upload says why, holds up nothing, and can be tried again', async () => {
  const { queue, sending, states, saved } = setUp()
  queue.add([file('1.mp4'), file('2.mp4'), file('3.mp4')], series)
  await settle()
  sending.get('1.mp4')!.progress(0.5)
  sending.get('1.mp4')!.fail(new UploadRefused('This type can’t be added.'))
  await settle()
  expect(states()).toEqual({ '1.mp4': 'failed', '2.mp4': 'sending', '3.mp4': 'sending' })
  expect(queue.items[0]!.message).toBe('This type can’t be added.')
  sending.get('2.mp4')!.done()
  sending.get('3.mp4')!.done()
  await settle()
  expect(queue.busy).toBe(false)
  queue.retry(queue.items[0]!.id)
  await settle()
  expect(queue.items[0]).toMatchObject({ status: 'sending', progress: 0, message: undefined })
  sending.get('1.mp4')!.done()
  await settle()
  expect(saved.at(-1)).toMatchObject({ title: '1', before: 'episode 2' })
})

test('an unexpected failure is put in plain words', async () => {
  const { queue, sending } = setUp()
  queue.add([file('1.mp4')], series)
  await settle()
  sending.get('1.mp4')!.fail(new TypeError('Failed to fetch'))
  await settle()
  expect(queue.items[0]!.message).toBe('The upload stopped. Check your connection, then try again.')
})

test('when only saving failed, trying again doesn’t send the file again', async () => {
  let working = false
  const { queue, sending, send, states } = setUp({
    save: async () => {
      if (!working) throw new TypeError('Failed to fetch')
      return 'episode'
    },
  })
  queue.add([file('1.mp4')], series)
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  expect(states()).toEqual({ '1.mp4': 'failed' })
  working = true
  queue.retry(queue.items[0]!.id)
  await settle()
  expect(states()).toEqual({ '1.mp4': 'done' })
  expect(send).toHaveBeenCalledOnce()
})

test('when the server says that saving didn’t work, trying again doesn’t send the file again either', async () => {
  let working = false
  const { queue, sending, send, states } = setUp({
    save: async () => {
      if (!working) throw new NotSaved('This didn’t work. Try again in a moment.')
      return 'episode'
    },
  })
  queue.add([file('1.mp4')], series)
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  expect(queue.items[0]).toMatchObject({ status: 'failed', message: 'This didn’t work. Try again in a moment.' })
  working = true
  queue.retry(queue.items[0]!.id)
  await settle()
  expect(states()).toEqual({ '1.mp4': 'done' })
  expect(send).toHaveBeenCalledOnce()
})

test('when the server refused the file, trying again sends it again', async () => {
  const { queue, sending, send } = setUp({
    save: async () => {
      throw new UploadRefused('This upload isn’t available any more.')
    },
  })
  queue.add([file('1.mp4')], series)
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  queue.retry(queue.items[0]!.id)
  await settle()
  expect(send).toHaveBeenCalledTimes(2)
})

test('a picture goes with the episode, and one that can’t be made doesn’t stop it', async () => {
  const { queue, sending, saved } = setUp({
    picture: async (sent) => {
      if (sent.name === '1.mp4') throw new Error('This browser can’t play it')
      return 'stored/picture'
    },
  })
  queue.add([file('1.mp4'), file('2.mp4'), file('3.mp3')], series)
  for (const name of ['1.mp4', '2.mp4', '3.mp3']) {
    await vi.waitFor(() => expect(sending.has(name)).toBe(true))
    sending.get(name)!.done()
    await settle()
  }
  // A recording has no picture to take.
  expect(saved.map((one) => one.posterStorageId)).toEqual([undefined, 'stored/picture', undefined])
})

test('finished files can be cleared, and the rest stay', async () => {
  const { queue, sending, states } = setUp()
  queue.add([file('1.mp4'), file('2.mp4'), file('big.mp4', 400_000_000)], series)
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  queue.clearDone()
  expect(states()).toEqual({ '2.mp4': 'sending', 'big.mp4': 'large' })
})

test('closing it down stops everything', async () => {
  const { queue, sending } = setUp()
  queue.add([file('1.mp4'), file('2.mp4')], series)
  await settle()
  const signals = [...sending.values()].map((one) => one.signal)
  queue.stop()
  expect(signals.map((signal) => signal.aborted)).toEqual([true, true])
  expect(queue.items).toEqual([])
})

/** Makes a large file into `count` parts, each of which waits in `send` until the test lets it go. */
function shrinkInto(count: number) {
  const made: string[] = []
  const deleted: string[] = []
  let stopped: AbortSignal | undefined
  let report: (step: ShrinkProgress) => void = () => {}
  const asked: boolean[] = []
  const shrink: QueueSteps['shrink'] = async function* (large, { copy, signal, onProgress }) {
    asked.push(copy)
    stopped = signal
    report = onProgress
    for (let part = 1; part <= count; part++) {
      const name = `${large.name} part ${part}`
      made.push(name)
      try {
        yield { file: new File(['x'], name), kind: 'video', contentType: 'video/mp4', part, parts: count }
      } finally {
        deleted.push(name)
      }
    }
  }
  return {
    shrink,
    made,
    deleted,
    asked: () => asked,
    signal: () => stopped,
    report: (step: ShrinkProgress) => report(step),
  }
}

describe('a file over the limit', () => {
  const large = () => file('long talk.mp4', 300_000_001)

  test('is offered to be made smaller, and nothing is done until that is asked for', async () => {
    const parts = shrinkInto(3)
    const { queue, send, states } = setUp({ shrink: parts.shrink })
    queue.add([large()], series)
    await settle()
    expect(states()).toEqual({ 'long talk.mp4': 'large' })
    expect(parts.made).toEqual([])
    expect(send).not.toHaveBeenCalled()
    expect(queue.busy).toBe(false)
  })

  test('is made smaller in parts, each sent and deleted in turn, and saved once as one episode', async () => {
    const parts = shrinkInto(3)
    const { queue, sending, send, saved, states } = setUp({ shrink: parts.shrink })
    queue.add([large()], series)
    queue.shrink(queue.items[0]!.id)
    for (const part of [1, 2, 3]) {
      const name = `long talk.mp4 part ${part}`
      await vi.waitFor(() => expect(sending.has(name)).toBe(true))
      expect(states()).toEqual({ 'long talk.mp4': 'shrinking' })
      // The part before was deleted before this one was made.
      expect(parts.deleted).toEqual(parts.made.slice(0, -1))
      expect(saved).toEqual([])
      sending.get(name)!.done()
    }
    await vi.waitFor(() => expect(states()).toEqual({ 'long talk.mp4': 'done' }))
    expect(parts.deleted).toEqual(parts.made)
    expect(send.mock.calls.map(([, as]) => as)).toEqual(Array(3).fill({ kind: 'video', contentType: 'video/mp4' }))
    expect(saved).toEqual([
      expect.objectContaining({
        title: 'long talk',
        kind: 'video',
        storageIds: ['stored/long talk.mp4 part 1', 'stored/long talk.mp4 part 2', 'stored/long talk.mp4 part 3'],
      }),
    ])
  })

  test('shows which part is being made or sent, and how far the whole file is', async () => {
    const parts = shrinkInto(2)
    const { queue, sending } = setUp({ shrink: parts.shrink })
    queue.add([large()], series)
    queue.shrink(queue.items[0]!.id)
    await vi.waitFor(() => expect(sending.has('long talk.mp4 part 1')).toBe(true))
    expect(queue.items[0]).toMatchObject({ step: { doing: 'sending', part: 1, parts: 2 } })
    sending.get('long talk.mp4 part 1')!.progress(0.5)
    const halfSent = queue.items[0]!.progress
    expect(halfSent).toBeGreaterThan(0)
    expect(halfSent).toBeLessThan(0.5)
    sending.get('long talk.mp4 part 1')!.done()
    await settle()
    parts.report({ part: 2, parts: 2, made: 0.5 })
    expect(queue.items[0]).toMatchObject({ step: { doing: 'making', part: 2, parts: 2 } })
    expect(queue.items[0]!.progress).toBeGreaterThan(halfSent)
    expect(queue.items[0]!.progress).toBeLessThan(1)
  })

  test('cancelled halfway, stops making it smaller, deletes what was made, and saves nothing', async () => {
    const parts = shrinkInto(3)
    const { queue, sending, saved } = setUp({ shrink: parts.shrink })
    queue.add([large()], series)
    queue.shrink(queue.items[0]!.id)
    await vi.waitFor(() => expect(sending.has('long talk.mp4 part 1')).toBe(true))
    sending.get('long talk.mp4 part 1')!.done()
    await vi.waitFor(() => expect(sending.has('long talk.mp4 part 2')).toBe(true))
    queue.remove(queue.items[0]!.id)
    await settle()
    expect(parts.signal()?.aborted).toBe(true)
    expect(parts.deleted).toEqual(parts.made)
    expect(parts.made).toHaveLength(2)
    expect(queue.items).toEqual([])
    expect(saved).toEqual([])
  })

  test('that this browser can’t make smaller says why, and sends nothing', async () => {
    const { queue, send, states } = setUp({
      shrink: async function* () {
        throw new CannotShrink('would-lose-sound')
      },
    })
    queue.add([large()], series)
    queue.shrink(queue.items[0]!.id)
    await vi.waitFor(() => expect(states()).toEqual({ 'long talk.mp4': 'too-large' }))
    expect(queue.items[0]!.cannot).toBe('would-lose-sound')
    expect(send).not.toHaveBeenCalled()
    expect(queue.busy).toBe(false)
  })

  test('is made smaller one at a time, while small files go on being sent', async () => {
    const parts = shrinkInto(1)
    const { queue, sending, states } = setUp({ shrink: parts.shrink })
    queue.add([file('a.mp4', 400_000_000), file('b.mp4', 400_000_000), file('c.mp4')], series)
    for (const item of queue.items.filter(({ status }) => status === 'large')) queue.shrink(item.id)
    await vi.waitFor(() => expect(sending.has('a.mp4 part 1')).toBe(true))
    expect(states()).toEqual({ 'a.mp4': 'shrinking', 'b.mp4': 'waiting', 'c.mp4': 'sending' })
    expect(queue.busy).toBe(true)
    sending.get('a.mp4 part 1')!.done()
    await vi.waitFor(() => expect(sending.has('b.mp4 part 1')).toBe(true))
    expect(states()).toMatchObject({ 'a.mp4': 'done', 'b.mp4': 'shrinking' })
  })

  test('that failed on the way can be tried again from the start', async () => {
    const parts = shrinkInto(2)
    const { queue, sending, saved, states } = setUp({ shrink: parts.shrink })
    queue.add([large()], series)
    queue.shrink(queue.items[0]!.id)
    await vi.waitFor(() => expect(sending.has('long talk.mp4 part 1')).toBe(true))
    sending.get('long talk.mp4 part 1')!.fail(new TypeError('Failed to fetch'))
    await vi.waitFor(() => expect(states()).toEqual({ 'long talk.mp4': 'failed' }))
    expect(parts.deleted).toEqual(parts.made)
    queue.retry(queue.items[0]!.id)
    for (const part of [1, 2]) {
      await vi.waitFor(() => expect(sending.has(`long talk.mp4 part ${part}`)).toBe(true))
      sending.get(`long talk.mp4 part ${part}`)!.done()
    }
    await vi.waitFor(() => expect(states()).toEqual({ 'long talk.mp4': 'done' }))
    expect(saved.map((one) => one.storageIds)).toEqual([['stored/long talk.mp4 part 1', 'stored/long talk.mp4 part 2']])
  })
})

describe('a file over the limit, up to three times it', () => {
  const medium = (size = 250_000_000) => file('talk.mp4', size)

  test('is split as it is and sent, without being asked about', async () => {
    const parts = shrinkInto(3)
    const { queue, sending, saved, states } = setUp({ shrink: parts.shrink })
    queue.add([medium()], series)
    for (const part of [1, 2, 3]) {
      const name = `talk.mp4 part ${part}`
      await vi.waitFor(() => expect(sending.has(name)).toBe(true))
      expect(states()).toEqual({ 'talk.mp4': 'shrinking' })
      expect(queue.items[0]).toMatchObject({ splitting: true })
      sending.get(name)!.done()
    }
    await vi.waitFor(() => expect(states()).toEqual({ 'talk.mp4': 'done' }))
    expect(parts.asked()).toEqual([true])
    expect(saved[0]!.storageIds).toHaveLength(3)
  })

  test('starts just over the limit and ends at three times it', async () => {
    const { queue } = setUp({ shrink: shrinkInto(1).shrink })
    queue.add([file('a.mp4', 100_000_001), file('b.mp4', 300_000_000), file('c.mp4', 300_000_001)], series)
    expect(queue.items.map((item) => [item.status, !!item.splitting])).toEqual([
      ['shrinking', true],
      ['waiting', true],
      ['large', false],
    ])
  })

  test('that can’t be split as it is is offered to be made smaller, and then is', async () => {
    const parts = shrinkInto(1)
    const copies: boolean[] = []
    const { queue, sending, send, states } = setUp({
      shrink: async function* (large, options) {
        copies.push(options.copy)
        if (options.copy) throw new CannotShrink('needs-converting')
        yield* parts.shrink(large, options)
      },
    })
    queue.add([medium()], series)
    await vi.waitFor(() => expect(states()).toEqual({ 'talk.mp4': 'large' }))
    expect(queue.items[0]).toMatchObject({ cannot: 'needs-converting', splitting: false, progress: 0 })
    expect(send).not.toHaveBeenCalled()
    expect(queue.busy).toBe(false)
    queue.shrink(queue.items[0]!.id)
    await vi.waitFor(() => expect(sending.has('talk.mp4 part 1')).toBe(true))
    expect(copies).toEqual([true, false])
    expect(queue.items[0]!.cannot).toBeUndefined()
  })

  test.each(['no-browser', 'unreadable'] as const)(
    'that fails for a reason making it smaller won’t mend (%s) is not added',
    async (reason) => {
      const { queue, states } = setUp({
        shrink: async function* () {
          throw new CannotShrink(reason)
        },
      })
      queue.add([medium()], series)
      await vi.waitFor(() => expect(states()).toEqual({ 'talk.mp4': 'too-large' }))
    },
  )
})
