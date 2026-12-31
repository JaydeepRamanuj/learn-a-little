import { expect, test } from 'vitest'
import { translate, translateKnown } from '@/lib/i18n'
import { WORDS } from '@/lib/i18n/words'

const marks = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([mark]) => mark).sort()

test('every phrase is said in Hindi and Gujarati, with the same values put in', () => {
  for (const [english, [hindi, gujarati]] of Object.entries(WORDS)) {
    for (const said of [hindi, gujarati]) {
      expect(said.trim(), english).not.toBe('')
      expect(marks(said), english).toEqual(marks(english))
    }
    expect(hindi, english).not.toMatch(/\p{Script=Gujarati}/u)
    expect(gujarati, english).not.toMatch(/\p{Script=Devanagari}/u)
  }
})

test('values are put into the words, and unknown words stay as they are', () => {
  expect(translate('en', 'Episode {number}', { number: 3 })).toBe('Episode 3')
  expect(translate('hi', 'Episode {number}', { number: 3 })).toBe('भाग 3')
  expect(translateKnown('gu', 'Settings')).toBe('સેટિંગ્સ')
  expect(translateKnown('gu', 'Something new')).toBe('Something new')
})
