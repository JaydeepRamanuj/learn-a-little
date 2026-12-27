import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createPerson, createSeries, must, removePerson, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'
import { button, isPlaying, openPaused, pictureAt, reaches, seconds, timeline } from './watching'

test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } })

let folder: string
let start: string
let end: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'transcript-'))
  start = makeVideo(folder, { name: 'start.mp4', seconds: 5 })
  end = makeVideo(folder, { name: 'end.mp4', seconds: 55, from: 5 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const panel = (page: Page) => page.getByRole('tabpanel', { name: 'Transcript' })
const lines = (page: Page) => panel(page).getByRole('listitem')
const now = (page: Page) => panel(page).locator('[aria-current="true"]')
const backToNow = (page: Page) => panel(page).getByRole('button', { name: 'Back to now' })
const filter = (page: Page) => page.getByRole('textbox', { name: 'Search in this transcript' })
/** Whether the line being said can be seen in the list. */
const inSight = (page: Page) =>
  now(page).evaluate((line) => {
    const list = line.closest('ul')!.parentElement!.getBoundingClientRect()
    const { top, bottom } = line.getBoundingClientRect()
    return top >= list.top - 1 && bottom <= list.bottom + 1
  })

/** A minute of video in two parts, with a line for every second. */
async function episode(person: Person, count = 59) {
  const series = await createSeries(person, 'Agents')
  const id = await addEpisode(person, series.id, 'Talk', [start, end], 'video')
  must(
    await admin.rpc('replace_transcript', {
      p_owner_id: person.id,
      p_episode_id: id,
      p_segments: Array.from({ length: count }, (_, index) => ({
        start_seconds: 1 + (index * 58) / count,
        end_seconds: 1 + ((index + 1) * 58) / count,
        text: index % 10 ? `This is line number ${index + 1}` : `Tool ${index + 1} is <b>special</b>, यह क्या है`,
      })),
    }),
  )
  return { id, slug: series.slug }
}

test('a file imported on the laptop follows the video, and tapping a line goes there, past a join too', async ({
  page: first,
  person,
}) => {
  const series = await createSeries(person, 'Agents')
  const id = await addEpisode(person, series.id, 'Talk', [start, end], 'video')
  const path = join(folder, 'talk.srt')
  writeFileSync(
    path,
    '1\n00:00:01,000 --> 00:00:02,000\nFirst\n\n2\n00:00:02,000 --> 00:00:04,000\nSecond\n\n3\n00:00:07,250 --> 00:00:09,000\nThird',
  )
  execFileSync('pnpm', ['--silent', 'transcribe', '--series', series.slug, '--srt', path], {
    env: { ...process.env, INGEST_OWNER_EMAIL: person.email },
  })
  const page = await openPaused(first, `/watch/${id}`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await expect(lines(page)).toHaveCount(3)
  await expect(now(page)).toHaveCount(0)
  await button(page, 'Play').click()
  await expect(now(page)).toContainText('First')
  await expect(now(page)).toContainText('Second')
  await button(page, 'Pause').click()

  await lines(page).filter({ hasText: 'Third' }).getByRole('button').click()
  await expect.poll(() => seconds(page)).toBeCloseTo(7.25, 0)
  await pictureAt(page, 7.25)
  await expect(now(page)).toContainText('Third')
  // The click left the keys with the player.
  await page.keyboard.press('Space')
  await isPlaying(page)
  await reaches(page, 8)
})

test('the list goes along until someone scrolls it, and comes back when asked', async ({ page: first, person }) => {
  const { id } = await episode(person)
  const page = await openPaused(first, `/watch/${id}?t=30`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await expect(now(page)).toContainText('line number 30')
  await expect.poll(() => inSight(page)).toBe(true)
  await expect(backToNow(page)).toHaveCount(0)
  // The page itself never moves.
  const top = await page.evaluate(() => scrollY)
  for (let i = 0; i < 2; i++) await button(page, 'Forward 10 seconds').click()
  await expect(now(page)).toContainText('line number 50')
  await expect.poll(() => inSight(page)).toBe(true)
  expect(await page.evaluate(() => scrollY)).toBe(top)

  const list = panel(page).getByRole('list', { name: 'Transcript' })
  await list.hover()
  await page.mouse.wheel(0, -4000)
  await expect(backToNow(page)).toBeVisible()
  await expect.poll(() => inSight(page)).toBe(false)
  await button(page, 'Play').click()
  await expect(now(page)).toContainText('line number 52', { timeout: 10_000 })
  await button(page, 'Pause').click()
  expect(await inSight(page)).toBe(false)
  await backToNow(page).click()
  await expect.poll(() => inSight(page)).toBe(true)
  await expect(backToNow(page)).toHaveCount(0)
})

test('the filter finds words in any order and says how many lines, and a line it found can be opened', async ({
  page: first,
  person,
}) => {
  const { id } = await episode(person)
  const page = await openPaused(first, `/watch/${id}?t=50`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await expect(now(page)).toContainText('line number 50')
  // The list was far down. What is found starts at its top.
  await filter(page).fill('number')
  await expect(lines(page)).toHaveCount(53)
  await expect(lines(page).first()).toBeInViewport()
  await filter(page).fill('special tool')
  await expect(lines(page)).toHaveCount(6)
  await expect(panel(page).getByRole('status')).toHaveText('6 lines')
  await expect(lines(page).first().locator('mark')).toHaveText(['Tool', 'special'])
  // What was said is words, never part of the page.
  await expect(lines(page).first()).toContainText('<b>special</b>')
  await filter(page).fill('क्या 2')
  await expect(lines(page)).toHaveCount(1)
  await lines(page).getByRole('button').click()
  await expect.poll(() => seconds(page)).toBeGreaterThan(20)
  await filter(page).fill('zebra')
  await expect(panel(page)).toContainText('No line has “zebra”')
  await panel(page).getByRole('button', { name: 'Clear the search' }).click()
  await expect(filter(page)).toBeFocused()
  await expect(lines(page)).toHaveCount(59)
  await expect.poll(() => inSight(page)).toBe(true)
})

test('the list is one stop for the Tab key, and the arrow keys move in it', async ({ page: first, person }) => {
  test.skip(test.info().project.name === 'phone', 'phones have no such keys')
  const { id } = await episode(person)
  const page = await openPaused(first, `/watch/${id}?t=10`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await filter(page).focus()
  await page.keyboard.press('Tab')
  await expect(now(page)).toBeFocused()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await expect(lines(page).nth(12).getByRole('button')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => seconds(page)).toBeCloseTo(13, 0)
  await expect(now(page)).toContainText('line number 13')
})

test('without a transcript the tab says how to make one, for this episode', async ({ page, person }) => {
  const series = await createSeries(person, 'Agents')
  await addEpisode(person, series.id, 'One', [start], 'video')
  const id = await addEpisode(person, series.id, 'Two', [start], 'video')
  await page.goto(`/watch/${id}`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await expect(panel(page)).toContainText(`pnpm transcribe --series ${series.slug} --episode 2`)
  await expect(panel(page).getByRole('button', { name: 'Copy command' })).toBeVisible()
})

test('what was said is found from any page and opened at its second, also when its episode is open', async ({
  page,
  person,
}) => {
  const { id } = await episode(person)
  const other = await createPerson('other')
  await episode(other)
  await page.goto('/')
  const look = async (query: string) => {
    await page.getByRole('button', { name: /^Search/ }).click()
    await page.getByRole('combobox', { name: 'Search' }).fill(query)
    const found = page.getByRole('dialog', { name: 'Search' })
    await expect(found.getByText('Transcripts', { exact: true })).toBeVisible()
    await expect(found.getByRole('option')).toHaveCount(1)
    await page.keyboard.press('Enter')
  }
  await look('line number 44')
  await expect(page).toHaveURL(new RegExp(`/watch/${id}`))
  await isPlaying(page)
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(43)
  expect(await seconds(page)).toBeLessThan(47)
  await look('line number 23')
  await expect.poll(async () => Math.abs((await seconds(page)) - 23)).toBeLessThan(2)
  await removePerson(other)
})

test('the lines of a long talk scroll and change without holding up the page', async ({ page: first, person }) => {
  // As many as two hours of talking give.
  const { id } = await episode(person, 1500)
  const page = await openPaused(first, `/watch/${id}`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await expect(lines(page)).toHaveCount(1500)
  await page.evaluate(() => {
    const seen = Object.assign(window, { longest: 0 })
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) seen.longest = Math.max(seen.longest, duration)
    }).observe({ type: 'longtask' })
  })
  await button(page, 'Play').click()
  await timeline(page).focus()
  await page.keyboard.press('ArrowRight')
  await reaches(page, 13)
  await expect.poll(() => inSight(page)).toBe(true)
  // A quarter of a second would be felt.
  expect(await page.evaluate(() => (window as unknown as { longest: number }).longest)).toBeLessThan(250)
})

test('the last line can be pressed without ending the episode, also when it was said at the very end', async ({
  page: first,
  person,
}) => {
  const { id } = await episode(person, 5)
  const { duration_seconds } = must(await admin.from('episodes').select('duration_seconds').eq('id', id).single())
  must(
    await admin
      .from('transcript_segments')
      .insert({
        owner_id: person.id,
        episode_id: id,
        start_seconds: duration_seconds,
        end_seconds: duration_seconds,
        text: 'Goodbye',
      })
      .select(),
  )
  const page = await openPaused(first, `/watch/${id}`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await lines(page).filter({ hasText: 'Goodbye' }).getByRole('button').click()
  await expect.poll(() => seconds(page)).toBeGreaterThan(duration_seconds - 2)
  expect(await seconds(page)).toBeLessThan(duration_seconds)
  await expect(page.getByText('What did you learn?')).toBeHidden()
})
