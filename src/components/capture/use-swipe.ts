'use client'

import { useEffect, useRef, type RefObject } from 'react'

/** Far enough to the side, and much more to the side than up or down. */
const FAR_PX = 60
const SIDEWAYS = 2
/** A slow drag is reading or selecting, not a swipe. */
const QUICK_MS = 700

/** Something under the finger that wants sideways movement for itself: a field, the timeline, a wide code block. */
function takesSideways(target: EventTarget | null, until: HTMLElement): boolean {
  if (!(target instanceof Element)) return true
  if (target.closest('textarea, input, select, [role="slider"], [role="tablist"], [data-no-swipe]')) return true
  for (let element: Element | null = target; element && element !== until; element = element.parentElement) {
    const { overflowX } = getComputedStyle(element)
    if ((overflowX === 'auto' || overflowX === 'scroll') && element.scrollWidth > element.clientWidth) return true
  }
  return false
}

/**
 * Calls `onSwipe(1)` for a quick swipe to the left (to what comes next) and `onSwipe(-1)` for one to the right. Touch
 * events, which still come while the page scrolls, so that scrolling stays the browser's: a mostly upright movement
 * is never a swipe. Nor is one that selected text.
 */
export function useSwipe(area: RefObject<HTMLElement | null>, onSwipe: (direction: 1 | -1) => void) {
  const latest = useRef(onSwipe)
  useEffect(() => {
    latest.current = onSwipe
  })

  useEffect(() => {
    const element = area.current
    if (!element) return
    let start: { x: number; y: number; at: number } | null = null
    const begin = (event: TouchEvent) => {
      start =
        event.touches.length === 1 && !takesSideways(event.target, element)
          ? { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY, at: event.timeStamp }
          : null
    }
    const end = (event: TouchEvent) => {
      const from = start
      start = null
      const touch = event.changedTouches[0]
      if (!from || !touch || event.timeStamp - from.at > QUICK_MS) return
      const dx = touch.clientX - from.x
      const dy = touch.clientY - from.y
      if (Math.abs(dx) < FAR_PX || Math.abs(dx) < SIDEWAYS * Math.abs(dy)) return
      if (window.getSelection()?.isCollapsed === false) return
      latest.current(dx < 0 ? 1 : -1)
    }
    const cancel = () => (start = null)
    element.addEventListener('touchstart', begin, { passive: true })
    element.addEventListener('touchend', end, { passive: true })
    element.addEventListener('touchcancel', cancel, { passive: true })
    return () => {
      element.removeEventListener('touchstart', begin)
      element.removeEventListener('touchend', end)
      element.removeEventListener('touchcancel', cancel)
    }
  }, [area])
}
