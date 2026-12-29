import { expect, test } from 'vitest'
import { freeSlug, slugFrom } from '@/lib/library/slug'

test.each([
  ['Building AI agents', 'building-ai-agents'],
  ['  What’s a “token”?  Part 2! ', 'what-s-a-token-part-2'],
  ['Café crème à la carte', 'cafe-creme-a-la-carte'],
  ['C++ & Rust', 'c-rust'],
  ['हिंदी में AI', 'ai'],
])('%s becomes %s', (title, slug) => {
  expect(slugFrom(title, 'unused')).toBe(slug)
})

test.each(['इतिहास', '歴史 2024', '2024', '!!!'])('%s has no Latin letters and gets a short id', (title) => {
  expect(slugFrom(title, 'ab12cd34')).toBe('series-ab12cd34')
})

test('a very long title gives a slug that ends on a whole word', () => {
  const slug = slugFrom('considerable '.repeat(20), 'unused')
  expect(slug.length).toBeLessThanOrEqual(80)
  expect(slug).toMatch(/^(considerable-)+considerable$/)
  expect(slugFrom('x'.repeat(300), 'unused')).toBe('x'.repeat(80))
})

test('a clash gets the first free number', () => {
  expect(freeSlug('agents', [])).toBe('agents')
  expect(freeSlug('agents', ['agents-2', 'agents-and-tools'])).toBe('agents')
  expect(freeSlug('agents', ['agents'])).toBe('agents-2')
  expect(freeSlug('agents', ['agents', 'agents-2', 'agents-4'])).toBe('agents-3')
})
