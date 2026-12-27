import { unsavedOf, type Device } from '@/lib/capture/device'
import type { Change, Item } from '@/lib/capture/items'
import { CaptureStore, type Answer } from '@/lib/capture/store'
import type { Outcome, Save } from '@/lib/progress/saver'
import { asSave, type Places } from './places'

interface Options {
  personId: string
  device: Device | undefined
  places: Places
  /** Episodes that are open in some tab, which sends its own notes. */
  inUse: () => Promise<string[]>
  /** What the server has for these episodes. Null when it can't be asked, or someone else is signed in. */
  read: (episodeIds: string[]) => Promise<Item[] | null>
  sendChange: (change: Change) => Promise<Answer>
  sendPlace: (save: Save) => Promise<Outcome>
  newId?: () => string
}

export interface Synced {
  /** How many the server refused for good just now. */
  refused: number
  /** What the server has now, for each episode that something was sent for. */
  confirmed: Map<string, Item[]>
}

/**
 * Sends what was kept on the device while there was no connection. Doing it twice is harmless: notes have their ids from
 * the device. What fails stays for the next time.
 */
export async function sync(options: Options): Promise<Synced> {
  const result = await sendCaptured(options)
  await sendPlaces(options)
  return result
}

async function sendCaptured({ personId, device, inUse, read, sendChange, newId }: Options): Promise<Synced> {
  const nothing: Synced = { refused: 0, confirmed: new Map() }
  const waiting = unsavedOf(device, personId).filter(({ refused }) => !refused)
  if (!waiting.length) return nothing
  const open = await inUse()
  const episodeIds = [...new Set(waiting.map(({ episodeId }) => episodeId))].filter((id) => !open.includes(id))
  if (!episodeIds.length) return nothing
  const items = await read(episodeIds)
  if (!items) return nothing
  // The same rules as on the episode's own page, also for what was changed elsewhere meanwhile.
  const store = new CaptureStore({ personId, episodeIds, items, send: sendChange, device, newId })
  store.open()
  await store.close()
  const { confirmed } = store
  return {
    refused: Object.values(store.getState().status).filter((status) => status === 'refused').length,
    confirmed: new Map(episodeIds.map((id) => [id, confirmed.filter(({ episodeId }) => episodeId === id)])),
  }
}

async function sendPlaces({ places, sendPlace }: Options) {
  for (const place of places.waiting()) {
    const outcome = await sendPlace(asSave(place)).catch((): Outcome => 'failed')
    // The rest would fail too, and must not overtake this one.
    if (outcome === 'failed') return
    places.sent(place)
  }
}
