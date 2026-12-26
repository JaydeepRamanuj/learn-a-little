import type { Change } from '@/lib/capture/items'
import type { Answer, CaptureStore } from '@/lib/capture/store'

/** A browser lets a page that is closing send only 64 kB in all, and refuses what is larger. */
const SMALL = 15_000

export async function send(change: Change): Promise<Answer> {
  const body = JSON.stringify(change)
  const { ok, status } = await fetch('/api/capture', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    // Goes on when the page is closed meanwhile.
    keepalive: body.length < SMALL,
  })
  if (ok) return 'saved'
  // Someone who is signed out may sign in again in another tab.
  return status === 401 || status >= 500 ? 'failed' : 'refused'
}

/** Null on the server, and where storage is switched off: then even asking for it throws. */
export function deviceStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

/** Starts saving. What it gives back stops it, and tells whether anything was saved. */
export function connect(store: CaptureStore): () => Promise<boolean> {
  const hide = (event: Event) => {
    if (event.type === 'pagehide' || document.visibilityState === 'hidden') store.flush()
  }
  store.open()
  document.addEventListener('visibilitychange', hide)
  window.addEventListener('pagehide', hide)
  window.addEventListener('online', store.retry)
  return () => {
    document.removeEventListener('visibilitychange', hide)
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('online', store.retry)
    return store.close()
  }
}
