import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { expect, type Page } from '@playwright/test'
import { newToken } from '@/lib/mcp/token'
import { admin, createEpisode, createSeries, must, type Person } from '../db/helpers'
import { test } from './library-person'
import { smallest } from './sizes'

// Wherever it is noon now, so that no test runs into midnight. The server's clock can't be stopped: signing in needs it.
// Rules about dates have tests with a fixed clock in tests/unit/review.test.ts and tests/db/review.test.ts.
const ahead = 12 - new Date().getUTCHours()
const NOON = `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`
test.use({ timezoneId: NOON })
test.beforeEach(async ({ person }) => {
  must(await admin.from('user_settings').upsert({ owner_id: person.id, timezone: NOON }).select())
})

/** The same as letting time pass: what is waiting is due that many days sooner. */
async function daysPass(person: Person, days: number) {
  const rows = must(await admin.from('review_items').select('id, due_on').eq('owner_id', person.id))
  for (const { id, due_on } of rows) {
    const sooner = new Date(Date.parse(due_on) - days * 86_400_000).toISOString().slice(0, 10)
    must(await admin.from('review_items').update({ due_on: sooner }).eq('id', id).select())
  }
}
const choice = (prompt: string) => ({
  kind: 'choice',
  prompt,
  options: ['It forgets', 'It keeps what mattered', 'It asks again', 'It stops'],
  answer: '1',
  explanation: 'What mattered is written down before the window is full.',
  at_seconds: 680,
})
const short = (prompt: string) => ({
  kind: 'short',
  prompt,
  options: null,
  answer: 'Because the window has an end.',
  explanation: 'Everything has to fit in the window, and older words fall out.',
  at_seconds: 20,
})
async function library(person: Person, questions: object[] = []) {
  const series = await createSeries(person, 'Agents')
  const episode = await createEpisode(person, series.id, [900], 'Memory')
  if (questions.length)
    must(
      await admin.rpc('save_quiz', {
        p_owner_id: person.id,
        p_episode_id: episode,
        p_questions: questions as never,
      }),
    )
  return episode
}
const main = (page: Page) => page.getByRole('main')
const press = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name }).click()
const asks = (page: Page, prompt: string) =>
  expect(page.getByRole('heading', { level: 1, name: prompt, exact: true })).toBeVisible()
const result = (page: Page) => main(page).getByRole('status').filter({ hasText: 'days' })
const reviewLink = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Review' })
const options = (page: Page) => main(page).getByRole('list').first().getByRole('button').allTextContents()

