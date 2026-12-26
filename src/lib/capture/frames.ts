import { UploadRefused } from '@/lib/uploads/send'
import type { Note } from './items'
import type { CaptureStore } from './store'

export interface FrameState {
  /** The picture on this device. */
  url: string
  status: 'sending' | 'saved' | 'failed'
  /** Why, if the server said so. */
  message?: string
}

interface Options {
  store: CaptureStore
  /** Sends a picture to storage and gives its storage id. */
  send: (picture: Blob) => Promise<string>
  /** Makes an address for a picture on this device, and gives it up again. */
  show?: (picture: Blob) => string
  forget?: (url: string) => void
}

interface Entry extends FrameState {
  picture: Blob
  storageId?: string
}

/**
 * The pictures taken during one visit. Each has a note from the start; the note is told which file is its picture once
 * that has arrived. A picture that wasn't sent is gone with the page, and its note stays.
 */
export class Frames {
  private readonly entries = new Map<string, Entry>()
  private readonly listeners = new Set<() => void>()
  private readonly sending = new Set<Promise<void>>()
  private current: Partial<Record<string, FrameState>> = {}

  constructor(private readonly options: Options) {
    // A deleted note may come back, and then without the picture that arrived meanwhile.
    options.store.subscribe(() => this.join())
  }

  /** By the id of the note. */
  readonly getState = () => this.current
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** True while leaving would lose a picture. */
  get busy() {
    const there = new Set(this.options.store.getState().notes.map(({ id }) => id))
    return [...this.entries].some(([id, { status }]) => status !== 'saved' && there.has(id))
  }

  add(note: Note, picture: Blob) {
    const show = this.options.show ?? URL.createObjectURL
    this.entries.set(note.id, { picture, url: show(picture), status: 'sending' })
    this.change()
    this.options.store.put(note)
    this.start(note.id)
  }

  readonly retry = (id: string) => {
    if (this.entries.get(id)?.status === 'failed') this.start(id)
  }

  get isSending() {
    return this.sending.size > 0
  }

  /** Waits for what is on its way. */
  async settled(): Promise<void> {
    while (this.sending.size) await Promise.all(this.sending)
  }

  close() {
    const forget = this.options.forget ?? URL.revokeObjectURL
    for (const { url } of this.entries.values()) forget(url)
    this.entries.clear()
    this.change()
  }

  private start(id: string) {
    const { picture } = this.set(id, { status: 'sending', message: undefined })
    const work = this.options
      .send(picture)
      .then(
        (storageId) => {
          this.set(id, { status: 'saved', storageId })
          this.join()
        },
        (error: unknown) =>
          void this.set(id, { status: 'failed', message: error instanceof UploadRefused ? error.message : undefined }),
      )
      .finally(() => this.sending.delete(work))
    this.sending.add(work)
  }

  /** Tells the notes about pictures that have arrived. */
  private join() {
    for (const note of this.options.store.getState().notes) {
      const storageId = this.entries.get(note.id)?.storageId
      if (storageId && !note.frame) this.options.store.put({ ...note, frame: storageId })
    }
  }

  private set(id: string, values: Partial<Entry>): Entry {
    const entry = { ...this.entries.get(id)!, ...values }
    this.entries.set(id, entry)
    this.change()
    return entry
  }

  private change() {
    this.current = Object.fromEntries(
      [...this.entries].map(([id, { url, status, message }]) => [id, { url, status, ...(message && { message }) }]),
    )
    for (const listener of this.listeners) listener()
  }
}
