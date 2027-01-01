import { expect, test } from 'vitest'
import { canKeep, heightFor, planCuts, planParts, shorterPart } from '@/lib/uploads/plan'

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

/** Ten second stretches that each begin at a key frame. */
const stretches = (...bytes: number[]) => bytes.map((size, index) => ({ start: index * 10, bytes: size * MB }))

test('a video split as it is is cut only at key frames, into as few parts as fit', () => {
  const parts = planCuts(stretches(30, 30, 30, 30, 30, 30), 60, 100 * MB)
  expect(parts).toEqual([
    { start: 0, end: 30 },
    { start: 30, end: 60 },
  ])
})

test('those parts are about equal in size, not one full and one nearly empty', () => {
  expect(planCuts(stretches(...Array<number>(12).fill(10)), 120, 100 * MB)).toEqual([
    { start: 0, end: 60 },
    { start: 60, end: 120 },
  ])
})

test('sizes decide where to cut, not time', () => {
  expect(planCuts(stretches(90, 10, 10, 90), 40, 100 * MB)).toEqual([
    { start: 0, end: 10 },
    { start: 10, end: 30 },
    { start: 30, end: 40 },
  ])
})

test('no part is planned within 5 % of the limit, for what a file holds besides', () => {
  expect(planCuts(stretches(48, 48), 20, 100 * MB)).toHaveLength(2)
  expect(planCuts(stretches(47, 47), 20, 100 * MB)).toHaveLength(1)
})

test('a video whose key frames are too far apart can’t be split as it is', () => {
  expect(planCuts(stretches(20, 120, 20), 30, 100 * MB)).toBeNull()
})

test('only what every browser plays is kept as it is', () => {
  expect(canKeep({ video: 'avc1.64001f', audio: 'mp4a.40.2' })).toBe(true)
  expect(canKeep({ audio: 'mp4a.40.2' })).toBe(true)
  expect(canKeep({ video: 'avc1.42e01e' })).toBe(true)
  // HEVC, 10-bit H.264, AC-3 and PCM.
  expect(canKeep({ video: 'hvc1.1.6.L93.B0', audio: 'mp4a.40.2' })).toBe(false)
  expect(canKeep({ video: 'avc1.6e0028', audio: 'mp4a.40.2' })).toBe(false)
  expect(canKeep({ video: 'avc1.64001f', audio: 'ac-3' })).toBe(false)
  expect(canKeep({ audio: 'pcm-s16' })).toBe(false)
  // A codec nobody could name.
  expect(canKeep({ video: null })).toBe(false)
})
