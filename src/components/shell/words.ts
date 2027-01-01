'use client'

import { useCallback } from 'react'
import { translate, type T } from '@/lib/i18n'
import { usePrefs } from './prefs'

/** The app's words in the person's language. The same function as long as the language is. */
export function useT(): T {
  const { language } = usePrefs()
  return useCallback<T>((phrase, values) => translate(language, phrase, values), [language])
}
