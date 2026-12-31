import { LIMITS } from '@/lib/storage/types'
import { byName, mediaKindOf, titleFrom, type MediaKind } from './files'
import { CannotShrink, type CannotShrinkReason } from './plan'
import { NotSaved, UploadRefused } from './send'

export interface TargetSeries {
  id: string
  slug: string
  title: string
}
export interface QueueItem {
  id: string
  name: string
  bytes: number
  series: TargetSeries
  /**
   * `large` is over the limit, and waits until someone asks for it to be made smaller; `shrinking` is being made smaller
   * and sent in parts. `too-large` and `refused` were never sent. `failed` can be tried again.
   */
  status: 'waiting' | 'sending' | 'shrinking' | 'saving' | 'done' | 'failed' | 'large' | 'too-large' | 'refused'
  /** From 0 to 1. For a file made smaller, of the whole file. */
  progress: number
  /** Which part of a file made smaller is being made or sent. */
  step?: { doing: 'making' | 'sending'; part: number; parts: number }
  /** Why this browser couldn't make it smaller. */
  cannot?: CannotShrinkReason
  message?: string
}
export interface SaveInput {
  seriesId: string
  title: string
  kind: MediaKind
  /** The parts, in order. One, unless the file was made smaller in parts. */
  storageIds: string[]
  posterStorageId?: string
  /** The episode this one should stand in front of. */
  before?: string
}
/** How far making one part is. */
export interface ShrinkProgress {
  part: number
  parts: number
  /** From 0 to 1. */
  made: number
}
/** A part of a file made smaller, ready to be sent. */
export interface ShrunkPart {
  file: Blob
  kind: MediaKind
  contentType: string
  part: number
  /** May grow while it is made: a part that came out too large is made again shorter. */
  parts: number
}

/** What the queue needs done. Given to it, so that it can be tested without a browser. */
export interface QueueSteps {
  /** Sends the file and gives its storage id. */
  send(
    file: Blob,
    as: { kind: MediaKind; contentType: string },
    options: { signal: AbortSignal; onProgress: (part: number) => void },
  ): Promise<string>
  /** Takes and sends a picture of a video. Gives its storage id. */
  picture(file: File, signal: AbortSignal): Promise<string | undefined>
  /**
   * Makes a file that is too large into parts that fit, one at a time. A part is deleted when the next one is asked for,
   * and when the queue stops early. Throws `CannotShrink` before making anything when this browser can't.
   */
  shrink(
    file: File,
    options: { limit: number; signal: AbortSignal; onProgress: (progress: ShrinkProgress) => void },
  ): AsyncIterable<ShrunkPart>
  /** Gives the id of the new episode. */
  save(input: SaveInput): Promise<string>
}

const AT_ONCE = 2
/** Making a file smaller takes most of what the computer has. */
const SHRINKING_AT_ONCE = 1
/** Of the time for one part, about this share is making it, the rest sending it. */
const MAKING_SHARE = 0.8

/** What will happen to a file, before anything is done with it. */
function judge(file: File, limit: number): { as: Work['as']; large: boolean } | 'refused' {
  const as = mediaKindOf(file.name, file.type)
  if (!as) return 'refused'
  return { as, large: file.size > limit }
}

/**
 * About how much of these files would really be sent. A file made smaller is counted as it is: more than will be sent,
 * which warns a little early at worst.
 */
export const bytesToSend = (files: File[]) =>
  files.reduce((sum, file) => sum + (mediaKindOf(file.name, file.type) ? file.size : 0), 0)

interface Work {
  file: File
  as: { kind: MediaKind; contentType: string }
  /** Over the limit: made smaller in parts. */
  large: boolean
  stop?: AbortController
  /** Kept when only saving failed, so that trying again doesn't send the file again. */
  sent?: { storageIds: string[]; kind: MediaKind; posterStorageId?: string }
  episodeId?: string
}

const UNDERWAY = new Set<QueueItem['status']>(['waiting', 'sending', 'shrinking', 'saving'])

/** Sends files to storage, two at a time, and saves each as an episode in the order of their names. */
export class UploadQueue {
  /** In the order the episodes will have. A new array after every change. */
  items: readonly QueueItem[] = []
  private readonly work = new Map<string, Work>()
  private readonly listeners = new Set<() => void>()
  private saving: Promise<unknown> = Promise.resolve()
  private count = 0

