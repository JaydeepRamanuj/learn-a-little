'use client'

import { useT } from '@/components/shell/words'
import { useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import type { Frames } from '@/lib/capture/frames'
import type { Mark, Note } from '@/lib/capture/items'
import type { Captured, CaptureStore } from '@/lib/capture/store'
import { MarkRow, NoteRow } from './rows'
import type { Typing } from './text-box'

interface ListProps {
  store: CaptureStore
  status: Captured['status']
  typing?: Typing
  onGo?: (seconds: number) => void
  onGone: () => void
}

const NONE = {}
const nothing = () => () => {}

export function NoteList({
  notes,
  status,
  pictures,
  frames,
  opening,
  ...rest
}: ListProps & {
  notes: Note[]
  /** A frame just saved, whose box opens at once. */
  opening?: string
  /** Addresses, by storage id. */
  pictures: Record<string, string>
  /** Pictures taken during this visit. */
  frames?: Frames
}) {
  const taken = useSyncExternalStore(
    frames?.subscribe ?? nothing,
    frames?.getState ?? (() => NONE as ReturnType<Frames['getState']>),
    () => NONE as ReturnType<Frames['getState']>,
  )
  return (
    <ul className="divide-y">
      {notes.map((note) => (
        <NoteRow
          key={note.id}
          item={note}
          status={status[note.id]}
          picture={taken[note.id]?.url ?? (note.frame ? pictures[note.frame] : undefined)}
          frame={taken[note.id]}
          onRetryFrame={frames?.retry}
          fresh={note.id === opening}
          {...rest}
        />
      ))}
    </ul>
  )
}

/** Open moments, and the cleared ones for who asks for them. */
export function MarkList({
  marks,
  empty,
  titles,
  explaining,
  onExplain,
  onAgain,
  status,
  ...rest
}: ListProps & {
  marks: Mark[]
  empty: string
  /** By episode, where the list is about more than one. */
  titles?: Record<string, string>
  explaining?: string
  onExplain: (id: string | undefined) => void
  /** On the page of the episode: plays again from 10 seconds before a moment. */
  onAgain?: (at: number) => void
}) {
  const t = useT()
  const [all, setAll] = useState(false)
  const open = marks.filter((mark) => !mark.cleared)
  const cleared = marks.filter((mark) => mark.cleared)
  const list = (some: Mark[]) => (
    <ul className="divide-y">
      {some.map((mark) => (
        <MarkRow
          key={mark.id}
          item={mark}
          status={status[mark.id]}
          episodeTitle={titles?.[mark.episodeId]}
          explaining={explaining === mark.id}
          onExplain={onExplain}
          onAgain={onAgain}
          {...rest}
        />
      ))}
    </ul>
  )
  return (
    <>
      {open.length ? list(open) : <p className="py-4 text-muted-foreground">{empty}</p>}
      {cleared.length > 0 && (
        <>
          <Button
            variant="ghost"
            className="-ml-2 px-2 text-sm text-muted-foreground"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? t('Hide cleared') : t('Show cleared ({count})', { count: cleared.length })}
          </Button>
          {all && <div className="opacity-80">{list(cleared)}</div>}
        </>
      )}
    </>
  )
}
