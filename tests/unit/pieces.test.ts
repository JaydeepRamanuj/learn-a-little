import { expect, test } from 'vitest'
import { planPieces } from '@/lib/transcript/pieces'

test('a short episode is one piece, and a long part is cut in equal pieces of at most ten minutes', () => {
  expect(planPieces([{ url: 'a', startSeconds: 0, durationSeconds: 90 }])).toEqual([
    { url: 'a', from: 0, to: 90, start: 0 },
  ])
  expect(planPieces([{ url: 'a', startSeconds: 0, durationSeconds: 1500 }])).toEqual([
    { url: 'a', from: 0, to: 500, start: 0 },
    { url: 'a', from: 500, to: 1000, start: 500 },
    { url: 'a', from: 1000, to: 1500, start: 1000 },
  ])
})

test('pieces of a later part begin at its place in the episode, never across a join', () => {
  const pieces = planPieces([
    { url: 'a', startSeconds: 0, durationSeconds: 600 },
    { url: 'b', startSeconds: 600, durationSeconds: 601 },
  ])
  expect(pieces).toEqual([
    { url: 'a', from: 0, to: 600, start: 0 },
    { url: 'b', from: 0, to: 300.5, start: 600 },
    { url: 'b', from: 300.5, to: 601, start: 900.5 },
  ])
})