  constructor(
    private readonly steps: QueueSteps,
    /** Of a video or recording that can be sent as it is. */
    private readonly limit: number = LIMITS.mediaBytes,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** True while leaving the page would lose something. */
  get busy() {
    return this.items.some(({ status }) => UNDERWAY.has(status))
  }

  /** What is still to come from the files that are on their way. */
  get unsavedBytes() {
    return this.items.filter(({ status }) => UNDERWAY.has(status)).reduce((sum, item) => sum + item.bytes, 0)
  }

  add(files: File[], series: TargetSeries) {
    const added = files.map((file): QueueItem => {
      const id = `upload-${++this.count}`
      const item = { id, name: file.name, bytes: file.size, series, progress: 0 }
      const verdict = judge(file, this.limit)
      if (verdict === 'refused') return { ...item, status: 'refused', message: "This type of file can't be added." }
      this.work.set(id, { file, ...verdict })
      return { ...item, status: verdict.large ? 'large' : 'waiting' }
    })
    const all = [...this.items, ...added]
    const seriesIds = [...new Set(all.map((item) => item.series.id))]
    this.set(
      all.sort((a, b) => seriesIds.indexOf(a.series.id) - seriesIds.indexOf(b.series.id) || byName(a.name, b.name)),
    )
    this.next()
  }

  /** Starts making a file that is too large smaller. It waits its turn. */
  shrink(id: string) {
    if (this.find(id)?.status !== 'large') return
    this.change(id, { status: 'waiting' })
    this.next()
  }

  retry(id: string) {
    if (this.find(id)?.status !== 'failed') return
    this.change(id, { status: 'waiting', progress: 0, step: undefined, message: undefined })
    this.next()
  }

  /** Cancels a file that is on its way, or takes one that is finished off the list. */
  remove(id: string) {
    if (this.find(id)?.status === 'saving') return
    this.work.get(id)?.stop?.abort()
    this.work.delete(id)
    this.set(this.items.filter((item) => item.id !== id))
    this.next()
  }

  clearDone() {
    for (const item of this.items) if (item.status === 'done') this.work.delete(item.id)
    this.set(this.items.filter((item) => item.status !== 'done'))
  }

  stop() {
    for (const work of this.work.values()) work.stop?.abort()
    this.work.clear()
    this.set([])
  }

  private find = (id: string) => this.items.find((item) => item.id === id)

  private set(items: QueueItem[]) {
    this.items = items
    for (const listener of this.listeners) listener()
  }

  private change(id: string, values: Partial<QueueItem>) {
    this.set(this.items.map((item) => (item.id === id ? { ...item, ...values } : item)))
  }

  private next() {
    const count = (status: QueueItem['status']) => this.items.filter((item) => item.status === status).length
    for (;;) {
      const room = { small: count('sending') < AT_ONCE, large: count('shrinking') < SHRINKING_AT_ONCE }
      const item = this.items.find(
        (one) => one.status === 'waiting' && room[this.work.get(one.id)!.large ? 'large' : 'small'],
      )
      if (!item) return
      this.change(item.id, { status: this.work.get(item.id)!.large ? 'shrinking' : 'sending' })
      void this.run(item)
    }
  }

  private async run({ id, name, series }: QueueItem) {
    const work = this.work.get(id)!
    const { signal } = (work.stop = new AbortController())
    try {
      if (!work.sent) {
        const [{ storageIds, kind }, posterStorageId] = await Promise.all([
          work.large ? this.sendSmaller(id, work, signal) : this.sendWhole(id, work, signal),
          work.as.kind === 'video' ? this.steps.picture(work.file, signal).catch(() => undefined) : undefined,
        ])
        work.sent = { storageIds, kind, posterStorageId }
      }
      if (signal.aborted) return
      this.change(id, { status: 'saving', progress: 1, step: undefined })
      this.next()

      const input = { seriesId: series.id, title: titleFrom(name), ...work.sent! }
      // One at a time, because the place of an episode depends on the ones already saved.
      const saved = this.saving.then(() => this.steps.save({ ...input, before: this.savedAfter(id) }))
      this.saving = saved.catch(() => {})
      work.episodeId = await saved
      this.change(id, { status: 'done' })
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof CannotShrink) {
        this.change(id, { status: 'too-large', progress: 0, step: undefined, cannot: error.reason })
        return this.next()
      }
      const refused = error instanceof UploadRefused
      // The stored file is of no use then. What nobody saves is deleted after a day.
      if (refused) work.sent = undefined
      this.change(id, {
        status: 'failed',
        message:
          refused || error instanceof NotSaved
            ? error.message
            : 'The upload stopped. Check your connection, then try again.',
      })
      this.next()
    }
  }

  private async sendWhole(id: string, work: Work, signal: AbortSignal) {
    const onProgress = (progress: number) => {
      if (!signal.aborted) this.change(id, { progress })
    }
    return { storageIds: [await this.steps.send(work.file, work.as, { signal, onProgress })], kind: work.as.kind }
  }

  /** Each part is sent before the next is made, and given its own ticket just before. */
  private async sendSmaller(id: string, work: Work, signal: AbortSignal) {
    const show = (doing: 'making' | 'sending', part: number, parts: number, share: number) => {
      if (signal.aborted) return
      const done = doing === 'making' ? share * MAKING_SHARE : MAKING_SHARE + share * (1 - MAKING_SHARE)
      this.change(id, { step: { doing, part, parts }, progress: (part - 1 + done) / parts })
    }
    const storageIds: string[] = []
    // A video file may hold only sound.
    let made = work.as.kind
    const parts = this.steps.shrink(work.file, {
      limit: this.limit,
      signal,
      onProgress: ({ part, parts: count, made }) => show('making', part, count, made),
    })
    for await (const { file, kind, contentType, part, parts: count } of parts) {
      made = kind
      show('sending', part, count, 0)
      const onProgress = (share: number) => show('sending', part, count, share)
      storageIds.push(await this.steps.send(file, { kind, contentType }, { signal, onProgress }))
    }
    return { storageIds, kind: made }
  }

  /** The first saved episode that comes after this file by name, in the same series. */
  private savedAfter(id: string) {
    const place = this.items.findIndex((item) => item.id === id)
    const series = this.items[place]?.series.id
    return this.items
      .slice(place + 1)
      .filter((item) => item.series.id === series && item.status === 'done')
      .map((item) => this.work.get(item.id)?.episodeId)
      .find(Boolean)
  }
}
