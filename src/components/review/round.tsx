'use client'

import { useT } from '@/components/shell/words'
import { Check, Play, X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FormMessage } from '@/components/form-message'
import { ListenButton } from '@/components/listen-button'
import { Button, buttonVariants } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useSave } from '@/hooks/use-save'
import { leftToAsk, whenTheyReturn } from '@/lib/review'
import { askAgain, type AskedQuestion } from '@/lib/review/ask'
import { formatTime } from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { answerQuestion, type Answered } from '@/server/review'
import { Ladder } from './ladder'

/** After a long break, many come at once. A round has an end in sight, and its steps fit on a phone. */
const MOST_AT_ONCE = 20

/**
 * Questions one at a time, each with what it does to the review, and then how it went. The questions stay the ones the
 * visit began with, because every answer changes what the page would ask now.
 */
export function Round({
  questions,
  more = [],
  today,
  doneTitle,
  back,
  empty,
}: {
  questions: AskedQuestion[]
  /** What could be asked now, after this round. */
  more?: AskedQuestion[]
  today: string
  doneTitle: string
  back: { href: string; label: string }
  /** When there is nothing to ask. */
  empty: ReactNode
}) {
  const t = useT()
  const begin = (from: AskedQuestion[], again = false) => {
    const all = from.slice(0, MOST_AT_ONCE)
    const asked = again ? all : leftToAsk(all)
    return { all, asked, earlier: all.filter((one) => !asked.includes(one)), at: 0, answers: [] as Answered[] }
  }
  const [round, setRound] = useState(() => begin(questions))
  // Something came due while the page stood open with nothing on it.
  if (!round.all.length && questions.length) setRound(begin(questions))
  const heading = useRef<HTMLHeadingElement>(null)
  const { all, asked, earlier, at, answers } = round
  const question = asked[at]

  /** The button that was pressed goes away, so the focus moves to what comes instead. */
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [round])
  const go = (next: typeof round) => {
    moved.current = true
    setRound(next)
  }

  if (!all.length) return empty
  const place = earlier.length + at
  if (!question) {
    const right =
      earlier.filter(({ lastCorrect }) => lastCorrect).length + answers.filter(({ correct }) => correct).length
    const states = [...earlier, ...answers].map(({ review }) => review)
    return (
      <div className="mx-auto max-w-170">
        <Segments place={all.length} count={all.length} />
        <h1 ref={heading} tabIndex={-1} className="mt-2 mb-4 outline-none">
          {more.length ? t('This round is done') : doneTitle}
        </h1>
        <p className="mb-5.5 text-muted-foreground">
          {t('You got {right} of {count} right.', { right, count: all.length })}{' '}
          {whenTheyReturn(states, answers.at(-1)?.today ?? today, t)}
        </p>
        <div className="flex flex-wrap gap-2.5">
          {more.length > 0 ? (
            <Button onClick={() => go(begin(more))}>{t('Go on with {count} more', { count: more.length })}</Button>
          ) : (
            <Link href={back.href} className={buttonVariants()}>
              {back.label}
            </Link>
          )}
          <Button variant="outline" onClick={() => go(begin(askAgain(all), true))}>
            {t('Go through them again')}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-170">
      <Segments place={place + 1} count={all.length} />
      <p className="wrap-anywhere text-muted-foreground">{question.episode.title}</p>
      <h1
        ref={heading}
        tabIndex={-1}
        className={cn(
          'mt-2 mb-6 wrap-anywhere whitespace-pre-line outline-none',
          question.prompt.length > 200 ? 'text-xl leading-snug' : 'text-[clamp(1.625rem,4.4vw,2.25rem)]',
        )}
      >
        {question.prompt}
      </h1>
      <ListenButton text={question.prompt} what={t('the question')} className="mb-4" />
      <Question
        key={question.attemptId}
        question={question}
        answered={answers[at]}
        isLast={at === asked.length - 1}
        onAnswered={(answer) => setRound({ ...round, answers: [...answers, answer] })}
        onNext={() => go({ ...round, at: at + 1 })}
      />
    </div>
  )
}

function Segments({ place, count }: { place: number; count: number }) {
  return (
    <div role="img" aria-label={`Question ${place} of ${count}`} className="mb-7.5 flex gap-1.5 max-md:gap-1">
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={cn('h-1.25 min-w-0 flex-1 rounded-full', index < place ? 'bg-primary' : 'bg-border')}
        />
      ))}
    </div>
  )
}

