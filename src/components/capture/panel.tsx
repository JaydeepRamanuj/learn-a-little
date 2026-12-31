'use client'

import { useT } from '@/components/shell/words'
import { memo, Suspense, useRef, useSyncExternalStore, type RefObject } from 'react'
import type { WatchSession } from '@/components/player/session'
import { Materials } from '@/components/materials/materials'
import type { Adding } from '@/components/transcript/add-transcript'
import { Transcript, TranscriptLoading, type Lines } from '@/components/transcript/transcript'
import { Card } from '@/components/ui/card'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Draft } from '@/lib/capture/draft'
import type { Frames } from '@/lib/capture/frames'
import type { Note } from '@/lib/capture/items'
import type { CaptureStore } from '@/lib/capture/store'
import type { Material } from '@/lib/materials'
import { usePrefs } from '@/components/shell/prefs'
import { formatTime } from '@/lib/timeline'
import { usePhone } from '@/hooks/use-phone'
import { Composer } from './composer'
import { MarkList, NoteList } from './lists'
import { ShownNotes } from './shown-notes'
import { useSwipe } from './use-swipe'
import { useTypingPause } from './use-typing-pause'

export type PanelTab = 'notes' | 'unclear' | 'transcript' | 'materials'

const PANE =
  'min-h-55 px-0 pt-1 pb-4 xl:min-h-0 xl:overflow-y-auto xl:overscroll-contain xl:px-4.5 focus-visible:-outline-offset-3'

