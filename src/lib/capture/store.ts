import { inOrder, isMark, isNote, type Change, type Item, type Mark, type Note } from './items'

/** `refused` is for good: sending the same again would not help. */
export type Answer = 'saved' | 'failed' | 'refused'
export type Status = 'saving' | 'saved' | 'failing' | 'refused'
export interface Captured {
  notes: Note[]
  marks: Mark[]
  /** By id. Left out when there is nothing to say. */
  status: Partial<Record<string, Status>>
}

interface Options {
  personId: string
  /** The episodes this page shows. What wasn't saved for others waits until they are opened. */
  episodeIds: string[]
  items: Item[]
  send: (change: Change) => Promise<Answer>
  /** `localStorage`, where there is one. */
  device?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
  newId?: () => string
}

interface Entry {
  type: Item['type']
  id: string
  episodeId: string
  /** What the server has. Null when it isn't there. */
  saved: Item | null
  /** What the person wants. Null when they deleted it. */
  wanted: Item | null
  /** Changed during this visit, so what is here is newer than any list the page brings. */
  touched: boolean
  status?: Status
  timer?: ReturnType<typeof setTimeout>
  sending?: Promise<void>
  failures: number
}

const TYPING_STOPPED = 800
const SHOW_SAVED = 3000
const FIRST_RETRY = 2000
const LAST_RETRY = 30_000
const UNSAVED = 'learn-a-little:unsaved'

const same = (a: Item | null, b: Item | null) => JSON.stringify(a) === JSON.stringify(b)

/** Whether what was found on the device can be used. It may have been written by an older version of the app. */
/** Notes kept by an older version know nothing of pictures. */
const upToDate = <T>(value: T): T =>
  isItem(value) && value.type === 'note' ? { ...value, frame: value.frame ?? null } : value

function isItem(value: unknown): value is Item {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Partial<Record<string, unknown>>
  if (typeof item.id !== 'string' || typeof item.episodeId !== 'string' || typeof item.at !== 'number') return false
  if (item.type === 'note') return typeof item.body === 'string' && (item.kind === 'note' || item.kind === 'recap')
  return item.type === 'mark' && typeof item.reason === 'string' && typeof item.cleared === 'boolean'
}

/**
 * The notes and unclear moments of one page. What the person wants shows at once; for each item one request at a time
 * makes the server agree. So a save can't overtake a delete, whatever the network does. What the server hasn't
 * confirmed is also kept on the device, and is sent when the page is opened again.
 */
export class CaptureStore {
  private readonly entries = new Map<string, Entry>()
  private readonly listeners = new Set<() => void>()
  private current: Captured = { notes: [], marks: [], status: {} }
  private saves = 0
  private closed = false

  constructor(private readonly options: Options) {
    for (const item of options.items) this.add(item)
    this.change()
  }

  readonly getState = () => this.current
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Takes up what an earlier visit couldn't save. Only in a browser, after the page is there. */
  open(): void {
    this.closed = false
    this.saves = 0
    for (const { key, id, base, wanted } of this.unsaved()) {
      if (this.entries.get(id)?.touched) continue
      const entry = this.entries.get(id)
      const saved = entry?.saved ?? null
      const changedElsewhere = !!saved && !same(saved, base) && !same(saved, wanted)
      if (changedElsewhere && wanted?.type !== 'mark') {
        this.forget(key)
        // Both texts are worth something, so neither replaces the other.
        // The picture stays with the one that has it: a file can belong to one note only.
        if (wanted) this.put({ ...wanted, frame: null, id: this.options.newId?.() ?? crypto.randomUUID() })
        continue
      }
      // Cleared or explained here, and deleted elsewhere since.
      if (!saved && base && wanted?.type === 'mark') {
        this.forget(key)
        continue
      }
      const adopted = entry ?? this.entry((wanted ?? base)!)
      this.want(adopted, wanted)
      this.sendSoon(adopted, 0)
    }
    this.flush()
    this.change()
  }

  /** Sends what is waiting. True if anything was saved during the visit. */
  async close(): Promise<boolean> {
    this.closed = true
    this.flush()
    while ([...this.entries.values()].some((entry) => entry.sending))
      await Promise.all([...this.entries.values()].map((entry) => entry.sending))
    if (this.closed) for (const entry of this.entries.values()) clearTimeout(entry.timer)
    return this.saves > 0
  }

  /** Sends what is waiting, for a page that may be about to go away. */
  readonly flush = () => {
    for (const entry of this.entries.values()) if (!same(entry.saved, entry.wanted)) this.sendSoon(entry, 0)
  }

  /** For when the network is back. */
  readonly retry = () => {
    for (const entry of this.entries.values())
      if (entry.status === 'failing') {
        entry.failures = 0
        this.sendSoon(entry, 0)
      }
  }

  /** Adds or changes. `later` is for every key while someone types. */
  readonly put = (item: Item, { later = false } = {}) => {
    const entry = this.entries.get(item.id) ?? this.entry(item)
    this.want(entry, item)
    this.sendSoon(entry, later ? TYPING_STOPPED : 0)
    this.change()
  }

