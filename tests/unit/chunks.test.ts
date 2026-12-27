import { expect, test } from 'vitest'
import { chunksOf } from '@/lib/transcript/chunks'
import type { Segment } from '@/lib/transcript/segments'

/** Lines that follow each other, each so many seconds long. */
const lines = (...lengths: number[]): Segment[] => {
  let start = 0
  return lengths.map((length, index) => ({ start, end: (start += length), text: `L${index}` }))
}
const many = (count: number, length: number) => lines(...Array<number>(count).fill(length))

test('a long talk is cut into pieces of 60 to 90 seconds, at the end of a line', () => {
  const all = many(100, 7)
  const chunks = chunksOf(all)
  for (const chunk of chunks.slice(0, -1)) {
    expect(chunk.end - chunk.start).toBeGreaterThanOrEqual(60)
    expect(chunk.end - chunk.start).toBeLessThanOrEqual(90)
    expect(all.some((line) => line.end === chunk.end)).toBe(true)
  }
  expect(chunks[0]!.start).toBe(0)
  expect(chunks.at(-1)!.end).toBe(700)
})

test('each piece begins with the last line of the one before, and no line is left out', () => {
  const chunks = chunksOf(many(40, 10)).map((chunk) => chunk.text.split(' '))
  for (const [index, chunk] of chunks.slice(1).entries()) expect(chunk[0]).toBe(chunks[index]!.at(-1))
  expect(new Set(chunks.flat()).size).toBe(40)
})

test('what is left at the end isn’t made a piece of its own when it still fits', () => {
  // 60 seconds are reached after six lines; the last two make it 80.
  expect(chunksOf(many(8, 10))).toEqual([{ start: 0, end: 80, text: 'L0 L1 L2 L3 L4 L5 L6 L7' }])
})

test('one line, no line, and a line longer than a piece', () => {
  expect(chunksOf([])).toEqual([])
  expect(chunksOf(lines(5))).toEqual([{ start: 0, end: 5, text: 'L0' }])
  expect(chunksOf(lines(200, 200, 10)).map((chunk) => chunk.text)).toEqual(['L0', 'L1', 'L2'])
})

test('a long silence isn’t bridged', () => {
  const chunks = chunksOf([
    { start: 0, end: 10, text: 'Before' },
    { start: 600, end: 610, text: 'After' },
  ])
  expect(chunks).toEqual([
    { start: 0, end: 10, text: 'Before' },
    { start: 600, end: 610, text: 'After' },
  ])
})

test('lines that lie over each other end where the last of them ends', () => {
  expect(
    chunksOf([
      { start: 0, end: 30, text: 'Long' },
      { start: 5, end: 10, text: 'Short' },
    ]),
  ).toEqual([{ start: 0, end: 30, text: 'Long Short' }])
})
