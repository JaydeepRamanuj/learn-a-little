import { z } from 'zod'
import { write, type Device } from '@/lib/capture/device'
import type { Item } from '@/lib/capture/items'
import { inGroups, partFile, pictureFile, POSTER, sizeOf, toKeep, type DeviceCopy, type Kept } from './copy'
import type { Shelf } from './shelf'

export interface Wanted {
  id: string
  title: string
  /** The title of its series. */
  series: string
  bytes: number
}
export interface Download extends Wanted {
  /** `lost` was thrown away by the browser. */
  status: 'waiting' | 'loading' | 'kept' | 'lost' | 'failed'
  /** Bytes that have arrived. */
  done?: number
  /** Why it failed. */
  message?: string
}

const STOPPED = 'The download stopped. Check your connection, then try again.'
const NO_ROOM = 'There isn’t enough room on this device. Remove other downloads or files, then try again.'
const GONE = 'This episode isn’t there any more. Reload the page.'
const SIGNED_OUT = 'You are signed out. Sign in again, then try once more.'
const DIDNT_WORK = 'This didn’t work. Try again in a moment.'

interface Options {
  personId: string
  shelf: Shelf
  device: Device | undefined
  /** Lets one tab at a time do something. Without `wait` it gives up when another tab is at it. */
  alone: (work: () => Promise<void>, options: { wait: boolean; signal?: AbortSignal }) => Promise<void>
  fetch?: typeof fetch
  /** Tells other tabs that something changed. */
  tell?: () => void
  /** Asks the browser not to throw anything away. */
  persist?: () => Promise<unknown>
}

/** What went wrong, in words for the person. */
class Problem extends Error {}

const listed = z.array(z.object({ id: z.string(), title: z.string(), series: z.string(), bytes: z.number() }))

/** The episodes someone keeps on this device, and those on their way. One is fetched at a time. */
export class Downloads {
  private current: Download[] = []
  private readonly listeners = new Set<() => void>()
  private readonly running = new Map<string, AbortController>()
  private readonly list: string

  constructor(private readonly options: Options) {
    this.list = `learn-a-little:downloads:${options.personId}`
  }

  readonly getState = () => this.current
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  get busy() {
    return this.running.size > 0
  }

  /** Looks at what is really there. Only in a browser. */
  async open(): Promise<void> {
    const { shelf, alone } = this.options
    await alone(() => shelf.sweep(), { wait: false })
    await this.look()
  }

  /** The same, for when another tab changed something. */
  async look(): Promise<void> {
    const { shelf } = this.options
    const found: Download[] = []
    for (const episode of await shelf.episodes())
      found.push({ ...about(episode), status: (await shelf.whole(episode)) ? 'kept' : 'lost' })
    // The list is kept apart from the files, so that it can tell when they are gone.
    for (const one of this.listed()) if (!found.some(({ id }) => id === one.id)) found.push({ ...one, status: 'lost' })
    const mine = this.current.filter(({ id, status }) => this.running.has(id) || status === 'failed')
    this.show([...found.filter(({ id }) => !mine.some((one) => one.id === id)), ...mine])
  }

  /** Fetches everything of an episode. It counts as downloaded only when all parts are there. */
  async start(wanted: Wanted): Promise<void> {
    if (this.running.has(wanted.id)) return
    const { alone, shelf, persist } = this.options
    const stop = new AbortController()
    const { signal } = stop
    this.running.set(wanted.id, stop)
    this.set({ ...wanted, status: 'waiting' })
    // The browser may say no. Then it only throws things away more easily.
    await persist?.().catch(() => {})
    let begun = false
    const work = () => {
      begun = true
      return this.load(wanted, signal)
    }
    try {
      await alone(work, { wait: true, signal })
      this.running.delete(wanted.id)
    } catch (error) {
      // Before it began, the files may be those of another tab.
      if (begun) await shelf.remove(wanted.id).catch(() => {})
      this.running.delete(wanted.id)
      if (signal.aborted) {
        this.drop(wanted.id)
        // It may have been there before, and lost.
        await this.look().catch(() => {})
      } else this.set({ ...wanted, status: 'failed', message: said(error) })
    }
    this.options.tell?.()
  }

  cancel(id: string): void {
    this.running.get(id)?.abort()
  }

  async remove(id: string): Promise<void> {
    this.cancel(id)
    await this.options.shelf.remove(id)
    this.unlist(id)
    this.drop(id)
    this.options.tell?.()
  }

  async removeAll(): Promise<void> {
    for (const { id } of this.current) await this.remove(id)
  }

  /** Stops everything, for a page that goes away. */
  stop(): void {
    for (const id of this.running.keys()) this.cancel(id)
  }

