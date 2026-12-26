import { contentTypeOf } from '@/lib/storage/formats'

export type MediaKind = 'video' | 'audio'

/** What the file picker offers. Endings as well as types, because phones and Windows don't know all of them. */
export const ACCEPT =
  '.mp4,.webm,.mov,.m4a,.mp3,.wav,video/mp4,video/webm,video/quicktime,audio/mp4,audio/mpeg,audio/wav'

const KINDS = ['video', 'audio'] as const

/** Null when the app can't play it. The name decides, because browsers often give a file no type or an odd one. */
export function mediaKindOf(name: string, type: string): { kind: MediaKind; contentType: string } | null {
  const ending = type.split(';')[0]!.replace('quicktime', 'mov').replace('mpeg', 'mp3').split('/')
  const guesses = [
    ...KINDS.map((kind) => [kind, name] as const),
    ...KINDS.filter((kind) => kind === ending[0]).map(
      (kind) => [kind, `.${kind === 'audio' && ending[1] === 'mp4' ? 'm4a' : ending[1]?.replace('x-', '')}`] as const,
    ),
  ]
  for (const [kind, path] of guesses) {
    try {
      return { kind, contentType: contentTypeOf(kind, path) }
    } catch {
      // Not this kind. Try the next.
    }
  }
  return null
}

/** A leading track number and what separates it from the title. "3.5 turbo" and "7 habits" have none. */
const TRACK_NUMBER = /^\d{1,3}(?:\s+[-–_.)]\s*|[-–_.)]\s+|[-–_.)](?=\D)|(?<=^0\d+)\s+)/

export function titleFrom(name: string): string {
  const plain = (text: string) => text.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const stem = name
    .normalize('NFC')
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .trim()
  return (plain(stem.replace(TRACK_NUMBER, '')) || plain(stem) || 'Untitled').slice(0, 300)
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
/** 2 before 10. */
export const byName = (a: string, b: string) => collator.compare(a, b)
