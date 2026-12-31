'use client'

import { useEffect } from 'react'

/**
 * Keeps the screen from going dark while a video plays. A browser that can't, or won't just now (a low battery), is left
 * to do as it likes: playing doesn't depend on it.
 */
export function useWakeLock(playing: boolean, wanted: boolean) {
  useEffect(() => {
    if (!playing || !wanted || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let done = false
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (done) await next.release()
        else lock = next
      } catch {}
    }
    void ask()
    // The browser takes the lock back whenever the page is out of sight.
    document.addEventListener('visibilitychange', ask)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release().catch(() => {})
    }
  }, [playing, wanted])
}
