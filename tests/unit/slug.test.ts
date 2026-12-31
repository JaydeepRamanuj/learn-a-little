import { expect, test } from 'vitest'
import { findByAddress, newSlug, slugFrom } from '@/lib/library/slug'

test.each([
  ['Building AI agents', 'building-ai-agents'],
  ['  What’s a “token”?  Part 2! ', 'what-s-a-token-part-2'],
  ['Café crème à la carte', 'cafe-creme-a-la-carte'],
  ['C++ & Rust', 'c-rust'],
  ['हिंदी में AI', 'ai'],
])('%s becomes %s', (title, slug) => {
  expect(slugFrom(title)).toBe(slug)
})

test.each(['इतिहास', '歴史 2024', '2024', '!!!'])('%s has no Latin letters and is called a series', (title) => {
  expect(slugFrom(title)).toBe('series')
})

test('a very long title gives a slug that ends on a whole word', () => {
  const slug = slugFrom('considerable '.repeat(20))
  expect(slug.length).toBeLessThanOrEqual(80)
  expect(slug).toMatch(/^(considerable-)+considerable$/)
  expect(slugFrom('x'.repeat(300))).toBe('x'.repeat(80))
})

test('a new address ends in four random characters that are easy to read back', () => {
  const made = Array.from({ length: 200 }, () => newSlug('Physics'))
  for (const slug of made) expect(slug).toMatch(/^physics-[a-km-np-z2-9]{4}$/)
  expect(new Set(made).size).toBeGreaterThan(190)
  expect(newSlug('इतिहास')).toMatch(/^series-[a-z2-9]{4}$/)
})

const mine = [
  { slug: 'physics-k3f9' },
  { slug: 'agents' },
  { slug: 'agents-and-tools-ab2c' },
  { slug: 'music-aaaa' },
  { slug: 'music-bbbb' },
]

test('a series is found by its whole address, or by its name without the ending', () => {
  expect(findByAddress(mine, 'physics-k3f9')).toEqual({ found: mine[0] })
  expect(findByAddress(mine, 'physics')).toEqual({ found: mine[0] })
  expect(findByAddress(mine, 'agents')).toEqual({ found: mine[1] })
  expect(findByAddress(mine, 'agents-and-tools')).toEqual({ found: mine[2] })
})

test('a name that is no address, or is the start of two, finds nothing', () => {
  expect(findByAddress(mine, 'chemistry')).toEqual({ found: undefined })
  expect(findByAddress(mine, 'physics-k3')).toEqual({ found: undefined })
  expect(findByAddress(mine, 'agents-and')).toEqual({ found: undefined })
  expect(findByAddress(mine, 'music')).toEqual({ found: undefined, several: ['music-aaaa', 'music-bbbb'] })
})
