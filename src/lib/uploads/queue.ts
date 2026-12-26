import { limitFor } from '@/lib/storage/types'
import { byName, mediaKindOf, titleFrom, type MediaKind } from './files'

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
  /** `too-large` and `refused` were never sent. `failed` can be tried again. */
  status: 'waiting' | 'sending' | 'saving' | 'done' | 'failed' | 'too-large' | 'refused'
  /** From 0 to 1. */
  progress: number
  message?: string
}
export interface SaveInput {
  seriesId: string
  title: string
  kind: MediaKind
  storageId: string
  posterStorageId?: string
  /** The episode this one should stand in front of. */
  before?: string
}
/** What the queue needs done. Given to it, so that it can be tested without a browser. */
export interface QueueSteps {
  /** Sends the file and gives its storage id. */
  send(
    file: File,
    as: { kind: MediaKind; contentType: string },
    options: { signal: AbortSignal; onProgress: (part: number) => void },
  ): Promise<string>
  /** Takes and sends a picture of a video. Gives its storage id. */
  picture(file: File, signal: AbortSignal): Promise<string | undefined>
  /** Gives the id of the new episode. */
  save(input: SaveInput): Promise<string>
}

/** The server said no, with a reason for the person. Any other error counts as a lost connection. */
export class UploadRefused extends Error {
  override name = 'UploadRefused'
}

const AT_ONCE = 2

/** What will happen to a file, before anything is done with it. */
function judge(file: File): { as: Work['as'] } | 'refused' | 'too-large' {
  const as = mediaKindOf(file.name, file.type)
  if (!as) return 'refused'
  return file.size > limitFor(as.kind) ? 'too-large' : { as }
}

/** How much of these files would really be sent. */
export const bytesToSend = (files: File[]) =>
  files.reduce((sum, file) => sum + (typeof judge(file) === 'object' ? file.size : 0), 0)

interface Work {
  file: File
  as: { kind: MediaKind; contentType: string }
  stop?: AbortController
  /** Kept when only saving failed, so that trying again doesn't send the file again. */
  sent?: { storageId: string; posterStorageId?: string }
  episodeId?: string
}

/** Sends files to storage, two at a time, and saves each as an episode in the order of their names. */
export class UploadQueue {
  /** In the order the episodes will have. A new array after every change. */
  items: readonly QueueItem[] = []
  private readonly work = new Map<string, Work>()
  private readonly listeners = new Set<() => void>()
  private saving: Promise<unknown> = Promise.resolve()
  private count = 0

  constructor(private readonly steps: QueueSteps) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** True while leaving the page would lose something. */
  get busy() {
    return this.items.some(({ status }) => status === 'waiting' || status === 'sending' || status === 'saving')
  }

  /** What is still to come from the files that are on their way. */
  get unsavedBytes() {
    return this.items
      .filter(({ status }) => status === 'waiting' || status === 'sending' || status === 'saving')
      .reduce((sum, item) => sum + item.bytes, 0)
  }

  add(files: File[], series: TargetSeries) {
    const added = files.map((file): QueueItem => {
      const id = `upload-${++this.count}`
      const item = { id, name: file.name, bytes: file.size, series, progress: 0 }
      const verdict = judge(file)
      if (verdict === 'refused') return { ...item, status: 'refused', message: "This type of file can't be added." }
      if (verdict === 'too-large') return { ...item, status: 'too-large' }
      this.work.set(id, { file, as: verdict.as })
      return { ...item, status: 'waiting' }
    })
    const all = [...this.items, ...added]
    const seriesIds = [...new Set(all.map((item) => item.series.id))]
    this.set(
      all.sort((a, b) => seriesIds.indexOf(a.series.id) - seriesIds.indexOf(b.series.id) || byName(a.name, b.name)),
    )
    this.next()
  }

  retry(id: string) {
    if (this.find(id)?.status !== 'failed') return
    this.change(id, { status: 'waiting', progress: 0, message: undefined })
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
    for (;;) {
      if (this.items.filter((item) => item.status === 'sending').length >= AT_ONCE) return
      const item = this.items.find((one) => one.status === 'waiting')
      if (!item) return
      this.change(item.id, { status: 'sending' })
      void this.run(item)
    }
  }

  private async run({ id, name, series }: QueueItem) {
    const work = this.work.get(id)!
    const { signal } = (work.stop = new AbortController())
    try {
      if (!work.sent) {
        const onProgress = (progress: number) => {
          if (!signal.aborted) this.change(id, { progress })
        }
        const [storageId, posterStorageId] = await Promise.all([
          this.steps.send(work.file, work.as, { signal, onProgress }),
          work.as.kind === 'video' ? this.steps.picture(work.file, signal).catch(() => undefined) : undefined,
        ])
        work.sent = { storageId, posterStorageId }
      }
      if (signal.aborted) return
      this.change(id, { status: 'saving', progress: 1 })
      this.next()

      const input = { seriesId: series.id, title: titleFrom(name), kind: work.as.kind, ...work.sent }
      // One at a time, because the place of an episode depends on the ones already saved.
      const saved = this.saving.then(() => this.steps.save({ ...input, before: this.savedAfter(id) }))
      this.saving = saved.catch(() => {})
      work.episodeId = await saved
      this.change(id, { status: 'done' })
    } catch (error) {
      if (signal.aborted) return
      const refused = error instanceof UploadRefused
      // The stored file is of no use then. What nobody saves is deleted after a day.
      if (refused) work.sent = undefined
      this.change(id, {
        status: 'failed',
        message: refused ? error.message : 'The upload stopped. Check your connection, then try again.',
      })
      this.next()
    }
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
