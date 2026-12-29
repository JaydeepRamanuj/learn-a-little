import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { currentQuiz, dueCount, dueQuestions, nextDueOn, quizSummary } from '@/server/questions'
import { answerQuestion } from '@/server/review'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
const as = (client: Client) => void (request.client = client)

let owner: Person
let second: Person
let seriesId: string
let episode: string
/** A choice whose right answer is "1", and one to answer in words. */
let choice: string
let short: string

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  seriesId = (await createSeries(owner)).id
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('episodes').delete().eq('owner_id', owner.id).select())
  must(await admin.from('user_settings').delete().eq('owner_id', owner.id).select())
  episode = await createEpisode(owner, seriesId, [100], 'Memory')
  ;[choice, short] = (await quiz(['Which?', 'Why?'])) as [string, string]
})
afterEach(() => void vi.useRealTimers())
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

/** The first is a choice, the others are not. */
async function quiz(prompts: string[]) {
  const common = { explanation: 'Because.', at_seconds: 10 }
  must(
    await admin.rpc('save_quiz', {
      p_owner_id: owner.id,
      p_episode_id: episode,
      p_questions: prompts.map((prompt, index) =>
        index
          ? { ...common, prompt, kind: 'short', answer: 'So.' }
          : { ...common, prompt, kind: 'choice', options: ['This', 'That', 'Neither'], answer: '1' },
      ),
    }),
  )
  const rows = must(
    await admin.from('questions').select('id').eq('episode_id', episode).is('retired_at', null).order('position'),
  )
  return rows.map((row) => row.id)
}
/** Only the date stands still: the database and the connection to it go on. */
const at = (moment: string) => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(moment) })
const zone = async (timezone: string) =>
  must(await admin.from('user_settings').upsert({ owner_id: owner.id, timezone }).select())
const answer = async (questionId: string, right: boolean, attemptId: string = randomUUID()) => {
  const result = await answerQuestion({
    attemptId,
    questionId,
    response: questionId === choice ? (right ? '1' : '2') : 'In my words',
    hadIt: questionId === choice ? undefined : right,
  })
  if (!result.ok) throw new Error(result.message)
  return result.data
}
const attempts = async (questionId: string) =>
  must(
    await admin
      .from('attempts')
      .select('owner_id, response, is_correct')
      .eq('question_id', questionId)
      .order('created_at'),
  )
const item = async (questionId: string) =>
  (
    await admin
      .from('review_items')
      .select('owner_id, step, due_on, finished_at')
      .eq('question_id', questionId)
      .maybeSingle()
  ).data
const dueIds = async () => (await dueQuestions()).map(({ id }) => id)