test('a quiz that Claude saved: missed today, it comes back tomorrow, and then after a week', async ({
  page,
  person,
}) => {
  test.setTimeout(60_000)
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  const episode = await library(person)
  const { token, row } = newToken()
  must(
    await admin
      .from('mcp_tokens')
      .insert({ owner_id: person.id, name: 'Test', ...row })
      .select(),
  )
  const claude = new Client({ name: 'test', version: '1.0.0' })
  await claude.connect(
    new StreamableHTTPClientTransport(new URL('/api/mcp', page.url()), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  )
  const { options: list, ...rest } = short('Why does it need notes?')
  expect(list).toBeNull()
  await claude.callTool({
    name: 'save_quiz',
    arguments: { episode_id: episode, questions: [choice('What does it do when the window is full?'), rest] },
  })
  await claude.close()

  await page.goto(`/watch/${episode}`)
  await expect(main(page)).toContainText('2 questions')
  await main(page).getByRole('link', { name: 'Take the quiz' }).click()
  await asks(page, 'What does it do when the window is full?')
  await expect(page.getByRole('img', { name: 'Question 1 of 2' })).toBeVisible()
  await press(page, 'It forgets')
  await expect(result(page)).toContainText('Not this time')
  await expect(result(page)).toContainText('What mattered is written down')
  await expect(result(page)).toContainText('Comes back tomorrow.')
  await expect(result(page).locator('[aria-current=step]')).toHaveText('1 day')
  await expect(main(page).getByRole('button', { name: /^It keeps what mattered\s*, the right answer$/ })).toBeDisabled()
  await expect(main(page).getByRole('link', { name: 'Watch 11:20' })).toHaveAttribute('href', `/watch/${episode}?t=680`)

  await press(page, 'Next question')
  await asks(page, 'Why does it need notes?')
  await main(page).getByRole('textbox', { name: 'Your answer' }).fill('It would run out of room')
  await expect(main(page)).not.toContainText('Because the window has an end.')
  await press(page, 'Show a good answer')
  await expect(main(page)).toContainText('It would run out of room')
  await expect(main(page)).toContainText('Because the window has an end.')
  await press(page, 'I had it')
  await expect(main(page)).toContainText('You knew it, so it won’t come back for review.')
  await press(page, 'Finish')
  await asks(page, 'That was the quiz')
  await expect(main(page)).toContainText('You got 1 of 2 right. 1 comes back tomorrow.')
  expect(
    must(await person.client.from('attempts').select('response, is_correct').order('created_at')).map(
      ({ response, is_correct }) => [response, is_correct],
    ),
  ).toEqual([
    ['0', false],
    ['It would run out of room', true],
  ])

  // Today there is nothing to do.
  await reviewLink(page).click()
  await expect(main(page)).toContainText('Nothing due today. The next question comes back tomorrow.')
  await expect(reviewLink(page)).toHaveAccessibleName('Review')

  await daysPass(person, 1)
  await page.goto('/')
  const due = page.getByRole('region', { name: 'Due for review' })
  await expect(due.getByRole('listitem')).toHaveCount(1)
  await expect(due).toContainText('What does it do when the window is full?')
  await expect(reviewLink(page)).toHaveAccessibleName(/^Review\s*, 1 due$/)
  await due.getByRole('link', { name: 'Start review' }).click()
  await asks(page, 'What does it do when the window is full?')
  await press(page, 'It keeps what mattered')
  await expect(result(page)).toContainText('Right')
  await expect(result(page)).toContainText('Comes back in 7 days.')
  await expect(result(page).locator('[aria-current=step]')).toHaveText('7 days')
  await expect(reviewLink(page)).toHaveAccessibleName('Review')
  await press(page, 'Finish')
  await asks(page, 'Done for today')
  await expect(main(page)).toContainText('You got 1 of 1 right. It comes back in 7 days.')

  await main(page).getByRole('link', { name: 'Back to library' }).click()
  await expect(due).toContainText('Nothing due today. The next question comes back in 7 days.')
  await daysPass(person, 6)
  await page.goto('/review')
  await expect(main(page)).toContainText('The next question comes back tomorrow.')
  await daysPass(person, 1)
  await page.reload()
  await asks(page, 'What does it do when the window is full?')
  expect(problems.filter((text) => !text.includes('404'))).toEqual([])
})

test('leaving halfway keeps the answers, and the quiz goes on from there', async ({ page, person }) => {
  const episode = await library(person, [choice('One?'), choice('Two?'), choice('Three?')])
  await page.goto(`/quiz/${episode}`)
  await press(page, 'It stops')
  await expect(result(page)).toContainText('Not this time')
  await main(page).getByRole('link', { name: 'Watch 11:20' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Memory' })).toBeVisible()
  await expect(main(page)).toContainText('1 of 3 answered')
  await main(page).getByRole('link', { name: 'Go on with the quiz' }).click()
  await asks(page, 'Two?')
  await expect(page.getByRole('img', { name: 'Question 2 of 3' })).toBeVisible()
  await press(page, 'It keeps what mattered')
  await press(page, 'Next question')
  await press(page, 'It keeps what mattered')
  await press(page, 'Finish')
  await expect(main(page)).toContainText('You got 2 of 3 right. 1 comes back tomorrow.')
  await press(page, 'Go through them again')
  await asks(page, 'One?')
  await expect(page.getByRole('img', { name: 'Question 1 of 3' })).toBeVisible()
  await press(page, 'It keeps what mattered')
  // Known today, but the question is only due tomorrow.
  await expect(result(page)).toContainText('Comes back tomorrow.')
  await main(page).getByRole('link', { name: 'Back to the episode' }).click()
  await expect(main(page)).toContainText('3 of 3 right last time')
  await expect(main(page).getByRole('link', { name: 'Take the quiz again' })).toBeVisible()
})

test('options change places from one attempt to the next, but not while someone answers', async ({ page, person }) => {
  const episode = await library(person, [choice('One?')])
  const seen = new Set<string>()
  // One order twelve times in a row happens once in 24^11.
  for (let visit = 0; visit < 12 && seen.size < 2; visit++) {
    await page.goto(`/quiz/${episode}`)
    // The page comes in pieces, and `options` doesn't wait.
    await expect(main(page).getByRole('button', { name: 'It keeps what mattered' })).toBeVisible()
    seen.add((await options(page)).join('|'))
  }
  expect(seen.size).toBe(2)
  const before = await options(page)
  await press(page, 'It asks again')
  await expect(result(page)).toBeVisible()
  expect((await options(page)).map((text) => text.replace(/, (the right|your) answer/, ''))).toEqual(before)
})

test('the same question in two tabs: both answers count, and it moves one step', async ({ page, person }) => {
  await library(person, [choice('One?')])
  const id = must(await admin.from('questions').select('id').eq('owner_id', person.id).single()).id
  must(
    await admin
      .from('review_items')
      .insert({ owner_id: person.id, question_id: id, step: 1, due_on: '2026-01-06' })
      .select(),
  )
  const other = await page.context().newPage()
  await Promise.all([page.goto('/review'), other.goto('/review')])
  await press(page, 'It keeps what mattered')
  await expect(result(page)).toContainText('Comes back in 7 days.')
  await press(other, 'It keeps what mattered')
  await expect(result(other)).toContainText('Comes back in 7 days.')
  expect(must(await admin.from('attempts').select('id').eq('question_id', id))).toHaveLength(2)
  expect(must(await admin.from('review_items').select('step').eq('question_id', id))).toEqual([{ step: 7 }])
})

test('it all works with the keyboard, and an answer that was not saved can be given again', async ({
  page,
  person,
}) => {
  const episode = await library(person, [choice('One?'), short('Two?')])
  await page.goto(`/quiz/${episode}`)
  const right = main(page).getByRole('button', { name: 'It keeps what mattered' })
  await page.route('**/quiz/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()))
  await right.focus()
  await page.keyboard.press('Enter')
  await expect(main(page).getByRole('alert')).toContainText("Couldn't reach Learn-a-little")
  await page.unroute('**/quiz/**')
  await expect(right).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(main(page).getByRole('button', { name: 'Next question' })).toBeFocused()
  await expect(main(page).getByRole('alert')).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Two?' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.type('Hm')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'A good answer' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(main(page).getByRole('button', { name: 'Not quite' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(main(page).getByRole('button', { name: 'Finish' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'That was the quiz' })).toBeFocused()
  expect(must(await admin.from('attempts').select('id').eq('owner_id', person.id))).toHaveLength(2)
})

test('long and Devanagari questions fit the screen, twelve of them, and every control a thumb', async ({
  page,
  person,
}) => {
  const words = 'जब खिड़की भर जाती है तो सबसे पहले क्या छूटता है और क्यों '
  const long = { ...choice(words.repeat(12).trim()), options: [words.repeat(5), 'x'.repeat(300), 'It stops'] }
  const episode = await library(person, [long, ...Array.from({ length: 11 }, (_, n) => short(`Question ${n}?`))])
  await page.goto(`/quiz/${episode}`)
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const sizes = await main(page)
      .locator('button:visible, a:visible, textarea:visible')
      .evaluateAll((all) =>
        all.map((one) => Math.min((one as HTMLElement).offsetWidth, (one as HTMLElement).offsetHeight)),
      )
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(smallest(test.info().project.name))
  }
  await fits()
  await press(page, 'It stops')
  await expect(result(page)).toBeVisible()
  await fits()
  await press(page, 'Next question')
  await fits()
  await press(page, 'Show a good answer')
  await fits()
})

test('after a long break the questions come in rounds that fit the screen', async ({ page, person }) => {
  const episode = await library(person)
  const common = {
    owner_id: person.id,
    episode_id: episode,
    kind: 'short',
    answer: 'A',
    explanation: 'E',
    at_seconds: 1,
  }
  const made = must(
    await admin
      .from('questions')
      .insert(Array.from({ length: 101 }, (_, position) => ({ ...common, prompt: `Question ${position}?`, position })))
      .select('id'),
  )
  must(
    await admin
      .from('review_items')
      .insert(made.map(({ id }) => ({ owner_id: person.id, question_id: id, step: 1, due_on: '2026-01-06' })))
      .select(),
  )
  await page.goto('/review')
  await expect(page.getByRole('img', { name: 'Question 1 of 20' })).toBeVisible()
  await expect(reviewLink(page)).toHaveAccessibleName(/101 due/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  for (let question = 1; question <= 20; question++) {
    await expect(page.getByRole('img', { name: `Question ${question} of 20` })).toBeVisible()
    await press(page, 'Show a good answer')
    await press(page, 'I had it')
    await press(page, question < 20 ? 'Next question' : 'Finish')
  }
  await asks(page, 'This round is done')
  await press(page, 'Go on with 81 more')
  await expect(page.getByRole('img', { name: 'Question 1 of 20' })).toBeVisible()
})

test('left open overnight, the app says in the morning what is due', async ({ page, person }) => {
  await page.clock.install()
  await library(person, [choice('One?')])
  const id = must(await admin.from('questions').select('id').eq('owner_id', person.id).single()).id
  await page.goto('/review')
  await expect(main(page)).toContainText('Nothing to review.')
  must(
    await admin
      .from('review_items')
      .insert({ owner_id: person.id, question_id: id, step: 1, due_on: '2026-01-06' })
      .select(),
  )
  const wake = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.clock.fastForward('24:00:00')
  await wake()
  await asks(page, 'One?')
  await expect(reviewLink(page)).toHaveAccessibleName(/1 due/)
})

test('without a quiz, the page says how to get one, and someone else’s quiz isn’t there', async ({ page, person }) => {
  const episode = await library(person)
  await page.goto(`/watch/${episode}`)
  await expect(main(page).getByRole('button', { name: 'Finish episode' })).toBeVisible()
  await expect(main(page).getByRole('link', { name: /quiz/ })).toHaveCount(0)
  await page.goto(`/quiz/${episode}`)
  await asks(page, 'No quiz yet')
  await page.goto('/quiz/00000000-0000-4000-8000-000000000000')
  await expect(page.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible()
})
