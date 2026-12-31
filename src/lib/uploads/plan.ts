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

/** Why a file can't be made smaller in this browser. Nothing has been sent then. */
export type CannotShrinkReason = 'no-browser' | 'unreadable' | 'would-lose-picture' | 'would-lose-sound'

export class CannotShrink extends Error {
  override name = 'CannotShrink'
  constructor(readonly reason: CannotShrinkReason) {
    super(reason)
  }
}
