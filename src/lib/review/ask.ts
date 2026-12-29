import type { ReviewState } from '.'

export interface Option {
  /** Where Claude put it, counted from 0. What is saved as the answer. */
  place: string
  text: string
}

/** A question on its way to someone, with its options in the order of this one attempt. */
export interface AskedQuestion {
  id: string
  /** Of the answer to come, so that sending it twice keeps it once. */
  attemptId: string
  prompt: string
  /** Null for a question that is answered in one's own words. */
  options: Option[] | null
  /** The place of the right option, or the model answer. */
  answer: string
  explanation: string
  /** Episode seconds. */
  at: number
  episode: { id: string; title: string }
  /** Null if it was never answered. */
  lastCorrect: boolean | null
  review: ReviewState | null
}

/** In any order, each as likely as the others. */
export function shuffled<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const result = [...list]
  for (let last = result.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1))
    ;[result[last], result[other]] = [result[other]!, result[last]!]
  }
  return result
}

/** The same questions for another round. */
export const askAgain = (questions: AskedQuestion[]): AskedQuestion[] =>
  questions.map((question) => ({
    ...question,
    attemptId: crypto.randomUUID(),
    options: question.options && shuffled(question.options),
  }))
