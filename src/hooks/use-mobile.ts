import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 767px)'

function watch(changed: () => void) {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', changed)
  return () => media.removeEventListener('change', changed)
}

/** Whether this is a phone, as the sidebar asks. The server can't know, and takes it for a laptop. */
export const useIsMobile = () =>
  useSyncExternalStore(
    watch,
    () => window.matchMedia(QUERY).matches,
    () => false,
  )
