import { expect, type Page } from '@playwright/test'
import { admin, createPerson, must, removePerson, type Person } from '../db/helpers'
import { signIn, test } from './library-person'

const set = async (person: Person, change: Record<string, unknown>) =>
  must(
    await admin
      .from('user_settings')
      .update(change as never)
      .eq('owner_id', person.id)
      .select(),
  )
const textSize = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize))
const lineColour = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--border').trim())

test('a chosen text size is there on every page from the start', async ({ page, person }) => {
  const usual = await textSize(page)
  await set(person, { text_size: 'xl' })
  await page.reload()
  await expect.poll(() => textSize(page)).toBeCloseTo(usual * 1.4, 1)

  // With none of the app's own scripts loaded, only what is in the page itself can set the size.
  await page.route('**/_next/static/**/*.js', (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached()
  expect(await textSize(page)).toBeCloseTo(usual * 1.4, 1)
})

test('someone else on the same browser gets their own, not what was there before', async ({ page, person }) => {
  const usual = await textSize(page)
  await set(person, { text_size: 'xl', high_contrast: true })
  await page.reload()
  await expect.poll(() => textSize(page)).toBeGreaterThan(usual)

  const next = await createPerson('next')
  try {
    await page.context().clearCookies({ name: /^sb-/ })
    await signIn(page, next)
    await expect.poll(() => textSize(page)).toBeCloseTo(usual, 1)
    await expect(page.locator('html')).not.toHaveAttribute('data-contrast')
  } finally {
    await removePerson(next)
  }
})

test('stronger contrast darkens the lines', async ({ page, person }) => {
  const usual = await lineColour(page)
  await set(person, { high_contrast: true })
  await page.reload()
  await expect.poll(() => lineColour(page)).not.toBe(usual)
})

const height = async (page: Page) =>
  (await page.getByRole('banner').getByRole('button', { name: 'Add episodes' }).boundingBox())!.height

test('buttons are smaller than before, and grow when asked', async ({ page, person }, info) => {
  const phone = info.project.name === 'phone'
  expect(await height(page)).toBeCloseTo(phone ? 36 : 32, 0)
  await set(person, { control_size: 'l' })
  await page.reload()
  await expect.poll(() => height(page)).toBeCloseTo(phone ? 44 : 40, 0)
  await set(person, { control_size: 'xl' })
  await page.reload()
  await expect.poll(() => height(page)).toBeCloseTo(phone ? 52 : 48, 0)
})
