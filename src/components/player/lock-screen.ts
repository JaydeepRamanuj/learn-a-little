import { SKIP_SECONDS } from './shortcuts'
import type { WatchSession } from './session'

/** Shows the episode, with buttons that work, on the lock screen and wherever else the device shows what is playing. */
export function showOnLockScreen(
  session: WatchSession,
  about: { title: string; series: string; pictureUrl: string | null },
): () => void {
  const media = 'mediaSession' in navigator ? navigator.mediaSession : undefined
  if (!media) return () => {}

  media.metadata = new MediaMetadata({
    title: about.title,
    artist: about.series,
    artwork: about.pictureUrl ? [{ src: about.pictureUrl }] : [],
  })
  // No "next track": iPhone would show it in the place of the buttons that skip.
  const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', session.play],
    ['pause', session.pause],
    ['seekbackward', ({ seekOffset }) => session.seek(session.getState().seconds - (seekOffset ?? SKIP_SECONDS))],
    ['seekforward', ({ seekOffset }) => session.seek(session.getState().seconds + (seekOffset ?? SKIP_SECONDS))],
    ['seekto', ({ seekTime }) => seekTime != null && session.seek(seekTime)],
  ]
  const handle = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      media.setActionHandler(action, handler)
    } catch {
      // This browser doesn't know the action.
    }
  }
  for (const [action, handler] of actions) handle(action, handler)

  // The device counts on by itself, so it only needs to hear about what it can't know.
  let told = { playing: false, rate: 0, seconds: 0, at: 0 }
  const tell = () => {
    const { status, seconds, duration, rate } = session.getState()
    const playing = status === 'playing'
    const now = performance.now()
    const expected = told.seconds + (told.playing ? ((now - told.at) / 1000) * told.rate : 0)
    if (playing === told.playing && rate === told.rate && Math.abs(seconds - expected) < 1) return
    told = { playing, rate, seconds, at: now }
    media.playbackState = playing ? 'playing' : 'paused'
    if (duration > 0)
      media.setPositionState?.({ duration, playbackRate: rate, position: Math.min(Math.max(seconds, 0), duration) })
  }
  tell()
  const stop = session.subscribe(tell)
  return () => {
    stop()
    for (const [action] of actions) handle(action, null)
    media.metadata = null
    media.playbackState = 'none'
  }
}
