/** Browsers can't encode at a constant quality, so the picture gets a fixed rate, and its size is known in advance (D149). */
export const VIDEO_BITS_PER_SECOND = 1_500_000
export const AUDIO_BITS_PER_SECOND = 96_000
/** As the laptop script: at most this many lines, never enlarged. */
const MOST_LINES = 720
/** Encoders keep to a rate only roughly, and the file has an index besides. */
const SPARE = 0.9

export interface Span {
  start: number
  end: number
}

const bytesPerSecond = ({ video }: { video: boolean }) =>
  ((video ? VIDEO_BITS_PER_SECOND : 0) + AUDIO_BITS_PER_SECOND) / 8

/** Where to cut a recording of `seconds`, made smaller, so that every part fits under `limit` bytes. Equal parts. */
export const planParts = (seconds: number, limit: number, tracks: { video: boolean }): Span[] =>
  splitEvenly({ start: 0, end: seconds }, longestPart(limit, tracks))

/** Seconds that fit under `limit` bytes once made smaller, with some to spare. */
export const longestPart = (limit: number, tracks: { video: boolean }) => (limit * SPARE) / bytesPerSecond(tracks)

/** `span` in as few equal parts as are needed for none to be longer than `longest` seconds. */
export function splitEvenly({ start, end }: Span, longest: number): Span[] {
  const count = Math.max(1, Math.ceil((end - start) / longest))
  return Array.from({ length: count }, (_, index) => ({
    start: start + ((end - start) * index) / count,
    end: index === count - 1 ? end : start + ((end - start) * (index + 1)) / count,
  }))
}

/** How long a part that came out `bytes` large must be instead, to fit under `limit`. */
export const shorterPart = ({ start, end }: Span, bytes: number, limit: number) =>
  ((end - start) * limit * SPARE) / bytes

/** Lines of the picture made smaller, from those it has as it is shown. Even, because H.264 needs that. */
export const heightFor = (shownHeight: number) => Math.min(MOST_LINES, Math.floor(shownHeight / 2) * 2)

/** A file up to this many times the limit is split as it is, without losing quality. A larger one is made smaller. */
export const SPLIT_UP_TO = 3
/** Room left in a part that is copied, for the index and what else a file holds besides its picture and sound. */
const COPY_SPARE = 0.95

/**
 * Where to cut a file that is split as it is. A part can only begin at a key frame, so it is given the stretches from one
 * to the next and their sizes. As few parts as fit under `limit`, about equal in size. Null when one stretch is too large.
 */
export function planCuts(stretches: { start: number; bytes: number }[], end: number, limit: number): Span[] | null {
  const most = limit * COPY_SPARE
  const largest = stretches.reduce((sum, { bytes }) => Math.max(sum, bytes), 0)
  if (!stretches.length || largest > most) return null
  /** The stretches that begin a part, when no part may be larger than `cap`. */
  const beginnings = (cap: number) => {
    const found = [0]
    let size = 0
    for (const [index, { bytes }] of stretches.entries()) {
      if (size + bytes > cap) {
        found.push(index)
        size = 0
      }
      size += bytes
    }
    return found
  }
  const fewest = beginnings(most).length
  // The smallest cap that needs no more parts than that.
  let low = largest - 1
  let high = most
  while (high - low > 1) {
    const middle = (low + high) / 2
    if (beginnings(middle).length > fewest) low = middle
    else high = middle
  }
  const starts = beginnings(high).map((index) => stretches[index]!.start)
  return starts.map((start, index) => ({ start, end: starts[index + 1] ?? end }))
}

/** 8-bit H.264 (Baseline, Main, Extended, High) and AAC, which every browser plays. `undefined` is no such track. */
export const canKeep = ({ video, audio }: { video?: string | null; audio?: string | null }) =>
  (video === undefined || /^avc[13]\.(42|4d|58|64)/i.test(video ?? '')) &&
  (audio === undefined || /^mp4a\.40\./i.test(audio ?? ''))

/** Why a file can't be split or made smaller in this browser. */
export type CannotShrinkReason =
  | 'no-browser'
  | 'unreadable'
  | 'would-lose-picture'
  | 'would-lose-sound'
  /** Only of splitting: it would not play everywhere, or its key frames are too far apart. */
  | 'needs-converting'
  | 'cannot-cut'

export class CannotShrink extends Error {
  override name = 'CannotShrink'
  constructor(readonly reason: CannotShrinkReason) {
    super(reason)
  }
}
