'use client'

import { useSyncExternalStore } from 'react'

/** The width below which the app is laid out for a phone, as `md:` in Tailwind. */
const PHONE = '(width < 48rem)'

const subscribe = (changed: () => void) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Whether the screen is as narrow as a phone's. False on the server, and until the page is taken over. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
}
