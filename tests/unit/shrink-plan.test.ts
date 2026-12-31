import { expect, test } from 'vitest'
import { heightFor, planParts, shorterPart } from '@/lib/uploads/plan'

const MB = 1_000_000
const lengths = (parts: { start: number; end: number }[]) => parts.map(({ start, end }) => end - start)

test('a video that fits once made smaller stays one part', () => {
  // 1.5 Mbit/s and 96 kbit/s are 199,500 bytes a second: 7 minutes come to about 84 MB.
  expect(planParts(420, 100 * MB, { video: true })).toEqual([{ start: 0, end: 420 }])
})

test('a longer video is cut into equal parts of at most about seven and a half minutes', () => {
  const parts = planParts(3600, 100 * MB, { video: true })
  expect(parts).toHaveLength(8)
  for (const length of lengths(parts)) {
    expect(length).toBeCloseTo(450, 0)
    // With a tenth to spare.
    expect(length * 199_500).toBeLessThanOrEqual(90 * MB)
  }
  expect(parts[0]!.start).toBe(0)
  expect(parts.at(-1)!.end).toBe(3600)
  for (const [index, part] of parts.slice(1).entries()) expect(part.start).toBe(parts[index]!.end)
})

test('sound alone takes far less room, so parts are much longer', () => {
  // 96 kbit/s: 12,000 bytes a second, 7,500 seconds in 90 MB.
  expect(planParts(10_000, 100 * MB, { video: false })).toHaveLength(2)
  expect(planParts(7000, 100 * MB, { video: false })).toHaveLength(1)
})

test('a lowered limit gives more parts', () => {
  expect(planParts(150, 15 * MB, { video: true })).toHaveLength(3)
})

test('a part that came out too large is made again shorter, by how much it was over', () => {
  const length = shorterPart({ start: 100, end: 550 }, 110 * MB, 100 * MB)
  expect(length).toBeLessThan(450 * (100 / 110))
  expect(length).toBeGreaterThan(300)
})

test('the picture is at most 720 lines high, never enlarged, and an even number of lines', () => {
  expect(heightFor(1080)).toBe(720)
  expect(heightFor(2160)).toBe(720)
  expect(heightFor(720)).toBe(720)
  expect(heightFor(481)).toBe(480)
  expect(heightFor(360)).toBe(360)
})
