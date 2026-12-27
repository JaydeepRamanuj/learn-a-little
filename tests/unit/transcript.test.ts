import { describe, expect, test } from 'vitest'
import { lineAt } from '@/lib/transcript/segments'
import { readSubtitles } from '@/lib/transcript/subtitles'
import { linesFrom, type Word } from '@/lib/transcript/words'

describe('subtitles', () => {
  test('SRT, with commas and without a newline at the end', () => {
    expect(
      readSubtitles(
        '1\n00:00:01,000 --> 00:00:02,500\nA tool is\na function.\n\n2\n01:02:03,040 --> 01:02:04,000\nLast',
      ),
    ).toEqual([
      { start: 1, end: 2.5, text: 'A tool is a function.' },
      { start: 3723.04, end: 3724, text: 'Last' },
    ])
  })

  test('VTT, with dots, no hours, names, notes, styles and places on the screen', () => {
    const file = [
      '\uFEFFWEBVTT - A title',
      '',
      'STYLE\n::cue { color: red }',
      '',
      'NOTE this is --> not a time',
      '',
      'intro',
      '00:01.000 --> 00:02.000 align:start position:0%',
      '<v Speaker>Hello &amp; <i>welcome</i>',
      '',
      '00:03.5 --> 1:00:04.000',
      '<00:03.600><c.big>When a < b</c>',
      '',
    ].join('\r\n')
    expect(readSubtitles(file)).toEqual([
      { start: 1, end: 2, text: 'Hello & welcome' },
      { start: 3.5, end: 3604, text: 'When a < b' },
    ])
  })

  test('overlapping lines stay, in the order they begin', () => {
    const file = '1\n00:00:05,000 --> 00:00:09,000\nB\n\n2\n00:00:01,000 --> 00:00:07,000\nA\n'
    expect(readSubtitles(file).map(({ start, end, text }) => [start, end, text])).toEqual([
      [1, 7, 'A'],
      [5, 9, 'B'],
    ])
  })

  test('a missing empty row, a number that was said, a line without words, and an end before its start', () => {
    const file =
      '1\n00:00:01,000 --> 00:00:02,000\n42\n2\n00:00:03,000 --> 00:00:04,000\n{\\an8}Up here\n\n3\n00:00:05,000 --> 00:00:06,000\n\n4\n00:00:08,000 --> 00:00:07,000\nBack\n'
    expect(readSubtitles(file)).toEqual([
      { start: 1, end: 2, text: '42' },
      { start: 3, end: 4, text: 'Up here' },
      { start: 8, end: 8, text: 'Back' },
    ])
  })

  test('Devanagari comes through', () => {
    expect(readSubtitles('1\n00:00:01,000 --> 00:00:02,000\nयह क्या है?')[0]!.text).toBe('यह क्या है?')
  })

  test.each(['', 'Just some words\n\nand more', '{"text": "json"}'])('%j is not one', (file) => {
    expect(readSubtitles(file)).toEqual([])
  })
})

describe('lines from words', () => {
  /** One word each half second, unless a start is given. */
  const words = (text: string, from = 0): Word[] =>
    text.split(' ').map((word, index) => ({ start: from + index / 2, end: from + index / 2 + 0.4, text: `${word} ` }))
  const texts = (all: Word[]) => linesFrom(all).map((line) => line.text)

  test('end with a sentence, also one in quotes, and in Devanagari', () => {
    expect(linesFrom(words('A tool is. It runs'))).toEqual([
      { start: 0, end: 1.4, text: 'A tool is.' },
      { start: 1.5, end: 2.4, text: 'It runs' },
    ])
    expect(texts(words('He said “go!” Then left'))).toEqual(['He said “go!”', 'Then left'])
    expect(texts(words('यह क्या है। ठीक'))).toEqual(['यह क्या है।', 'ठीक'])
    expect(texts(words('GPT 3.5 is older'))).toEqual(['GPT 3.5 is older'])
  })

  test('end before a pause of more than a second, and not at one of exactly a second', () => {
    const [first] = words('one')
    expect(texts([first!, { start: 1.4, end: 1.8, text: 'two' }])).toEqual(['one two'])
    expect(texts([first!, { start: 1.41, end: 1.8, text: 'two' }])).toEqual(['one', 'two'])
  })

  test('are never longer than 12 seconds, unless one word is', () => {
    const lines = linesFrom(words(Array(60).fill('word').join(' ')))
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(line.end - line.start).toBeLessThanOrEqual(12)
    expect(
      lines
        .map((line) => line.text)
        .join(' ')
        .split(' '),
    ).toHaveLength(60)
    expect(linesFrom([{ start: 0, end: 20, text: 'Ooooh' }])).toHaveLength(1)
  })

  test('no words, no lines', () => {
    expect(linesFrom([])).toEqual([])
    expect(linesFrom([{ start: 0, end: 1, text: ' ' }])).toEqual([])
  })
})

test('the line being said', () => {
  const lines = [{ start: 1 }, { start: 5 }, { start: 5 }, { start: 9.25 }]
  expect([0, 0.9, 1, 4.9, 5, 9.2, 9.21, 100].map((time) => lineAt(lines, time))).toEqual([-1, -1, 0, 0, 2, 3, 3, 3])
  expect(lineAt([], 3)).toBe(-1)
})
