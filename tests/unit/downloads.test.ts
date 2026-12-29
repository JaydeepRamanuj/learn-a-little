import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, test } from 'vitest'
import { toKeep, type DeviceCopy } from '@/lib/offline/copy'
import { Downloads, type Download } from '@/lib/offline/downloads'
import { Shelf } from '@/lib/offline/shelf'
import { Memory } from '../helpers/memory'

const SIGNED = 'https://files.example/s--signature--'
const copy = (rest: Partial<DeviceCopy> = {}): DeviceCopy => ({
  id: 'one',
  title: 'Tools',
  kind: 'video',
  duration: 9,
  number: 1,
  count: 2,
  series: { id: 's', slug: 'agents', title: 'Agents' },
  isOwn: true,
  position: 0,
  finished: false,
  recordedAt: null,
  lastRecap: null,
  captured: [],
  transcript: [{ start: 0, end: 2, text: 'Hello' }],
  parts: [
    { index: 0, startSeconds: 0, durationSeconds: 5, bytes: 6, url: `${SIGNED}/a` },
    { index: 1, startSeconds: 5, durationSeconds: 4, bytes: 4, url: `${SIGNED}/b` },
  ],
  posterUrl: `${SIGNED}/poster`,
  pictures: { 'frame-1': `${SIGNED}/frame` },
  ...rest,
})
const wanted = { id: 'one', title: 'Tools', series: 'Agents', bytes: 10 }

let memory: Memory
let shelf: Shelf
/** What the server knows, and the files. A function answers in its own way. */
let copies: DeviceCopy[]
let files: Record<string, string | ((signal?: AbortSignal | null) => Response | Promise<Response>)>
let asked: string[]

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  memory = new Memory()
  shelf = new Shelf('me')
  copies = [copy()]
  files = { a: 'aaaaaa', b: 'bbbb', poster: 'P', frame: 'F' }
  asked = []
})

function make(rest: Partial<ConstructorParameters<typeof Downloads>[0]> = {}) {
  return new Downloads({
    personId: 'me',
    shelf,
    device: memory,
    alone: (work) => work(),
    fetch: async (address, options) => {
      const url = String(address)
      asked.push(url)
      options?.signal?.throwIfAborted()
      if (url.startsWith('/api/offline')) {
        const ids = new URL(url, 'http://localhost').searchParams.get('episodes')!.split(',')
        return Response.json(copies.filter(({ id }) => ids.includes(id)))
      }
      const file = files[url.split('/').at(-1)!]
      if (file === undefined) return new Response(null, { status: 404 })
      return typeof file === 'string' ? new Response(file) : file(options?.signal)
    },
    ...rest,
  })
}
const only = (downloads: Downloads): Partial<Download> | undefined => downloads.getState()[0]
const leftFiles = async () => {
  const names = ['part 0', 'part 1', 'poster', 'picture frame-1']
  const there = await Promise.all(names.map((name) => shelf.file('one', name)))
  return names.filter((_, index) => there[index])
}

