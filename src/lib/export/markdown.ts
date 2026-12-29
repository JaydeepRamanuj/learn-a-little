import { inOrder, isMark, isNote, type Item } from '@/lib/capture/items'
import { WHAT, type Material } from '@/lib/materials'
import { formatTime } from '@/lib/timeline'

export interface Exported {
  title: string
  description: string
  /** In their order. */
  episodes: { id: string; title: string }[]
  captured: Item[]
  materials: Material[]
}

/** Makes a line of plain text read as itself in markdown. */
const plainLine = (line: string) =>
  line
    .replace(/[\\`*_[\]<~#]/g, '\\$&')
    .replace(/&(?=#?\w+;)/g, '\\&')
    // These mean something only where a line begins.
    .replace(/^(\s*)([-+=>])/, '$1\\$2')
    .replace(/^(\s*\d+)([.)])/, '$1\\$2')
const plain = (text: string) => lines(text).map(plainLine).join('\n')
const title = (text: string) => plainLine(text.replace(/\s+/g, ' ').trim())
const lines = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/^(\s*\n)+/, '')
    .trimEnd()
    .split('\n')
    .map((line) => line.trimEnd())

const inside = (text: string) =>
  lines(text)
    .map((line) => line && `  ${line}`)
    .join('\n')
/** What markdown reads as more than words at the beginning of a line. */
const STARTS_SOMETHING = /^(\s|[-+*>#=|]\s?|\d+[.)]\s|`{3}|~{3}|<)/
/** An entry of a list. What someone wrote stays inside it, headings and unfinished code included. */
const entry = (start: string, text: string, after?: string) => {
  const oneLine = !text.trim().includes('\n') && !STARTS_SOMETHING.test(text.trim())
  // Nothing may stand between the dash and the first words: an entry that begins empty ends there.
  if (!start) return `- ${inside(text).trimStart()}${after ? `\n\n${inside(after)}` : ''}`
  const first = oneLine ? `- ${start} ${text.trim()}` : `- ${start}\n\n${inside(text)}`
  return after ? `${first}\n\n${inside(after)}` : first
}

const section = (heading: string, entries: string[]) => (entries.length ? [`${heading}\n\n${entries.join('\n')}`] : [])

const asEntry = (one: Material) => {
  const name = title(one.title)
  // The address of a file is signed and works for anyone who has it, so only links are written out.
  const linked =
    one.kind === 'link' && one.url ? `[${name}](<${one.url.replace(/[<>\s]/g, encodeURIComponent)}>)` : name
  const start = `${linked} (${WHAT[one.kind]})`
  return one.body?.trim() ? `- ${start}\n\n${inside(one.body)}` : `- ${start}`
}

/** Everything written down in a series, as one markdown file. */
export function seriesAsMarkdown({ title: name, description, episodes, captured, materials }: Exported): string {
  const blocks = [`# ${title(name)}`]
  if (description.trim()) blocks.push(plain(description))
  blocks.push(...section('## Materials for the whole series', materials.filter((one) => !one.episodeId).map(asEntry)))
  if (!episodes.length) blocks.push('No episodes yet.')

  episodes.forEach((episode, index) => {
    const here = inOrder(captured.filter((item) => item.episodeId === episode.id))
    const notes = here.filter(isNote)
    const at = (item: Item) => `**${formatTime(item.at)}**`
    const picture = (item: { at: number; frame: string | null }) =>
      item.frame ? `*Picture from the video at ${formatTime(item.at)}, kept in the app*` : undefined
    const written = [
      ...section(
        '### Notes',
        notes.filter((note) => note.kind === 'note').map((note) => entry(at(note), note.body, picture(note))),
      ),
      ...section(
        '### Recap',
        notes.filter((note) => note.kind === 'recap').map((note) => entry('', note.body, picture(note))),
      ),
      ...section(
        '### Still unclear',
        here
          .filter(isMark)
          .filter((mark) => !mark.cleared)
          .map((mark) => entry(at(mark), plain(mark.reason) || 'No reason added')),
      ),
    ]
    blocks.push(
      `## ${index + 1}. ${title(episode.title)}`,
      ...(written.length ? written : ['No notes yet.']),
      ...section('### Materials', materials.filter((one) => one.episodeId === episode.id).map(asEntry)),
    )
  })
  return `${blocks.join('\n\n')}\n`
}
