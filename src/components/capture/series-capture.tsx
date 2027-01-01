'use client'

import { useT } from '@/components/shell/words'
import { useRouter } from 'next/navigation'
import { createContext, use, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Ask } from '@/components/ask/ask'
import { Materials } from '@/components/materials/materials'
import { LearningStrip } from '@/components/library/learning-strip'
import { usePrefs } from '@/components/shell/prefs'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Item, Note } from '@/lib/capture/items'
import type { Askable } from '@/lib/ask'
import { CaptureStore, type Captured } from '@/lib/capture/store'
import type { Material } from '@/lib/materials'
import { connect, deviceStorage, send } from './connect'
import { MarkList, NoteList } from './lists'
import { ShownNotes } from './shown-notes'

const CapturedInSeries = createContext<Captured>({ notes: [], marks: [], status: {} })

/** The tabs of a series: its episodes, and everything written down or marked in them. */
export function SeriesTabs({
  personId,
  series,
  episodes,
  captured,
  shown,
  pictures,
  materials,
  isOwn,
  askable,
  children,
}: {
  personId: string
  series: { id: string; slug: string }
  episodes: { id: string; title: string }[]
  captured: Item[]
  /** What the owner lets this person read. */
  shown: Note[]
  /** Addresses of pictures in notes, by storage id. */
  pictures: Record<string, string>
  materials: Material[]
  /** Someone who was invited can't add materials or ask. */
  isOwn: boolean
  askable: Askable | undefined
  /** The list of episodes. */
  children: React.ReactNode
}) {
  const t = useT()
  const router = useRouter()
  const [store] = useState(
    () =>
      new CaptureStore({
        personId,
        episodeIds: episodes.map(({ id }) => id),
        items: captured,
        send: (change) => send(change, personId),
        device: deviceStorage(),
      }),
  )
  const all = useSyncExternalStore(store.subscribe, store.getState, store.getState)
  const [tab, setTab] = useState('episodes')
  const [explaining, setExplaining] = useState<string>()
  const pane = useRef<HTMLDivElement>(null)

  useEffect(() => store.receive(captured), [store, captured])
  useEffect(() => {
    const leave = connect(store)
    // The pages one goes back to were made before these changes.
    return () => void leave().then((saved) => saved && router.refresh())
  }, [store, router])

  // An episode that was just deleted took its notes along.
  const titles = Object.fromEntries(episodes.map(({ id, title }) => [id, title]))
  const order = new Map(episodes.map(({ id }, index) => [id, index]))
  const here = <T extends Item>(items: T[]) =>
    items
      .filter(({ episodeId }) => order.has(episodeId))
      .toSorted((a, b) => order.get(a.episodeId)! - order.get(b.episodeId)!)
  const notes = here(all.notes)
  const marks = here(all.marks)
  const rest = { store, status: all.status, onGone: () => pane.current?.focus({ preventScroll: true }) }
  const { simpleView } = usePrefs()
  const count = (number: number) =>
    number > 0 && <span className="text-sm font-normal text-muted-foreground tabular-nums">{number}</span>

  return (
    <CapturedInSeries value={all}>
      <Tabs value={tab} onValueChange={(next) => setTab(String(next))}>
        <TabsList variant="line">
          <TabsTrigger value="episodes">
            {t('Episodes')} {count(episodes.length)}
          </TabsTrigger>
          <TabsTrigger value="notes">
            {t('Notes')} {count(notes.length)}
          </TabsTrigger>
          <TabsTrigger value="unclear">
            {t('Unclear')} {count(marks.filter((mark) => !mark.cleared).length)}
          </TabsTrigger>
          {!simpleView && (
            <TabsTrigger value="materials">
              {t('Materials')} {count(materials.length)}
            </TabsTrigger>
          )}
          {askable && !simpleView && <TabsTrigger value="ask">{t('Ask')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="episodes">{children}</TabsContent>
        <TabsContent ref={tab === 'notes' ? pane : undefined} value="notes" className="max-w-190">
          {notes.length || shown.length ? (
            episodes.map(({ id, title }) => {
              const inEpisode = notes.filter(({ episodeId }) => episodeId === id)
              const theirs = shown.filter(({ episodeId }) => episodeId === id)
              return (
                (inEpisode.length > 0 || theirs.length > 0) && (
                  <section key={id} aria-labelledby={`notes-${id}`}>
                    <h3 id={`notes-${id}`} className="mt-5 mb-0.5 wrap-anywhere">
                      {title}
                    </h3>
                    {inEpisode.length > 0 && <NoteList notes={inEpisode} pictures={pictures} {...rest} />}
                    <ShownNotes notes={theirs} pictures={pictures} />
                  </section>
                )
              )
            })
          ) : (
            <p className="py-4 text-muted-foreground">
              {t('No notes yet. Open an episode and write one while you watch')}
              <span className="pointer-coarse:hidden">{t(': press N')}</span>.
            </p>
          )}
        </TabsContent>
        <TabsContent ref={tab === 'unclear' ? pane : undefined} value="unclear" className="max-w-190">
          <MarkList
            marks={marks}
            empty={t('Nothing unclear in this series.')}
            titles={titles}
            explaining={explaining}
            onExplain={setExplaining}
            {...rest}
          />
        </TabsContent>
        <TabsContent value="materials">
          <Materials
            className="gap-4 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]"
            materials={materials}
            beside={isOwn ? { seriesId: series.id } : undefined}
            belongsTo={({ episodeId }) => (episodeId ? titles[episodeId] : undefined)}
          />
        </TabsContent>
        {/* Stays, so that a question isn't lost by looking at another tab while it is answered. */}
        {askable && (
          <TabsContent value="ask" keepMounted>
            <Ask personId={personId} series={series} episodes={episodes} askable={askable} />
          </TabsContent>
        )}
      </Tabs>
    </CapturedInSeries>
  )
}

/** Follows what is changed in the other tabs of the page. */
export function EpisodeStrip({ id, position, duration }: { id: string; position: number; duration: number }) {
  const { notes, marks } = use(CapturedInSeries)
  return (
    <LearningStrip
      position={position}
      duration={duration}
      captured={[...notes, ...marks].filter(({ episodeId }) => episodeId === id)}
    />
  )
}
