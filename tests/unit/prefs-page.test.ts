import { expect, test } from 'vitest'
import { encodePrefs, PREFS_COOKIE, USUAL, withEasy, type Prefs } from '@/lib/prefs'
import { applyPrefs, PREFS_SCRIPT } from '@/lib/prefs-page'

const page = (start: Record<string, string> = {}) => {
  const attributes = new Map(Object.entries(start))
  const root = {
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    set lang(value: string) {
      attributes.set('lang', value)
    },
  }
  return { root: root as unknown as HTMLElement, attributes }
}
const run = (cookie: string, root: HTMLElement) =>
  new Function('document', PREFS_SCRIPT)({ cookie, documentElement: root })

const chosen: Prefs = { ...withEasy(USUAL, true), language: 'gu', highContrast: true, lessMotion: true }

test('the script in the page sets what the app itself would set', () => {
  for (const prefs of [USUAL, chosen, { ...USUAL, textSize: 'xl', controlSize: 'xl' } as Prefs]) {
    const app = page({ lang: 'en' })
    applyPrefs(prefs, app.root)
    const script = page({ lang: 'en' })
    run(`a=1; ${PREFS_COOKIE}=${encodePrefs(prefs)}; b=2`, script.root)
    expect(script.attributes).toEqual(app.attributes)
  }
})

test('the script leaves the page alone without a cookie, or with one it can’t read', () => {
  for (const cookie of ['', `${PREFS_COOKIE}=rubbish`, `${PREFS_COOKIE}=%E0%A4%A`]) {
    const { root, attributes } = page({ lang: 'en' })
    run(cookie, root)
    expect(Object.fromEntries(attributes)).toEqual({ lang: 'en' })
  }
})
