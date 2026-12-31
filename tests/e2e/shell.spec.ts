import { expect, test } from '@playwright/test'
import { signIn } from './people'
import { smallest } from './sizes'

test('an empty library says so, and the shell fits the screen', async ({ page }, info) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  await signIn(page)
  await expect(page.getByText('Your library is empty')).toBeVisible()

  // One navigation at a time: the top bar on a laptop, the dock on a phone.
  const navigation = page.getByRole('navigation', { name: 'Main' })
  await expect(navigation).toHaveCount(1)
  await expect(navigation.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page')
  const top = (await navigation.boundingBox())!.y
  if (info.project.name === 'phone') expect(top).toBeGreaterThan(700)
  else expect(top).toBeLessThan(80)

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  expect(problems).toEqual([])
})

test('every control can be hit with a thumb', async ({ page }) => {
  await signIn(page)
  for (const control of await page.locator('a:visible, button:visible').all()) {
    if ((await control.textContent()) === 'Skip to content') continue
    const box = (await control.boundingBox())!
    expect(Math.min(box.width, box.height), await control.innerHTML()).toBeGreaterThanOrEqual(
      smallest(test.info().project.name),
    )
  }
})

test('the first Tab offers to skip to the content', async ({ page }) => {
  await signIn(page)
  await page.reload()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('the chosen theme is remembered, and the page never starts in the other one', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await signIn(page)
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const light = await background()
  await page.getByRole('button', { name: 'Switch light or dark theme' }).click()
  await expect.poll(background).not.toBe(light)
  const dark = await background()

  // With none of the app's own scripts loaded, only what is in the page itself can set the theme.
  await page.route('**/_next/static/**/*.js', (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
  expect(await background()).toBe(dark)
})

test('without a choice, the theme follows the device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/login')
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark')
})

test('a page that does not exist leads back to the library', async ({ page }) => {
  await signIn(page)
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible()
  await page.getByRole('link', { name: 'Go to the library' }).click()
  await expect(page).toHaveURL('/')
})
