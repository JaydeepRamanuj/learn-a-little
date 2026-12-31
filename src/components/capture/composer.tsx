'use client'

import { useT } from '@/components/shell/words'
import { useSyncExternalStore, type RefObject } from 'react'
import type { WatchSession } from '@/components/player/session'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Draft } from '@/lib/capture/draft'
import { LONGEST_TEXT } from '@/lib/capture/items'
import { formatTime } from '@/lib/timeline'
import { isEnterToSave, isStillIn, type Typing } from './text-box'

/** Writes a new note. Its time is the moment the box was entered, because thinking and typing take a while. */
export function Composer({
  box,
  session,
  draft,
  typing,
  onSave,
}: {
  box: RefObject<HTMLTextAreaElement | null>
  session: WatchSession
  draft: Draft
  typing: Typing
  onSave: (at: number, body: string) => void
}) {
  const t = useT()
  const { text, at } = useSyncExternalStore(draft.subscribe, draft.getState, draft.getState)
  // To the second, so that this is drawn once a second and not with every picture.
  const now = useSyncExternalStore(
    session.subscribe,
    () => Math.floor(session.getState().seconds),
    () => Math.floor(session.getState().seconds),
  )
  const here = () => session.getState().seconds

  const save = () => {
    const body = text.trim()
    if (!body) return box.current?.focus()
    onSave(at ?? here(), body)
    draft.set({ text: '', at: null })
    // Gives the keys back to the player, and on a phone puts the keyboard away.
    box.current?.blur()
    typing.left()
  }

  return (
    <form
      data-composer=""
      className="sticky bottom-(--above-dock) z-10 border-t bg-card p-2 max-md:rounded-xl max-md:border max-md:shadow-raised md:p-3 xl:static"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      {at !== null && (
        <div className="-mt-1 flex min-h-(--control) items-center justify-between gap-2 pl-1 text-sm">
          <span className="font-semibold text-brand-text tabular-nums">
            {t('Note at {time}', { time: formatTime(at) })}
          </span>
          {Math.floor(at) !== now && (
            <Button
              variant="ghost"
              className="px-2 text-sm text-muted-foreground tabular-nums"
              // Keeps the focus, and on a phone the keyboard, where it is.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => draft.set({ text, at: here() })}
            >
              {t('Change to {time}', { time: formatTime(now) })}
            </Button>
          )}
        </div>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={box}
          aria-label={t('New note')}
          rows={1}
          value={text}
          maxLength={LONGEST_TEXT}
          placeholder={at === null ? t('Note at {time}', { time: formatTime(now) }) : t('Write a note')}
          className="max-h-36 min-h-(--control) resize-none"
          onFocus={() => at === null && draft.set({ text, at: here() })}
          onChange={(event) => {
            typing.typed()
            draft.set({ text: event.target.value, at: at ?? here() })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.blur()
            else if (isEnterToSave(event)) {
              event.preventDefault()
              save()
            }
          }}
          onBlur={(event) => {
            if (isStillIn(event.currentTarget)) return
            if (!draft.getState().text.trim()) draft.set({ text: '', at: null })
            typing.left()
          }}
        />
        <Button type="submit" className="px-3.5" onMouseDown={(event) => event.preventDefault()}>
          {t('Save')}
        </Button>
      </div>
    </form>
  )
}
