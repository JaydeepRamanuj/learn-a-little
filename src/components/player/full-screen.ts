'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** A phone, held either way: what turning sideways is about. */
const isPhone = () =>
  window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600
const isSideways = () => window.matchMedia('(orientation: landscape)').matches

/**
 * The app's own view over the whole screen, around the stage and not one video, so that an episode in several parts
 * plays on across joins. Where the browser has the Fullscreen API it is asked for too, and on a phone the screen is
 * turned sideways; iPhone has neither, and the view covers the page instead. The back button and Escape leave it, not
 * the page.
 */
export function useFullScreen(element: HTMLElement | null) {
  const [full, setFull] = useState(false)
  /** The page's history has a step for it, which the back button takes away. */
  const stepped = useRef(false)
  /** It came by turning the phone, so it goes by turning it back. */
  const byTurning = useRef(false)
  /** The browser takes a moment to go full screen, and may be done only after one has left again. */
  const wanted = useRef(false)

  const enter = useCallback(
    async (how: 'button' | 'turning' = 'button') => {
      if (full) return
      byTurning.current = how === 'turning'
      wanted.current = true
      setFull(true)
      window.history.pushState({ ...window.history.state, fullScreen: true }, '')
      stepped.current = true
      // Not allowed without a tap, as when the phone was turned: the view still covers the page.
      if (!element?.requestFullscreen || document.fullscreenElement) return
      try {
        await element.requestFullscreen({ navigationUI: 'hide' })
        if (!wanted.current) return void document.exitFullscreen().catch(() => {})
        if (isPhone()) await (screen.orientation as { lock?: (to: string) => Promise<void> }).lock?.('landscape')
      } catch {}
    },
    [full, element],
  )

  const leave = useCallback(() => {
    setFull(false)
    byTurning.current = false
    wanted.current = false
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    try {
      screen.orientation?.unlock?.()
    } catch {}
    if (stepped.current) {
      stepped.current = false
      window.history.back()
    }
  }, [])

  useEffect(() => {
    if (!full) return
    // The back button.
    const back = () => {
      stepped.current = false
      leave()
    }
    // Escape, or the browser's own way out of its full screen.
    const left = () => !document.fullscreenElement && leave()
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="listbox"]')) return
      leave()
    }
    window.addEventListener('popstate', back)
    document.addEventListener('fullscreenchange', left)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('popstate', back)
      document.removeEventListener('fullscreenchange', left)
      window.removeEventListener('keydown', escape)
    }
  }, [full, leave])

  // Turning a phone sideways while watching.
  useEffect(() => {
    const turned = () => {
      if (!isPhone()) return
      // Not while writing, or answering something: the keyboard and the dialog turn with the phone.
      const busy = document.activeElement?.matches('textarea, input') || document.querySelector('[role="dialog"]')
      if (isSideways() && !full && !busy) void enter('turning')
      else if (!isSideways() && full && byTurning.current) leave()
    }
    const query = window.matchMedia('(orientation: landscape)')
    query.addEventListener('change', turned)
    return () => query.removeEventListener('change', turned)
  }, [full, enter, leave])

  return { full, enter, leave }
}
