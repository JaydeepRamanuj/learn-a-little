'use client'

import { createContext, use, useEffect, type ReactNode } from 'react'
import { decodePrefs, encodePrefs, PREFS_COOKIE, USUAL, type Prefs } from '@/lib/prefs'
import { applyPrefs } from '@/lib/prefs-page'

const Context = createContext<Prefs>(USUAL)

/** The settings of whoever is signed in. */
export const usePrefs = () => use(Context)

/**
 * The database has the last word: the page may have started with the settings of someone who used this browser before.
 * What it says goes on the page and into the cookie, which the next page starts from.
 */
export function PrefsProvider({ prefs, children }: { prefs: Prefs; children: ReactNode }) {
  const written = encodePrefs(prefs)
  useEffect(() => {
    applyPrefs(decodePrefs(written), document.documentElement)
    document.cookie = `${PREFS_COOKIE}=${written}; path=/; max-age=31536000; samesite=lax`
  }, [written])
  return <Context value={prefs}>{children}</Context>
}
