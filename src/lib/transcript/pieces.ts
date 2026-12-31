import { PIECE_SECONDS } from './listening'

/** A stretch of one part of an episode, to be listened to on its own. */
export interface Piece {
  /** The address of the part's file. */
  url: string
  /** Seconds in the part's own file. */
  from: number
  to: number
  /** Where it begins in the episode. */
  start: number
}

/** Each part in pieces of equal length, none longer than `longest`. In episode order. */
export function planPieces(
  parts: { url: string; startSeconds: number; durationSeconds: number }[],
  longest = PIECE_SECONDS,
): Piece[] {
  return parts.flatMap(({ url, startSeconds, durationSeconds }) => {
    const count = Math.max(1, Math.ceil(durationSeconds / longest))
    const each = durationSeconds / count
    return Array.from({ length: count }, (_, index) => {
      const from = Math.round(index * each * 1000) / 1000
      const to = index === count - 1 ? durationSeconds : Math.round((index + 1) * each * 1000) / 1000
      return { url, from, to, start: Math.round((startSeconds + from) * 1000) / 1000 }
    })
  })
}
