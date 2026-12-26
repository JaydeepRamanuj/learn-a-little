'use client'

import { Check, ChevronLeft, Keyboard, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import { connect, deviceStorage, send } from '@/components/capture/connect'
import { followKeyboard } from '@/components/capture/keyboard'
import { Panel, type PanelTab } from '@/components/capture/panel'
import { OriginButton } from '@/components/library/origin-dialog'
import { Button } from '@/components/ui/button'
import { Draft } from '@/lib/capture/draft'
import { markNear, type Mark } from '@/lib/capture/items'
import { CaptureStore } from '@/lib/capture/store'
import { formatTime } from '@/lib/timeline'
import { freshParts } from '@/server/episodes'
import { saveSpeed } from '@/server/settings'
import type { EpisodePage } from '@/server/watch'
import { Controls } from './controls'
import { showOnLockScreen } from './lock-screen'
import { Pins } from './pins'
import { WatchSession } from './session'
import { isElsewhere, nextSpeed, shortcutFor } from './shortcuts'
import { ShortcutsDialog } from './shortcuts-dialog'
import { Stage } from './stage'
import { Timeline } from './timeline'

/** The watch page. Give it the episode's id as `key`: one of these is one visit. */
export function Watch({
  personId,
  episode,
  start,
  speed,
  pauseWhileTyping,
}: {
  personId: string
  episode: EpisodePage
  start: number
  speed: number
  pauseWhileTyping: boolean
}) {
  const router = useRouter()
  const { id, title, series, posterUrl, captured } = episode
  const [session] = useState(
    () => new WatchSession({ episode, start, speed, freshParts: () => freshParts(id), saveSpeed }),
  )
  const [store] = useState(
    () => new CaptureStore({ personId, episodeIds: [id], items: captured, send, device: deviceStorage() }),
  )
  const [draft] = useState(() => new Draft(personId, id, deviceStorage()))
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState)
  const [help, setHelp] = useState(false)
  const [tab, setTab] = useState<PanelTab>('notes')
  /** The unclear moment whose reason is being written. */
  const [explaining, setExplaining] = useState<string>()
  const media = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  /** The message that asks why something was unclear. */
  const asked = useRef<string>('')

  useEffect(() => {
    session.open(media.current!)
    const leave = connect(store)
    draft.open()
    const forgetKeyboard = followKeyboard()
    // Otherwise reloading would go back to that moment instead of to where one is now.
    if (new URLSearchParams(window.location.search).has('t'))
      window.history.replaceState(null, '', window.location.pathname)
    return () => {
      forgetKeyboard()
      // "Add why" needs this page. A deleted note can still be brought back from the next one.
      toast.dismiss(asked.current)
      // The page one goes to was made before the last save, and pages one goes back to long before.
      void Promise.all([session.close(), leave()]).then((saved) => saved.some(Boolean) && router.refresh())
    }
  }, [session, store, draft, router])

  useEffect(() => store.receive(captured), [store, captured])

  useEffect(
    () => showOnLockScreen(session, { title, series: series.title, pictureUrl: posterUrl }),
    [session, title, series.title, posterUrl],
  )

  const write = useCallback(() => {
    // The box is there only after the tab is.
    flushSync(() => setTab('notes'))
    box.current?.focus()
  }, [])

  const mark = useCallback(() => {
    const explain = (one: Mark) => {
      toast.dismiss(one.id)
      flushSync(() => {
        setTab('unclear')
        setExplaining(one.id)
      })
    }
    const at = Math.round(session.getState().seconds * 1000) / 1000
    const before = markNear(store.getState().marks, at)
    if (before) return explain(before)
    const made: Mark = { type: 'mark', id: crypto.randomUUID(), episodeId: id, at, reason: '', cleared: false }
    store.put(made)
    // Someone in the middle of a note stays there.
    if (!draft.getState().text) setTab('unclear')
    asked.current = made.id
    toast(`Saved ${formatTime(at)} to come back to`, {
      id: made.id,
      duration: 8000,
      action: { label: 'Add why', onClick: () => explain(made) },
      cancel: { label: 'Undo', onClick: () => store.remove(made) },
    })
  }, [session, store, draft, id])

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const shortcut = shortcutFor(event)
      if (!shortcut || isElsewhere(event.target, shortcut)) return
      // Before the timeline sees it, which would move by its own step.
      event.preventDefault()
      event.stopPropagation()
      if (shortcut === 'toggle') session.toggle()
      else if (shortcut === 'back') session.skip(-1)
      else if (shortcut === 'forward') session.skip(1)
      else if (shortcut === 'help') setHelp(true)
      else if (shortcut === 'note') write()
      else if (shortcut === 'mark') mark()
      else session.setSpeed(nextSpeed(session.getState().rate, shortcut === 'faster' ? 1 : -1))
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [session, write, mark])

  return (
    // The page's own header makes room for the video on a phone when it sees this.
    <div data-watching="" className="lg:grid lg:grid-cols-[minmax(0,1fr)_25.25rem] lg:items-start lg:gap-7">
      <div className="mx-auto w-full md:max-w-[max(32rem,calc((100dvh-15.5rem)*16/9))]">
        <div className="-mx-4 border-b bg-background px-4 pb-2 max-md:sticky max-md:top-(--pushed,0px) max-md:z-15 md:mx-0 md:border-0 md:p-0">
          <Stage media={media} session={session} state={state} episode={episode} />
          <Timeline seconds={state.seconds} duration={state.duration} onSeek={session.seek}>
            <Pins store={store} duration={state.duration} onSeek={session.seek} />
          </Timeline>
          <Controls session={session} state={state} onMark={mark} />
          <p role="status" className="text-sm text-muted-foreground not-empty:pt-2">
            {state.failing
              ? "Your place isn't being saved right now. Trying again."
              : state.caughtUp === 'place'
                ? `Moved to ${formatTime(state.seconds)}, where you last watched. Press play to go on.`
                : state.caughtUp === 'finished' &&
                  'You have finished this episode somewhere else. Press play to go on here.'}
          </p>
        </div>
        <Link
          href={`/series/${series.slug}`}
          className="mt-1 -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 font-medium text-muted-foreground hover:text-foreground md:mt-3.5"
        >
          <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
          <span className="line-clamp-1 wrap-anywhere">{series.title}</span>
        </Link>
        <div className="flex items-start justify-between gap-4.5">
          <div className="min-w-0">
            <h1 className="mb-1.25 text-[clamp(1.5625rem,3vw,2.0625rem)] wrap-anywhere">{title}</h1>
            <p className="text-muted-foreground">
              Episode {episode.number} of {episode.count}
              {state.finished && ', finished'}
            </p>
          </div>
          <div className="flex">
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground max-md:hidden"
              aria-label="Keyboard shortcuts"
              onClick={() => setHelp(true)}
            >
              <Keyboard />
            </Button>
            <OriginButton episode={episode} alone={episode.count === 1} />
          </div>
        </div>
        <div className="mt-4">
          {state.finished ? (
            <Button variant="outline" onClick={session.unfinish}>
              <RotateCcw data-icon="inline-start" />
              Mark as not finished
            </Button>
          ) : (
            <Button variant="outline" onClick={session.finish}>
              <Check data-icon="inline-start" />
              Finish episode
            </Button>
          )}
        </div>
      </div>
      <Panel
        episodeId={id}
        session={session}
        store={store}
        draft={draft}
        box={box}
        tab={tab}
        onTab={setTab}
        explaining={explaining}
        onExplain={setExplaining}
        pauseWhileTyping={pauseWhileTyping}
      />
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </div>
  )
}
