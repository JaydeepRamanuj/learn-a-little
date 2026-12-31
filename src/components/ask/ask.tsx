'use client'

import { useT } from '@/components/shell/words'
import { Play, SendHorizontal } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { deviceStorage } from '@/components/capture/connect'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NO_CONNECTION } from '@/hooks/use-save'
import { LONGEST_QUESTION, type Answer, type Askable } from '@/lib/ask'
import { AskedBefore, stillThere, type Asked } from '@/lib/asked'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import type { Result } from '@/server/result'
import { prepareForQuestions } from '@/server/transcribing'

async function answerTo(seriesId: string, question: string): Promise<Result<Answer>> {
  try {
    const response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seriesId, question }),
    })
    if (response.ok) return (await response.json()) as Result<Answer>
    return {
      ok: false,
      message:
        response.status === 401
          ? 'You are signed out. Sign in again, then ask once more.'
          : "This didn't work. Try again in a moment.",
    }
  } catch {
    return { ok: false, message: NO_CONNECTION }
  }
}

/** Questions about a series, answered from what is said in it, with the moments the answer comes from. */
export function Ask({
  personId,
  series,
  episodes,
  askable,
}: {
  personId: string
  series: { id: string; slug: string }
  /** In order. */
  episodes: { id: string; title: string }[]
  askable: Askable
}) {
  const t = useT()
  const [store] = useState(() => new AskedBefore(personId, series.id, deviceStorage()))
  const all = useSyncExternalStore(store.subscribe, store.getState, store.getState)
  useEffect(() => store.open(), [store])

  const [question, setQuestion] = useState('')
  const [waitingFor, setWaitingFor] = useState<string>()
  const [message, setMessage] = useState<string>()
  /** The one that is open. The newest, until someone chooses another. */
  const [chosen, setChosen] = useState<string>()
  const answer = useRef<HTMLDivElement>(null)
  const before = useId()

  const asked = stillThere(all, new Set(episodes.map(({ id }) => id)))
  const open = asked.find(({ id }) => id === chosen) ?? asked[0]
  const others = asked.filter((one) => one !== open)
  const canAsk = askable.hasKey && askable.ready > 0

  const missing = <Missing askable={askable} slug={series.slug} />

  async function ask(event: React.FormEvent) {
    event.preventDefault()
    const text = question.trim()
    if (!text || waitingFor) return
    setMessage(undefined)
    setWaitingFor(text)
    const result = await answerTo(series.id, text)
    setWaitingFor(undefined)
    if (!result.ok) return setMessage(result.message)
    // Also when someone went to another page meanwhile: then it is there when they come back.
    store.add({ id: crypto.randomUUID(), question: text, ...result.data })
    setChosen(undefined)
    // Unless they went on typing.
    setQuestion((now) => (now.trim() === text ? '' : now))
  }

  return (
    <div className="max-w-190 pb-2">
      <div ref={answer} tabIndex={-1} aria-live="polite" className="scroll-mt-24 outline-none">
        {waitingFor ? (
          <>
            <Question>{waitingFor}</Question>
            <p className="text-muted-foreground motion-safe:animate-pulse">Looking through the series…</p>
          </>
        ) : open ? (
          <>
            <Question>{open.question}</Question>
            <Answered asked={open} episodes={episodes} />
          </>
        ) : (
          canAsk && (
            <p className="pt-4 text-muted-foreground">
              Answers come only from this series, with the moments they came from.
            </p>
          )
        )}
      </div>

      {canAsk && (
        <form onSubmit={ask} className="mt-6.5">
          <div className="mb-2.5 flex gap-2.5">
            <Input
              aria-label="Ask about this series"
              placeholder="Ask about this series"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={LONGEST_QUESTION}
              enterKeyHint="send"
              autoComplete="off"
            />
            {/* While it waits it keeps the focus: a disabled button would lose it. */}
            <Button
              type="submit"
              pending={!!waitingFor}
              aria-disabled={!question.trim() || undefined}
              className="aria-disabled:opacity-50"
            >
              <SendHorizontal data-icon="inline-start" />
              {t('Ask')}
            </Button>
          </div>
          <FormMessage>{message}</FormMessage>
        </form>
      )}
      {!canAsk && missing}

      {others.length > 0 && (
        <section aria-labelledby={before} className="mt-8">
          <h3 id={before} className="mb-1">
            Asked before
          </h3>
          <ul className="divide-y">
            {others.map((one) => (
              <li key={one.id}>
                <Button
                  variant="ghost"
                  className="-mx-2 h-auto min-h-12 w-[calc(100%+1rem)] justify-start px-2 py-2.5 text-left font-normal wrap-anywhere whitespace-normal"
                  onClick={() => {
                    setChosen(one.id)
                    answer.current?.focus({ preventScroll: true })
                    answer.current?.scrollIntoView({ block: 'nearest' })
                  }}
                >
                  {one.question}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {asked.length > 0 && (
        <p className="mt-5 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          The last 20 questions are kept on this device only.
          <Button
            variant="ghost"
            className="-mx-2 px-2 text-muted-foreground"
            onClick={() => {
              store.clear()
              answer.current?.focus({ preventScroll: true })
            }}
          >
            Forget them
          </Button>
        </p>
      )}
      {canAsk && missing}
    </div>
  )
}

const Question = ({ children }: { children: string }) => (
  <p className="mt-5 mb-3.5 ml-auto w-fit max-w-[85%] rounded-[14px_14px_4px_14px] bg-brand-soft px-4 py-3 wrap-anywhere">
    <span className="sr-only">You asked: </span>
    {children}
  </p>
)

function Answered({ asked, episodes }: { asked: Asked; episodes: { id: string; title: string }[] }) {
  if (!asked.moments.length)
    return (
      <p>
        This series doesn’t cover that.{' '}
        <span className="text-muted-foreground">Asking in other words may help, if you remember hearing it.</span>
      </p>
    )
  return (
    <>
      <p className="max-w-[64ch] wrap-anywhere whitespace-pre-line">{asked.text}</p>
      <ul aria-label="Where this comes from" className="mt-3.5 flex flex-wrap gap-2">
        {asked.moments.map(({ episodeId, at }) => {
          const place = episodes.findIndex(({ id }) => id === episodeId)
          return (
            <li key={`${episodeId} ${at}`}>
              <Link
                href={`/watch/${episodeId}?t=${at}`}
                title={episodes[place]!.title}
                className={cn(buttonVariants({ variant: 'outline' }), 'tabular-nums')}
              >
                <Play data-icon="inline-start" className="fill-current" />
                Episode {place + 1}, {formatTime(at)}
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** What has to be done before someone can ask, or before every episode is part of the answers. */
function Missing({
  askable: { hasKey, episodes, transcribed, ready, unready, runsApp },
  slug,
}: {
  askable: Askable
  slug: string
}) {
  if (!episodes) return <p className="py-4 text-muted-foreground">Add episodes first. Then you can ask about them.</p>
  return (
    <>
      {!hasKey &&
        (runsApp ? (
          <p className="pt-4 text-muted-foreground">
            Asking needs a Gemini key, which is free. Set it for the app as <code>GEMINI_API_KEY</code>.
          </p>
        ) : (
          <p className="pt-4 text-muted-foreground">Asking isn’t set up on this app yet.</p>
        ))}
      {transcribed < episodes && (
        <div className="space-y-3 pt-4">
          <p className="text-muted-foreground">
            {transcribed
              ? `${episodes - transcribed} of ${episodes} episodes have no transcript yet, so answers leave them out.`
              : 'Answers come from the transcripts, and there are none yet.'}{' '}
            Add one in the Transcript tab of each episode.
          </p>
          {runsApp && <Command text={`pnpm transcribe --series ${slug}`} />}
        </div>
      )}
      {transcribed > ready && hasKey && (
        <div className="space-y-3 pt-4">
          <p className="text-muted-foreground">
            {ready
              ? `${transcribed - ready} of ${transcribed} transcripts aren’t ready for questions yet, so answers leave them out.`
              : 'The transcripts aren’t ready for questions yet.'}
          </p>
          <Prepare episodes={unready} />
          {runsApp && <Command text={`pnpm embed --series ${slug}`} />}
        </div>
      )}
    </>
  )
}

function Command({ text }: { text: string }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">Or on your laptop:</p>
      <code className="block rounded-lg bg-muted p-3 text-sm wrap-anywhere">{text}</code>
      <CopyButton text={text} label="Copy command" />
    </>
  )
}

/** Makes the transcripts ready one episode after the other, with the admin's key. */
function Prepare({ episodes }: { episodes: string[] }) {
  const router = useRouter()
  const [done, setDone] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  const [, startRefresh] = useTransition()
  const prepare = async () => {
    setProblem('')
    for (const [index, id] of episodes.entries()) {
      setDone(index)
      const result = await prepareForQuestions(id).catch(() => ({ ok: false as const, message: NO_CONNECTION }))
      if (!result.ok) {
        setProblem(result.message)
        break
      }
    }
    setDone(null)
    startRefresh(() => router.refresh())
  }
  return (
    <>
      <Button variant="outline" pending={done !== null} onClick={() => void prepare()}>
        {done === null
          ? 'Prepare for questions'
          : `Preparing${episodes.length > 1 ? ` ${done + 1} of ${episodes.length}` : ''}…`}
      </Button>
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
    </>
  )
}
