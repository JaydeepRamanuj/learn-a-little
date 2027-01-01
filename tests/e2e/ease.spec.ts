import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'

const stored = async (person: Person) =>
  must(await admin.from('user_settings').select().eq('owner_id', person.id).single())

const card = (page: Page) => page.getByRole('region', { name: 'Display and ease of use' })
const open = async (page: Page) => {
  await page.goto('/settings')
  // Once the page is there, and not a first copy of it that React is about to put in its place.
  await expect(card(page)).toHaveCount(1)
}
const html = (page: Page) => page.locator('html')
const flag = (page: Page, name: string) => card(page).getByRole('switch', { name })
const size = (page: Page, group: string, name: string) =>
  card(page).getByRole('group', { name: group }).getByRole('button', { name, exact: true })

test('easy mode turns its six settings on and off together', async ({ page, person }) => {
  await open(page)
  await card(page).getByRole('button', { name: 'Turn on easy mode' }).click()
  await expect(html(page)).toHaveAttribute('data-text', 'l')
  await expect(html(page)).toHaveAttribute('data-controls', 'l')
  for (const name of ['Words on buttons', 'Simple view', 'Captions', 'Read aloud'])
    await expect(flag(page, name)).toBeChecked()
  await expect(card(page).getByRole('button', { name: 'Turn off easy mode' })).toBeVisible()
  expect(await stored(person)).toMatchObject({ text_size: 'l', icon_labels: true, read_aloud: true })

  await card(page).getByRole('button', { name: 'Turn off easy mode' }).click()
  await expect(html(page)).not.toHaveAttribute('data-text')
  await expect(flag(page, 'Simple view')).not.toBeChecked()
  expect(await stored(person)).toMatchObject({ text_size: 'm', control_size: 'm', simple_view: false })
})

test('each choice applies at once and is still there after reloading', async ({ page, person }) => {
  await open(page)
  await size(page, 'Text size', 'Largest').click()
  await expect(html(page)).toHaveAttribute('data-text', 'xl')
  await size(page, 'Button size', 'Large').click()
  await expect(html(page)).toHaveAttribute('data-controls', 'l')
  await flag(page, 'Stronger contrast').click()
  await flag(page, 'Less movement').click()
  await flag(page, 'Keep screen on').click()
  await size(page, 'Video speed', '0.75×').click()
  await expect.poll(async () => (await stored(person)).playback_speed).toBe(0.75)

  await page.reload()
  await expect(size(page, 'Text size', 'Largest')).toHaveAttribute('aria-pressed', 'true')
  await expect(flag(page, 'Stronger contrast')).toBeChecked()
  await expect(flag(page, 'Keep screen on')).not.toBeChecked()
  await expect(html(page)).toHaveAttribute('data-motion', 'less')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('a choice that can’t be saved goes back, and says why', async ({ page, person }) => {
  await open(page)
  await page.route('**/settings', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()))
  await flag(page, 'Captions').click()
  await expect(card(page).getByRole('alert')).toContainText("Couldn't reach")
  await expect(flag(page, 'Captions')).not.toBeChecked()
  await expect(html(page)).not.toHaveAttribute('data-text')
  expect(must(await admin.from('user_settings').select('captions').eq('owner_id', person.id))[0]?.captions).toBe(false)
})

test('a laptop has a menu to the parts of Settings', async ({ page, person }, info) => {
  expect(person.id).toBeTruthy()
  await open(page)
  const menu = page.getByRole('navigation', { name: 'Parts of Settings' })
  if (info.project.name === 'phone') return expect(menu).toBeHidden()
  await menu.getByRole('link', { name: 'Time zone' }).click()
  await expect(page.getByRole('heading', { name: 'Time zone' })).toBeInViewport()
})

/** A series with one episode that has a few seconds of video, a quiz and a link. */
async function episode(person: Person) {
  const series = await createSeries(person, 'Agents')
  const folder = mkdtempSync(join(tmpdir(), 'ease-'))
  try {
    const id = await addEpisode(person, series.id, 'Tools', [makeVideo(folder, { seconds: 6 })], 'video')
    must(
      await admin.rpc('save_quiz', {
        p_owner_id: person.id,
        p_episode_id: id,
        p_questions: [{ kind: 'short', prompt: 'Why?', answer: 'So', explanation: 'So.', at_seconds: 1 }],
      }),
    )
    return { series, id }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('with words on buttons, icons say what they do', async ({ page, person }) => {
  const { id } = await episode(person)
  await page.goto(`/watch/${id}`)
  await expect(page.getByRole('button', { name: 'Back 10 seconds' })).toBeVisible()
  const word = (name: string) => page.locator(`.icon-label[data-label="${name}"]`)
  await expect(word('Back 10s')).toBeHidden()

  must(await admin.from('user_settings').update({ icon_labels: true }).eq('owner_id', person.id).select())
  await page.reload()
  await expect(word('Back 10s')).toBeVisible()
  await expect(word('Ahead 10s')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back 10 seconds' })).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('simple view shows only watching, notes and unclear moments', async ({ page, person }) => {
  const { series, id } = await episode(person)
  await page.goto(`/watch/${id}`)
  await expect(page.getByRole('tab', { name: 'Transcript' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Take the quiz' })).toBeVisible()

  must(await admin.from('user_settings').update({ simple_view: true }).eq('owner_id', person.id).select())
  await page.reload()
  await expect(page.getByRole('tab', { name: 'Notes' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Transcript' })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Materials' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Take the quiz' })).toBeHidden()

  await page.goto(`/series/${series.slug}`)
  await expect(page.getByRole('tab', { name: 'Episodes' })).toBeVisible()
  for (const tab of ['Materials', 'Ask']) await expect(page.getByRole('tab', { name: tab })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Share' })).toBeHidden()
  await expect(page.getByRole('link', { name: 'Export notes' })).toBeHidden()
})