  /** Putting the same item again brings it back as it was. */
  readonly remove = ({ id }: Pick<Item, 'id'>) => {
    const entry = this.entries.get(id)
    if (!entry) return
    this.want(entry, null)
    this.sendSoon(entry, 0)
    this.change()
  }

  /** The page was made again. Its list may have been read before the latest changes here got to the server. */
  readonly receive = (items: Item[]) => {
    for (const [id, entry] of this.entries) if (!entry.touched) this.entries.delete(id)
    for (const item of items) if (!this.entries.has(item.id)) this.add(item)
    this.change()
  }

  private add(item: Item) {
    const entry = this.entry(item)
    entry.saved = entry.wanted = item
  }

  private entry({ type, id, episodeId }: Item): Entry {
    const entry: Entry = { type, id, episodeId, saved: null, wanted: null, touched: false, failures: 0 }
    this.entries.set(id, entry)
    return entry
  }

  private want(entry: Entry, wanted: Item | null) {
    entry.wanted = wanted
    entry.touched = true
    this.remember(entry)
  }

  private sendSoon(entry: Entry, delay: number) {
    clearTimeout(entry.timer)
    entry.timer = undefined
    if (delay > 0) entry.timer = setTimeout(() => this.sendSoon(entry, 0), delay)
    else if (!entry.sending) this.start(entry)
  }

  private start(entry: Entry) {
    const { type, id, wanted } = entry
    if (same(entry.saved, wanted)) {
      if (entry.status !== 'saved') this.say(entry, undefined)
      return
    }
    if (entry.status !== 'failing') this.say(entry, 'saving')
    entry.sending = this.options
      .send(wanted ? { put: wanted } : { remove: { type, id } })
      .catch((): Answer => 'failed')
      .then((answer) => {
        entry.sending = undefined
        this.answered(entry, wanted, answer)
      })
  }

  private answered(entry: Entry, sent: Item | null, answer: Answer) {
    if (answer === 'saved') {
      this.saves++
      entry.failures = 0
      entry.saved = sent
      this.remember(entry)
      this.say(entry, 'saved')
      // Someone still typing is waited for.
      if (!same(sent, entry.wanted)) {
        if (!entry.timer) this.start(entry)
      } else if (!entry.timer) {
        entry.timer = setTimeout(() => {
          entry.timer = undefined
          this.say(entry, undefined)
        }, SHOW_SAVED)
      }
      return
    }
    // What was wanted has changed meanwhile, and that may well be fine.
    if (answer === 'refused' && same(sent, entry.wanted)) return this.say(entry, 'refused')
    this.say(entry, 'failing')
    if (this.closed || entry.timer) return
    this.sendSoon(entry, Math.min(FIRST_RETRY * 2 ** entry.failures++, LAST_RETRY))
  }

  private say(entry: Entry, status: Status | undefined) {
    if (entry.status === status) return
    entry.status = status
    this.change()
  }

  private change() {
    const entries = [...this.entries.values()]
    const items = inOrder(entries.flatMap(({ wanted }) => wanted ?? []))
    // Lists that hold the same things stay the same lists, so that nothing is drawn again for a status.
    const list = <T extends Item>(old: T[], now: T[]) =>
      old.length === now.length && old.every((item, index) => item === now[index]) ? old : now
    this.current = {
      notes: list(this.current.notes, items.filter(isNote)),
      marks: list(this.current.marks, items.filter(isMark)),
      status: Object.fromEntries(entries.flatMap(({ id, status }) => (status ? [[id, status]] : []))),
    }
    for (const listener of this.listeners) listener()
  }

  /** Storage can be full, or switched off. Then the page still works, and only a reload would lose something. */
  private remember(entry: Entry) {
    const { type, id, episodeId, saved: base, wanted } = entry
    const key = [UNSAVED, this.options.personId, episodeId, id].join(':')
    try {
      if (same(base, wanted)) this.device?.removeItem(key)
      else this.device?.setItem(key, JSON.stringify({ type, id, base, wanted }))
    } catch {}
  }

  private forget(key: string) {
    try {
      this.device?.removeItem(key)
    } catch {}
  }

  private unsaved() {
    const { personId, episodeIds } = this.options
    const found: { key: string; type: Item['type']; id: string; base: Item | null; wanted: Item | null }[] = []
    try {
      const { device } = this
      const keys = Array.from({ length: device?.length ?? 0 }, (_, index) => device!.key(index) ?? '')
      for (const key of keys) {
        if (!episodeIds.some((id) => key.startsWith([UNSAVED, personId, id, ''].join(':')))) continue
        try {
          const { type, id, base, wanted } = JSON.parse(device!.getItem(key)!)
          const fine = (value: unknown) => value === null || (isItem(value) && value.type === type && value.id === id)
          if (fine(base) && fine(wanted) && (base || wanted))
            found.push({ key, type, id, base: upToDate(base), wanted: upToDate(wanted) })
          else this.forget(key)
        } catch {
          this.forget(key)
        }
      }
    } catch {}
    return found
  }

  private get device() {
    return this.options.device
  }
}
