import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { admin, createEpisode, createPerson, createSeries, must, removePerson, signedOut, type Person } from './helpers'

let owner: Person
let second: Person
let seriesId: string
let episode: string
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  seriesId = (await createSeries(owner)).id
})
beforeEach(async () => {
  episode = await createEpisode(owner, seriesId, [100])
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const choice = (prompt = 'Which one?') => ({
  kind: 'choice',
  prompt,
  options: ['This', 'That', 'Neither'],
  answer: '1',
  explanation: 'That one, because.',
  at_seconds: 12.5,
})
const short = (prompt = 'Why?') => ({
  kind: 'short',
  prompt,
  options: null,
  answer: 'Because.',
  explanation: 'It follows.',
  at_seconds: 40,
})
const save = (questions: unknown[], ownerId = owner.id) =>
  admin.rpc('save_quiz', { p_owner_id: ownerId, p_episode_id: episode, p_questions: questions as never })
const current = async (client = owner.client) =>
  must(
    await client
      .from('questions')
      .select('kind, prompt, options, answer, explanation, at_seconds, position')
      .eq('episode_id', episode)
      .is('retired_at', null)
      .order('position'),
  )

test('a quiz is saved in the order it was written, and its owner can read it', async () => {
  expect(must(await save([short(), choice()]))).toBe(2)
  expect(await current()).toEqual([
    { ...short(), position: 0 },
    { ...choice(), position: 1 },
  ])
  expect(await current(second.client)).toEqual([])
})

test('a new quiz retires the old questions, and their answers and reviews stay', async () => {
  must(await save([choice('Old')]))
  const old = must(await admin.from('questions').select('id').eq('episode_id', episode).single()).id
  must(
    await admin
      .from('attempts')
      .insert({ owner_id: owner.id, question_id: old, response: '0', is_correct: false })
      .select(),
  )
  must(
    await admin
      .from('review_items')
      .insert({ owner_id: owner.id, question_id: old, step: 1, due_on: '2026-01-06' })
      .select(),
  )
  must(await save([choice('New'), short('New too')]))
  expect((await current()).map((one) => one.prompt)).toEqual(['New', 'New too'])
  expect(must(await owner.client.from('attempts').select('id').eq('question_id', old))).toHaveLength(1)
  expect(must(await owner.client.from('review_items').select('id').eq('question_id', old))).toHaveLength(1)
  expect(must(await admin.from('questions').select('retired_at').eq('id', old).single()).retired_at).toBeTruthy()
})

test.each<[string, unknown[]]>([
  ['no questions', []],
  ['13 questions', Array.from({ length: 13 }, () => short())],
  ['a time beyond the end', [short(), { ...short(), at_seconds: 100.5 }]],
  ['a time before the beginning', [short(), { ...short(), at_seconds: -1 }]],
  ['no time', [short(), { ...short(), at_seconds: null }]],
  ['an answer that is no option', [short(), { ...choice(), answer: '3' }]],
  ['an answer in words where a number is needed', [short(), { ...choice(), answer: 'That' }]],
  ['a choice without options', [short(), { ...choice(), options: null }]],
  ['one option', [short(), { ...choice(), options: ['This'], answer: '0' }]],
  ['six options', [short(), { ...choice(), options: ['1', '2', '3', '4', '5', '6'] }]],
  ['options that are not texts', [short(), { ...choice(), options: ['This', 2, ['x']] }]],
  ['options that are not a list', [short(), { ...choice(), options: 'This or that' }]],
  ['a short question with options', [short(), { ...short(), options: ['This', 'That'] }]],
  ['another kind', [short(), { ...short(), kind: 'essay' }]],
  ['an empty prompt', [short(), { ...short(), prompt: ' ' }]],
  ['an empty model answer', [short(), { ...short(), answer: ' ' }]],
  ['an empty explanation', [short(), { ...short(), explanation: '' }]],
])('%s: nothing is saved, and the old quiz stays', async (_, questions) => {
  must(await save([short('Kept')]))
  expect((await save(questions)).error).toBeTruthy()
  expect((await current()).map((one) => one.prompt)).toEqual(['Kept'])
})

test('two quizzes saved at once leave one, not both', async () => {
  const quiz = Array.from({ length: 12 }, () => short())
  await Promise.all([save(quiz).then(must), save(quiz).then(must), save(quiz).then(must)])
  expect(await current()).toHaveLength(12)
})

test('nobody can save a quiz through the API, or for an episode that is not theirs', async () => {
  for (const client of [owner.client, second.client, signedOut()]) {
    const { error } = await client.rpc('save_quiz', {
      p_owner_id: owner.id,
      p_episode_id: episode,
      p_questions: [short()],
    })
    expect(error?.code).toBe('42501')
  }
  expect((await save([short()], second.id)).error?.code).toBe('42501')
  expect(await current()).toEqual([])
})

test('answers and reviews can be read by their owner, but not written through the API', async () => {
  must(await save([short()]))
  const question_id = must(await admin.from('questions').select('id').eq('episode_id', episode).single()).id
  const attempt = await owner.client.from('attempts').insert({ question_id, response: 'x', is_correct: true })
  expect(attempt.error?.code).toBe('42501')
  const item = await owner.client.from('review_items').insert({ question_id, step: 30, due_on: '2026-01-06' })
  expect(item.error?.code).toBe('42501')
})

const answer = async (question_id: string, results: boolean[], owner_id = owner.id) => {
  for (const [index, is_correct] of results.entries())
    must(
      await admin
        .from('attempts')
        .insert({
          owner_id,
          question_id,
          response: 'x',
          is_correct,
          created_at: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
        })
        .select(),
    )
}
const weak = async (ownerId = owner.id, seriesSlug?: string) =>
  must(await admin.rpc('weak_questions', { p_owner_id: ownerId, p_series_slug: seriesSlug, p_limit: 20 }))

test('weak questions are those answered wrong last time or half the time, the most often wrong first', async () => {
  const mine = await createPerson('learner')
  try {
    const series = await createSeries(mine)
    const id = await createEpisode(mine, series.id, [100], 'Memory')
    const elsewhere = await createSeries(mine)
    const names = [
      'Never asked',
      'Always right',
      'Once wrong, long ago',
      'Wrong last time',
      'Half and half',
      'Hopeless',
    ]
    must(
      await admin.rpc('save_quiz', {
        p_owner_id: mine.id,
        p_episode_id: id,
        p_questions: names.map((name) => short(name)),
      }),
    )
    const rows = must(await admin.from('questions').select('id, prompt').eq('episode_id', id))
    const idOf = (name: string) => rows.find((row) => row.prompt === name)!.id
    await answer(idOf('Always right'), [true, true], mine.id)
    await answer(idOf('Once wrong, long ago'), [false, true, true], mine.id)
    await answer(idOf('Wrong last time'), [true, true, true, false], mine.id)
    await answer(idOf('Half and half'), [false, true, false, true], mine.id)
    await answer(idOf('Hopeless'), [false, false, false], mine.id)
    // Someone else's answers to the same question don't count.
    await answer(idOf('Always right'), [false, false, false, false], second.id)

    const found = await weak(mine.id)
    expect(found.map((one) => [one.prompt, one.times_asked, one.times_wrong])).toEqual([
      ['Hopeless', 3, 3],
      ['Half and half', 4, 2],
      ['Wrong last time', 4, 1],
    ])
    expect(found[0]).toMatchObject({ episode_id: id, episode_title: 'Memory', answer: 'Because.', at_seconds: 40 })
    expect(await weak(mine.id, series.slug)).toHaveLength(3)
    expect(await weak(mine.id, elsewhere.slug)).toEqual([])
    expect(await weak(second.id)).toEqual([])
    for (const client of [mine.client, second.client, signedOut()])
      expect((await client.rpc('weak_questions', { p_owner_id: mine.id, p_limit: 20 })).error?.code).toBe('42501')
  } finally {
    await removePerson(mine)
  }
})

test('a revoked token stays revoked, and nothing else about a token can be changed', async () => {
  const hash = createHash('sha256').update(randomUUID()).digest('hex')
  const id = must(
    await owner.client.from('mcp_tokens').insert({ name: 'Laptop', token_hash: hash, last_four: 'abcd' }).select('id'),
  )[0]!.id
  const row = async () => must(await admin.from('mcp_tokens').select().eq('id', id).single())
  const change = async (values: object) => {
    const { error } = await owner.client
      .from('mcp_tokens')
      .update(values as never)
      .eq('id', id)
    return error?.code
  }
  for (const values of [{ name: 'x' }, { token_hash: 'x' }, { last_four: 'wxyz' }, { last_used_at: null }])
    expect(await change(values)).toBe('42501')
  expect(await change({ revoked_at: new Date().toISOString() })).toBeUndefined()
  const { revoked_at } = await row()
  expect(revoked_at).toBeTruthy()
  await change({ revoked_at: null })
  await change({ revoked_at: '2020-01-01T00:00:00Z' })
  expect((await row()).revoked_at).toBe(revoked_at)
  expect((await owner.client.from('mcp_tokens').delete().eq('id', id)).error?.code).toBe('42501')
  expect((await row()).id).toBe(id)
})

test.each([
  ['a hash of another shape', { token_hash: 'lal_not-a-hash' }],
  ['no name', { name: ' ' }],
  ['more than the last four', { last_four: 'abcdefgh' }],
])('a token with %s is refused', async (_, wrong) => {
  const token_hash = createHash('sha256').update(randomUUID()).digest('hex')
  const { error } = await owner.client
    .from('mcp_tokens')
    .insert({ name: 'Laptop', token_hash, last_four: 'abcd', ...wrong })
  expect(error?.code).toBe('23514')
})
