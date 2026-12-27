import 'server-only'
import { cache } from 'react'
import { z } from 'zod'
import { dayIn } from '@/lib/progress/day'
import type { ReviewState, Step } from '@/lib/review'
import { shuffled, type AskedQuestion } from '@/lib/review/ask'
import { createClient } from '@/lib/supabase/server'
import { currentSettings } from './person'

/** The signed-in person's own calendar day. */
export const today = cache(async () => dayIn((await currentSettings()).timeZone, new Date()))

export const REVIEW_COLUMNS = 'step, due_on, finished_at'
export const reviewOf = (row: { step: number; due_on: string; finished_at: string | null }): ReviewState => ({
  step: row.step as Step,
  dueOn: row.due_on,
  finished: row.finished_at !== null,
})

const QUESTION_COLUMNS = `id, kind, prompt, options, answer, explanation, at_seconds, episodes (id, title),
  attempts (is_correct), review_items (${REVIEW_COLUMNS})` as const

/** Row-level security leaves only the person's own answers and reviews. `attempts` holds the last one. */
const askedOf = (row: {
  id: string
  kind: string
  prompt: string
  options: unknown
  answer: string
  explanation: string
  at_seconds: number
  episodes: { id: string; title: string }
  attempts: { is_correct: boolean }[]
  review_items: Parameters<typeof reviewOf>[0][]
}): AskedQuestion => ({
  id: row.id,
  attemptId: crypto.randomUUID(),
  prompt: row.prompt,
  options:
    row.kind === 'choice'
      ? shuffled((row.options as string[]).map((text, place) => ({ place: String(place), text })))
      : null,
  answer: row.answer,
  explanation: row.explanation,
  at: row.at_seconds,
  episode: row.episodes,
  lastCorrect: row.attempts[0]?.is_correct ?? null,
  review: row.review_items[0] ? reviewOf(row.review_items[0]) : null,
})

/** The questions Claude wrote last about an episode, in order. Empty when there are none. */
export async function currentQuiz(episodeId: string): Promise<AskedQuestion[]> {
  if (!z.uuid().safeParse(episodeId).success) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('questions')
    .select(QUESTION_COLUMNS)
    .eq('episode_id', episodeId)
    .is('retired_at', null)
    .order('position')
    .order('created_at', { referencedTable: 'attempts', ascending: false })
    .limit(1, { referencedTable: 'attempts' })
  if (error) throw error
  return data.map(askedOf)
}

export interface QuizSummary {
  questions: number
  answered: number
  /** The last time each of them was answered. */
  right: number
}
export async function quizSummary(episodeId: string): Promise<QuizSummary | null> {
  const questions = await currentQuiz(episodeId)
  if (!questions.length) return null
  return {
    questions: questions.length,
    answered: questions.filter(({ lastCorrect }) => lastCorrect !== null).length,
    right: questions.filter(({ lastCorrect }) => lastCorrect).length,
  }
}

/** Null when there is no such episode, or it isn't theirs to see. */
export async function episodeTitle(id: string): Promise<string | null> {
  if (!z.uuid().safeParse(id).success) return null
  const supabase = await createClient()
  const { data, error } = await supabase.from('episodes').select('title').eq('id', id).maybeSingle()
  if (error) throw error
  return data?.title ?? null
}

/** What came back, also from quizzes that were replaced since. Waiting longest first. */
export async function dueQuestions(): Promise<AskedQuestion[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('review_items')
    .select(`id, questions (${QUESTION_COLUMNS})`)
    .is('finished_at', null)
    .lte('due_on', await today())
    .order('due_on')
    .order('created_at')
    .order('id')
    .order('created_at', { referencedTable: 'questions.attempts', ascending: false })
    .limit(1, { referencedTable: 'questions.attempts' })
  if (error) throw error
  return data.map(({ questions }) => askedOf(questions))
}

/** For the navigation, on every page. */
export async function dueCount(): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('review_items')
    .select('id', { count: 'exact', head: true })
    .is('finished_at', null)
    .lte('due_on', await today())
  if (error) {
    // Not worth losing a page over.
    console.error('The number of due questions could not be read', error)
    return 0
  }
  return count ?? 0
}

/** The day after today when the next question returns, or null when none is waiting. */
export async function nextDueOn(): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('review_items')
    .select('due_on')
    .is('finished_at', null)
    .gt('due_on', await today())
    .order('due_on')
    .limit(1)
  if (error) throw error
  return data[0]?.due_on ?? null
}
