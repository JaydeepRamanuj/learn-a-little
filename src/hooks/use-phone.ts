'use client'

import { useSyncExternalStore } from 'react'

/** As narrow as `md:` in Tailwind, or as short as a phone held sideways. */
const PHONE = '(width < 48rem), (height < 30rem)'

const subscribe = (changed: () => void) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Whether the screen is a phone's, held either way. False on the server, and until the page is taken over. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
}