/** Beside the video on a laptop, below it on a phone. */
export const Panel = memo(function Panel({
  episodeId,
  seriesId,
  isOwn,
  materials,
  shown,
  pictures,
  frames,
  transcript,
  adding,
  session,
  onGo,
  store,
  draft,
  box,
  tab,
  onTab,
  explaining,
  onExplain,
  pauseWhileTyping,
  writing,
  onWriting,
  opening,
  onAgain,
  portal,
}: {
  episodeId: string
  seriesId: string
  /** Someone who was invited can't add materials. */
  isOwn: boolean
  /** Left out where there is no connection to get them. */
  materials?: Material[]
  /** What the owner lets this person read. */
  shown: Note[]
  /** Addresses of pictures in notes, by storage id. */
  pictures: Record<string, string>
  frames: Frames
  transcript: Lines
  /** How the owner can give the episode a transcript. */
  adding: Adding | undefined
  session: WatchSession
  /** To the time of a note or an unclear moment. */
  onGo: (seconds: number) => void
  store: CaptureStore
  draft: Draft
  box: RefObject<HTMLTextAreaElement | null>
  tab: PanelTab
  onTab: (tab: PanelTab) => void
  explaining: string | undefined
  onExplain: (id: string | undefined) => void
  pauseWhileTyping: boolean
  /** On a phone: the sheet for a new note is open. */
  writing: boolean
  onWriting: (open: boolean) => void
  /** A frame just saved, whose note opens to be written. */
  opening?: string
  /** Plays again from 10 seconds before a moment. */
  onAgain: (at: number) => void
  /** In full screen, where the sheet has to be put to be seen. On a laptop the note is then written in the sheet too. */
  portal?: HTMLElement | null
}) {
  const t = useT()
  const sheeted = usePhone() || !!portal
  const { notes, marks, status } = useSyncExternalStore(store.subscribe, store.getState, store.getState)
  const typing = useTypingPause(session, pauseWhileTyping)
  const pane = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const tabs: PanelTab[] = materials
    ? ['notes', 'unclear', 'transcript', 'materials']
    : ['notes', 'unclear', 'transcript']
  useSwipe(panel, (direction) => {
    const next = tabs[tabs.indexOf(tab) + direction]
    if (next) onTab(next)
  })
  const saved = useRef<HTMLParagraphElement>(null)
  const list = {
    store,
    status,
    typing,
    onGo,
    onGone: () => pane.current?.focus({ preventScroll: true }),
  }
  const { simpleView } = usePrefs()
  const addNote = (at: number, body: string) => {
    const id = crypto.randomUUID()
    store.put({
      type: 'note',
      id,
      episodeId,
      kind: 'note',
      at: Math.round(at * 1000) / 1000,
      body,
      frame: null,
    })
    if (saved.current) saved.current.textContent = t('Note added at {time}', { time: formatTime(at) })
    // The new note may be anywhere in the list, which goes by time.
    requestAnimationFrame(() => {
      const row = pane.current?.querySelector(`[data-item="${id}"]`)
      if (window.matchMedia('(min-width: 80rem)').matches) row?.scrollIntoView({ block: 'nearest' })
    })
  }

  const unclear = marks.filter((mark) => !mark.cleared).length
  const count = (number: number) =>
    number > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{number}</span>

  return (
    <aside ref={panel} aria-label={t('Notes and materials')} className="mt-6 xl:sticky xl:top-21 xl:mt-0">
      <Card className="gap-0 overflow-visible py-0 text-base max-xl:rounded-none max-xl:bg-transparent max-xl:ring-0 xl:h-[calc(100dvh-6.75rem)] xl:min-h-115 xl:overflow-hidden">
        <Tabs value={tab} onValueChange={(next) => onTab(next as PanelTab)} className="min-h-0 flex-1 gap-0">
          <TabsList variant="line" className="shrink-0 *:px-2.25 max-md:gap-0 xl:px-2">
            <TabsTrigger value="notes">
              {t('Notes')} {count(notes.length)}
            </TabsTrigger>
            <TabsTrigger value="unclear">
              {t('Unclear')} {count(unclear)}
            </TabsTrigger>
            {!simpleView && <TabsTrigger value="transcript">{t('Transcript')}</TabsTrigger>}
            {materials && !simpleView && (
              <TabsTrigger value="materials">
                {t('Materials')} {count(materials.length)}
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent ref={tab === 'notes' ? pane : undefined} value="notes" className={PANE}>
            {notes.length ? (
              <NoteList notes={notes} pictures={pictures} frames={frames} opening={opening} {...list} />
            ) : (
              <p className="py-4 text-muted-foreground">
                {sheeted
                  ? t('No notes yet. Press Note to write the first one. It saves with the time you press it.')
                  : t('No notes yet. Write the first one below. It saves with the current time.')}
              </p>
            )}
            <ShownNotes notes={shown} pictures={pictures} onGo={onGo} />
          </TabsContent>
          <TabsContent ref={tab === 'unclear' ? pane : undefined} value="unclear" className={PANE}>
            <MarkList
              marks={marks}
              empty={t('Nothing marked in this episode.')}
              explaining={explaining}
              onExplain={onExplain}
              onAgain={onAgain}
              {...list}
            />
          </TabsContent>
          <TabsContent value="transcript" className="flex min-h-0 flex-col xl:px-4.5">
            <Suspense fallback={<TranscriptLoading />}>
              <Transcript lines={transcript} session={session} adding={adding} />
            </Suspense>
          </TabsContent>
          {materials && (
            <TabsContent value="materials" className={PANE}>
              <Materials
                materials={materials}
                beside={isOwn ? { seriesId, episodeId } : undefined}
                belongsTo={(material) => (material.episodeId ? undefined : 'for the whole series')}
              />
            </TabsContent>
          )}
        </Tabs>
        {!sheeted && tab === 'notes' && (
          <Composer box={box} session={session} draft={draft} typing={typing} onSave={addNote} />
        )}
        <p ref={saved} role="status" className="sr-only" />
      </Card>
      {sheeted && (
        <Sheet
          open={writing}
          onOpenChange={(open) => {
            onWriting(open)
            if (open) return
            // The box goes without losing the focus first, so it can't say so itself.
            if (typing.closed) typing.closed()
            else typing.left()
            if (!draft.getState().text.trim()) draft.set({ text: '', at: null })
          }}
        >
          <SheetContent
            container={portal}
            side="bottom"
            className="gap-3 rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <SheetTitle className="text-lg font-semibold">{t('New note')}</SheetTitle>
            <SheetDescription className="sr-only">{t('Saved with the time it was opened at.')}</SheetDescription>
            <Composer
              box={box}
              session={session}
              draft={draft}
              typing={typing}
              inSheet
              onSave={(at, body) => {
                addNote(at, body)
                onWriting(false)
              }}
            />
          </SheetContent>
        </Sheet>
      )}
    </aside>
  )
})
