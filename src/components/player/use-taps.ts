'use client'

import { useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react'

/** Two taps closer than this are one double tap. */
const DOUBLE_MS = 280
/** A finger kept down this long is held. */
const HOLD_MS = 450
/** A finger that moves this far is scrolling or dragging, not tapping. */
const SLOP_PX = 12

/** Which third of the picture: back, nothing, forward. */
const sideOf = (event: PointerEvent<HTMLElement>): -1 | 0 | 1 => {
  const { left, width } = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - left) / width
  return x < 0.4 ? -1 : x > 0.6 ? 1 : 0
}

/**
 * Taps on the picture. A single tap is `onTap`: at once in the middle, and on the sides once it is clear that no second
 * tap follows. Two taps on a side skip, and every further quick tap skips again. A finger held down plays at 2× until
 * it lets go. Works the same with a mouse.
 */
export function useTaps({
  onTap,
  onSkip,
  onHold,
}: {
  onTap: () => void
  onSkip: (direction: -1 | 1) => void
  onHold: (held: boolean) => void
}) {
  const latest = useRef({ onTap, onSkip, onHold })
  // Before a tap can come: right after going full screen, a tap already shows the controls.
  useLayoutEffect(() => {
    latest.current = { onTap, onSkip, onHold }
  })
  const down = useRef<{ x: number; y: number; id: number } | null>(null)
  const held = useRef(false)
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const last = useRef<{ at: number; side: -1 | 0 | 1; skipped: boolean } | null>(null)

  useEffect(
    () => () => {
      clearTimeout(holdTimer.current)
      clearTimeout(tapTimer.current)
      if (held.current) latest.current.onHold(false)
    },
    [],
  )

  const letGo = () => {
    clearTimeout(holdTimer.current)
    down.current = null
    if (!held.current) return false
    held.current = false
    latest.current.onHold(false)
    return true
  }

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button > 0 || down.current) return
      down.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
      clearTimeout(holdTimer.current)
      holdTimer.current = setTimeout(() => {
        held.current = true
        latest.current.onHold(true)
      }, HOLD_MS)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const start = down.current
      if (!start || start.id !== event.pointerId || held.current) return
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLOP_PX) {
        clearTimeout(holdTimer.current)
        down.current = null
      }
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const start = down.current
      if (letGo() || !start || start.id !== event.pointerId) return
      const side = sideOf(event)
      const now = performance.now()
      const before = last.current
      if (side !== 0 && before && before.side === side && now - before.at < DOUBLE_MS + (before.skipped ? 400 : 0)) {
        clearTimeout(tapTimer.current)
        last.current = { at: now, side, skipped: true }
        latest.current.onSkip(side)
        return
      }
      last.current = { at: now, side, skipped: false }
      clearTimeout(tapTimer.current)
      if (side === 0) latest.current.onTap()
      else tapTimer.current = setTimeout(() => latest.current.onTap(), DOUBLE_MS)
    },
    onPointerCancel: letGo,
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') letGo()
    },
    // A finger held on a video would open the browser's menu for it.
    onContextMenu: (event: PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => event.preventDefault(),
  }
}
