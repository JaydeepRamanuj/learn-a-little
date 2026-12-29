import { describe, expect, test } from 'vitest'
import { checkQuiz } from '@/lib/mcp/quiz'

const choice = {
  kind: 'choice',
  prompt: 'Which one?',
  options: ['This', 'That', 'Neither'],
  answer: '1',
  explanation: 'That one, because.',
  at_seconds: 12.5,
}
const short = { kind: 'short', prompt: 'Why?', answer: 'Because.', explanation: 'It follows.', at_seconds: 100 }
const problems = (questions: unknown, duration = 100) => {
  const result = checkQuiz(questions, duration)
  return result.ok ? [] : result.problems
}

test('a good quiz passes, trimmed, with a time at the very end', () => {
  expect(checkQuiz([choice, { ...short, prompt: '  Why?  ' }], 100)).toEqual({
    ok: true,
    questions: [choice, { ...short, options: null }],
  })
})

test.each<[string, object, string]>([
  ['a time beyond the end', { at_seconds: 101 }, 'at_seconds is 101, but the episode ends at 100'],
  ['a time before the beginning', { at_seconds: -1 }, 'at_seconds must be a number from 0 to 100'],
  ['a time as text', { at_seconds: '11:20' }, 'at_seconds must be a number from 0 to 100'],
  ['an answer that is no option', { answer: '3' }, 'answer must be the place of the right option'],
  ['an answer in words', { answer: 'That' }, 'answer must be the place of the right option'],
  ['an answer with a sign', { answer: '-1' }, 'answer must be the place of the right option'],
  ['no options', { options: undefined }, 'options must be a list of 2 to 5 texts'],
  ['one option', { options: ['This'] }, 'options must be a list of 2 to 5 texts'],
  ['six options', { options: ['1', '2', '3', '4', '5', '6'] }, 'options must be a list of 2 to 5 texts'],
  ['an empty option', { options: ['This', ' '] }, 'options must be a list of 2 to 5 texts'],
  ['the same option twice', { options: ['This', 'That', 'this '] }, 'two options are the same'],
  ['another kind', { kind: 'essay' }, 'kind must be "choice" or "short"'],
  ['no prompt', { prompt: ' ' }, 'prompt is missing'],
  ['a very long prompt', { prompt: 'x'.repeat(1001) }, 'prompt is longer than 1000 characters'],
  ['no explanation', { explanation: undefined }, 'explanation is missing'],
])('%s is named with the number of its question', (_, wrong, message) => {
  const found = problems([short, { ...choice, ...wrong }])
  expect(found).toHaveLength(1)
  expect(found[0]).toContain('Question 2: ')
  expect(found[0]).toContain(message)
})

describe('several things at once', () => {
  test('every problem is named, so that one more try is enough', () => {
    expect(problems([{ ...choice, answer: '9', explanation: '' }, short, 'not a question'])).toEqual([
      expect.stringContaining('Question 1: '),
      expect.stringContaining('Question 1: '),
      expect.stringContaining('Question 3: '),
    ])
  })
  test('a short question has a model answer and no options', () => {
    expect(problems([{ ...short, answer: '' }])[0]).toContain('Question 1: answer is missing')
    expect(problems([{ ...short, options: ['This', 'That'] }])[0]).toContain('Question 1: options belong to')
    expect(problems([{ ...short, options: [] }])).toEqual([])
  })
})

test.each([
  ['none', []],
  ['13', Array.from({ length: 13 }, () => short)],
  ['no list', 'questions'],
  ['nothing', undefined],
])('a quiz with %s is refused', (_, questions) => {
  expect(problems(questions)).toEqual([expect.stringContaining('1 to 12 questions')])
})