describe('downloading', () => {
  test('brings every part, the pictures and the words, and says how far it is', async () => {
    const downloads = make()
    const seen: (number | undefined)[] = []
    downloads.subscribe(() => only(downloads)?.status === 'loading' && seen.push(only(downloads)!.done))
    await downloads.start(wanted)
    expect(only(downloads)).toEqual({ ...wanted, status: 'kept' })
    expect(seen).toEqual([0, 6, 10])
    expect(await (await shelf.file('one', 'part 1'))!.text()).toBe('bbbb')
    expect(await leftFiles()).toEqual(['part 0', 'part 1', 'poster', 'picture frame-1'])
    expect((await shelf.episodes())[0]).toMatchObject({ title: 'Tools', transcript: [{ text: 'Hello' }] })
  })

  test('keeps no signed address', async () => {
    await make().start(wanted)
    expect(JSON.stringify(await shelf.episodes())).not.toContain('signature')
    expect(memory.getItem('learn-a-little:downloads:me')).not.toContain('signature')
  })

  test('that breaks off halfway leaves nothing, says so, and works the second time', async () => {
    let pull = 0
    files.b = () =>
      new Response(
        new ReadableStream({
          pull: (stream) => (pull++ ? stream.error(new TypeError('network')) : stream.enqueue(new Uint8Array(2))),
        }),
      )
    const downloads = make()
    await downloads.start(wanted)
    expect(only(downloads)).toMatchObject({ status: 'failed', message: expect.stringContaining('connection') })
    expect(await shelf.episodes()).toEqual([])
    expect(await leftFiles()).toEqual([])
    files.b = 'bbbb'
    await downloads.start(wanted)
    expect(only(downloads)).toMatchObject({ status: 'kept' })
  })

  test('isn’t done when a part is shorter than it should be, or refused', async () => {
    for (const part of ['bb', () => new Response(null, { status: 401 })]) {
      files.b = part
      const downloads = make()
      await downloads.start(wanted)
      expect(only(downloads)).toMatchObject({ status: 'failed' })
      expect(await shelf.episodes()).toEqual([])
    }
  })

  test('does without a picture that can’t be had', async () => {
    delete files.poster
    const downloads = make()
    await downloads.start(wanted)
    expect(only(downloads)).toMatchObject({ status: 'kept' })
  })

  test('can be stopped, and leaves nothing', async () => {
    const downloads = make()
    files.b = (signal) =>
      new Promise((_, reject) => {
        signal!.addEventListener('abort', () => reject(signal!.reason))
        downloads.cancel('one')
      })
    await downloads.start(wanted)
    expect(downloads.getState()).toEqual([])
    expect(await leftFiles()).toEqual([])
    expect(downloads.busy).toBe(false)
  })

  test('says when the device is full, the episode is gone, or someone is signed out', async () => {
    class Full extends Shelf {
      override putFile = async () => {
        throw new DOMException('full', 'QuotaExceededError')
      }
    }
    const full = make({ shelf: new Full('me') })
    await full.start(wanted)
    expect(only(full)).toMatchObject({ status: 'failed', message: expect.stringContaining('room') })
    copies = []
    const gone = make()
    await gone.start(wanted)
    expect(only(gone)).toMatchObject({ status: 'failed', message: expect.stringContaining('isn’t there') })
    const out = make({ fetch: async () => new Response(null, { status: 401 }) })
    await out.start(wanted)
    expect(only(out)).toMatchObject({ status: 'failed', message: expect.stringContaining('signed out') })
  })

  test('of the same episode twice is one download', async () => {
    const downloads = make()
    await Promise.all([downloads.start(wanted), downloads.start(wanted)])
    expect(asked.filter((url) => url.endsWith('/a'))).toHaveLength(1)
  })
})

