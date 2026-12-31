'use client'

import { useEffect, useState } from 'react'
import type { WatchSession } from '@/components/player/session'
import type { Typing } from './text-box'

/** Pauses at the first letter, and goes on when the box is saved or left. */
class TypingPause implements Typing {
  private waiting = false
  private pressed = false

  constructor(private readonly session: WatchSession) {}

  readonly typed = () => {
    const { status, shown } = this.session.getState()
    if (status !== 'playing' && !(status === 'loading' && shown)) return
    this.session.pause()
    this.waiting = true
  }

  readonly left = () => void setTimeout(this.goOn)

  /** The sheet with the box is gone: nothing being pressed can be the play button now. */
  readonly closed = () => {
    this.pressed = false
    setTimeout(this.goOn)
  }

  /** Leaving the box by pressing something: that comes first, because it may be the play button. */
  readonly press = () => void (this.pressed = true)
  readonly release = () =>
    void setTimeout(() => {
      this.pressed = false
      if (!(document.activeElement instanceof HTMLTextAreaElement)) this.goOn()
    }, 50)

  private readonly goOn = () => {
    if (!this.waiting || this.pressed) return
    this.waiting = false
    const { status, over } = this.session.getState()
    // It may be waiting for the picture after the pause, which it was asked to do: it goes on all the same.
    if ((status === 'paused' || status === 'loading') && !over) this.session.play()
  }
}

const NOTHING: Typing = { typed: () => {}, left: () => {} }

export function useTypingPause(session: WatchSession, enabled: boolean): Typing {
  const [pause] = useState(() => new TypingPause(session))

  useEffect(() => {
    if (!enabled) return
    window.addEventListener('pointerdown', pause.press, true)
    window.addEventListener('pointerup', pause.release, true)
    window.addEventListener('pointercancel', pause.release, true)
    return () => {
      window.removeEventListener('pointerdown', pause.press, true)
      window.removeEventListener('pointerup', pause.release, true)
      window.removeEventListener('pointercancel', pause.release, true)
    }
  }, [pause, enabled])

  return enabled ? pause : NOTHING
}
