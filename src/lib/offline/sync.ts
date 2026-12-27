import { remember, unsavedOf, write, type Device } from '@/lib/capture/device'
import type { CapturedInAll, Change, Item } from '@/lib/capture/items'
import { CaptureStore, type Answer } from '@/lib/capture/store'
import type { Outcome, Save } from '@/lib/progress/saver'
import { inGroups } from './copy'
import { asSave, type Places } from './places'

interface Options {
  personId: string
  device: Device | undefined
  places: Places
  /** Episodes that are open in some tab, which sends its own notes. */
  inUse: () => Promise<string[]>
  /** What the server has for these episodes. Null when it can't be asked, or someone else is signed in. */
  read: (episodeIds: string[]) => Promise<CapturedInAll | null>
  sendChange: (change: Change) => Promise<Answer>
  sendPlace: (save: Save) => Promise<Outcome>
  newId?: () => string
}

export interface Synced {
  /** Whether the server has anything now that it didn't have. */
  sent: boolean
  /** What the server has now, for each episode that something was sent for. */
  confirmed: Map<string, Item[]>
}

/**
 * Sends what was kept on the device while there was no connection. Doing it twice is harmless: notes have their ids from
 * the device. What fails stays for the next time.
 */
export async function sync(options: Options): Promise<Synced> {
  const captured = await sendCaptured(options)
  const placed = await sendPlaces(options)
  return { ...captured, sent: captured.sent || placed }
}

async function sendCaptured({ personId, device, inUse, read, sendChange, newId }: Options): Promise<Synced> {
  const nothing: Synced = { sent: false, confirmed: new Map() }
  const waiting = unsavedOf(device, personId).filter(({ refused }) => !refused)
  if (!waiting.length) return nothing
  const open = await inUse()
  const asked = [...new Set(waiting.map(({ episodeId }) => episodeId))].filter((id) => !open.includes(id))
  if (!asked.length) return nothing
  const items: Item[] = []
  const missing: string[] = []
  for (const some of inGroups(asked)) {
    const there = await read(some)
    if (!there) return nothing
    items.push(...there.items)
    missing.push(...there.missing)
  }
  // Nothing can be saved there any more. That isn't the same as deleted elsewhere: the words are shown in Settings. A
  // delete has none.
  for (const one of waiting)
    if (missing.includes(one.episodeId)) {
      if (one.wanted) remember(device, personId, { ...one, refused: true })
      else write(device, one.key, undefined)
    }
  const episodeIds = asked.filter((id) => !missing.includes(id))
  if (!episodeIds.length) return nothing
  // The same rules as on the episode's own page, also for what was changed elsewhere meanwhile.
  const store = new CaptureStore({ personId, episodeIds, items, send: sendChange, device, newId })
  store.open()
  const sent = await store.close()
  const { confirmed } = store
  return {
    sent,
    confirmed: new Map(episodeIds.map((id) => [id, confirmed.filter(({ episodeId }) => episodeId === id)])),
  }
}

async function sendPlaces({ places, sendPlace }: Options): Promise<boolean> {
  let sent = false
  for (const place of places.waiting()) {
    const outcome = await sendPlace(asSave(place)).catch((): Outcome => 'failed')
    // The rest would fail too, and must not overtake this one.
    if (outcome === 'failed') break
    places.sent(place)
    sent = true
  }
  return sent
}
