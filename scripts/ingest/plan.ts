import { contentTypeOf } from '@/lib/storage/formats'
import { byName, mediaKindOf, type MediaKind } from '@/lib/uploads/files'

/** What the script says about one file. */
export interface Row {
  name: string
  result: 'uploaded' | 'skipped' | 'failed' | 'planned'
  note: string
}
/** A part as it was made here. */
export interface Cut {
  bytes: number
  seconds: number
}
/** A part that has been sent. */
export interface SentPart extends Cut {
  storageId: string
}

/** Splits a folder's names into what can be added, in order, and the rest. Hidden files aren't mentioned. */
export function mediaIn(names: string[]) {
  const visible = names.filter((name) => !name.startsWith('.')).sort(byName)
  const isMedia = (name: string) => !!mediaKindOf(name, '')
  return { media: visible.filter(isMedia), others: visible.filter((name) => !isMedia(name)) }
}

/** What is inside decides about the kind. A name that says otherwise would be refused, so that file is converted. */
export function stepsFor(
  { name, bytes, hasPicture }: { name: string; bytes: number; hasPicture: boolean },
  limit: number,
): { kind: MediaKind; convert: boolean } {
  const kind = hasPicture ? 'video' : 'audio'
  let allowed = true
  try {
    contentTypeOf(kind, name)
  } catch {
    allowed = false
  }
  return { kind, convert: !allowed || bytes > limit }
}

/** The lengths to try, in seconds. Cuts land on keyframes, so a part can come out longer than asked for. */
export function partLengths(first: number, shortest: number): number[] {
  const lengths: number[] = []
  for (let length = first; length >= shortest; length *= 0.7) lengths.push(length)
  return lengths
}

/** What was sent earlier, if the file has been cut in exactly the same way again. Otherwise nothing of it fits. */
export const stillGood = (sent: SentPart[], cuts: Cut[]): SentPart[] =>
  sent.length <= cuts.length &&
  sent.every((part, i) => part.bytes === cuts[i]!.bytes && Math.abs(part.seconds - cuts[i]!.seconds) < 0.01)
    ? sent
    : []

export function table(rows: Row[]): string {
  const width = (of: (row: Row) => string) => Math.max(...rows.map((row) => of(row).length))
  const [results, names] = [width((row) => row.result), width((row) => row.name)]
  return rows
    .map(({ result, name, note }) => `${result.padEnd(results)}  ${name.padEnd(names)}  ${note}`.trimEnd())
    .join('\n')
}
