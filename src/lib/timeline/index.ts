/** One stored file of an episode, and where it sits in the whole. Parts are in order and leave no gaps. */
export interface TimelinePart {
  index: number
  startSeconds: number
  durationSeconds: number
}

/** The database keeps thousandths. Without this, 600.1 + 598.2 would miss the join at 1198.3. */
const toThousandths = (seconds: number) => Math.round(seconds * 1000) / 1000

export function totalDuration(parts: TimelinePart[]): number {
  const last = parts.at(-1)
  return last ? toThousandths(last.startSeconds + last.durationSeconds) : 0
}

/** A time exactly on a join belongs to the later part. Times outside the episode become its start or end. */
export function locate(parts: TimelinePart[], episodeSeconds: number): { partIndex: number; offsetSeconds: number } {
  if (!parts.length) throw new Error('An episode needs at least one part')
  const seconds = Math.min(Math.max(toThousandths(episodeSeconds), 0), totalDuration(parts))
  const partIndex = Math.max(
    parts.findLastIndex((part) => part.startSeconds <= seconds),
    0,
  )
  return { partIndex, offsetSeconds: toThousandths(seconds - parts[partIndex]!.startSeconds) }
}

export function toEpisodeSeconds(parts: TimelinePart[], partIndex: number, offsetSeconds: number): number {
  const part = parts[partIndex]
  if (!part) throw new Error(`There is no part ${partIndex}`)
  return toThousandths(part.startSeconds + offsetSeconds)
}

/** 0:05, 12:40, 1:02:03 */
export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds) || 0)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const two = (n: number) => String(n).padStart(2, '0')
  return hours ? `${hours}:${two(minutes)}:${two(whole % 60)}` : `${minutes}:${two(whole % 60)}`
}
