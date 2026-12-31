'use client'

import { Ellipsis, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { memo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useOnline } from '@/components/offline/on-device'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { FrameState } from '@/lib/capture/frames'
import { placeOf, type Item, type Mark, type Note } from '@/lib/capture/items'
import type { CaptureStore, Status } from '@/lib/capture/store'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { Frame } from './frame'
import { Markdown } from './markdown'
import { TextBox, type Typing } from './text-box'

interface RowProps<T extends Item> {
  item: T
  store: CaptureStore
  status?: Status
  typing?: Typing
  /** On the page of its own episode. Elsewhere the time is a link to it. */
  onGo?: (seconds: number) => void
  /** Focus goes here when the row, or the button that was pressed, is gone. */
  onGone: () => void
}

const ROW = 'grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 py-1'

export function Time({ item, onGo }: Pick<RowProps<Item>, 'item' | 'onGo'>) {
  const at = placeOf(item)
  const time = formatTime(item.at)
  const props = {
    className: cn(
      '-ml-2 min-w-11 justify-start px-2 tabular-nums',
      item.type === 'mark' ? 'text-mark-ink hover:text-mark-ink' : 'text-brand-text hover:text-brand-text',
    ),
    'aria-label': item.type === 'mark' ? `Go to 15 seconds before ${time}` : `Go to ${time}`,
  }
  return onGo ? (
    <Button variant="ghost" {...props} onClick={() => onGo(at)}>
      {time}
    </Button>
  ) : (
    <Link
      {...props}
      className={cn(buttonVariants({ variant: 'ghost' }), props.className)}
      href={`/watch/${item.episodeId}?t=${at}`}
    >
      {time}
    </Link>
  )
}

const SAID: Partial<Record<Status, string>> = {
  saved: 'Saved',
  failing: 'Not saved, retrying',
  refused: "This can't be saved. The episode may have been deleted. Copy the text if you want to keep it.",
}

function SaveStatus({ status }: { status?: Status }) {
  const online = useOnline()
  return (
    <p role="status" className="col-start-2 -col-end-1 text-sm text-muted-foreground not-empty:pb-1.5">
      {status === 'failing' && !online ? 'Kept on this device until you are online' : status && SAID[status]}
    </p>
  )
}

export const NoteRow = memo(function NoteRow({
  item: note,
  store,
  status,
  typing,
  onGo,
  onGone,
  picture,
  frame,
  onRetryFrame,
  fresh = false,
}: RowProps<Note> & {
  /** Where its picture is. */
  picture?: string
  frame?: FrameState
  onRetryFrame?: (id: string) => void
  /** A frame just saved: its box opens at once, empty. */
  fresh?: boolean
}) {
  const [editing, setEditing] = useState(fresh)
  const [empty] = useState(fresh)
  const menu = useRef<HTMLButtonElement>(null)
  /** Choosing "Edit" must not give the focus back to the button of the menu. */
  const toBox = useRef(false)
  const edit = () => {
    toBox.current = true
    setEditing(true)
  }
  const time = formatTime(note.at)
  return (
    <li className={ROW} data-item={note.id}>
      <Time item={note} onGo={onGo} />
      <div className="min-w-0">
        {picture && <Frame url={picture} time={time} state={frame} onRetry={() => onRetryFrame?.(note.id)} />}
        {editing ? (
          <TextBox
            label={`Note at ${time}`}
            text={note.body}
            startEmpty={empty && editing}
            placeholder={empty ? 'What this picture shows' : undefined}
            typing={typing}
            onChange={(body, options) => store.put({ ...note, body }, options)}
            onDone={(how) => {
              setEditing(false)
              toBox.current = false
              if (how === 'keyboard') menu.current?.focus()
            }}
          />
        ) : (
          // A shortcut for a mouse or a finger. The menu does the same for everyone.
          <div
            className="cursor-text py-2.5"
            onClick={(event) => {
              const onLink = (event.target as HTMLElement).closest('a')
              if (!onLink && window.getSelection()?.isCollapsed !== false) edit()
            }}
          >
            {note.kind === 'recap' && <p className="text-sm text-muted-foreground">Recap</p>}
            <Markdown>{note.body}</Markdown>
          </div>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              ref={menu}
              variant="ghost"
              size="icon"
              className="-mr-2.5 text-muted-foreground"
              aria-label={`More for the note at ${time}`}
            />
          }
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" finalFocus={() => !toBox.current}>
          <DropdownMenuItem onClick={edit}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              store.remove(note)
              toast('Note deleted', { action: { label: 'Undo', onClick: () => store.put(note) } })
              onGone()
            }}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SaveStatus status={status} />
    </li>
  )
})

export const MarkRow = memo(function MarkRow({
  item: mark,
  store,
  status,
  typing,
  onGo,
  onGone,
  episodeTitle,
  explaining,
  onExplain,
  onAgain,
}: RowProps<Mark> & {
  /** Where the list is about more than one episode. */
  episodeTitle?: string
  explaining: boolean
  onExplain: (id: string | undefined) => void
  onAgain?: (at: number) => void
}) {
  const words = useRef<HTMLButtonElement>(null)
  const act = mark.cleared ? 'Still unclear' : 'Clear now'
  const time = formatTime(mark.at)
  return (
    <li className={ROW}>
      <Time item={mark} onGo={onGo} />
      <div className="min-w-0">
        {explaining ? (
          <TextBox
            label={`What was unclear at ${time}`}
            text={mark.reason}
            placeholder="What was unclear?"
            mayBeEmpty
            typing={typing}
            onChange={(reason, options) => store.put({ ...mark, reason }, options)}
            onDone={(how) => {
              onExplain(undefined)
              if (how === 'keyboard') setTimeout(() => words.current?.focus())
            }}
          />
        ) : (
          <Button
            ref={words}
            variant="ghost"
            className="block h-auto min-h-11 w-full cursor-text px-0 py-2.25 text-left font-normal wrap-anywhere whitespace-pre-line select-text hover:bg-transparent dark:hover:bg-transparent"
            onClick={() => onExplain(mark.id)}
          >
            <span className="sr-only">{mark.reason ? 'Change why: ' : 'Add why: '}</span>
            {mark.reason || <span className="text-muted-foreground">No reason added</span>}
          </Button>
        )}
        {onAgain && !explaining && (
          <Button
            variant="ghost"
            className="-mt-1 -ml-2 px-2 text-sm text-muted-foreground"
            aria-label={`Play that again, from 10 seconds before ${time}`}
            onClick={() => onAgain(mark.at)}
          >
            <RotateCcw data-icon="inline-start" />
            Play that again
          </Button>
        )}
        {episodeTitle && <p className="-mt-1.5 pb-2 text-sm wrap-anywhere text-muted-foreground">{episodeTitle}</p>}
      </div>
      <Button
        variant="ghost"
        className="-mr-2.5 px-2.5 text-sm text-brand-text hover:text-brand-text"
        aria-label={`${act}, moment at ${time}`}
        onClick={() => {
          store.put({ ...mark, cleared: !mark.cleared })
          toast(mark.cleared ? 'Marked as unclear again' : 'Marked as clear', {
            action: { label: 'Undo', onClick: () => store.put(mark) },
          })
          onGone()
        }}
      >
        {act}
      </Button>
      <SaveStatus status={status} />
    </li>
  )
})
