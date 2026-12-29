import { z } from 'zod'
import { keysOf, write, type Device } from '@/lib/capture/device'
import type { Save } from '@/lib/progress/saver'

const PLACE = 'learn-a-little:place'
/**
 * Saves within this time become one. Midnight falls on a quarter of an hour everywhere on earth, so what was watched on
 * two days never ends up in one save.
 */
const QUARTER = 15 * 60_000

const stored = z.object({
  position: z.number(),
  /** By the clock of the device, like the clock that is asked when it is sent. */
  at: z.number(),
  watched: z.number(),
  complete: z.boolean().optional(),
})
interface Place extends z.output<typeof stored> {
  key: string
  episodeId: string
}

/** Where someone got to while nothing could be sent. Kept on the device until the server has it. */
export class Places {
  constructor(
    private readonly personId: string,
    private readonly device: Device | undefined,
  ) {}

  /** False when the device has no room for it. */
  add({ episodeId, position, age, watched, complete }: Save): boolean {
    const at = Date.now() - age
    const key = [PLACE, this.personId, episodeId, Math.floor(at / QUARTER)].join(':')
    const before = this.read(key)
    write(this.device, key, {
      position,
      at,
      watched: (before?.watched ?? 0) + watched,
      complete: complete ?? before?.complete,
    })
    return this.read(key)?.at === at
  }

  /** Oldest first. */
  waiting(): Place[] {
    return keysOf(this.device, `${PLACE}:${this.personId}:`)
      .flatMap((key) => this.read(key) ?? [])
      .toSorted((a, b) => a.at - b.at)
  }

  /** The server has this much. More may have been watched while it was on its way. */
  sent({ key, at, position, watched }: Place) {
    const now = this.read(key)
    if (!now) return
    const same = now.at === at && now.position === position && now.watched === watched
    write(this.device, key, same ? undefined : { ...now, watched: Math.max(0, now.watched - watched) })
  }

  private read(key: string): Place | undefined {
    try {
      const text = this.device?.getItem(key)
      if (!text) return
      return { ...stored.parse(JSON.parse(text)), key, episodeId: key.split(':')[3]! }
    } catch {
      write(this.device, key, undefined)
    }
  }
}

export const asSave = ({ episodeId, position, at, watched, complete }: Place): Save => ({
  episodeId,
  position,
  age: Math.max(0, Date.now() - at),
  watched,
  complete,
  // Neither, so that only the time decides between this place and one from another device.
  tab: undefined,
  known: null,
})
