import { translate, type T } from '@/lib/i18n'
export type Step = 1 | 7 | 30
export const STEPS = [1, 7, 30] as const satisfies Step[]

export interface ReviewState {
  /** How many days it waits, or waited last. */
  step: Step
  /** 2026-12-26, in the person's own time zone. */
  dueOn: string
  finished: boolean
}

const DAY = 86_400_000
/** Calendar days have no hours, so no clock change can shift them. */
const count = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY

export const addDays = (day: string, days: number) => new Date((count(day) + days) * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => count(to) - count(from)

const waiting = (step: Step, today: string): ReviewState => ({ step, dueOn: addDays(today, step), finished: false })

/**
 * When a question comes back after an answer. Null is a question that isn't in review. Days count from the day of the
 * answer, not from the day it was due, so a missed day costs nothing.
 */
export function nextReview(current: ReviewState | null, correct: boolean, today: string): ReviewState | null {
  if (!correct) return waiting(1, today)
  if (!current || current.finished || today < current.dueOn) return current
  if (current.step === 30) return { ...current, finished: true }
  return waiting(current.step === 1 ? 7 : 30, today)
}

/** "tomorrow", "in 7 days". */
export function fromToday(day: string, today: string, t: T = english): string {
  const days = daysBetween(today, day)
  return days <= 0 ? t('today') : days === 1 ? t('tomorrow') : t('in {days} days', { days })
}

/** What is said at the end of a round: when the questions that were in it return. */
export function whenTheyReturn(states: (ReviewState | null)[], today: string, t: T = english): string {
  const days = states.flatMap((state) => (state && !state.finished ? [state.dueOn] : [])).toSorted()
  if (!days.length)
    return states.length === 1 ? t('It doesn’t need to come back.') : t('None of them needs to come back.')
  // By the words, not by the day: everything overdue is "today".
  const times = days.map((day) => fromToday(day, today, t))
  const groups = [...new Set(times)].map((when) => ({ when, count: times.filter((one) => one === when).length }))
  const all = days.length === states.length
  if (groups.length === 1) {
    const { count, when } = groups[0]!
    if (all) return count === 1 ? t('It comes back {when}.', { when }) : t('They come back {when}.', { when })
  }
  const said = groups.map(({ count, when }, index) => {
    if (index) return t('{count} {when}', { count, when })
    return count === 1
      ? t('{count} comes back {when}', { count, when })
      : t('{count} come back {when}', { count, when })
  })
  if (said.length === 1) return `${said[0]}.`
  return t('{first} and {last}.', { first: said.slice(0, -1).join(', '), last: said.at(-1)! })
}

const english: T = (phrase, values) => translate('en', phrase, values)

/** Which questions a visit to a quiz asks. One that was left halfway goes on with those never answered. */
export function leftToAsk<Q extends { lastCorrect: boolean | null }>(questions: Q[]): Q[] {
  const left = questions.filter(({ lastCorrect }) => lastCorrect === null)
  return left.length ? left : questions
}