describe('a question, day by day', () => {
  test('missed, it comes back the next day, then after 7 and 30, and is then finished', async () => {
    at('2026-01-05T10:00:00Z')
    expect(await answer(choice, false)).toEqual({
      response: '2',
      correct: false,
      review: { step: 1, dueOn: '2026-01-06', finished: false },
      today: '2026-01-05',
    })
    expect([await dueIds(), await dueCount(), await nextDueOn()]).toEqual([[], 0, '2026-01-06'])

    at('2026-01-06T00:00:01Z')
    expect([await dueIds(), await dueCount(), await nextDueOn()]).toEqual([[choice], 1, null])
    expect((await answer(choice, true)).review).toEqual({ step: 7, dueOn: '2026-01-13', finished: false })
    expect([await dueIds(), await nextDueOn()]).toEqual([[], '2026-01-13'])

    // Three days late: it counts from the day it is answered.
    at('2026-01-16T10:00:00Z')
    expect(await dueIds()).toEqual([choice])
    expect((await answer(choice, true)).review).toEqual({ step: 30, dueOn: '2026-02-15', finished: false })

    at('2026-02-15T10:00:00Z')
    expect((await answer(choice, true)).review).toMatchObject({ finished: true })
    expect((await item(choice))!.finished_at).toBeTruthy()
    at('2026-06-01T10:00:00Z')
    expect([await dueIds(), await dueCount(), await nextDueOn()]).toEqual([[], 0, null])

    // Known once doesn't mean known for ever.
    expect((await answer(choice, false)).review).toEqual({ step: 1, dueOn: '2026-06-02', finished: false })
    expect(await item(choice)).toEqual({ owner_id: owner.id, step: 1, due_on: '2026-06-02', finished_at: null })
    expect((await attempts(choice)).map((one) => one.is_correct)).toEqual([false, true, true, true, false])
  })

  test('right the first time, it stays out of review, and the answer is kept', async () => {
    expect(await answer(short, true)).toMatchObject({ correct: true, review: null })
    expect(await item(short)).toBeNull()
    expect(await attempts(short)).toEqual([{ owner_id: owner.id, response: 'In my words', is_correct: true }])
  })

  test('right before it is due changes nothing, wrong before it is due starts again', async () => {
    at('2026-01-05T10:00:00Z')
    await answer(short, false)
    expect((await answer(short, true)).review).toEqual({ step: 1, dueOn: '2026-01-06', finished: false })
    at('2026-01-06T10:00:00Z')
    await answer(short, true)
    at('2026-01-08T10:00:00Z')
    expect((await answer(short, true)).review).toEqual({ step: 7, dueOn: '2026-01-13', finished: false })
    expect((await answer(short, false)).review).toEqual({ step: 1, dueOn: '2026-01-09', finished: false })
  })

  test.each([
    // 20:00 in London is already the next day in India, and still the same one in America.
    ['Asia/Kolkata', '2026-01-05T20:00:00Z', '2026-01-07'],
    ['America/Los_Angeles', '2026-01-06T05:00:00Z', '2026-01-06'],
    // An hour is missing from the night after this evening, and one is added later in the year.
    ['Europe/Berlin', '2026-03-28T22:30:00Z', '2026-03-29'],
    ['Europe/Berlin', '2026-10-24T21:30:00Z', '2026-10-25'],
    ['Asia/Kolkata', '2025-12-31T10:00:00Z', '2026-01-01'],
  ])('tomorrow in %s at %s is %s', async (timeZone, moment, tomorrow) => {
    await zone(timeZone)
    at(moment)
    expect((await answer(short, false)).review!.dueOn).toBe(tomorrow)
    expect(await dueCount()).toBe(0)
  })
})

describe('the same question answered twice', () => {
  test('in two tabs at once: both answers are kept, with one step', async () => {
    at('2026-01-05T10:00:00Z')
    await answer(choice, false)
    at('2026-01-06T10:00:00Z')
    const both = await Promise.all([answer(choice, true), answer(choice, true)])
    for (const { review } of both) expect(review).toEqual({ step: 7, dueOn: '2026-01-13', finished: false })
    expect(await attempts(choice)).toHaveLength(3)
    expect(await item(choice)).toMatchObject({ step: 7, due_on: '2026-01-13' })
  })

  test('for the first time in two tabs at once', async () => {
    at('2026-01-05T10:00:00Z')
    await Promise.all([answer(short, false), answer(short, false)])
    expect(await attempts(short)).toHaveLength(2)
    expect(await item(short)).toMatchObject({ step: 1, due_on: '2026-01-06' })
  })

  test('sent again because the reply was lost: it counts once, and the first answer stands', async () => {
    const id = randomUUID()
    const first = await answer(choice, false, id)
    expect(await answer(choice, false, id)).toEqual(first)
    expect(await answer(choice, true, id)).toEqual(first)
    expect(await attempts(choice)).toHaveLength(1)
  })

  test('sent again with another answer before the first has arrived: both say what was kept', async () => {
    for (let round = 0; round < 5; round++) {
      const id = randomUUID()
      const [one, other] = await Promise.all([answer(choice, false, id), answer(choice, true, id)])
      const kept = must(await admin.from('attempts').select('response, is_correct').eq('id', id).single())
      for (const said of [one, other]) expect([said.response, said.correct]).toEqual([kept.response, kept.is_correct])
    }
  })
})

