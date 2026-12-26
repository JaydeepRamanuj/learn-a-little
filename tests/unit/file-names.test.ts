import { expect, test } from 'vitest'
import { byName, mediaKindOf, titleFrom } from '@/lib/uploads/files'

test.each([
  ['03 - Tools and functions.mp4', 'Tools and functions'],
  ['03_the_agent-loop.mp4', 'the agent loop'],
  ['3. Memory.m4a', 'Memory'],
  ['12) Memory.m4a', 'Memory'],
  ['01 Memory.mp4', 'Memory'],
  ['1-intro.mov', 'intro'],
  // Numbers that belong to the title stay.
  ['7 habits.mp4', '7 habits'],
  ['3.5 turbo.mp4', '3.5 turbo'],
  ['2024 - a review.mp4', '2024 a review'],
  ['3D printing.mp4', '3D printing'],
  ['03 - 10 tips.mp4', '10 tips'],
  // Never empty.
  ['03.mp4', '03'],
  ['03 - .mp4', '03'],
  ['.mp4', 'Untitled'],
  ['v1.2 notes.final.mp4', 'v1.2 notes.final'],
  ['०१ - परिचय.mp4', '०१ परिचय'],
  ['no extension', 'no extension'],
])('%s is called %s', (name, title) => {
  expect(titleFrom(name)).toBe(title)
})

test('a very long name fits in a title', () => {
  expect(titleFrom(`${'x'.repeat(400)}.mp4`)).toHaveLength(300)
})

test('names are ordered as a person would', () => {
  const names = ['10 b.mp4', '2 a.mp4', 'Part 1.mp4', 'part 10.mp4', 'Part 2.mp4', '1.mp4']
  expect(names.toSorted(byName)).toEqual(['1.mp4', '2 a.mp4', '10 b.mp4', 'Part 1.mp4', 'Part 2.mp4', 'part 10.mp4'])
})

test.each([
  ['a.MP4', '', { kind: 'video', contentType: 'video/mp4' }],
  ['a.mov', 'video/quicktime', { kind: 'video', contentType: 'video/quicktime' }],
  ['a.webm', '', { kind: 'video', contentType: 'video/webm' }],
  ['a.m4a', 'audio/x-m4a', { kind: 'audio', contentType: 'audio/mp4' }],
  ['a.mp3', '', { kind: 'audio', contentType: 'audio/mpeg' }],
  ['a.wav', 'audio/wav', { kind: 'audio', contentType: 'audio/wav' }],
  // A phone can leave the name useless and give only the type.
  ['1000012', 'video/mp4', { kind: 'video', contentType: 'video/mp4' }],
  ['1000012', 'audio/mpeg', { kind: 'audio', contentType: 'audio/mpeg' }],
  ['notes.pdf', 'application/pdf', null],
  ['a.mkv', 'video/x-matroska', null],
  ['1000012', '', null],
] as const)('%s with type "%s"', (name, type, kind) => {
  expect(mediaKindOf(name, type)).toEqual(kind)
})
