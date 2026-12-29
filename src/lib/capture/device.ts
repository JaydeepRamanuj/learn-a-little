import type { Item } from './items'

export type Device = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>

const UNSAVED = 'learn-a-little:unsaved'

/** Something the server hasn't confirmed, as it is kept on the device. */
export interface Unsaved {
  key: string
  type: Item['type']
  id: string
  episodeId: string
  /** What the server had. */
  base: Item | null
  /** What the person wants. Null when they deleted it. */
  wanted: Item | null
  /** The server won't take it, now or later. It is shown, and not sent again. */
  refused: boolean
}

function isItem(value: unknown): value is Item {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Partial<Record<string, unknown>>
  if (typeof item.id !== 'string' || typeof item.episodeId !== 'string' || typeof item.at !== 'number') return false
  if (item.type === 'note') return typeof item.body === 'string' && (item.kind === 'note' || item.kind === 'recap')
  return item.type === 'mark' && typeof item.reason === 'string' && typeof item.cleared === 'boolean'
}

/** Notes kept by an older version know nothing of pictures. */
const upToDate = (item: Item | null): Item | null =>
  item?.type === 'note' ? { ...item, frame: item.frame ?? null } : item

/** All keys that begin like this. Reading them can fail where storage is switched off. */
export function keysOf(device: Device | undefined, start: string): string[] {
  try {
    const keys = Array.from({ length: device?.length ?? 0 }, (_, index) => device!.key(index) ?? '')
    return keys.filter((key) => key.startsWith(start))
  } catch {
    return []
  }
}

/** Storage can be full, or switched off. Then the page still works, and only a reload would lose something. */
export function write(device: Device | undefined, key: string, value: unknown) {
  try {
    if (value === undefined) device?.removeItem(key)
    else device?.setItem(key, JSON.stringify(value))
  } catch {}
}

/** Keeps it until the server has it. Nothing is kept when there is nothing left to say. */
export function remember(
  device: Device | undefined,
  personId: string,
  { type, id, episodeId, base, wanted, refused }: Omit<Unsaved, 'key'>,
) {
  const done = JSON.stringify(base) === JSON.stringify(wanted)
  write(
    device,
    [UNSAVED, personId, episodeId, id].join(':'),
    done ? undefined : { type, id, base, wanted, ...(refused && { refused }) },
  )
}

/** Everything of one person that wasn't saved. What can't be read is thrown away. */
export function unsavedOf(device: Device | undefined, personId: string): Unsaved[] {
  return keysOf(device, `${UNSAVED}:${personId}:`).flatMap((key) => {
    try {
      const { type, id, base, wanted, refused } = JSON.parse(device!.getItem(key)!)
      const fine = (value: unknown) => value === null || (isItem(value) && value.type === type && value.id === id)
      if (fine(base) && fine(wanted) && (base || wanted)) {
        const episodeId = key.split(':')[3]!
        return [{ key, type, id, episodeId, base: upToDate(base), wanted: upToDate(wanted), refused: refused === true }]
      }
    } catch {}
    write(device, key, undefined)
    return []
  })
}

/** What the server refused for good, for the person to copy or throw away. */
export const setAside = (device: Device | undefined, personId: string): { key: string; item: Item }[] =>
  unsavedOf(device, personId).flatMap(({ key, refused, wanted }) => (refused && wanted ? [{ key, item: wanted }] : []))

export const forgetSetAside = (device: Device | undefined, key: string) => write(device, key, undefined)
