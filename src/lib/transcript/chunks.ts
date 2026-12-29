import type { Segment } from './segments'

const SHORTEST = 60
const LONGEST = 90

/**
 * Pieces of a transcript to search by meaning: 60 to 90 seconds each, cut at the end of a line. Each begins with the
 * last line of the one before, so that a thought on the edge is whole in one of them. A long line, or a long silence,
 * stands alone.
 */
export function chunksOf(lines: Segment[]): Segment[] {
  const chunks: Segment[] = []
  /** The first line that isn't in a piece yet. */
  let next = 0
  while (next < lines.length) {
    const fits = (from: number, to: number) => endOf(lines, from, to) - lines[from]!.start <= LONGEST
    const first = next > 0 && fits(next - 1, next) ? next - 1 : next
    let last = next
    if (fits(first, lines.length - 1)) last = lines.length - 1
    else
      while (
        last + 1 < lines.length &&
        endOf(lines, first, last) - lines[first]!.start < SHORTEST &&
        fits(first, last + 1)
      )
        last++
    chunks.push({
      start: lines[first]!.start,
      end: endOf(lines, first, last),
      text: lines
        .slice(first, last + 1)
        .map(({ text }) => text)
        .join(' '),
    })
    next = last + 1
  }
  return chunks
}

/** Lines may lie over each other, so the last one needn't end last. */
const endOf = (lines: Segment[], first: number, last: number) =>
  lines.slice(first, last + 1).reduce((end, line) => Math.max(end, line.end), 0)
