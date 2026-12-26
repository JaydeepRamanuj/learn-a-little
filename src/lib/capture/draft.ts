export interface DraftNote {
  text: string
  /** Episode seconds, from when the box was entered. Null while nobody is writing. */
  at: number | null
}

const EMPTY: DraftNote = { text: '', at: null }

/** The note someone is writing, one for each episode. It survives a reload. */
export class Draft {
  private current = EMPTY
  private readonly listeners = new Set<() => void>()
  private readonly key: string

  constructor(
    personId: string,
    episodeId: string,
    private readonly device: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined,
  ) {
    this.key = `learn-a-little:draft:${personId}:${episodeId}`
  }

  readonly getState = () => this.current
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Takes up what was left. Only in a browser, after the page is there. */
  open(): void {
    try {
      const { text, at } = JSON.parse(this.device?.getItem(this.key) ?? 'null') ?? EMPTY
      if (typeof text === 'string' && typeof at === 'number') this.show({ text, at })
    } catch {}
  }

  readonly set = (draft: DraftNote) => {
    this.show(draft)
    // Storage can be full, or switched off.
    try {
      if (draft.text) this.device?.setItem(this.key, JSON.stringify(draft))
      else this.device?.removeItem(this.key)
    } catch {}
  }

  private show(draft: DraftNote) {
    this.current = draft
    for (const listener of this.listeners) listener()
  }
}
