import { expect, type Page } from '@playwright/test'
import { createEpisode, createGuest, createSeries, removePerson } from '../db/helpers'
import { test } from './library-person'
import { signIn } from './people'

const open = async (page: Page) => {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: /How to use|Help/ })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'How to use' })).toBeVisible()
}
const steps = (page: Page) => page.getByRole('list', { name: 'Steps' }).getByRole('listitem')

test('six steps explain the app, and each one shows where', async ({ page, person }) => {
  const series = await createSeries(person, 'Agents')
  const episode = await createEpisode(person, series.id)
  await page.reload()
  await open(page)
  await expect(steps(page)).toHaveCount(6)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  const links = steps(page).getByRole('link', { name: /^Show me/ })
  await expect(links).toHaveCount(6)
  expect(await links.evaluateAll((all) => all.map((one) => one.getAttribute('href')))).toEqual([
    '/',
    `/watch/${episode}`,
    `/watch/${episode}`,
    `/watch/${episode}`,
    '/review',
    '/settings#display',
  ])
})

test('with nothing to watch yet, no step leads to a missing page', async ({ page, person }) => {
  expect(person.id).toBeTruthy()
  await open(page)
  const links = await steps(page)
    .getByRole('link', { name: /^Show me/ })
    .evaluateAll((all) => all.map((one) => one.getAttribute('href')))
  expect(links).toEqual(['/', '/', '/', '/', '/review', '/settings#display'])
})

test('someone invited is not told about questions they are never asked', async ({ page }) => {
  const guest = await createGuest('guest')
  try {
    await signIn(page, guest)
    await open(page)
    await expect(steps(page)).toHaveCount(5)
    await expect(page.getByRole('main')).not.toContainText('Remember it')
  } finally {
    await removePerson(guest)
  }
})
