import type { Change } from '@/lib/capture/items'
import type { Answer, CaptureStore } from '@/lib/capture/store'

/** A browser lets a page that is closing send only 64 kB in all, and refuses what is larger. */
const SMALL = 15_000

/** `personId` is whose it is, for what may have been written before someone else signed in. */
export async function send(change: Change, personId?: string): Promise<Answer> {
  const body = JSON.stringify(change)
  const { ok, status } = await fetch(personId ? `/api/capture?person=${personId}` : '/api/capture', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    // Goes on when the page is closed meanwhile.
    keepalive: body.length < SMALL,
  })
  if (ok) return 'saved'
  // Only these two are about the change itself. Someone who is signed out, for example, may sign in again.
  return status === 400 || status === 404 ? 'refused' : 'failed'
}

const WRITING = 'learn-a-little:writing:'

/** Says to all tabs that a page sends its own notes for these episodes, until it is called off. */
function startWriting(episodeIds: string[]): () => void {
  let stop = () => {}
  const until = new Promise<void>((resolve) => (stop = resolve))
  void navigator.locks?.request(WRITING + episodeIds.join(), { mode: 'shared' }, () => until).catch(() => {})
  return stop
}

/** The episodes that are open in some tab. */
export async function writing(): Promise<string[]> {
  const held = (await navigator.locks?.query())?.held ?? []
  return held.flatMap(({ name }) => (name?.startsWith(WRITING) ? name.slice(WRITING.length).split(',') : []))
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
  const stopWriting = startWriting(store.episodeIds)
  store.open()
  document.addEventListener('visibilitychange', hide)
  window.addEventListener('pagehide', hide)
  window.addEventListener('online', store.retry)
  return () => {
    document.removeEventListener('visibilitychange', hide)
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('online', store.retry)
    return store.close().finally(stopWriting)
  }
}
