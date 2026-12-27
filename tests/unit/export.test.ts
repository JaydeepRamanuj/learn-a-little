import { expect, test } from 'vitest'
import { seriesAsMarkdown, type Exported } from '@/lib/export/markdown'

const series = (rest: Partial<Exported> = {}): Exported => ({
  title: 'Building agents',
  description: '',
  episodes: [],
  captured: [],
  materials: [],
  ...rest,
})
const note = (episodeId: string, at: number, body: string, rest = {}) => ({
  ...{ type: 'note' as const, id: crypto.randomUUID(), episodeId, kind: 'note' as const, at, body, frame: null },
  ...rest,
})
const mark = (episodeId: string, at: number, reason: string, cleared = false) => ({
  ...{ type: 'mark' as const, id: crypto.randomUUID(), episodeId, at, reason, cleared },
})
const material = (episodeId: string | null, kind: 'pdf' | 'image' | 'link' | 'markdown', title: string, rest = {}) => ({
  ...{ id: crypto.randomUUID(), episodeId, kind, title, url: null, body: null },
  ...rest,
})
const signed = 'https://media.example.com/s--secret--/file'

test('a whole series, episode by episode', () => {
  const text = seriesAsMarkdown(
    series({
      description: 'Tools and memory.',
      episodes: [
        { id: 'a', title: 'Tools' },
        { id: 'b', title: 'Memory' },
      ],
      captured: [
        note('a', 5, 'A tool is a **function**'),
        note('a', 3725, 'Two lines\nof text'),
        note('a', 760, 'Saved frame', { frame: 'folder/frame' }),
        note('a', 3800, 'Tools let a model act.', { kind: 'recap' }),
        mark('a', 90, 'Why JSON?'),
        mark('a', 95, ''),
        mark('a', 99, 'Clear by now', true),
      ],
      materials: [
        material(null, 'link', 'A paper', { url: 'https://example.com/a_(b)?q=1' }),
        material('b', 'pdf', 'Slides', { url: signed }),
        material('b', 'image', 'Drawing', { url: signed }),
        material('b', 'markdown', 'Summary', { body: '# Heading\n\nWords' }),
      ],
    }),
  )
  expect(text).toBe(`# Building agents

Tools and memory.

## Materials for the whole series

- [A paper](<https://example.com/a_(b)?q=1>) (Link)

## 1. Tools

### Notes

- **0:05** A tool is a **function**
- **12:40** Saved frame

  *Picture from the video at 12:40, kept in the app*
- **1:02:05**

  Two lines
  of text

### Recap

- Tools let a model act.

### Still unclear

- **1:30** Why JSON?
- **1:35** No reason added

## 2. Memory

No notes yet.

### Materials

- Slides (PDF)
- Drawing (Image)
- Summary (Text)

  # Heading

  Words
`)
  expect(text).not.toContain('secret')
  expect(text).not.toContain('folder/frame')
})

test('a series with nothing in it', () => {
  expect(seriesAsMarkdown(series())).toBe('# Building agents\n\nNo episodes yet.\n')
  expect(seriesAsMarkdown(series({ episodes: [{ id: 'a', title: 'Tools' }] }))).toBe(
    '# Building agents\n\n## 1. Tools\n\nNo notes yet.\n',
  )
})

test('a recap of several lines stays inside its own entry', () => {
  const recap = (body: string) =>
    seriesAsMarkdown(
      series({ episodes: [{ id: 'a', title: 'Tools' }], captured: [note('a', 60, body, { kind: 'recap' })] }),
    )
  expect(recap('One\n\nTwo')).toContain('### Recap\n\n- One\n\n  Two\n')
  expect(recap('# Big\nwords')).toContain('### Recap\n\n- # Big\n  words\n')
  expect(recap('```\nnever closed')).toContain('### Recap\n\n- ```\n  never closed\n')
})

test('an episode with only cleared moments has nothing to say', () => {
  const episodes = [{ id: 'a', title: 'Tools' }]
  expect(seriesAsMarkdown(series({ episodes, captured: [mark('a', 1, 'Why?', true)] }))).toContain('No notes yet.')
})

test('titles stay titles, whatever is in them', () => {
  const text = seriesAsMarkdown(
    series({
      title: '# *All* about [links](x) `code` & <b>tags</b>\n## two #',
      description: '# Not a heading\n- not a list\n1. nor this\n> or this\n===',
      episodes: [{ id: 'a', title: 'snake_case | 100% &amp; ध्यान \\ ~~no~~' }],
      captured: [mark('a', 1, '# why\n- not')],
      materials: [material(null, 'link', 'a] (b', { url: 'https://example.com/<x> y' })],
    }),
  )
  const lines = text.split('\n')
  expect(lines[0]).toBe('# \\# \\*All\\* about \\[links\\](x) \\`code\\` & \\<b>tags\\</b> \\#\\# two \\#')
  expect(lines.slice(2, 7)).toEqual(['\\# Not a heading', '\\- not a list', '1\\. nor this', '\\> or this', '\\==='])
  expect(text).toContain('## 1. snake\\_case | 100% \\&amp; ध्यान \\\\ \\~\\~no\\~\\~\n')
  expect(text).toContain('- [a\\] (b](<https://example.com/%3Cx%3E%20y>) (Link)')
  // Every line that starts like a heading is one the export made itself.
  expect(lines.filter((line) => /^#/.test(line))).toHaveLength(4)
})

test('what someone wrote stays inside its own note', () => {
  const text = seriesAsMarkdown(
    series({
      episodes: [{ id: 'a', title: 'Tools' }],
      captured: [
        note('a', 1, '# Mine'),
        note('a', 2, '- one\n- two'),
        note('a', 3, '```\nnever closed'),
        note('a', 4, '\n\n  spaced  \r\n\r\nout\n'),
        note('a', 5, '<!-- open'),
        note('a', 6, '2024 was good'),
      ],
    }),
  )
  expect(text).toContain('- **0:01**\n\n  # Mine\n')
  expect(text).toContain('- **0:02**\n\n  - one\n  - two\n')
  expect(text).toContain('- **0:03**\n\n  ```\n  never closed\n')
  expect(text).toContain('- **0:04**\n\n    spaced\n\n  out\n')
  expect(text).toContain('- **0:06** 2024 was good\n')
  expect(text.split('\n').filter((line) => /^\S/.test(line) && !/^(#|- \*\*)/.test(line))).toEqual([])
})
