import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import type { Answer } from '@/lib/ask'
import type { Result } from '@/server/result'
import { admin, createEpisode, createGuest, createSeries, must, removePerson, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { readyForQuestions } from '../helpers/ready'
import { addEpisode, signIn, takenOver, test } from './library-person'
import { seconds } from './watching'
import { smallest } from './sizes'

let folder: string
let video: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'ask-'))
  video = makeVideo(folder, { name: 'talk.mp4', seconds: 30 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const pane = (page: Page) => page.getByRole('tabpanel', { name: 'Ask' })
const box = (page: Page) => pane(page).getByRole('textbox', { name: 'Ask about this series' })
const press = (page: Page) => pane(page).getByRole('button', { name: 'Ask', exact: true })
const moments = (page: Page) => pane(page).getByRole('list', { name: 'Where this comes from' }).getByRole('link')
/**
 * Right after loading, a press can come before React has taken the page over, and be lost. And once it has, the tab list
 * scrolls its chosen tab into view when it has counted its tabs; on a phone the Ask tab sticks out past the edge, and a
 * press in that moment begins on Ask and ends on Materials. Counted, one tab can be reached with Tab.
 */
async function openTab(page: Page) {
  await takenOver(page)
  await expect(page.getByRole('tablist').locator('[role="tab"][tabindex="0"]')).toHaveCount(1)
  await page.getByRole('tab', { name: 'Ask' }).click()
}

/** Two episodes that can be asked about. */
async function talks(person: Person) {
  const series = await createSeries(person, 'Agents')
  const one = await addEpisode(person, series.id, 'Tools', [video], 'video')
  const two = await addEpisode(person, series.id, 'Memory', [video], 'video')
  await readyForQuestions(person.id, one, [[3, 0, 'Tools are functions']])
  await readyForQuestions(person.id, two, [[21, 0, 'Memory keeps things']])
  return { one, two, slug: series.slug, id: series.id }
}
/** What the server would say, which asks Google. Its own tests are in tests/db/ask.test.ts. */
async function server(page: Page, answer: (question: string) => Result<Answer> | Promise<Result<Answer>>) {
  const asked: unknown[] = []
  await page.route('/api/ask', async (route) => {
    const body = route.request().postDataJSON() as { question: string }
    asked.push(body)
    await route.fulfill({ json: await answer(body.question) })
  })
  return asked
}

test('an answer shows where it comes from, and opens there', async ({ page, person }) => {
  const { one, two, slug, id } = await talks(person)
  let give = () => {}
  const waits = new Promise<void>((resolve) => (give = resolve))
  const asked = await server(page, async () => {
    await waits
    return {
      ok: true,
      data: {
        text: 'It keeps things.\n\nThat is all <b>it</b> does.',
        moments: [
          { episodeId: two, at: 21 },
          { episodeId: one, at: 3 },
        ],
      },
    }
  })
  await page.goto(`/series/${slug}`)
  await openTab(page)
  await expect(pane(page)).toContainText('Answers come only from this series')
  await box(page).fill('  What is memory? ')
  await box(page).press('Enter')
  await expect(pane(page)).toContainText('Looking through the series')
  // Asking twice, and looking at something else meanwhile.
  await box(page).press('Enter')
  await page.getByRole('tab', { name: /^Notes/ }).click()
  give()
  await openTab(page)
  await expect(pane(page)).toContainText('That is all <b>it</b> does.')
  expect(asked).toEqual([{ seriesId: id, question: 'What is memory?' }])
  await expect(box(page)).toHaveValue('')
  await expect(moments(page)).toHaveText(['Episode 2, 0:21', 'Episode 1, 0:03'])

  await moments(page).first().click()
  await expect(page).toHaveURL(new RegExp(`/watch/${two}`))
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(21)
  expect(await seconds(page)).toBeLessThan(26)

  // Still there on this device.
  await page.goto(`/series/${slug}`)
  await openTab(page)
  await expect(pane(page)).toContainText('What is memory?')
  await expect(moments(page)).toHaveCount(2)
})

test('what the series doesn’t cover is said, and what went wrong leaves the question in the box', async ({
  page,
  person,
}) => {
  const { one, slug } = await talks(person)
  await server(page, (question) =>
    question === 'Capital of France?'
      ? { ok: true, data: { text: '', moments: [] } }
      : question === 'Too often?'
        ? { ok: false, message: 'Google’s free limit is reached for now.' }
        : { ok: true, data: { text: 'Functions.', moments: [{ episodeId: one, at: 3 }] } },
  )
  await page.goto(`/series/${slug}`)
  await openTab(page)
  // Nothing is sent without a question.
  await box(page).press('Enter')
  await expect(press(page)).toBeDisabled()
  await expect(pane(page)).toContainText('Answers come only from this series')
  await box(page).fill('Capital of France?')
  await press(page).click()
  await expect(pane(page)).toContainText('This series doesn’t cover that')
  await expect(moments(page)).toHaveCount(0)

  await box(page).fill('Too often?')
  await press(page).click()
  await expect(pane(page).getByRole('alert')).toContainText('free limit')
  await expect(box(page)).toHaveValue('Too often?')

  await box(page).fill('What are tools?')
  await press(page).click()
  await expect(moments(page)).toHaveCount(1)
  await expect(pane(page).getByRole('alert')).toHaveCount(0)
  const before = pane(page).getByRole('region', { name: 'Asked before' })
  await expect(before.getByRole('button')).toHaveText(['Capital of France?'])
  await before.getByRole('button', { name: 'Capital of France?' }).click()
  await expect(pane(page)).toContainText('This series doesn’t cover that')
  await expect(before.getByRole('button')).toHaveText(['What are tools?'])

  await pane(page).getByRole('button', { name: 'Forget them' }).click()
  await expect(before).toHaveCount(0)
  await page.reload()
  await openTab(page)
  await expect(pane(page)).toContainText('Answers come only from this series')
})

test('the answer of an episode that was deleted since is gone with it', async ({ page, person }) => {
  const { one, slug } = await talks(person)
  await server(page, () => ({ ok: true, data: { text: 'Functions.', moments: [{ episodeId: one, at: 3 }] } }))
  await page.goto(`/series/${slug}`)
  await openTab(page)
  await box(page).fill('What are tools?')
  await press(page).click()
  await expect(moments(page)).toHaveCount(1)
  must(await person.client.from('episodes').delete().eq('id', one).select('id'))
  await page.reload()
  await openTab(page)
  await expect(box(page)).toBeVisible()
  await expect(pane(page)).not.toContainText('Functions.')
})

test('a lost connection is said, and leaves the question in the box', async ({ page, person }) => {
  const { slug } = await talks(person)
  await page.route('/api/ask', (route) => route.abort())
  await page.goto(`/series/${slug}`)
  await openTab(page)
  await box(page).fill('Why?')
  await press(page).click()
  await expect(pane(page).getByRole('alert')).toContainText('Check your connection')
  await expect(box(page)).toHaveValue('Why?')
})

test('the tab says what is missing before one can ask, and what is left out', async ({ page, person }) => {
  const series = await createSeries(person, 'Agents')
  await page.goto(`/series/${series.slug}`)
  await openTab(page)
  await expect(pane(page)).toContainText('Add episodes first')

  const one = await createEpisode(person, series.id, [60], 'One')
  const two = await createEpisode(person, series.id, [60], 'Two')
  const again = async () => {
    await page.reload()
    await openTab(page)
  }
  await again()
  await expect(pane(page)).toContainText('there are none yet')
  await expect(pane(page)).toContainText(`pnpm transcribe --series ${series.slug}`)
  await expect(box(page)).toHaveCount(0)

  for (const id of [one, two])
    must(
      await admin.rpc('replace_transcript', {
        p_owner_id: person.id,
        p_episode_id: id,
        p_segments: [{ start_seconds: 1, end_seconds: 2, text: 'A line' }],
      }),
    )
  await again()
  await expect(pane(page)).toContainText(`pnpm embed --series ${series.slug}`)
  await expect(box(page)).toHaveCount(0)

  await readyForQuestions(person.id, one, [[1, 0, 'A line']])
  await again()
  await expect(pane(page)).toContainText('1 of 2 transcripts aren’t ready')
  await expect(pane(page).getByRole('button', { name: 'Prepare for questions' })).toBeVisible()
  await expect(box(page)).toBeVisible()
})

test('someone who may ask, but doesn’t run the app, is shown buttons and never a command', async ({ page }) => {
  const guest = await createGuest('asker')
  try {
    must(await admin.from('profiles').update({ can_ask: true }).eq('owner_id', guest.id).select())
    const series = await createSeries(guest, 'Agents')
    const one = await createEpisode(guest, series.id, [60], 'One')
    await createEpisode(guest, series.id, [60], 'Two')
    must(
      await admin.rpc('replace_transcript', {
        p_owner_id: guest.id,
        p_episode_id: one,
        p_segments: [{ start_seconds: 1, end_seconds: 2, text: 'A line' }],
      }),
    )
    await page.context().clearCookies()
    await signIn(page, guest)
    await page.goto(`/series/${series.slug}`)
    await openTab(page)
    await expect(pane(page)).toContainText('1 of 2 episodes have no transcript yet')
    await expect(pane(page)).toContainText('Add one in the Transcript tab of each episode.')
    await expect(pane(page)).toContainText('The transcripts aren’t ready for questions yet.')
    await expect(pane(page)).not.toContainText('pnpm')
    // The test's server has no real key, so Google refuses, or can't be reached; either way the person hears why.
    await pane(page).getByRole('button', { name: 'Prepare for questions' }).click()
    await expect(pane(page).getByRole('alert')).toBeVisible({ timeout: 70_000 })
  } finally {
    await removePerson(guest)
  }
})

test('long and Devanagari questions and answers fit the screen, and every control a thumb', async ({
  page,
  person,
}) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  const { one, two, slug } = await talks(person)
  await server(page, () => ({
    ok: true,
    data: {
      text: `मॉडल को क्षमता चाहिए। ${'averylongwordwithoutanyspace'.repeat(8)}`,
      moments: [one, two, one, two].map((episodeId, index) => ({ episodeId, at: 3 + index })),
    },
  }))
  await page.goto(`/series/${slug}`)
  await openTab(page)
  for (const question of ['मेमोरी क्या है और यह कैसे काम करती है?', 'x'.repeat(300)]) {
    await box(page).fill(question)
    await press(page).click()
    await expect(box(page)).toHaveValue('')
  }
  await expect(moments(page)).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  const least = smallest(test.info().project.name)
  const small = await pane(page)
    .locator('a, button, input')
    .evaluateAll((all) =>
      all.map((one) => {
        const { offsetWidth, offsetHeight } = one as HTMLElement
        return Math.min(offsetWidth, offsetHeight)
      }),
    )
  expect(small.filter((size) => size > 0 && size < least)).toEqual([])
  expect(problems).toEqual([])
})
