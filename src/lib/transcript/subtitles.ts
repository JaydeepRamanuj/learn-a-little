import type { Segment } from './segments'

const TIME = String.raw`(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})`
/** VTT may leave out the hours, and may say after the times where on the screen the words go. */
const TIMES = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s.*)?$`)
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: ' ', lrm: '', rlm: '', quot: '"', '#39': "'" }

const secondsFrom = (hours: string | undefined, minutes: string, seconds: string, fraction: string) =>
  Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction.padEnd(3, '0')) / 1000

const plain = (text: string) =>
  text
    // <i>, <v Name>, <00:01.000>, and {\an8}. Not a "<" that someone said.
    .replace(/<\/?(?:[a-z][^>]*|[\d:.]+)>|\{\\[^}]*\}/gi, '')
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm|quot|#39);/g, (_, name: string) => NAMED[name]!)
    .replace(/\s+/g, ' ')
    .trim()

/** Reads an SRT or a VTT file. Empty when there is nothing in it that looks like one. */
export function readSubtitles(file: string): Segment[] {
  const rows = file.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const lines: Segment[] = []
  for (let at = 0; at < rows.length; at++) {
    const [, h1, m1, s1, f1, h2, m2, s2, f2] = TIMES.exec(rows[at]!) ?? []
    if (!m1) continue
    const start = secondsFrom(h1, m1, s1!, f1!)
    const words: string[] = []
    // Up to an empty row. Some programs forget it, and the next times, with their number, follow at once.
    while (at + 1 < rows.length && rows[at + 1]!.trim()) {
      if (TIMES.test(rows[at + 1]!)) break
      if (/^\d+$/.test(rows[at + 1]!.trim()) && TIMES.test(rows[at + 2] ?? '')) break
      words.push(rows[++at]!)
    }
    const text = plain(words.join(' '))
    if (text) lines.push({ start, end: Math.max(start, secondsFrom(h2, m2!, s2!, f2!)), text })
  }
  // Overlapping lines stay as they are, in the order they begin.
  return lines.sort((a, b) => a.start - b.start)
}
