import { z } from 'zod'
import { deviceStorage, send, writing } from '@/components/capture/connect'
import { keysOf, setAside, unsavedOf, write } from '@/lib/capture/device'
import type { CapturedInAll } from '@/lib/capture/items'
import { Downloads } from '@/lib/offline/downloads'
import { Places } from '@/lib/offline/places'
import { Shelf } from '@/lib/offline/shelf'
import { sync } from '@/lib/offline/sync'
import { sendPlace } from '@/components/player/session'

/** What this browser keeps for one person. */
export interface OnDevice {
  personId: string
  shelf: Shelf
  downloads: Downloads
  places: Places
}

const EVERYTHING = 'learn-a-little'
const PERSON = `${EVERYTHING}:person`
const kept = new Map<string, OnDevice>()

/** Without locks, in a very old browser, tabs don't wait for each other. */
async function alone(name: string, work: () => Promise<void>, { wait = false, signal }: LockChoice = {}) {
  if (!navigator.locks) return work()
  await navigator.locks.request(
    `${EVERYTHING}:${name}`,
    // A browser takes one or the other.
    wait ? { signal } : { ifAvailable: true },
    async (lock) => {
      if (lock) await work()
    },
  )
}
interface LockChoice {
  wait?: boolean
  signal?: AbortSignal
}

/** Between the tabs of this browser. */
type News = 'downloads' | 'signed out'
const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(EVERYTHING)
const tell = (news: News) => channel?.postMessage(news)
export function onNews(listener: (news: News) => void): () => void {
  const hear = ({ data }: MessageEvent<News>) => listener(data)
  channel?.addEventListener('message', hear)
  return () => channel?.removeEventListener('message', hear)
}

/** The same one for every part of the page. */
export function onDevice(personId: string): OnDevice {
  const there = kept.get(personId)
  if (there) return there
  const device = deviceStorage()
  const shelf = new Shelf(personId)
  const made: OnDevice = {
    personId,
    shelf,
    places: new Places(personId, device),
    downloads: new Downloads({
      personId,
      shelf,
      device,
      alone: (work, options) => alone('download', work, options),
      tell: () => tell('downloads'),
      persist: async () => navigator.storage?.persist?.(),
    }),
  }
  kept.set(personId, made)
  return made
}

/** Who was signed in here last. Without a connection nobody can be asked. */
export function lastPerson(): string | null {
  try {
    return deviceStorage()?.getItem(PERSON) ?? null
  } catch {
    return null
  }
}

/** Remembers who is signed in. The downloads of whoever was here before are removed; what they wrote waits for them. */
export async function welcome({ personId, shelf }: OnDevice): Promise<void> {
  const before = lastPerson()
  try {
    deviceStorage()?.setItem(PERSON, personId)
  } catch {}
  if (!before || before === personId) return
  write(deviceStorage(), `${EVERYTHING}:downloads:${before}`, undefined)
  await shelf.removeOthers()
}

async function read(personId: string, episodeIds: string[]): Promise<CapturedInAll | null> {
  try {
    const response = await fetch(`/api/capture?person=${personId}&episodes=${episodeIds.join()}`)
    return response.ok ? ((await response.json()) as CapturedInAll) : null
  } catch {
    return null
  }
}

let sending: Promise<boolean> | undefined

/**
 * Sends what was kept while there was no connection. True when anything was saved. Whoever asks meanwhile waits for the
 * same answer.
 */
export const sendKept = (device: OnDevice): Promise<boolean> =>
  (sending ??= sendNow(device).finally(() => (sending = undefined)))

async function sendNow({ personId, places, downloads }: OnDevice): Promise<boolean> {
  if (!navigator.onLine) return false
  let done = false
  // Nothing when another tab is doing it.
  await alone('sync', async () => {
    const { sent, confirmed } = await sync({
      personId,
      device: deviceStorage(),
      places,
      inUse: writing,
      read: (episodeIds) => read(personId, episodeIds),
      sendChange: (change) => send(change, personId),
      sendPlace: (save) => sendPlace(save, personId),
    })
    done = sent
    for (const [id, items] of confirmed) await downloads.noted(id, items).catch(() => {})
  })
  return done
}

/** Whether anything still has to be sent, now or once its page is closed. */
export const isWaiting = ({ personId, places }: OnDevice) =>
  places.waiting().length > 0 || unsavedOf(deviceStorage(), personId).some(({ refused }) => !refused)

const toldKey = (personId: string) => `${EVERYTHING}:told:${personId}`

/** What was refused for good, and nobody has heard of yet. */
export function notTold(personId: string): string[] {
  const device = deviceStorage()
  const known = device?.getItem(toldKey(personId)) ?? ''
  return setAside(device, personId).flatMap(({ key }) => (known.includes(key) ? [] : [key]))
}
export const told = (personId: string) =>
  write(
    deviceStorage(),
    toldKey(personId),
    setAside(deviceStorage(), personId).map(({ key }) => key),
  )

const habitsOf = z.object({ speed: z.number(), pauseWhileTyping: z.boolean() })
type Habits = z.output<typeof habitsOf>
const habitsKey = (personId: string) => `${EVERYTHING}:habits:${personId}`

/** How someone likes to watch, for when the server can't be asked. */
export function habits(personId: string): Habits {
  try {
    return habitsOf.parse(JSON.parse(deviceStorage()?.getItem(habitsKey(personId)) ?? 'null'))
  } catch {
    return { speed: 1, pauseWhileTyping: false }
  }
}
export const keepHabits = (personId: string, changed: Partial<Habits>) =>
  write(deviceStorage(), habitsKey(personId), { ...habits(personId), ...changed })

/** What signing out would take away. */
export function wouldLose({ personId, downloads, places }: OnDevice): {
  downloads: number
  unsent: number
  others: boolean
} {
  const device = deviceStorage()
  return {
    downloads: downloads.getState().filter(({ status }) => status !== 'failed' && status !== 'lost').length,
    unsent:
      unsavedOf(device, personId).length +
      keysOf(device, `${EVERYTHING}:draft:${personId}:`).length +
      // Someone's place is one thing for each episode, however often it was saved.
      new Set(places.waiting().map(({ episodeId }) => episodeId)).size,
    // Left by someone whose session ended without signing out. It waits for them, and can't be had again.
    others: ['unsaved', 'draft', 'place'].some((kind) =>
      keysOf(device, `${EVERYTHING}:${kind}:`).some((key) => !key.startsWith(`${EVERYTHING}:${kind}:${personId}:`)),
    ),
  }
}

/** Leaves nothing of anyone behind, except the theme. */
export async function forgetEverything({ downloads, shelf }: OnDevice): Promise<void> {
  downloads.stop()
  const device = deviceStorage()
  for (const key of keysOf(device, EVERYTHING)) write(device, key, undefined)
  try {
    for (const key of keysOf(window.sessionStorage, EVERYTHING)) window.sessionStorage.removeItem(key)
  } catch {}
  await shelf.clear().catch(() => {})
  tell('signed out')
}

/** Bytes this app may still use here, or null when the browser doesn't say. */
export async function freeSpace(): Promise<number | null> {
  try {
    const { quota, usage } = await navigator.storage.estimate()
    return quota === undefined ? null : Math.max(0, quota - (usage ?? 0))
  } catch {
    return null
  }
}
