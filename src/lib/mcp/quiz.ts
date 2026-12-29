export interface Question {
  kind: 'choice' | 'short'
  prompt: string
  options: string[] | null
  /** For a choice, the place of the right option as text, counted from 0. Otherwise the model answer. */
  answer: string
  explanation: string
  /** Episode seconds. */
  at_seconds: number
}

export const MOST_QUESTIONS = 12
export const LONGEST = { prompt: 1000, option: 500, answer: 2000, explanation: 2000 } as const

const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function checkOne(input: unknown, duration: number): Question | string[] {
  if (typeof input !== 'object' || input === null) return ['it must be an object with kind, prompt, and so on']
  const raw = input as Record<string, unknown>
  const problems: string[] = []

  const text = (name: 'prompt' | 'answer' | 'explanation') => {
    const value = textOf(raw[name])
    if (!value) problems.push(`${name} is missing. It must be a text`)
    else if (value.length > LONGEST[name]) problems.push(`${name} is longer than ${LONGEST[name]} characters`)
    return value
  }

  const { kind, at_seconds: at } = raw
  const prompt = text('prompt')
  let options: string[] | null = null
  let answer = ''
  if (kind === 'choice') {
    options = Array.isArray(raw.options) ? raw.options.map(textOf) : []
    if (options.length < 2 || options.length > 5 || options.some((one) => !one))
      problems.push('options must be a list of 2 to 5 texts')
    else if (options.some((one) => one.length > LONGEST.option))
      problems.push(`an option is longer than ${LONGEST.option} characters`)
    else if (new Set(options.map((one) => one.toLowerCase())).size < options.length)
      problems.push('two options are the same')
    else {
      answer = textOf(raw.answer)
      if (!/^\d$/.test(answer) || Number(answer) >= options.length)
        problems.push(
          `answer must be the place of the right option as text, counted from 0: "0" to "${options.length - 1}"`,
        )
    }
  } else if (kind === 'short') {
    answer = text('answer')
    if (Array.isArray(raw.options) ? raw.options.length > 0 : raw.options != null)
      problems.push('options belong to a "choice" question only')
  } else problems.push('kind must be "choice" or "short"')
  const explanation = text('explanation')

  if (typeof at !== 'number' || !Number.isFinite(at) || at < 0)
    problems.push(`at_seconds must be a number from 0 to ${duration}, in seconds from the start of the episode`)
  else if (at > duration) problems.push(`at_seconds is ${at}, but the episode ends at ${duration}`)

  if (problems.length > 0) return problems
  return { kind: kind as Question['kind'], prompt, options, answer, explanation, at_seconds: at as number }
}

/** Names every problem with the number of its question, counted from 1, so that Claude can put all of them right at once. */
export function checkQuiz(
  input: unknown,
  duration: number,
): { ok: true; questions: Question[] } | { ok: false; problems: string[] } {
  if (!Array.isArray(input) || input.length < 1 || input.length > MOST_QUESTIONS)
    return { ok: false, problems: [`A quiz has 1 to ${MOST_QUESTIONS} questions, in a list called questions`] }
  const checked = input.map((one) => checkOne(one, duration))
  const problems = checked.flatMap((one, index) =>
    Array.isArray(one) ? one.map((problem) => `Question ${index + 1}: ${problem}`) : [],
  )
  if (problems.length > 0) return { ok: false, problems }
  return { ok: true, questions: checked as Question[] }
}
