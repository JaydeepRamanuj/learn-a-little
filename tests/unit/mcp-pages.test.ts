import { expect, test } from 'vitest'
import { asPage, PAGE_BYTES } from '@/lib/mcp/pages'

const size = (text: string) => Buffer.byteLength(text)

test('what fits is one page, between two lines that hold the same code', () => {
  const text = asPage('Two notes.', ['One', 'Two'], 1)!
  const [, code] = /--- begin material ([0-9a-f]{16}) ---/.exec(text)!
  expect(text).toMatch(/^Two notes\./)
  expect(text).toContain(`--- begin material ${code} ---\nOne\nTwo\n--- end material ${code} ---`)
  expect(text).not.toContain('Page')
})

test('nothing in the material can end it early, because the code differs every time', () => {
  const codeOf = () => /begin material (\w+)/.exec(asPage('', ['x'], 1)!)![1]
  expect(codeOf()).not.toBe(codeOf())
})

test.each([
  ['English', 'What a word means depends on the words around it. '],
  ['Devanagari', 'शब्द का अर्थ आसपास के शब्दों से बनता है। '],
])('a long %s text comes in pages that each fit, with nothing lost or twice', (_, sentence) => {
  const lines = Array.from({ length: 3000 }, (_, index) => `[${index}] ${sentence}`)
  const seen: string[] = []
  let page = 1
  for (;;) {
    const text = asPage('A long one.', lines, page)!
    expect(size(text)).toBeLessThan(PAGE_BYTES + 1000)
    seen.push(...text.split('\n').filter((line) => line.startsWith('[')))
    const total = Number(/Page \d+ of (\d+)/.exec(text)![1])
    if (page === total) {
      expect(text).toContain('the last page')
      break
    }
    expect(text).toContain(`Call again with page ${page + 1}`)
    page++
  }
  expect(page).toBeGreaterThan(1)
  expect(seen).toEqual(lines)
})

test('a page that does not exist is nothing, and no material still gives a first page', () => {
  expect(asPage('x', ['a'], 2)).toBeNull()
  expect(asPage('Nothing yet.', [], 1)).toContain('Nothing yet.')
})
