/** One line of a transcript, in episode seconds. */
export interface Segment {
  start: number
  end: number
  text: string
}

/** Where the player is said to be can be a hair before the line it was sent to. */
const HAIR = 0.05

/** Which line is being said: the last one that has begun, also in the silence after it. -1 before the first. */
export function lineAt(lines: Pick<Segment, 'start'>[], seconds: number): number {
  let low = 0
  let high = lines.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (lines[middle]!.start <= seconds + HAIR) low = middle + 1
    else high = middle
  }
  return low - 1
}

/** What is being said at this second, to show over the video. Null before the first line and in a silence. */
export function captionAt(lines: Segment[], seconds: number): string | null {
  const line = lines[lineAt(lines, seconds)]
  return line && seconds < line.end + HAIR ? line.text : null
}
