'use client'

import { useT } from '@/components/shell/words'
import { Check, ChevronLeft, Keyboard, ListChecks, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import { connect, deviceStorage, send } from '@/components/capture/connect'
import { followKeyboard } from '@/components/capture/keyboard'
import { LastRecap, RecapDialog } from '@/components/capture/recap'
import { Panel, type PanelTab } from '@/components/capture/panel'
import { keepHabits } from '@/components/offline/device'
import { keepUp } from '@/components/offline/keep-up'
import { useDevice } from '@/components/offline/on-device'
import { OriginButton } from '@/components/library/origin-dialog'
import { usePrefs } from '@/components/shell/prefs'
import type { Lines } from '@/components/transcript/transcript'
import { Button, buttonVariants } from '@/components/ui/button'
import { Draft } from '@/lib/capture/draft'
import { Frames } from '@/lib/capture/frames'
import { markNear, type Mark } from '@/lib/capture/items'
import { CaptureStore } from '@/lib/capture/store'
import { beforeEnd } from '@/lib/progress/rules'
import type { Save } from '@/lib/progress/saver'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { sendFile } from '@/lib/uploads/send'
import { freshParts } from '@/server/episodes'
import type { QuizSummary } from '@/server/questions'
import { saveSpeed } from '@/server/settings'
import type { EpisodePage } from '@/server/watch'
import { Caption, CaptionButton } from './captions'
import { Controls } from './controls'
import { nowOpen } from './here'
import { showOnLockScreen } from './lock-screen'
import { Pins } from './pins'
import { WatchSession } from './session'
import { isElsewhere, nextSpeed, shortcutFor } from './shortcuts'
import { ShortcutsDialog } from './shortcuts-dialog'
import { Stage } from './stage'
import { Timeline } from './timeline'
import { useWakeLock } from './wake-lock'
import { savePrefs } from '@/server/settings'

/** Goes on when someone leaves the page: the note waits for it. */
const sendPicture = (picture: Blob) =>
  sendFile(picture, { kind: 'image', contentType: picture.type }, { signal: AbortSignal.timeout(60_000) })

const BACK =
  'mt-1 -ml-1 inline-flex min-h-(--control) items-center gap-1.5 rounded-lg px-1.5 text-base font-medium text-muted-foreground hover:text-foreground md:mt-3.5'

/** The watch page. Give it the episode's id as `key`: one of these is one visit. */
export function Watch({
  personId,
  episode,
  quiz,
  transcript,
  start,
  speed,
  pauseWhileTyping,
  offline,
}: {
  personId: string
  episode: EpisodePage
  quiz: QuizSummary | null
  transcript: Lines
  start: number
  speed: number
  pauseWhileTyping: boolean
  /** For a downloaded copy: what needs the server isn't there. */
  offline?: {
    /** Keeps a place on the device until it can be sent. */
    keepPlace: (save: Save) => boolean
    /** To another downloaded episode, or to the list of them. */
    goTo: (episodeId: string | null) => void
  }
}) {
  const t = useT()
  const router = useRouter()
  const device = useDevice()
  const isOffline = !!offline
  const { id, title, series, posterUrl, captured, shown, pictures, materials, isOwn } = episode
  const audio = episode.kind === 'audio'
  const [session] = useState(
    () =>
      new WatchSession({
        episode,
        personId,
        start,
        speed,
        ...(offline
          ? {
              freshParts: async () => ({ ok: true, data: episode.parts }),
              saveSpeed: async (speed) => keepHabits(personId, { speed }),
              keepPlace: offline.keepPlace,
            }
          : { freshParts: () => freshParts(id), saveSpeed }),
      }),
  )
  const [store] = useState(
    () =>
      new CaptureStore({
        personId,
        episodeIds: [id],
        items: captured,
        // The server may know someone else by now.
        send: (change) => send(change, personId),
        device: deviceStorage(),
      }),
  )
  const [frames] = useState(() => new Frames({ store, send: sendPicture }))
  const [draft] = useState(() => new Draft(personId, id, deviceStorage()))
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState)
  const [recapDraft] = useState(() => new Draft(personId, `${id}:recap`, deviceStorage()))
  const { notes } = useSyncExternalStore(store.subscribe, store.getState, store.getState)
  const recap = notes.findLast((note) => note.kind === 'recap')
  /** What was learned has been written down, or skipped, for this time that the episode is over. */
  const [answered, setAnswered] = useState(false)
  if (answered && !state.over) setAnswered(false)
  const [help, setHelp] = useState(false)
  const prefs = usePrefs()
  // Turned on or off here as well as in Settings. The server is told where it can be.
  const [captions, setCaptions] = useState(prefs.captions)
  const toggleCaptions = () => {
    setCaptions(!captions)
    if (!offline) void savePrefs({ captions: !captions }).catch(() => {})
  }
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
    const stopKeepingUp = keepUp(device, id, store, session)
    draft.open()
    recapDraft.open()
    const forgetKeyboard = followKeyboard()
    const ask = (event: BeforeUnloadEvent) => frames.busy && event.preventDefault()
    window.addEventListener('beforeunload', ask)
    // Otherwise reloading would go back to that moment instead of to where one is now.
    if (new URLSearchParams(window.location.search).has('t'))
      window.history.replaceState(null, '', window.location.pathname)
    return () => {
      stopKeepingUp()
      forgetKeyboard()
      window.removeEventListener('beforeunload', ask)
      // "Add why" needs this page. A deleted note can still be brought back from the next one.
      toast.dismiss(asked.current)
      // The page one goes to was made before the last save, and pages one goes back to long before.
      // A picture on its way joins its note when it arrives, and then the note is saved again.
      const { isSending } = frames
      const pictureSaved = frames.settled().then(() => {
        frames.close()
        return isSending && store.close()
      })
      void Promise.all([session.close(), leave(), pictureSaved]).then(
        (saved) => saved.some(Boolean) && !isOffline && router.refresh(),
      )
    }
  }, [session, store, frames, draft, recapDraft, router, device, id, isOffline])

  useEffect(() => {
    if (!isOffline) keepHabits(personId, { speed, pauseWhileTyping })
  }, [isOffline, personId, speed, pauseWhileTyping])

  useEffect(() => store.receive(captured), [store, captured])

  // A recap belongs to the very end. Going there must not finish the episode again.
  const go = useCallback((seconds: number) => session.seek(beforeEnd(seconds, session.getState().duration)), [session])

  useEffect(
    () =>
      nowOpen(id, (seconds) => {
        go(seconds)
        window.scrollTo({ top: 0 })
      }),
    [go, id],
  )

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
    toast(t('Saved {time} to come back to', { time: formatTime(at) }), {
      id: made.id,
      duration: 8000,
      action: { label: t('Add why'), onClick: () => explain(made) },
      cancel: { label: t('Undo'), onClick: () => store.remove(made) },
    })
  }, [session, store, draft, id, t])

  // A picture can't wait on the device, only words can. And it would use the storage of the owner.
  const noFrames = audio || isOffline || !isOwn
  const frame = useCallback(async () => {
    if (noFrames) return
    const taken = session.frame()
    if (!taken) return void toast(t('The picture is still loading. Try again in a moment.'))
    const { at } = taken
    try {
      const picture = await taken.picture
      frames.add(
        { type: 'note', id: crypto.randomUUID(), episodeId: id, kind: 'note', at, body: t('Saved frame'), frame: null },
        picture,
      )
      setTab('notes')
      toast(t('Frame at {time} added to your notes', { time: formatTime(at) }))
    } catch {
      toast.error(t('This picture couldn’t be taken. Reload the page, then try again.'))
    }
  }, [session, frames, id, noFrames, t])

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
      else if (shortcut === 'frame') void frame()
      else session.setSpeed(nextSpeed(session.getState().rate, shortcut === 'faster' ? 1 : -1))
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [session, write, mark, frame])

  useWakeLock(state.status === 'playing', prefs.keepScreenOn)

  return (
    // The page's own header makes room for the video on a phone when it sees this.
    <div data-watching="" className="xl:grid xl:grid-cols-[minmax(0,1fr)_25.25rem] xl:items-start xl:gap-7">
      <div className="mx-auto w-full md:max-w-[max(32rem,calc((100dvh-15.5rem)*16/9))]">
        <div className="-mx-4 border-b bg-background px-4 pb-2 max-md:sticky max-md:top-(--pushed,0px) max-md:z-15 md:mx-0 md:rounded-2xl md:border md:bg-card md:p-3">
          <Stage
            media={media}
            session={session}
            state={state}
            episode={episode}
            asking={!answered}
            goTo={offline?.goTo}
          >
            {captions && <Caption lines={transcript} seconds={state.seconds} />}
          </Stage>
          <Timeline seconds={state.seconds} duration={state.duration} onSeek={session.seek}>
            <Pins store={store} duration={state.duration} onSeek={go} />
          </Timeline>
          <Controls
            session={session}
            state={state}
            onMark={mark}
            onFrame={noFrames ? undefined : frame}
            captions={<CaptionButton lines={transcript} on={captions} onToggle={toggleCaptions} />}
          />
          <p role="status" className="text-sm text-muted-foreground not-empty:pt-2">
            {state.failing
              ? t("Your place isn't being saved right now. Trying again.")
              : state.caughtUp === 'place'
                ? t('Moved to {time}, where you last watched. Press play to go on.', {
                    time: formatTime(state.seconds),
                  })
                : state.caughtUp === 'finished' &&
                  t('You have finished this episode somewhere else. Press play to go on here.')}
          </p>
        </div>
        {episode.lastRecap && <LastRecap {...episode.lastRecap} />}
        {offline ? (
          <Button variant="ghost" className={cn(BACK, 'justify-start')} onClick={() => offline.goTo(null)}>
            <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
            {t('Downloads')}
          </Button>
        ) : (
          <Link href={`/series/${series.slug}`} className={BACK}>
            <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
            <span className="line-clamp-1 wrap-anywhere">{series.title}</span>
          </Link>
        )}
        <div className="flex items-start justify-between gap-4.5">
          <div className="min-w-0">
            <h1 className="mb-1.25 text-[clamp(1.5625rem,3vw,2.0625rem)] wrap-anywhere">{title}</h1>
            {offline && <p className="wrap-anywhere text-muted-foreground">{series.title}</p>}
            <p className="text-muted-foreground">
              {t('Episode {number} of {count}', { number: episode.number, count: episode.count })}
              {state.finished && t(', finished')}
            </p>
          </div>
          <div className="flex">
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground max-md:hidden"
              aria-label={t('Keyboard shortcuts')}
              onClick={() => setHelp(true)}
            >
              <Keyboard />
              <span aria-hidden="true" className="icon-label" data-label={t('Keys')} />
            </Button>
            {!offline && isOwn && <OriginButton episode={episode} alone={episode.count === 1} />}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {state.finished ? (
            <Button variant="outline" onClick={session.unfinish}>
              <RotateCcw data-icon="inline-start" />
              {t('Mark as not finished')}
            </Button>
          ) : (
            <Button variant="outline" onClick={session.finish}>
              <Check data-icon="inline-start" />
              {t('Finish episode')}
            </Button>
          )}
          {quiz && (
            <>
              <Link href={`/quiz/${id}`} className={cn(buttonVariants({ variant: 'outline' }), 'simple-hide')}>
                <ListChecks data-icon="inline-start" />
                {!quiz.answered
                  ? t('Take the quiz')
                  : quiz.answered < quiz.questions
                    ? t('Go on with the quiz')
                    : t('Take the quiz again')}
              </Link>
              <span className="simple-hide text-sm text-muted-foreground">
                {!quiz.answered
                  ? quiz.questions === 1
                    ? t('1 question')
                    : t('{count} questions', { count: quiz.questions })
                  : quiz.answered < quiz.questions
                    ? t('{answered} of {count} answered', { answered: quiz.answered, count: quiz.questions })
                    : t('{right} of {count} right last time', { right: quiz.right, count: quiz.questions })}
              </span>
            </>
          )}
        </div>
      </div>
      <Panel
        episodeId={id}
        seriesId={series.id}
        isOwn={isOwn}
        materials={offline ? undefined : materials}
        shown={shown}
        pictures={pictures}
        frames={frames}
        transcript={transcript}
        transcribe={isOwn ? `pnpm transcribe --series ${series.slug} --episode ${episode.number}` : undefined}
        session={session}
        onGo={go}
        store={store}
        draft={draft}
        box={box}
        tab={tab}
        onTab={setTab}
        explaining={explaining}
        onExplain={setExplaining}
        pauseWhileTyping={pauseWhileTyping}
      />
      <RecapDialog
        asking={state.over && !answered}
        recap={recap}
        isLast={!episode.next}
        draft={recapDraft}
        at={state.duration}
        onSave={(body) => {
          store.put(
            recap
              ? { ...recap, body }
              : {
                  type: 'note',
                  id: crypto.randomUUID(),
                  episodeId: id,
                  kind: 'recap',
                  at: Math.round(state.duration * 1000) / 1000,
                  body,
                  frame: null,
                },
          )
          toast(t('Recap added to your notes'))
        }}
        onDone={() => setAnswered(true)}
      />
      <ShortcutsDialog open={help} onOpenChange={setHelp} audio={noFrames} />
    </div>
  )
}
