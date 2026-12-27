import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'
import { button, isPlaying, openPaused, reaches, seconds } from './watching'

test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } })

let folder: string
let short: string
let long: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'recap-'))
  short = makeVideo(folder, { name: 'short.mp4', seconds: 3 })
  long = makeVideo(folder, { name: 'long.mp4', seconds: 60 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function series(person: Person, files: string[]) {
  const made = await createSeries(person, 'Agents')
  const ids: string[] = []
  for (const [index, file] of files.entries())
    ids.push(await addEpisode(person, made.id, `Part ${index + 1}`, [file], 'video'))
  return ids
}
const recaps = async (episodeId: string) =>
  must(await admin.from('notes').select('body_md, at_seconds').eq('episode_id', episodeId).eq('kind', 'recap'))
const dialog = (page: Page) => page.getByRole('dialog', { name: 'What did you learn?' })
const words = (page: Page) => page.getByRole('textbox', { name: 'What you learned' })
/** With a click, because without one the browser may not play. */
async function start(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  await isPlaying(page)
}
const last = (page: Page) => page.getByRole('region', { name: 'Your last recap' })

test('at the end it asks what was learned, then counts down, and the next episode begins with the answer', async ({
  page,
  person,
}) => {
  const [one, two] = await series(person, [short, long])
  await start(page)
  await expect(last(page)).toHaveCount(0)
  await expect(words(page)).toBeFocused({ timeout: 15_000 })
  // Longer than the countdown: nothing starts while someone is writing.
  await page.keyboard.type('A tool has a **name**')
  await page.waitForTimeout(6000)
  await expect(page).toHaveURL(`/watch/${one}`)
  await expect(page.getByText(/^Starts in/)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await page.keyboard.type('and m, n and f are letters')
  await dialog(page).getByRole('button', { name: 'Save and continue' }).click()
  await expect(page.getByText(/^Starts in \d$/)).toBeVisible()
  await expect(page).toHaveURL(`/watch/${two}`, { timeout: 10_000 })
  await isPlaying(page)
  expect(await recaps(one!)).toEqual([
    { body_md: 'A tool has a **name**\nand m, n and f are letters', at_seconds: expect.closeTo(3, 0) },
  ])
  await expect(last(page)).toContainText('What you learned in “Part 1”')
  await expect(last(page).locator('strong')).toHaveText('name')

  await page.getByRole('button', { name: 'Hide your last recap' }).click()
  await expect(last(page)).toHaveCount(0)
  await page.reload()
  await expect(last(page)).toBeVisible()
})

test('asking again changes the recap that is there, and emptying it changes nothing', async ({
  page: first,
  person,
}) => {
  const [one] = await series(person, [long])
  must(
    await person.client
      .from('notes')
      .insert({ episode_id: one!, kind: 'recap', at_seconds: 60, body_md: 'Before' })
      .select(),
  )
  const page = await openPaused(first, `/watch/${one}`)
  await button(page, 'Finish episode').click()
  await expect(words(page)).toHaveValue('Before')
  await words(page).fill('After')
  await dialog(page).getByRole('button', { name: 'Save and continue' }).click()
  await expect.poll(() => recaps(one!)).toMatchObject([{ body_md: 'After' }])
  const row = page.getByRole('tabpanel', { name: 'Notes' }).getByRole('listitem')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Recap')

  // Its time is the end. Going there doesn't finish the episode, or ask, once more.
  await button(page, 'Mark as not finished').click()
  await row.getByRole('button', { name: 'Go to 1:00' }).click()
  await expect.poll(() => seconds(page)).toBeGreaterThan(50)
  await button(page, 'Finish episode').click()
  await words(page).fill('  ')
  await dialog(page).getByRole('button', { name: 'Save and continue' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(row).toContainText('After')
  expect(await recaps(one!)).toMatchObject([{ body_md: 'After' }])
})

test('a slip or a reload doesn’t lose what was typed, and skipping saves nothing', async ({ page: first, person }) => {
  const [one] = await series(person, [long, long])
  const page = await openPaused(first, `/watch/${one}`)
  await button(page, 'Finish episode').click()
  await words(page).fill('Half a thou')
  await page.keyboard.press('Escape')
  await expect(words(page)).toHaveValue('Half a thou')
  await page.reload()
  await button(page, 'Mark as not finished').click()
  await button(page, 'Finish episode').click()
  await expect(words(page)).toHaveValue('Half a thou')
  await page.keyboard.press('Escape')
  await expect(words(page)).toHaveValue('Half a thou')
  await dialog(page).getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByText(/^Starts in \d$/)).toBeVisible()
  await button(page, 'Cancel').click()
  // The keys belong to the player again.
  await page.keyboard.press('n')
  await expect(page.getByRole('textbox', { name: 'New note' })).toBeFocused()
  expect(await recaps(one!)).toEqual([])
  // With nothing typed, Escape is skipping too.
  await page.keyboard.press('Escape')
  await button(page, 'Mark as not finished').click()
  await button(page, 'Finish episode').click()
  await expect(words(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(page.getByText(/^Starts in \d$/)).toBeVisible()
})

test('someone in the middle of a note finishes that first', async ({ page, person }) => {
  const [one, two] = await series(person, [short, long])
  await start(page)
  await reaches(page, 0.3)
  const note = page.getByRole('textbox', { name: 'New note' })
  await note.fill('Not done')
  await expect(page.getByText('Next episode', { exact: true })).toBeVisible({ timeout: 15_000 })
  // Neither the question nor the next episode comes while typing.
  await page.waitForTimeout(6000)
  await expect(page).toHaveURL(`/watch/${one}`)
  await expect(dialog(page)).toHaveCount(0)
  await expect(note).toBeFocused()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(words(page)).toBeFocused()
  await dialog(page).getByRole('button', { name: 'Skip' }).click()
  await button(page, 'Play now').click()
  await expect(page).toHaveURL(`/watch/${two}`)
})
