'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { dayIn } from '@/lib/progress/day'
import { nextReview, type ReviewState } from '@/lib/review'
import { createClient } from '@/lib/supabase/server'
import { currentPerson, currentSettings } from './person'
import { REVIEW_COLUMNS, reviewOf } from './questions'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const answering = z.object({
  attemptId: z.uuid(),
  questionId: z.uuid(),
  /** The place of an option, or what was written. */
  response: z.string().max(10_000, 'This answer is too long. Use 10,000 characters or fewer.'),
  /** What someone says about their own written answer. The app marks a choice itself. */
  hadIt: z.boolean().optional(),
})

export interface Answered {
  response: string
  correct: boolean
  /** Null when the question isn't in review. */
  review: ReviewState | null
  /** The day it was answered. */
  today: string
}

const NOT_THERE = no("This question isn't there any more. Reload the page.")
/** Someone answers the same question in another tab at the same moment. That doesn't happen many times in a row. */
const TRIES = 3

/** Keeps an answer, and decides when the question comes back. Sent twice, it counts once. */
export async function answerQuestion(input: z.input<typeof answering>): Promise<Result<Answered>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = answering.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { attemptId, questionId, response, hadIt } = wanted.data
  const supabase = await createClient()
  const today = dayIn((await currentSettings()).timeZone, new Date())

  for (let attempt = 0; attempt < TRIES; attempt++) {
    const { data: question, error } = await supabase
      .from('questions')
      .select(`kind, options, answer, attempts (response, is_correct), review_items (${REVIEW_COLUMNS})`)
      .eq('id', questionId)
      .eq('owner_id', person.id)
      .eq('attempts.id', attemptId)
      .maybeSingle()
    if (error) return TRY_AGAIN
    if (!question) return NOT_THERE
    const before = question.review_items[0] ? reviewOf(question.review_items[0]) : null

    // It arrived the first time, and only the reply was lost.
    const kept = question.attempts[0]
    if (kept) {
      revalidatePath('/', 'layout')
      return { ok: true, data: { response: kept.response, correct: kept.is_correct, review: before, today } }
    }

    const options = question.kind === 'choice' ? (question.options as string[]) : null
    const correct = options ? response === question.answer : hadIt
    if (correct === undefined || (options && !options.some((_, place) => String(place) === response))) return TRY_AGAIN
    const after = nextReview(before, correct, today)
    const { data: saved, error: problem } = await supabase.rpc('answer_question', {
      p_attempt_id: attemptId,
      p_question_id: questionId,
      p_response: response,
      p_is_correct: correct,
      p_before: stateOf(before),
      p_after: stateOf(after),
    })
    if (problem) return problem.code === '42501' ? NOT_THERE : TRY_AGAIN
    if (saved) {
      // The count in the navigation, and what the library says is due.
      revalidatePath('/', 'layout')
      return { ok: true, data: { response, correct, review: after, today } }
    }
  }
  return TRY_AGAIN
}

const stateOf = (state: ReviewState | null) =>
  state && { step: state.step, due_on: state.dueOn, finished: state.finished }
