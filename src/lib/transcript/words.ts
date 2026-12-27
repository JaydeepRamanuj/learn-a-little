import type { Segment } from './segments'

/** A word as it was heard, with the signs that follow it. Seconds. */
export interface Word {
  start: number
  end: number
  /** With the space after it, where the language has one. */
  text: string
}

const LONGEST = 12
const PAUSE = 1
/** Also with a quote or a bracket after it, and the full stop of Devanagari. */
const ENDS_SENTENCE = /[.!?…।॥。！？]["'”’»)\]]*\s*$/u

const round = (seconds: number) => Math.round(seconds * 1000) / 1000

/** Lines to read along with: they end with a sentence, before a pause, or when they get long. */
export function linesFrom(words: Word[]): Segment[] {
  const lines: Segment[] = []
  let line: Word[] = []
  const finish = () => {
    const text = line
      .map((word) => word.text)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) lines.push({ start: round(line[0]!.start), end: round(Math.max(...line.map((word) => word.end))), text })
    line = []
  }
  for (const word of words) {
    const last = line.at(-1)
    if (last && (word.start - last.end > PAUSE || word.end - line[0]!.start > LONGEST)) finish()
    line.push(word)
    if (ENDS_SENTENCE.test(word.text)) finish()
  }
  finish()
  return lines
}
