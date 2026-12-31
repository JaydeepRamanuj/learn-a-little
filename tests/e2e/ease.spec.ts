import { expect, type Page } from '@playwright/test'
import { admin, must, type Person } from '../db/helpers'
import { test } from './library-person'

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
