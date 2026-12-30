'use client'

import { useEffect } from 'react'

/**
 * Tells every page how much of it the phone's keyboard covers, as `--keyboard`, how far the browser has pushed the page
 * up behind the top of the screen, as `--pushed`, and how much of the screen is left to see, as `--seen`. Android makes
 * the page shorter instead (`resizes-content` in layout.tsx), and then the first two are nothing. globals.css uses them
 * to keep dialogs, sheets, the box being written in and the video in sight.
 */
export function followKeyboard(): () => void {
  const view = window.visualViewport
  if (!view) return () => {}
  const { style } = document.documentElement
  const clear = () => {
    style.removeProperty('--keyboard')
    style.removeProperty('--pushed')
    style.removeProperty('--seen')
  }
  const measure = () => {
    // Zoomed in with two fingers looks the same, and isn't a keyboard.
    if (view.scale > 1.01) return clear()
    const pushed = Math.max(0, view.offsetTop)
    style.setProperty('--pushed', `${pushed}px`)
    style.setProperty('--keyboard', `${Math.max(0, window.innerHeight - view.height - pushed)}px`)
    style.setProperty('--seen', `${view.height}px`)
  }
  measure()
  view.addEventListener('resize', measure)
  view.addEventListener('scroll', measure)
  return () => {
    view.removeEventListener('resize', measure)
    view.removeEventListener('scroll', measure)
    clear()
  }
}

/** In the root layout, so that a dialog on any page knows where the keyboard is. */
export function FollowKeyboard() {
  useEffect(followKeyboard, [])
  return null
}