function Question({
  question,
  answered,
  isLast,
  onAnswered,
  onNext,
}: {
  question: AskedQuestion
  answered: Answered | undefined
  isLast: boolean
  onAnswered: (answer: Answered) => void
  onNext: () => void
}) {
  const t = useT()
  const { save, pending, message } = useSave()
  /** The option that is on its way. */
  const [chosen, setChosen] = useState<string>()
  const next = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // The options can't be pressed any more. This also brings the explanation into sight.
    if (answered) next.current?.focus()
  }, [answered])

  const send = (response: string, hadIt?: boolean) => {
    if (pending || answered) return
    setChosen(response)
    save(() => answerQuestion({ attemptId: question.attemptId, questionId: question.id, response, hadIt }), onAnswered)
  }
  return (
    <>
      {question.options ? (
        <ul className="grid gap-2.5">
          {question.options.map(({ place, text }) => {
            const right = answered && place === question.answer
            const wrong = answered && !right && place === answered.response
            return (
              <li key={place}>
                <Button
                  variant="outline"
                  disabled={!!answered}
                  aria-busy={(pending && chosen === place) || undefined}
                  onClick={() => send(place)}
                  className={cn(
                    'h-auto min-h-14.5 w-full justify-start gap-3.5 rounded-xl border-[1.5px] bg-card px-4 py-3.5 text-left leading-snug font-medium whitespace-normal disabled:opacity-100 dark:bg-card',
                    'not-disabled:hover:border-primary not-disabled:hover:bg-card aria-busy:border-primary',
                    right && 'border-good bg-good-soft dark:border-good dark:bg-good-soft',
                    wrong && 'border-destructive bg-destructive-soft dark:border-destructive dark:bg-destructive-soft',
                  )}
                >
                  <span className="min-w-0 flex-1 wrap-anywhere">{text}</span>
                  {pending && chosen === place && (
                    <Spinner aria-hidden="true" role={undefined} aria-label={undefined} />
                  )}
                  {right && <Check className="text-good" aria-hidden="true" />}
                  {wrong && <X className="text-destructive" aria-hidden="true" />}
                  {right && <span className="sr-only">{t(', the right answer')}</span>}
                  {wrong && <span className="sr-only">{t(', your answer')}</span>}
                </Button>
              </li>
            )
          })}
        </ul>
      ) : (
        <InWords answer={question.answer} answered={!!answered} pending={pending} onJudged={send} />
      )}
      <div className="mt-4 empty:hidden">
        <FormMessage>{message}</FormMessage>
      </div>
      {/* Always there, so that a screen reader hears what appears in it. */}
      <div role="status">
        {answered && (
          <Card className="mt-5.5 text-base [--card-spacing:--spacing(5)]">
            <CardContent>
              <h2 className="mb-1.5 text-lg">{answered.correct ? t('Right') : t('Not this time')}</h2>
              <p className="wrap-anywhere whitespace-pre-line">{question.explanation}</p>
              {answered.review ? (
                <Ladder review={answered.review} today={answered.today} />
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">
                  {t('You knew it, so it won’t come back for review.')}
                </p>
              )}
              <div className="mt-4.5 flex flex-wrap gap-2.5">
                <Button ref={next} onClick={onNext}>
                  {isLast ? t('Finish') : t('Next question')}
                </Button>
                <Link
                  href={`/watch/${question.episode.id}?t=${question.at}`}
                  className={cn(buttonVariants({ variant: 'outline' }), 'tabular-nums')}
                >
                  <Play data-icon="inline-start" className="fill-current" />
                  {t('Watch {time} again', { time: formatTime(question.at) })}
                </Link>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  )
}

/** Answered from memory first, and then compared by the person themselves. */
function InWords({
  answer,
  answered,
  pending,
  onJudged,
}: {
  answer: string
  answered: boolean
  pending: boolean
  onJudged: (written: string, hadIt: boolean) => void
}) {
  const t = useT()
  const [text, setText] = useState('')
  const [shown, setShown] = useState(false)
  /** The button that was pressed, while its answer is on its way. */
  const [judged, setJudged] = useState<boolean>()
  const judge = (hadIt: boolean) => {
    setJudged(hadIt)
    onJudged(written, hadIt)
  }
  const model = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (shown) model.current?.focus()
  }, [shown])
  if (!shown)
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setShown(true)
        }}
      >
        <Textarea
          aria-label={t('Your answer')}
          placeholder={t('Write it in your own words')}
          rows={4}
          maxLength={10_000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="max-h-[50dvh] min-h-28 bg-card"
        />
        <Button type="submit" className="mt-3.5">
          {t('Show a good answer')}
        </Button>
      </form>
    )
  const written = text.trim()
  return (
    <>
      {written && (
        <div className="mb-4">
          <h2 className="mb-1 text-base">{t('Your answer')}</h2>
          <p className="wrap-anywhere whitespace-pre-line text-muted-foreground">{written}</p>
        </div>
      )}
      <Card className="text-base [--card-spacing:--spacing(5)]">
        <CardContent>
          <h2 ref={model} tabIndex={-1} className="mb-1.5 text-lg outline-none">
            {t('A good answer')}
          </h2>
          <p className="wrap-anywhere whitespace-pre-line">{answer}</p>
        </CardContent>
      </Card>
      {!answered && (
        <div role="group" aria-labelledby="had-it">
          <p id="had-it" className="mt-5 mb-2.5 font-semibold">
            {t('Did you have it?')}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="outline"
              disabled={pending}
              pending={pending && judged === false}
              focusableWhenDisabled
              onClick={() => judge(false)}
            >
              {t('Not quite')}
            </Button>
            <Button
              disabled={pending}
              pending={pending && judged === true}
              focusableWhenDisabled
              onClick={() => judge(true)}
            >
              {t('I had it')}
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
