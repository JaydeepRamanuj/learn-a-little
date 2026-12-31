// How someone wants the app to look and behave. No server imports: the browser uses this too.

export const LANGUAGES = ['en', 'hi', 'gu'] as const
export const SIZES = ['m', 'l', 'xl'] as const
export type Language = (typeof LANGUAGES)[number]
export type Size = (typeof SIZES)[number]

export interface Prefs {
  language: Language
  textSize: Size
  controlSize: Size
  iconLabels: boolean
  highContrast: boolean
  simpleView: boolean
  captions: boolean
  readAloud: boolean
  keepScreenOn: boolean
  lessMotion: boolean
}

export const USUAL: Prefs = {
  language: 'en',
  textSize: 'm',
  controlSize: 'm',
  iconLabels: false,
  highContrast: false,
  simpleView: false,
  captions: false,
  readAloud: false,
  keepScreenOn: true,
  lessMotion: false,
}

export const isEasy = (p: Prefs) =>
  p.textSize !== 'm' && p.controlSize !== 'm' && p.iconLabels && p.captions && p.readAloud && p.simpleView

/** Turning it on leaves alone a size that is already larger. Neither way touches the language. */
export const withEasy = (p: Prefs, on: boolean): Prefs => ({
  ...p,
  textSize: on ? (p.textSize === 'm' ? 'l' : p.textSize) : 'm',
  controlSize: on ? (p.controlSize === 'm' ? 'l' : p.controlSize) : 'm',
  iconLabels: on,
  captions: on,
  readAloud: on,
  simpleView: on,
})

/** Mirrors the settings in the browser, so that they apply before sign-in and without a connection. */
export const PREFS_COOKIE = 'lal_prefs'

export const encodePrefs = (p: Prefs) => encodeURIComponent(JSON.stringify(p))

/** Whatever can't be read is the usual, one field at a time: the cookie may be old, or changed by hand. */
export function decodePrefs(value: string | undefined): Prefs {
  let read: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(value ?? ''))
    if (parsed && typeof parsed === 'object') read = parsed as Record<string, unknown>
  } catch {}
  const oneOf = <T extends string>(all: readonly T[], found: unknown, usual: T) =>
    all.includes(found as T) ? (found as T) : usual
  const flag = (key: keyof Prefs) => (typeof read[key] === 'boolean' ? (read[key] as boolean) : (USUAL[key] as boolean))
  return {
    language: oneOf(LANGUAGES, read.language, USUAL.language),
    textSize: oneOf(SIZES, read.textSize, USUAL.textSize),
    controlSize: oneOf(SIZES, read.controlSize, USUAL.controlSize),
    iconLabels: flag('iconLabels'),
    highContrast: flag('highContrast'),
    simpleView: flag('simpleView'),
    captions: flag('captions'),
    readAloud: flag('readAloud'),
    keepScreenOn: flag('keepScreenOn'),
    lessMotion: flag('lessMotion'),
  }
}

/** One or two whole letters, for someone without a photo. A letter with its vowel sign stays together. */
export function initials(name: string, email: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = (word: string) => [...new Intl.Segmenter().segment(word)][0]?.segment ?? ''
  const chosen = words.length > 1 ? [words[0]!, words.at(-1)!] : words.length ? words : [email]
  return chosen.map(first).join('').toUpperCase()
}