  /**
   * Brings what is written about the episodes up to date: titles, notes, the place. Those that are gone from the server
   * are removed. `skip` are those that change right now.
   */
  async refresh(skip: string[] = []): Promise<void> {
    const { shelf } = this.options
    const ids = (await shelf.episodes()).map(({ id }) => id).filter((id) => !skip.includes(id))
    if (!ids.length) return
    let copies: DeviceCopy[]
    try {
      copies = []
      for (const some of inGroups(ids)) copies.push(...(await this.ask(some)))
    } catch {
      // Without a connection the old ones are still good.
      return
    }
    for (const id of ids) {
      const copy = copies.find((one) => one.id === id)
      if (!copy) {
        await this.remove(id)
        continue
      }
      await this.pictures(copy)
      await shelf.change(id, (now) => ({
        ...toKeep(copy),
        parts: now.parts,
        transcript: copy.transcript ?? now.transcript,
      }))
    }
    await this.look()
  }

  /** Keeps the notes of a downloaded episode as the server has them. */
  noted(id: string, captured: Item[]): Promise<void> {
    return this.options.shelf.change(id, (now) => ({ ...now, captured }))
  }

  private async load(wanted: Wanted, signal: AbortSignal) {
    const { shelf } = this.options
    const there = (await shelf.episodes()).find(({ id }) => id === wanted.id)
    // Another tab was faster.
    if (there && (await shelf.whole(there))) return this.set({ ...about(there), status: 'kept' })
    this.set({ ...wanted, status: 'loading', done: 0 })
    const [copy] = await this.ask([wanted.id], signal)
    if (!copy) throw new Problem(GONE)
    const bytes = sizeOf(copy)
    let before = 0
    for (const { index, url, bytes: size } of copy.parts) {
      const file = await this.fetchFile(url, signal, (arrived) => {
        this.set({ ...wanted, bytes, status: 'loading', done: before + arrived })
      })
      // A connection that breaks can look like the end of the file.
      if (file.size !== size) throw new Problem(STOPPED)
      await shelf.putFile(wanted.id, partFile(index), file)
      before += size
    }
    await this.pictures(copy, signal)
    signal.throwIfAborted()
    const episode = toKeep(copy)
    if (!(await shelf.keep(episode))) throw new Problem(STOPPED)
    write(this.options.device, this.list, [...this.listed().filter(({ id }) => id !== copy.id), about(episode)])
    this.set({ ...about(episode), status: 'kept' })
  }

  /** The poster, and pictures in notes, that aren't here yet. An episode without them is still worth having. */
  private async pictures({ id, posterUrl, pictures }: DeviceCopy, signal?: AbortSignal) {
    const { shelf } = this.options
    const all = Object.entries(pictures).map(([storageId, url]) => [pictureFile(storageId), url] as const)
    if (posterUrl) all.push([POSTER, posterUrl])
    for (const [name, url] of all)
      try {
        if (!(await shelf.file(id, name))) await shelf.putFile(id, name, await this.fetchFile(url, signal))
      } catch {
        signal?.throwIfAborted()
      }
  }

  private async ask(ids: string[], signal?: AbortSignal): Promise<DeviceCopy[]> {
    const response = await this.fetch(`/api/offline?person=${this.options.personId}&episodes=${ids.join()}`, { signal })
    if (response.status === 401) throw new Problem(SIGNED_OUT)
    if (!response.ok) throw new Problem(DIDNT_WORK)
    return (await response.json()) as DeviceCopy[]
  }

  private async fetchFile(url: string, signal?: AbortSignal, onProgress?: (bytes: number) => void): Promise<Blob> {
    // Otherwise the browser would keep the file a second time.
    const response = await this.fetch(url, { signal, cache: 'no-store' })
    if (!response.ok || !response.body) throw new Problem(DIDNT_WORK)
    const pieces: Uint8Array<ArrayBuffer>[] = []
    let bytes = 0
    const reader = response.body.getReader()
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      pieces.push(next.value)
      bytes += next.value.length
      onProgress?.(bytes)
    }
    return new Blob(pieces, { type: response.headers.get('content-type') ?? '' })
  }

  private get fetch(): typeof fetch {
    return this.options.fetch ?? ((...request) => fetch(...request))
  }

  private listed(): Wanted[] {
    try {
      return listed.parse(JSON.parse(this.options.device?.getItem(this.list) ?? '[]'))
    } catch {
      return []
    }
  }
  private unlist(id: string) {
    const rest = this.listed().filter((one) => one.id !== id)
    write(this.options.device, this.list, rest.length ? rest : undefined)
  }

  private set(download: Download) {
    const there = this.current.some(({ id }) => id === download.id)
    this.show(
      there ? this.current.map((one) => (one.id === download.id ? download : one)) : [...this.current, download],
    )
  }
  private drop(id: string) {
    this.show(this.current.filter((one) => one.id !== id))
  }
  private show(downloads: Download[]) {
    this.current = downloads
    for (const listener of this.listeners) listener()
  }
}

const about = (episode: Kept): Wanted => ({
  id: episode.id,
  title: episode.title,
  series: episode.series.title,
  bytes: sizeOf(episode),
})

function said(error: unknown): string {
  if (error instanceof Problem) return error.message
  return (error as Error | null)?.name === 'QuotaExceededError' ? NO_ROOM : STOPPED
}
