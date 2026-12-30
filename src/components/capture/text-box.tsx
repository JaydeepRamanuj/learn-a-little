'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { LONGEST_TEXT } from '@/lib/capture/items'
import { cn } from '@/lib/utils'

/** Told when someone starts and stops typing, so that the video can wait for them. */
export interface Typing {
  typed: () => void
  left: () => void
  /** The sheet the box was in has closed. */
  closed?: () => void
}

/**
 * Enter adds a line everywhere, as it must on a touch keyboard. Ctrl or Cmd + Enter saves. While a word is being put
 * together, as for Devanagari, Enter only accepts the word.
 */
export const isSaveKeys = (event: KeyboardEvent) =>
  event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing

/** At least three lines of text, wherever a note is written. */
export const THREE_LINES = 'min-h-[calc(3lh+1.125rem)]'

/** Switching to another window also takes the focus away, but the box is still where one was. */
export const isStillIn = (box: HTMLElement) => document.activeElement === box

/** Changes a text where it stands. Everything typed is passed on, so there is no Save button. */
export function TextBox({
  label,
  text,
  placeholder,
  mayBeEmpty = false,
  startEmpty = false,
  typing,
  onChange,
  onDone,
}: {
  label: string
  text: string
  placeholder?: string
  mayBeEmpty?: boolean
  /** Opens empty, as for a frame just saved. Left empty, `text` stays. */
  startEmpty?: boolean
  typing?: Typing
  onChange: (text: string, options?: { later: boolean }) => void
  onDone: (how: 'keyboard' | 'elsewhere') => void
}) {
  const [before] = useState(text)
  const [value, setValue] = useState(startEmpty ? '' : text)
  const box = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  useEffect(() => {
    const { current } = box
    if (!current) return
    current.focus({ preventScroll: true })
    current.setSelectionRange(current.value.length, current.value.length)
    // On a phone the video covers the top of the screen, so the box goes to the bottom.
    const wide = window.matchMedia('(min-width: 64rem)').matches
    current.scrollIntoView({ block: wide ? 'nearest' : 'end' })
  }, [])

  const finish = (how: 'keyboard' | 'elsewhere') => {
    if (done.current) return
    done.current = true
    const kept = value.trim()
    // Emptying a note isn't deleting it.
    onChange(kept || mayBeEmpty ? kept : before)
    typing?.left()
    onDone(how)
  }

  return (
    <Textarea
      ref={box}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      maxLength={LONGEST_TEXT}
      rows={3}
      className={cn(THREE_LINES, 'resize-none scroll-mb-24 lg:scroll-mb-2')}
      onChange={(event) => {
        const { value: next } = event.target
        setValue(next)
        typing?.typed()
        if (next.trim() || mayBeEmpty) onChange(next, { later: true })
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && !isSaveKeys(event)) return
        event.preventDefault()
        finish('keyboard')
      }}
      onBlur={(event) => {
        if (isStillIn(event.currentTarget)) onChange(value.trim() || mayBeEmpty ? value : before)
        else finish('elsewhere')
      }}
    />
  )
}
