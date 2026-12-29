import { beforeEach, expect, test, vi } from 'vitest'
import { Frames } from '@/lib/capture/frames'
import type { Change, Note } from '@/lib/capture/items'
import { CaptureStore } from '@/lib/capture/store'
import { UploadRefused } from '@/lib/uploads/send'

const note: Note = { type: 'note', id: 'n1', episodeId: 'one', kind: 'note', at: 5, body: 'Saved frame', frame: null }
const picture = new Blob(['picture'])

let sent: Change[]
let uploads: { succeed: (storageId: string) => void; fail: (error: Error) => void }[]
let store: CaptureStore
let frames: Frames
const forgotten: string[] = []

beforeEach(() => {
  sent = []
  uploads = []
  forgotten.length = 0
  store = new CaptureStore({
    ...{ personId: 'me', episodeIds: ['one'], items: [] },
    send: async (change) => {
      sent.push(change)
      return 'saved'
    },
  })
  frames = new Frames({
    store,
    send: () => new Promise((succeed, fail) => uploads.push({ succeed, fail })),
    show: () => 'blob:picture',
    forget: (address) => forgotten.push(address),
  })
})
const settle = () => vi.waitFor(() => expect(store.getState().status.n1).not.toBe('saving'))
const kept = () => store.getState().notes[0]

test('the note and its picture show at once, and the picture joins the note when it has arrived', async () => {
  frames.add(note, picture)
  expect(kept()).toEqual(note)
  expect(frames.getState()).toEqual({ n1: { url: 'blob:picture', status: 'sending' } })
  await settle()
  uploads[0]!.succeed('image/1')
  await frames.settled()
  expect(kept()).toEqual({ ...note, frame: 'image/1' })
  // The one that is there already goes on being shown, so nothing is fetched or flickers.
  expect(frames.getState()).toEqual({ n1: { url: 'blob:picture', status: 'saved' } })
  await settle()
  expect(sent.at(-1)).toEqual({ put: { ...note, frame: 'image/1' } })
})

test('words written while the picture is on its way are kept', async () => {
  frames.add(note, picture)
  store.put({ ...note, body: 'The loop' })
  uploads[0]!.succeed('image/1')
  await frames.settled()
  expect(kept()).toEqual({ ...note, body: 'The loop', frame: 'image/1' })
})

test('when it fails the note stays, and trying again sends the same picture', async () => {
  frames.add(note, picture)
  uploads[0]!.fail(new Error('No network'))
  await frames.settled()
  expect(kept()).toEqual(note)
  expect(frames.getState().n1).toMatchObject({ url: 'blob:picture', status: 'failed' })
  expect(frames.busy).toBe(true)
  frames.retry('n1')
  // Pressing twice doesn't send it twice.
  frames.retry('n1')
  expect(uploads).toHaveLength(2)
  expect(frames.getState().n1).toEqual({ url: 'blob:picture', status: 'sending' })
  uploads[1]!.succeed('image/2')
  await frames.settled()
  expect(kept()?.frame).toBe('image/2')
  expect(frames.busy).toBe(false)
})

test('a refusal is passed on in the server’s words', async () => {
  frames.add(note, picture)
  uploads[0]!.fail(new UploadRefused('Sign in to add files.'))
  await frames.settled()
  expect(frames.getState().n1).toMatchObject({ status: 'failed', message: 'Sign in to add files.' })
})

test('a note deleted meanwhile stays deleted, and gets its picture when it comes back', async () => {
  frames.add(note, picture)
  store.remove(note)
  uploads[0]!.succeed('image/1')
  await frames.settled()
  expect(store.getState().notes).toEqual([])
  expect(frames.busy).toBe(false)
  store.put(note)
  expect(kept()).toEqual({ ...note, frame: 'image/1' })
})

test('leaving gives the pictures back to the browser', async () => {
  frames.add(note, picture)
  uploads[0]!.succeed('image/1')
  await frames.settled()
  frames.close()
  expect(forgotten).toEqual(['blob:picture'])
  expect(frames.getState()).toEqual({})
})
