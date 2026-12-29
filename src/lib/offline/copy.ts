import type { Item } from '@/lib/capture/items'
import type { TimelinePart } from '@/lib/timeline'
import type { Segment } from '@/lib/transcript/segments'

/** What the server gives of an episode for a device to keep. */
export interface DeviceCopy {
  id: string
  title: string
  kind: 'video' | 'audio'
  duration: number
  /** Its place in the series, from 1. */
  number: number
  count: number
  series: { id: string; slug: string; title: string }
  /** Not one they were invited to. */
  isOwn: boolean
  /** Episode seconds. */
  position: number
  finished: boolean
  recordedAt: string | null
  lastRecap: { title: string; body: string } | null
  captured: Item[]
  /** Null when it couldn't be read. */
  transcript: Segment[] | null
  /** Addresses, which are signed and therefore never kept. */
  parts: (TimelinePart & { bytes: number; url: string })[]
  posterUrl: string | null
  pictures: Record<string, string>
}

/** An episode on the device. Its files lie beside it. */
export interface Kept extends Omit<DeviceCopy, 'parts' | 'posterUrl' | 'pictures'> {
  parts: (TimelinePart & { bytes: number })[]
}

/** The server answers for no more than this at once. */
export const MOST_AT_ONCE = 100
export const inGroups = (ids: string[]): string[][] =>
  Array.from({ length: Math.ceil(ids.length / MOST_AT_ONCE) }, (_, group) =>
    ids.slice(group * MOST_AT_ONCE, (group + 1) * MOST_AT_ONCE),
  )

export const POSTER = 'poster'
export const partFile = (index: number) => `part ${index}`
export const pictureFile = (storageId: string) => `picture ${storageId}`

/** Everything but the addresses. */
export const toKeep = (copy: DeviceCopy): Kept => ({
  id: copy.id,
  title: copy.title,
  kind: copy.kind,
  duration: copy.duration,
  number: copy.number,
  count: copy.count,
  series: copy.series,
  isOwn: copy.isOwn,
  position: copy.position,
  finished: copy.finished,
  recordedAt: copy.recordedAt,
  lastRecap: copy.lastRecap,
  captured: copy.captured,
  transcript: copy.transcript,
  parts: copy.parts.map(({ index, startSeconds, durationSeconds, bytes }) => ({
    index,
    startSeconds,
    durationSeconds,
    bytes,
  })),
})

export const sizeOf = ({ parts }: Pick<Kept, 'parts'>) => parts.reduce((sum, { bytes }) => sum + bytes, 0)
