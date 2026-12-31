'use client'

import { createContext, use, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { decodePrefs, encodePrefs, PREFS_COOKIE, type Prefs } from '@/lib/prefs'
import { applyPrefs } from '@/lib/prefs-page'

const Context = createContext<Prefs | null>(null)

const never = () => () => {}
const nothing = () => ''
const cookie = () => new RegExp(`(?:^|; )${PREFS_COOKIE}=([^;]*)`).exec(document.cookie)?.[1] ?? ''

/**
 * The settings of whoever is signed in. A page that can't ask the database, as the one for signing in or for downloads,
 * goes by what the browser was last told.
 */
export function usePrefs(): Prefs {
  const given = use(Context)
  // Signed in, the cookie isn't looked at: a value that only the browser has draws the page again while it is still
  // arriving, and it then shows twice for a moment.
  const kept = useSyncExternalStore(never, given ? nothing : cookie, nothing)
  return given ?? decodePrefs(kept)
}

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