describe('later', () => {
  test('a download is there after a restart', async () => {
    await make().start(wanted)
    const again = make()
    await again.open()
    expect(again.getState()).toEqual([{ ...wanted, status: 'kept' }])
  })

  test('one that the browser threw away, in part or whole, is called lost, and can be had again', async () => {
    await make().start(wanted)
    await shelf.putFile('one', 'part 1', new Blob([]))
    const part = make()
    await part.open()
    expect(only(part)).toMatchObject({ status: 'lost', title: 'Tools' })

    await shelf.clear()
    const whole = make()
    await whole.open()
    expect(only(whole)).toMatchObject({ status: 'lost', title: 'Tools' })
    await whole.start(wanted)
    expect(whole.getState()).toEqual([{ ...wanted, status: 'kept' }])
  })

  test('one that was lost and can’t be had again is still known after a restart', async () => {
    await make().start(wanted)
    await shelf.clear()
    files.b = 'bb'
    const downloads = make()
    await downloads.open()
    await downloads.start(wanted)
    expect(only(downloads)).toMatchObject({ status: 'failed' })
    const again = make()
    await again.open()
    expect(only(again)).toMatchObject({ status: 'lost', title: 'Tools' })
  })

  test('when another tab has just fetched it, it isn’t fetched again', async () => {
    let first: Promise<void> | undefined
    const downloads = make({
      alone: async (work) => {
        await (first ??= make().start(wanted))
        await work()
      },
    })
    await downloads.start(wanted)
    expect(only(downloads)).toMatchObject({ status: 'kept' })
    expect(asked.filter((url) => url.endsWith('/a'))).toHaveLength(1)
  })

  test('giving up while another tab is fetching it doesn’t take that one’s files', async () => {
    const downloads = make({
      alone: async (_, { signal }) => {
        await make().start(wanted)
        downloads.cancel('one')
        signal?.throwIfAborted()
      },
    })
    await downloads.start(wanted)
    expect(await shelf.episodes()).toHaveLength(1)
    expect(downloads.getState()).toEqual([{ ...wanted, status: 'kept' }])
  })

  test('files of a download whose page was closed are cleaned up, but not while another tab is at it', async () => {
    await shelf.putFile('one', 'part 0', new Blob(['aaaaaa']))
    await make({ alone: async () => {} }).open()
    expect(await leftFiles()).toEqual(['part 0'])
    await make().open()
    expect(await leftFiles()).toEqual([])
  })

  test('removing takes the files along, and nothing of other episodes', async () => {
    copies = [copy(), copy({ id: 'two' })]
    const downloads = make()
    await downloads.start(wanted)
    await downloads.start({ ...wanted, id: 'two' })
    await downloads.remove('one')
    expect(await leftFiles()).toEqual([])
    expect(await shelf.file('two', 'part 0')).toBeDefined()
    expect(downloads.getState().map(({ id }) => id)).toEqual(['two'])
    await downloads.removeAll()
    expect(await shelf.file('two', 'part 0')).toBeUndefined()
    expect(memory.length).toBe(0)
  })

  test('titles, notes and places are brought up to date, and what is gone from the server goes', async () => {
    copies = [copy(), copy({ id: 'two' })]
    const downloads = make()
    await downloads.start(wanted)
    await downloads.start({ ...wanted, id: 'two' })
    copies = [copy({ title: 'Better title', position: 4, transcript: null })]
    await downloads.refresh()
    expect(downloads.getState().map(({ title }) => title)).toEqual(['Better title'])
    expect((await shelf.episodes())[0]).toMatchObject({ position: 4, transcript: [{ text: 'Hello' }] })
  })

  test('more of them than the server answers for at once are asked for in turns', async () => {
    const ids = Array.from({ length: 101 }, (_, index) => `episode ${index}`)
    for (const id of ids) {
      for (const [index, bytes] of [6, 4].entries())
        await shelf.putFile(id, `part ${index}`, new Blob(['x'.repeat(bytes)]))
      await shelf.keep(toKeep(copy({ id })))
    }
    // All are there still, except the last: its series isn't shared any more.
    copies = ids.slice(0, 100).map((id) => copy({ id, posterUrl: null, pictures: {} }))
    await make().refresh()
    const sizes = asked.map((url) => new URL(url, 'http://localhost').searchParams.get('episodes')!.split(',').length)
    expect(sizes).toEqual([100, 1])
    expect(await shelf.episodes()).toHaveLength(100)
  })

  test('nothing is removed because the server can’t be reached, or someone else is signed in', async () => {
    await make().start(wanted)
    for (const status of [401, 500]) {
      const downloads = make({ fetch: async () => new Response(null, { status }) })
      await downloads.refresh()
    }
    await make({ fetch: async () => Promise.reject(new TypeError()) }).refresh()
    expect(await shelf.episodes()).toHaveLength(1)
  })

  test('someone else on the same device sees nothing of it, and takes it away', async () => {
    await make().start(wanted)
    const other = new Shelf('someone else')
    expect(await other.episodes()).toEqual([])
    await other.removeOthers()
    expect(await shelf.episodes()).toEqual([])
    expect(await leftFiles()).toEqual([])
  })
})