describe('the database function', () => {
  const NEXT = { step: 1, due_on: '2026-01-06', finished: false }
  const call = async (client: Client, values: object = {}) =>
    client.rpc('answer_question', {
      p_attempt_id: randomUUID(),
      p_question_id: choice,
      p_response: '2',
      p_is_correct: false,
      p_before: null,
      p_after: NEXT,
      ...values,
    })

  test('refuses a step that was worked out from an older state, and keeps nothing', async () => {
    expect(must(await call(owner.client))).toBe(true)
    for (const p_before of [null, { ...NEXT, step: 7 }, { ...NEXT, due_on: '2026-01-07' }, { ...NEXT, finished: true }])
      expect((await call(owner.client, { p_before, p_after: { ...NEXT, step: 30 } })).data).toBe(false)
    expect(await attempts(choice)).toHaveLength(1)
    expect(await item(choice)).toMatchObject({ step: 1, due_on: '2026-01-06' })
    expect(must(await call(owner.client, { p_before: NEXT, p_after: { ...NEXT, step: 7 } }))).toBe(true)
  })

  test('says no to an answer it already has, so that the app reads what was kept', async () => {
    const p_attempt_id = randomUUID()
    expect(must(await call(owner.client, { p_attempt_id }))).toBe(true)
    expect((await call(owner.client, { p_attempt_id, p_response: '1', p_is_correct: true })).data).toBe(false)
    expect(await attempts(choice)).toHaveLength(1)
  })

  test("nobody answers someone else's question", async () => {
    for (const client of [second.client, signedOut()]) expect((await call(client)).error?.code).toBe('42501')
    as(second.client)
    const result = await answerQuestion({ attemptId: randomUUID(), questionId: choice, response: '2' })
    expect(result).toEqual({ ok: false, message: "This question isn't there any more. Reload the page." })
    expect([await dueCount(), await dueQuestions(), await currentQuiz(episode)]).toEqual([0, [], []])
    as(signedOut())
    expect(await answerQuestion({ attemptId: randomUUID(), questionId: choice, response: '2' })).toMatchObject({
      ok: false,
      message: expect.stringContaining('signed out'),
    })
    expect(await attempts(choice)).toEqual([])
    expect(await item(choice)).toBeNull()
  })

  test.each<[string, object]>([
    ['a wrong option called right', { p_is_correct: true }],
    ['the right option called wrong', { p_response: '1' }],
    ['an option that is not there', { p_response: '3' }],
    ['no option', { p_response: 'That' }],
    ['wrong, and never to come back', { p_after: null }],
    ['a step of 5 days', { p_after: { ...NEXT, step: 5 } }],
    ['a next step without a day', { p_after: { step: 1, finished: false } }],
  ])('refuses %s, and keeps nothing', async (_, values) => {
    expect((await call(owner.client, values)).error).toBeTruthy()
    expect(await attempts(choice)).toEqual([])
    expect(await item(choice)).toBeNull()
  })
})

test('an answer that is no option, or a written one without a verdict, is not kept', async () => {
  for (const input of [
    { questionId: choice, response: '7' },
    { questionId: choice, response: '' },
    { questionId: short, response: 'x' },
    { questionId: 'x', response: '1' },
    { questionId: short, response: 'x'.repeat(10_001), hadIt: true },
  ])
    expect(await answerQuestion({ attemptId: randomUUID(), ...input })).toMatchObject({ ok: false })
  expect([...(await attempts(choice)), ...(await attempts(short))]).toEqual([])
})

test('what is due comes longest waiting first, also from a quiz that was replaced', async () => {
  at('2026-01-05T10:00:00Z')
  await answer(short, false)
  at('2026-01-07T10:00:00Z')
  await answer(choice, false)
  const [fresh] = (await quiz(['New?'])) as [string]
  at('2026-01-08T10:00:00Z')
  expect(await dueIds()).toEqual([short, choice])
  expect(await dueCount()).toBe(2)
  expect((await dueQuestions())[1]).toMatchObject({
    prompt: 'Which?',
    answer: '1',
    explanation: 'Because.',
    at: 10,
    episode: { id: episode, title: 'Memory' },
    lastCorrect: false,
    review: { step: 1, dueOn: '2026-01-08', finished: false },
  })
  expect((await currentQuiz(episode)).map(({ id }) => id)).toEqual([fresh])
})

test('a quiz knows how each question went the last time', async () => {
  expect(await quizSummary(episode)).toEqual({ questions: 2, answered: 0, right: 0 })
  await answer(choice, false)
  expect(await quizSummary(episode)).toEqual({ questions: 2, answered: 1, right: 0 })
  await answer(choice, true)
  await answer(short, false)
  expect(await quizSummary(episode)).toEqual({ questions: 2, answered: 2, right: 1 })
  const [first, last] = await currentQuiz(episode)
  expect([first!.lastCorrect, last!.lastCorrect]).toEqual([true, false])
  expect(first!.options!.toSorted((a, b) => a.place.localeCompare(b.place))).toEqual([
    { place: '0', text: 'This' },
    { place: '1', text: 'That' },
    { place: '2', text: 'Neither' },
  ])
  expect(last!.options).toBeNull()
  expect(await quizSummary(await createEpisode(owner, seriesId))).toBeNull()
  expect(await quizSummary('not-an-id')).toBeNull()
})
