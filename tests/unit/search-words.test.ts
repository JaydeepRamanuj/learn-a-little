import { expect, test } from 'vitest'
import { excerpt, hasAll, marked } from '@/lib/search/words'

const hits = (text: string, query: string) =>
  marked(text, query)
    .filter(({ hit }) => hit)
    .map(({ text }) => text)
const whole = (text: string, query: string) =>
  marked(text, query)
    .map(({ text }) => text)
    .join('')

test('marks whole words, and the beginning of a word for the last one', () => {
  expect(marked('A tool is a tooltip', 'tool')).toEqual([
    { text: 'A ', hit: false },
    { text: 'tool', hit: true },
    { text: ' is a ', hit: false },
    { text: 'tool', hit: true },
    { text: 'tip', hit: false },
  ])
  expect(hits('A tool is a tooltip', 'tool a')).toEqual(['A', 'tool', 'a'])
  expect(hits('A stool', 'tool')).toEqual([])
})

test('looks past capitals and signs, and marks the text as it was written', () => {
  expect(hits('Call BIND_TOOLS (now)', 'bind_tools')).toEqual(['BIND', 'TOOLS'])
  expect(hits('Don’t use GPT-3.5', "don't gpt-3.5")).toEqual(['Don', 't', 'GPT', '3', '5'])
})

test('signs in the query are only signs', () => {
  for (const query of ['', '  ', '.*', '(', '[a', '\\', '&|', '$^']) {
    expect(whole('Any (text) [a] \\ here', query)).toBe('Any (text) [a] \\ here')
  }
  expect(hits('Any text', '.*')).toEqual([])
  expect(hits('Any text', 'te.*')).toEqual(['te'])
})

test('Devanagari is marked by whole letters, and not in the middle of a word', () => {
  expect(hits('मॉडल को क्षमता', 'क्षमता')).toEqual(['क्षमता'])
  expect(hits('मॉडल को क्षमता', 'को मॉ')).toEqual(['मॉ', 'को'])
  // A vowel belongs to its letter, so the mark never ends between them.
  expect(hits('कोशिश', 'को क')).toEqual(['को'])
  expect(hits('अनेक', 'क')).toEqual([])
  expect(hits('\u095bरूरी', '\u091c\u093cरूरी')).toHaveLength(1)
})

test('a long note is cut around what was found', () => {
  const long = `${'before '.repeat(100)}needle ${'after '.repeat(100)}`.trim()
  const cut = excerpt(long, 'needle')
  expect(cut.length).toBeLessThan(220)
  expect(cut).toMatch(/^… ?before .*needle after.*…$/)
  // Nothing before or after a cut is half a word.
  expect(
    cut
      .replaceAll('…', '')
      .trim()
      .split(' ')
      .every((word) => ['before', 'needle', 'after'].includes(word)),
  ).toBe(true)
})

test('a short note, and one found near its beginning, begin where they begin', () => {
  expect(excerpt('A short note', 'note')).toBe('A short note')
  expect(excerpt(`needle ${'after '.repeat(100)}`, 'needle')).toMatch(/^needle after/)
  // Found only in the address of a link, which isn't shown.
  expect(excerpt('word '.repeat(100), 'nowhere')).toMatch(/^word word/)
  expect(excerpt('x'.repeat(5000), 'x').length).toBeLessThan(220)
})

test('a line has a query when every word is in it, in any order, the last one also unfinished', () => {
  const line = 'The tool’s schema: मॉडल को क्षमता, GPT-3.5'
  for (const query of ['tool', 'schema tool', 'SCHEMA the', 'tool sch', 'क्षम', '3.5', 'schema:'])
    expect(hasAll(line, query), query).toBe(true)
  for (const query of ['sch tool', 'chema', 'tool banana', 'मॉ को', '&', ''])
    expect(hasAll(line, query), query).toBe(false)
})
