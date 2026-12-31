'use client'

import { useT } from '@/components/shell/words'
import { beforeEnd } from '@/lib/progress/rules'
import { LocateFixed, Search, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import {
  memo,
  useCallback,
  use,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type KeyboardEvent,
} from 'react'
import { CopyButton } from '@/components/copy-button'
import type { WatchSession } from '@/components/player/session'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { hasAll, marked } from '@/lib/search/words'
import { formatTime } from '@/lib/timeline'
import { lineAt, type Segment } from '@/lib/transcript/segments'
import { cn } from '@/lib/utils'
import type { Result } from '@/server/result'

export type Lines = Promise<Result<Segment[]>>

/** What is said, line by line. Suspends until the lines are there. */
export function Transcript({
  lines,
  session,
  command,
}: {
  lines: Lines
  session: WatchSession
  /** Makes a transcript for this episode. Left out for who can't. */
  command: string | undefined
}) {
  const t = useT()
  const result = use(lines)
  const router = useRouter()
  const [trying, startTrying] = useTransition()
  if (!result.ok)
    return (
      <div role="alert" className="py-4">
        <p>{result.message}</p>
        <Button
          variant="outline"
          className="mt-3"
          disabled={trying}
          onClick={() => startTrying(() => router.refresh())}
        >
          {t('Try again')}
        </Button>
      </div>
    )
  if (!result.data.length)
    return !command ? (
      <p className="py-4 text-muted-foreground">{t('No transcript yet.')}</p>
    ) : (
      <div className="space-y-3 py-4">
        <p className="text-muted-foreground">{t('No transcript yet. This makes one, on your laptop:')}</p>
        <code className="block rounded-lg bg-muted p-3 text-sm wrap-anywhere">{command}</code>
        <CopyButton text={command} label={t('Copy command')} />
      </div>
    )
  return <LineList lines={result.data} session={session} />
}

export const TranscriptLoading = () => (
  <div role="status" aria-label="Loading the transcript" className="space-y-3 py-4">
    {[0, 1, 2, 3].map((row) => (
      <Skeleton key={row} className="h-11" />
    ))}
  </div>
)

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function LineList({ lines, session }: { lines: Segment[]; session: WatchSession }) {
  const t = useT()
  // Changes only from one line to the next, so nothing is drawn in between.
  const now = () => lineAt(lines, session.getState().seconds)
  const current = useSyncExternalStore(session.subscribe, now, now)
  const [typed, setTyped] = useState('')
  const query = useDeferredValue(typed.trim())
  /** Until someone looks elsewhere in the list. */
  const [following, setFollowing] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  const filter = useRef<HTMLInputElement>(null)
  const placed = useRef(false)

  const shown = useMemo(
    () => lines.map((line, index) => ({ line, index })).filter(({ line }) => !query || hasAll(line.text, query)),
    [lines, query],
  )
  const row = (index: number) => box.current?.querySelector<HTMLElement>(`[data-line="${index}"]`)

  useEffect(() => {
    if (!following || query) return
    const list = box.current
    const line = list?.querySelector<HTMLElement>(`[data-line="${Math.max(current, 0)}"]`)
    if (!list || !line) return
    // The line stands a third of the way down, with room for what comes next.
    const away = line.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3
    const far = Math.abs(away) > list.clientHeight
    list.scrollBy({ top: away, behavior: placed.current && !far && !isStill() ? 'smooth' : 'instant' })
    placed.current = true
  }, [current, following, query])

  useEffect(() => {
    if (query) box.current?.scrollTo({ top: 0 })
  }, [query])

  /** Someone moves the list themselves, and is left alone from then on. */
  const letGo = () => {
    const list = box.current
    if (following && list && list.scrollHeight > list.clientHeight) setFollowing(false)
  }
  const go = useCallback(
    (index: number) => {
      session.seek(beforeEnd(lines[index]!.start, session.getState().duration))
      setFollowing(true)
    },
    [lines, session],
  )

  const move = (event: KeyboardEvent) => {
    const at = shown.findIndex(({ index }) => row(index) === document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1 }[event.key]
    if (at < 0 || to === undefined) return
    event.preventDefault()
    const next = shown[Math.min(Math.max(to, 0), shown.length - 1)]!
    setFollowing(false)
    row(next.index)?.focus()
  }

  // One stop for Tab, not hundreds: the line being said, if it is in the list. The arrow keys go on from there.
  const stop = shown.some(({ index }) => index === current) ? current : shown[0]?.index

  return (
    <>
      <InputGroup className="my-3 shrink-0">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          ref={filter}
          aria-label={t('Search in this transcript')}
          placeholder={t('Search in this transcript')}
          enterKeyHint="search"
          maxLength={200}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && typed) setTyped('')
          }}
        />
        {typed && (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label={t('Clear the search')}
            onClick={() => {
              setTyped('')
              filter.current?.focus()
            }}
          >
            <X />
            <span aria-hidden="true" className="icon-label" data-label={t('Clear')} />
          </Button>
        )}
      </InputGroup>
      <p role="status" className={cn('text-muted-foreground', shown.length ? 'sr-only' : 'py-1 wrap-anywhere')}>
        {!shown.length
          ? t('No line has “{query}”. Try a shorter word.', { query })
          : query && shown.length === 1
            ? t('1 line')
            : t('{count} lines', { count: shown.length })}
      </p>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={box}
          className="min-h-0 overflow-y-auto pb-3 max-xl:max-h-[45dvh] max-xl:min-h-0 xl:flex-1 xl:overscroll-contain"
          onWheel={letGo}
          onTouchMove={letGo}
          // On the scrollbar.
          onPointerDown={(event) => event.target === event.currentTarget && letGo()}
          onKeyDown={move}
        >
          <ul aria-label={t('Transcript')}>
            {shown.map(({ line, index }) => (
              <Line
                key={index}
                line={line}
                index={index}
                isNow={index === current}
                isStop={index === stop}
                query={query}
                onGo={go}
              />
            ))}
          </ul>
        </div>
        {!following && !query && (
          <Button
            variant="secondary"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 border bg-card shadow-raised hover:bg-muted"
            onClick={() => {
              setFollowing(true)
              // This button is about to go.
              row(Math.max(current, 0))?.focus({ preventScroll: true })
            }}
          >
            <LocateFixed data-icon="inline-start" />
            {t('Back to now')}
          </Button>
        )}
      </div>
    </>
  )
}

