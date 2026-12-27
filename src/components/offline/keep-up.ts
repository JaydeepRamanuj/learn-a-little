import type { WatchSession } from '@/components/player/session'
import type { CaptureStore } from '@/lib/capture/store'
import type { OnDevice } from './device'

const AFTER = 2000

/** While an episode is open, its copy on the device learns of new notes and of the place. */
export function keepUp({ shelf }: OnDevice, episodeId: string, store: CaptureStore, session: WatchSession): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const now = () => {
    clearTimeout(timer)
    timer = undefined
    const { seconds: position, finished } = session.getState()
    // What isn't confirmed is kept elsewhere, and must not look as if the server had it.
    const captured = store.confirmed
    // Does nothing for an episode that isn't downloaded.
    shelf.change(episodeId, (copy) => ({ ...copy, captured, position, finished })).catch(() => {})
  }
  const soon = () => void (timer ??= setTimeout(now, AFTER))
  const hide = () => document.visibilityState === 'hidden' && now()
  const stops = [store.subscribe(soon), session.subscribe(soon)]
  document.addEventListener('visibilitychange', hide)
  window.addEventListener('pagehide', now)
  return () => {
    now()
    for (const stop of stops) stop()
    document.removeEventListener('visibilitychange', hide)
    window.removeEventListener('pagehide', now)
  }
}
