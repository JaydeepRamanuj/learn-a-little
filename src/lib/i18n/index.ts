import type { Language } from '@/lib/prefs'
import { WORDS } from './words'

/** A piece of the app's own wording, by its English. One without its Hindi and Gujarati doesn't compile. */
export type Phrase = keyof typeof WORDS
export type Values = Record<string, string | number>

const fill = (text: string, values?: Values) =>
  values ? text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all)) : text

export function translate(language: Language, phrase: Phrase, values?: Values): string {
  const said = language === 'en' ? phrase : WORDS[phrase][language === 'hi' ? 0 : 1]
  return fill(said, values)
}

/** For a message that arrives as words, as those of the server do. What isn't known is shown as it came. */
export const translateKnown = (language: Language, text: string): string =>
  text in WORDS ? translate(language, text as Phrase) : text

export type T = (phrase: Phrase, values?: Values) => string
