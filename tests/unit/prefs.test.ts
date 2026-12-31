import { expect, test } from 'vitest'
import { decodePrefs, encodePrefs, initials, isEasy, USUAL, withEasy, type Prefs } from '@/lib/prefs'

test('easy mode sets its six things and leaves the language alone', () => {
  const easy = withEasy({ ...USUAL, language: 'gu' }, true)
  expect(easy).toMatchObject({
    language: 'gu',
    textSize: 'l',
    controlSize: 'l',
    iconLabels: true,
    captions: true,
    readAloud: true,
    simpleView: true,
  })
  expect(isEasy(easy)).toBe(true)
  expect(isEasy(USUAL)).toBe(false)
  expect(withEasy(easy, false)).toEqual({ ...USUAL, language: 'gu' })
})

test('easy mode keeps a size that is already larger', () => {
  expect(withEasy({ ...USUAL, textSize: 'xl' }, true).textSize).toBe('xl')
  expect(isEasy(withEasy({ ...USUAL, controlSize: 'xl' }, true))).toBe(true)
})

test('what was written in a cookie comes back, and anything unreadable is the usual', () => {
  const chosen: Prefs = { ...USUAL, language: 'hi', textSize: 'xl', keepScreenOn: false, highContrast: true }
  expect(decodePrefs(encodePrefs(chosen))).toEqual(chosen)
  for (const bad of [undefined, '', 'rubbish', '{"textSize":1}', 'null', '%E0%A4%A'])
    expect(decodePrefs(bad)).toEqual(USUAL)
  expect(decodePrefs(encodeURIComponent('{"language":"fr","textSize":"xl"}'))).toEqual({ ...USUAL, textSize: 'xl' })
})

test('initials come from the name, else from the address, one whole letter each', () => {
  expect(initials('Demo User', 'x@example.com')).toBe('DU')
  expect(initials('  ', 'owner@example.com')).toBe('O')
  expect(initials('Ann Bea Cay', '')).toBe('AC')
  expect(initials('કિરણ', 'x@example.com')).toBe('કિ')
})
