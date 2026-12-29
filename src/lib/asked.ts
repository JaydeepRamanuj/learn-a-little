import { z } from 'zod'
import type { Answer } from './ask'

const KEPT = 20

export interface Asked extends Answer {
  id: string
  question: string
}
const NONE: Asked[] = []
const stored = z.array(
  z.object({
    id: z.string(),
    question: z.string(),
    text: z.string(),
    moments: z.array(z.object({ episodeId: z.string(), at: z.number().min(0) })),
  }),
)

/** The last questions about one series and their answers, the newest first. On this device only. */
export class AskedBefore {
  private current = NONE
  private readonly listeners = new Set<() => void>()
  private readonly key: string

  constructor(
    personId: string,
    seriesId: string,
    private readonly device: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined,
  ) {
    this.key = `learn-a-little:asked:${personId}:${seriesId}`
  }

  readonly getState = () => this.current
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Takes up what is there. Only in a browser, after the page is there. */
  open(): void {
    this.show(this.read())
  }

  add(one: Asked): void {
    // Another tab may have asked something meanwhile.
    this.show([one, ...this.read()].slice(0, KEPT))
    // Storage can be full, or switched off.
    try {
      this.device?.setItem(this.key, JSON.stringify(this.current))
    } catch {}
  }

  clear(): void {
    this.show(NONE)
    try {
      this.device?.removeItem(this.key)
    } catch {}
  }

  private read(): Asked[] {
    try {
      const text = this.device?.getItem(this.key)
      return text ? stored.parse(JSON.parse(text)) : this.current
    } catch {
      return this.current
    }
  }

  private show(asked: Asked[]) {
    this.current = asked
    for (const listener of this.listeners) listener()
  }
}

/**
 * What can still be shown: a moment whose episode was deleted is gone, and so is an answer that has none left. An answer
 * never stands without the moments it came from.
 */
export const stillThere = (asked: Asked[], episodeIds: Set<string>): Asked[] =>
  asked.flatMap((one) => {
    if (!one.moments.length) return [{ ...one, text: '' }]
    const moments = one.moments.filter(({ episodeId }) => episodeIds.has(episodeId))
    return moments.length ? [{ ...one, moments }] : []
  })