const Line = memo(function Line({
  line,
  index,
  isNow,
  isStop,
  query,
  onGo,
}: {
  line: Segment
  index: number
  isNow: boolean
  isStop: boolean
  query: string
  onGo: (index: number) => void
}) {
  return (
    <li>
      <Button
        variant="ghost"
        data-line={index}
        tabIndex={isStop ? 0 : -1}
        aria-current={isNow || undefined}
        className="grid h-auto min-h-(--control) w-full grid-cols-[auto_minmax(0,1fr)] items-baseline justify-start gap-3 rounded-lg px-2.5 py-2.25 text-left font-normal whitespace-normal text-muted-foreground aria-[current]:bg-brand-soft aria-[current]:text-foreground"
        // Keeps the focus off the line, so that Space goes on pausing the video after a click here.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onGo(index)}
      >
        <span className="min-w-9 font-semibold text-brand-text tabular-nums">{formatTime(line.start)}</span>
        <span className="wrap-anywhere">
          {query
            ? marked(line.text, query).map(({ text, hit }, at) =>
                hit ? (
                  <mark key={at} className="rounded-sm bg-brand-soft text-brand-text">
                    {text}
                  </mark>
                ) : (
                  text
                ),
              )
            : line.text}
        </span>
      </Button>
    </li>
  )
})
