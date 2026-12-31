import { expect, test } from 'vitest'
import { captionAt } from '@/lib/transcript/segments'
import { speechLanguage } from '@/lib/speech-language'

const lines = [
  { start: 2, end: 4, text: 'One' },
  { start: 10, end: 12, text: 'Two' },
]

test('the caption is the line being said, and nothing before it or in a silence', () => {
  expect(captionAt(lines, 0)).toBeNull()
  expect(captionAt(lines, 2)).toBe('One')
  expect(captionAt(lines, 3.9)).toBe('One')
  expect(captionAt(lines, 6)).toBeNull()
  expect(captionAt(lines, 10)).toBe('Two')
  expect(captionAt(lines, 30)).toBeNull()
  expect(captionAt([], 1)).toBeNull()
})

test('a text is read in the voice of its script', () => {
  expect(speechLanguage('Why does it loop?')).toBe('en-IN')
  expect(speechLanguage('ध्यान कैसे काम करता है')).toBe('hi-IN')
  expect(speechLanguage('ધ્યાન કેવી રીતે કામ કરે છે')).toBe('gu-IN')
  expect(speechLanguage('મોડલ એટલે model')).toBe('gu-IN')
})
