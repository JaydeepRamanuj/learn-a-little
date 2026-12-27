import { expect, test, vi } from 'vitest'
import { UploadQueue, type QueueSteps, type SaveInput } from '@/lib/uploads/queue'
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
    (sent, _, { signal, onProgress }) =>
      new Promise((resolve, reject) => {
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
  expect(saved[0]).toMatchObject({ seriesId: 'series-1', kind: 'video', storageId: 'stored/2.mp4' })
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

test('a file over the limit is never sent, and one at the limit is', async () => {
  const { queue, send, states } = setUp()
  queue.add([file('big.mp4', 100_000_001), file('fits.mp4', 100_000_000)], series)
  await settle()
  expect(states()).toEqual({ 'big.mp4': 'too-large', 'fits.mp4': 'sending' })
  expect(send.mock.calls.map(([sent]) => sent.name)).toEqual(['fits.mp4'])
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
  queue.add([file('1.mp4'), file('2.mp4'), file('big.mp4', 200_000_000)], series)
  await settle()
  sending.get('1.mp4')!.done()
  await settle()
  queue.clearDone()
  expect(states()).toEqual({ '2.mp4': 'sending', 'big.mp4': 'too-large' })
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
