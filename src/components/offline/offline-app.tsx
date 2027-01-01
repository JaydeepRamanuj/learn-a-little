'use client'

import { useT } from '@/components/shell/words'
import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Drawing } from '@/components/library/drawing'
import { Watch } from '@/components/player/watch'
import { Logo } from '@/components/shell/logo'
import { ThemeSwitch } from '@/components/shell/theme-switch'
import { Button, buttonVariants } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { partFile, pictureFile, POSTER, type Kept } from '@/lib/offline/copy'
import { startAt } from '@/lib/progress/rules'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import type { EpisodePage } from '@/server/watch'
import { habits, lastPerson, sendKept, type OnDevice } from './device'
import { DownloadStatus } from './download'
import { OnDeviceProvider, useDevice, useDownloads, useOnline } from './on-device'

const never = () => () => {}
const hearAddress = (listener: () => void) => {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

/** The app without a connection: what is on this device. The server knows nothing of who is looking. */
export function OfflineApp() {
  const t = useT()
  // Undefined until the browser has taken over.
  const personId = useSyncExternalStore(never, lastPerson, () => undefined)
  const online = useOnline()
  return (
    <>
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur-md max-md:has-[~main_[data-watching]]:hidden">
        <div className="mx-auto flex min-h-14.5 max-w-310 items-center gap-1.5 px-4 md:min-h-16 md:px-6">
          <a
            href="/offline"
            aria-label={t('Learn-a-little, go to downloads')}
            className="flex min-h-(--control) items-center"
          >
            <Logo />
          </a>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeSwitch />
            {online && (
              // A plain link: the rest of the app comes from the server.
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a href="/" className={cn(buttonVariants({ variant: 'outline' }))}>
                {t('Library')}
              </a>
            )}
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        data-no-dock=""
        className="mx-auto max-w-310 px-4 pt-5 pb-18 outline-none max-md:has-[[data-watching]]:pt-0 md:px-6 md:pt-9"
      >
        {personId === undefined ? (
          <Loading />
        ) : personId === null ? (
          <Nothing />
        ) : (
          <OnDeviceProvider personId={personId}>
            <Downloaded />
          </OnDeviceProvider>
        )}
      </main>
      <Toaster position="bottom-center" />
    </>
  )
}

const Loading = () => (
  <div role="status" aria-label="Loading" className="space-y-3">
    <Skeleton className="h-10 w-48" />
    <Skeleton className="h-20" />
    <Skeleton className="h-20" />
  </div>
)

function Nothing() {
  const t = useT()
  return (
    <>
      <h1 className="mb-6">{t('Downloads')}</h1>
      <Empty className="rounded-xl border border-dashed bg-card py-16">
        <EmptyHeader>
          <EmptyTitle className="text-xl font-semibold">{t('Nothing is on this device')}</EmptyTitle>
          <EmptyDescription className="text-base">
            {t('With a connection, choose Download in the menu of an episode. Then it plays here without one.')}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </>
  )
}

/** The list, or the episode that the address names after "#". */
function Downloaded() {
  const t = useT()
  const { shelf } = useDevice()
  const downloads = useDownloads()
  const open = useSyncExternalStore(
    hearAddress,
    () => window.location.hash.slice(1),
    () => '',
  )
  const [kept, setKept] = useState<Kept[]>()
  useEffect(() => {
    let gone = false
    void shelf.episodes().then(
      (episodes) => !gone && setKept(episodes),
      () => !gone && setKept([]),
    )
    return () => void (gone = true)
    // Read again after every visit to an episode, which changes its place.
  }, [shelf, downloads, open])

  // What was pressed is gone, and the new page begins at its top.
  const moved = useRef(false)
  useEffect(() => {
    if (moved.current) {
      document.getElementById('main')?.focus({ preventScroll: true })
      window.scrollTo({ top: 0 })
    }
    moved.current = true
  }, [open])

  if (!kept) return <Loading />
  const playable = kept
    .filter(({ id }) => downloads.find((one) => one.id === id)?.status !== 'lost')
    .toSorted((a, b) => a.series.title.localeCompare(b.series.title) || a.number - b.number)
  const episode = playable.find(({ id }) => id === open)
  if (episode) {
    const next = playable.find(({ series, number }) => series.id === episode.series.id && number > episode.number)
    return <Episode key={episode.id} episode={episode} next={next ?? null} />
  }
  const broken = downloads.filter(({ status }) => status !== 'kept')
  if (!playable.length && !broken.length) return <Nothing />
  return (
    <div className="max-w-190">
      <h1 className="mb-1">{t('Downloads')}</h1>
      <p className="mb-4 text-muted-foreground">
        {t('These play without a connection. Your notes are sent when you are online again.')}
      </p>
      <ul className="divide-y">
        {playable.map(({ id, title, series, duration, position, finished }) => (
          <li key={id}>
            <a href={`#${id}`} className="group flex min-h-16 items-center gap-3.5 rounded-lg py-3">
              <span className="aspect-video w-23 shrink-0 overflow-hidden rounded-lg md:w-30">
                <Poster id={id} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-semibold wrap-anywhere group-hover:text-brand-text">
                  {title}
                </span>
                <span className="block text-sm wrap-anywhere text-muted-foreground">{series.title}</span>
                <span className="block text-sm text-muted-foreground tabular-nums">
                  {finished
                    ? t('Finished')
                    : position > 0
                      ? `${formatTime(duration - position)} left`
                      : formatTime(duration)}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </a>
          </li>
        ))}
        {broken.map(({ id, title, series }) => (
          <li key={id} className="py-3">
            <p className="leading-tight font-semibold wrap-anywhere">{title}</p>
            <p className="text-sm wrap-anywhere text-muted-foreground">{series}</p>
            <DownloadStatus id={id} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function Poster({ id }: { id: string }) {
  const { shelf } = useDevice()
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let made: string | undefined
    let gone = false
    void shelf.file(id, POSTER).then(
      (file) => {
        if (file && !gone) setUrl((made = URL.createObjectURL(file)))
      },
      () => {},
    )
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [shelf, id])
  // eslint-disable-next-line @next/next/no-img-element -- it is on this device
  return url ? <img src={url} alt="" className="size-full object-cover" /> : <Drawing id={id} />
}

/** The files of an episode, as the player wants them. Null when one is missing. */
async function readEpisode({ shelf, places }: OnDevice, kept: Kept, next: Kept | null, urls: string[]) {
  const address = async (name: string) => {
    const file = await shelf.file(kept.id, name)
    if (!file) return null
    const url = URL.createObjectURL(file)
    urls.push(url)
    return url
  }
  const parts: EpisodePage['parts'] = []
  for (const part of kept.parts) {
    const url = await address(partFile(part.index))
    if (!url) return null
    parts.push({ ...part, url })
  }
  const pictures: Record<string, string> = {}
  for (const item of kept.captured) {
    if (item.type !== 'note' || !item.frame) continue
    const url = await address(pictureFile(item.frame))
    if (url) pictures[item.frame] = url
  }
  const { transcript, ...rest } = kept
  // Written at once, where the copy follows a moment later.
  const place = places.waiting().findLast(({ episodeId }) => episodeId === kept.id)
  const episode: EpisodePage = {
    ...rest,
    position: place?.position ?? rest.position,
    finished: place?.complete ?? rest.finished,
    parts,
    pictures,
    posterUrl: await address(POSTER),
    next: next && { id: next.id, title: next.title },
    // These need a connection, and aren't shown.
    materials: [],
    shown: [],
    origin: { googleAccount: '', notebookUrl: '', prompt: '', generatedAt: '' },
  }
  return { episode, transcript: Promise.resolve({ ok: true as const, data: transcript ?? [] }) }
}

/** An address that belongs to no episode, so the list is shown. */
const LIST = ''
const goTo = (episodeId: string | null) => void (window.location.hash = episodeId ?? LIST)

function Episode({ episode, next }: { episode: Kept; next: Kept | null }) {
  const t = useT()
  const device = useDevice()
  // As it was when it was opened. What changes meanwhile comes from the page itself.
  const [first] = useState({ episode, next })
  const [ready, setReady] = useState<Awaited<ReturnType<typeof readEpisode>>>()
  useEffect(() => {
    const urls: string[] = []
    let gone = false
    void readEpisode(device, first.episode, first.next, urls)
      .catch(() => null)
      .then((read) => !gone && setReady(read))
    return () => {
      gone = true
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [device, first])

  if (ready === undefined) return <Loading />
  if (!ready)
    return (
      <div role="alert" className="py-6">
        <p className="text-lg font-semibold">{t('This download can’t be opened')}</p>
        <p className="mt-1 mb-4 text-muted-foreground">
          {t('The browser may have removed a part of it. Download it again when you are online.')}
        </p>
        <Button onClick={() => goTo(null)}>{t('Back to downloads')}</Button>
      </div>
    )
  return (
    <Watch
      personId={device.personId}
      episode={ready.episode}
      quiz={null}
      transcript={ready.transcript}
      start={startAt(ready.episode)}
      {...habits(device.personId)}
      offline={{
        keepPlace: (save) => {
          const kept = device.places.add(save)
          void sendKept(device).catch(() => {})
          return kept
        },
        goTo,
      }}
    />
  )
}
