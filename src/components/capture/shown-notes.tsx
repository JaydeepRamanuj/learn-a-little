'use client'

import { useT } from '@/components/shell/words'
import type { Note } from '@/lib/capture/items'
import { formatTime } from '@/lib/timeline'
import { Frame } from './frame'
import { Markdown } from './markdown'
import { Time } from './rows'

/** The notes of the owner of a series, for someone they show them to. Only to read. */
export function ShownNotes({
  notes,
  pictures,
  onGo,
}: {
  notes: Note[]
  /** Addresses, by storage id. */
  pictures: Record<string, string>
  /** On the page of the episode. Elsewhere the time is a link to it. */
  onGo?: (seconds: number) => void
}) {
  const t = useT()
  if (!notes.length) return null
  return (
    <section aria-label={t('The owner’s notes')} className="mt-4 border-t pt-3">
      <p className="mb-1 text-sm text-muted-foreground">{t('The owner’s notes')}</p>
      <ul className="divide-y">
        {notes.map((note) => (
          <li key={note.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 py-1">
            <Time item={note} onGo={onGo} />
            <div className="min-w-0">
              {note.frame && pictures[note.frame] && <Frame url={pictures[note.frame]!} time={formatTime(note.at)} />}
              <div className="py-2.5">
                {note.kind === 'recap' && <p className="text-sm text-muted-foreground">{t('Recap')}</p>}
                <Markdown>{note.body}</Markdown>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
