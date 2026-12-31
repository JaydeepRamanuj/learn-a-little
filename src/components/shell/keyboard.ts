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
    delete document.documentElement.dataset.keyboard
  }
  const measure = () => {
    // Zoomed in with two fingers looks the same, and isn't a keyboard.
    if (view.scale > 1.01) return clear()
    const pushed = Math.max(0, view.offsetTop)
    style.setProperty('--pushed', `${pushed}px`)
    style.setProperty('--keyboard', `${Math.max(0, window.innerHeight - view.height - pushed)}px`)
    style.setProperty('--seen', `${view.height}px`)
    const keyboard = window.innerHeight - view.height - pushed > 80
    if (keyboard) document.documentElement.dataset.keyboard = ''
    else delete document.documentElement.dataset.keyboard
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

const TYPES = 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"]), [contenteditable]'
const isText = (element: Element | null) => !!element?.matches(TYPES)

/**
 * Marks the page as `data-typing`, `watching` when the field is beside the video, while a text field has focus. It is
 * taken away a moment after, not at once: what makes room for the keyboard comes back then, and a tap that moved the
 * focus must land where the finger was before the page changes under it.
 */
export function followTyping(): () => void {
  const root = document.documentElement
  let timer: ReturnType<typeof setTimeout> | undefined
  const look = () => {
    clearTimeout(timer)
    const field = document.activeElement
    if (isText(field)) root.dataset.typing = field!.closest('[data-watching]') ? 'watching' : 'other'
    else timer = setTimeout(() => !isText(document.activeElement) && delete root.dataset.typing, 300)
  }
  document.addEventListener('focusin', look)
  document.addEventListener('focusout', look)
  look()
  return () => {
    clearTimeout(timer)
    document.removeEventListener('focusin', look)
    document.removeEventListener('focusout', look)
    delete root.dataset.typing
  }
}

/** In the root layout, so that a dialog on any page knows where the keyboard is. */
export function FollowKeyboard() {
  useEffect(followKeyboard, [])
  useEffect(followTyping, [])
  return null
}
