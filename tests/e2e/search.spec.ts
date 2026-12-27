import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'
import { button, isPlaying, pictureAt, seconds } from './watching'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
let start: string
let end: string
let long: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'search-'))
  // Together one episode of 9 seconds.
  start = makeVideo(folder, { name: 'start.mp4', seconds: 5 })
  end = makeVideo(folder, { name: 'end.mp4', seconds: 4, from: 5 })
  long = makeVideo(folder, { name: 'long.mp4', seconds: 40 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function library(person: Person) {
  const series = await createSeries(person, 'Agents')
  const tools = await addEpisode(person, series.id, 'Tools and calls', [long], 'video')
  const memory = await addEpisode(person, series.id, 'Memory', [start, end], 'video')
  for (const [episode_id, at_seconds, body_md] of [
    [tools, 30, 'A **tool** is a function that a model may call'],
    [memory, 6.5, 'मॉडल को क्षमता चाहिए'],
    [memory, 2, 'Long term: a vector store'],
  ] as const)
    must(await person.client.from('notes').insert({ episode_id, at_seconds, body_md }).select('id'))
  return { series, tools, memory }
}
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Search' })
const box = (page: Page) => dialog(page).getByRole('combobox', { name: 'Search' })
const results = (page: Page) => dialog(page).getByRole('option')
const openByHand = (page: Page) => page.getByRole('button', { name: /^Search/ }).click()

test('"/" opens it on every page, and is only a letter where someone writes', async ({ page, person }, info) => {
  test.skip(info.project.name === 'phone', 'A phone has no such key')
  const { series, tools } = await library(person)
  for (const address of ['/', `/series/${series.slug}`, `/watch/${tools}`, '/settings']) {
    await page.goto(address)
    await expect(page.getByRole('heading', { level: 1 })).toBeAttached()
    await expect(async () => {
      await page.keyboard.press('/')
      await expect(box(page)).toBeFocused({ timeout: 500 })
    }).toPass()
    await expect(box(page)).toHaveValue('')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
  }
  await page.goto(`/watch/${tools}`)
  await isPlaying(page)
  await page.keyboard.press('n')
  await page.keyboard.type('and/or')
  await expect(page.getByRole('textbox', { name: 'New note' })).toHaveValue('and/or')
  await expect(dialog(page)).toBeHidden()
})

test('the keys of the player rest while someone searches', async ({ page, person }, info) => {
  test.skip(info.project.name === 'phone', 'A phone has no keys')
  const { tools } = await library(person)
  await page.goto(`/watch/${tools}`)
  await isPlaying(page)
  await page.keyboard.press('/')
  await page.keyboard.type('m n f ?')
  await expect(box(page)).toHaveValue('m n f ?')
  await page.keyboard.press('Escape')
  await isPlaying(page)
  await expect(page.getByRole('tab', { name: 'Unclear' })).not.toContainText('1')
})

test('an empty box shows the latest notes, and a word opens its note at its moment', async ({ page, person }) => {
  const { memory } = await library(person)
  await page.reload()
  await openByHand(page)
  await expect(dialog(page).getByText('Recent notes')).toBeVisible()
  await expect(results(page)).toHaveCount(3)
  await expect(results(page).first()).toContainText('Long term')

  await box(page).fill('क्षम मॉडल')
  await expect(dialog(page).getByText('Nothing found for “क्षम मॉडल”. Try a shorter word.')).toBeVisible()
  await box(page).fill('मॉडल क्षम')
  await expect(results(page)).toHaveCount(1)
  await expect(results(page).locator('mark')).toHaveText(['मॉडल', 'क्षम'])
  await expect(results(page)).toContainText('0:06')
  await expect(results(page)).toContainText('Memory')
  // The moment lies in the second file of the episode.
  await results(page).click()
  await expect(page).toHaveURL(new RegExp(`/watch/${memory}`))
  await expect(dialog(page)).toBeHidden()
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(6.4)
  await button(page, 'Pause').click()
  await pictureAt(page, await seconds(page))
})

test('with the arrow keys and Enter, from one episode into another and within the one that is open', async ({
  page,
  person,
}) => {
  const { tools, memory } = await library(person)
  await page.goto(`/watch/${memory}`)
  await isPlaying(page)
  await button(page, 'Pause').click()
  await openByHand(page)
  await box(page).fill('to')
  // An episode and a note, with the first one ready to be opened. "store" doesn't begin with "to".
  await expect(results(page)).toHaveCount(2)
  await expect(dialog(page).getByRole('group', { name: 'Episodes' }).getByRole('option')).toHaveCount(1)
  await expect(dialog(page).getByRole('group', { name: 'Notes' }).getByRole('option')).toHaveCount(1)
  await expect(results(page).nth(0)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(results(page).nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/watch/${tools}`))
  await expect(page.getByRole('heading', { level: 1, name: 'Tools and calls' })).toBeVisible()
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(29.9)

  // Now the same note again, after going somewhere else in the same episode.
  await button(page, 'Pause').click()
  await page.getByRole('slider', { name: 'Position' }).focus()
  await page.keyboard.press('Home')
  await expect.poll(() => seconds(page)).toBeLessThan(1)
  await openByHand(page)
  await box(page).fill('function')
  await expect(results(page)).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeHidden()
  await expect.poll(() => seconds(page)).toBeCloseTo(30, 0)
  // The keys belong to the player again, not to the button that opened the search.
  await page.keyboard.press('Space')
  await isPlaying(page)
  await expect(dialog(page)).toBeHidden()
})

test('a note from the very end of the open episode shows that moment, and does not finish it', async ({
  page,
  person,
}) => {
  const { memory } = await library(person)
  must(await person.client.from('notes').insert({ episode_id: memory, at_seconds: 9, body_md: 'finale' }).select('id'))
  await page.goto(`/watch/${memory}`)
  await isPlaying(page)
  await button(page, 'Pause').click()
  await openByHand(page)
  await box(page).fill('finale')
  await expect(results(page)).toHaveCount(1)
  await results(page).click()
  await expect.poll(() => seconds(page)).toBeGreaterThan(7.5)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(page.getByText('Episode 2 of 2, finished')).toHaveCount(0)
  await expect(page.getByText('Episode 2 of 2')).toBeVisible()
})

test('an answer that comes too late is never shown, and Enter waits for the right one', async ({ page, person }) => {
  await library(person)
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const asked: string[] = []
  await page.route('**/api/search?*', async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q')!
    asked.push(query)
    if (query === 'tool') await held
    await route.continue().catch(() => {})
  })
  await openByHand(page)
  await expect(results(page)).toHaveCount(3)
  await box(page).fill('tool')
  await expect.poll(() => asked).toContain('tool')
  // The recent notes are still there, but they aren't what was asked for.
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeVisible()
  await box(page).fill('vector')
  await expect(results(page)).toHaveCount(1)
  await expect(results(page)).toContainText('vector store')
  release()
  // Another question after it, so that the late answer has had its time.
  await box(page).fill('vector store')
  await expect(results(page).locator('mark')).toHaveText(['vector', 'store'])
  await expect(results(page)).toHaveCount(1)
})

test('when searching fails it says so, and can be tried again', async ({ page, person }) => {
  await library(person)
  let broken = true
  await page.route('**/api/search?*', (route) => (broken ? route.abort() : route.continue()))
  await openByHand(page)
  await expect(dialog(page).getByRole('alert')).toContainText("Couldn't reach Learn-a-little")
  broken = false
  await dialog(page).getByRole('button', { name: 'Try again' }).focus()
  await page.keyboard.press('Enter')
  await expect(results(page)).toHaveCount(3)
})

test('signs are nothing special, and nothing in a note is taken for HTML', async ({ page, person }) => {
  const { tools } = await library(person)
  const body_md = `<img src=x onerror="alert(1)"> it's 50% & more: "quoted"`
  must(await person.client.from('notes').insert({ episode_id: tools, at_seconds: 1, body_md }).select('id'))
  page.on('dialog', () => expect(false, 'a script ran').toBe(true))
  await openByHand(page)
  for (const query of ["it's", '50%', 'more:', '& more', '"quoted"', "'more'"]) {
    await box(page).fill(query)
    await expect(results(page).locator('mark').first()).toBeVisible()
    await expect(results(page)).toHaveCount(1)
  }
  await expect(results(page)).toContainText('<img src=x')
  await expect(dialog(page).locator('img')).toHaveCount(0)
  await box(page).fill('%')
  await expect(dialog(page).getByText('Nothing found for “%”')).toBeVisible()
  await box(page).fill('   ')
  await expect(dialog(page).getByText('Recent notes')).toBeVisible()
})

test('someone without notes is told what will be here', async ({ page, person }) => {
  expect(person.id).toBeTruthy()
  await openByHand(page)
  await expect(dialog(page).getByText('No notes yet.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
