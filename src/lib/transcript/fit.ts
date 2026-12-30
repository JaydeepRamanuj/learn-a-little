import { formatTime } from '@/lib/timeline'
import type { Segment } from './segments'

/** Subtitles often end a little after the video does. More than this, and they are for another one. */
const PAST_THE_END = 5
/** An SRT or VTT file larger than this is not subtitles: eight hours of them take about 1 MB. */
export const LONGEST_SUBTITLE_FILE = 2_000_000
/** As the database allows. */
export const MOST_LINES = 20_000
export const LONGEST_LINE = 5000

/** Refuses lines that can't belong to an episode of this length, and keeps the rest inside it. */
export function fitLines(lines: Segment[], duration: number): { lines: Segment[] } | { problem: string } {
  if (!lines.length) return { problem: 'No words were heard in it.' }
  const last = Math.max(...lines.map((line) => line.start))
  if (last > duration + PAST_THE_END)
    return {
      problem: `The lines go on to ${formatTime(last)}, but the episode ends at ${formatTime(duration)}. Are they for another one?`,
    }
  if (lines.length > MOST_LINES) return { problem: `That is more than ${MOST_LINES} lines. Is it one episode?` }
  return {
    lines: lines.map(({ start, end, text }) => ({
      start: Math.min(start, duration),
      end: Math.min(end, duration),
      text: text.slice(0, LONGEST_LINE),
    })),
  }
}
