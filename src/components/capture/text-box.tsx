'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { LONGEST_TEXT } from '@/lib/capture/items'

/** Told when someone starts and stops typing, so that the video can wait for them. */
export interface Typing {
  typed: () => void
  left: () => void
}

/** On a touch keyboard Enter adds a line: there is no Shift+Enter there. */
export const isEnterToSave = (event: KeyboardEvent) =>
  event.key === 'Enter' &&
  !event.shiftKey &&
  // While a word is being put together, as for Devanagari, Enter only accepts the word.
  !event.nativeEvent.isComposing &&
  !window.matchMedia('(pointer: coarse)').matches

/** Switching to another window also takes the focus away, but the box is still where one was. */
export const isStillIn = (box: HTMLElement) => document.activeElement === box

/** Changes a text where it stands. Everything typed is passed on, so there is no Save button. */
export function TextBox({
  label,
  text,
  placeholder,
  mayBeEmpty = false,
  typing,
  onChange,
  onDone,
}: {
  label: string
  text: string
  placeholder?: string
  mayBeEmpty?: boolean
  typing?: Typing
  onChange: (text: string, options?: { later: boolean }) => void
  onDone: (how: 'keyboard' | 'elsewhere') => void
}) {
  const [before] = useState(text)
  const [value, setValue] = useState(text)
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
      className="min-h-(--control) resize-none scroll-mb-24 xl:scroll-mb-2"
      onChange={(event) => {
        const { value: next } = event.target
        setValue(next)
        typing?.typed()
        if (next.trim() || mayBeEmpty) onChange(next, { later: true })
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && !isEnterToSave(event)) return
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
