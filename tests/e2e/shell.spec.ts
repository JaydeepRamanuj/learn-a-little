import { expect, test } from '@playwright/test'
import { createGuest, removePerson } from '../db/helpers'
import { signIn } from './people'
import { smallest } from './sizes'

test('an empty library says so, and the shell fits the screen', async ({ page }, info) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  await signIn(page)
  await expect(page.getByRole('main').getByText('Your library is empty')).toBeVisible()

  // One navigation at a time: the top bar on a laptop, the dock on a phone.
  const navigation = page.getByRole('navigation', { name: 'Main' })
  await expect(navigation).toHaveCount(1)
  await expect(navigation.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page')
  const box = (await navigation.boundingBox())!
  // Along the bottom of a phone, down the side of a laptop.
  if (info.project.name === 'phone') expect(box.y).toBeGreaterThan(700)
  else expect(box.x + box.width).toBeLessThan(280)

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
  // On a phone the switch is in the account menu.
  if (test.info().project.name === 'phone') {
    await page.getByRole('button', { name: 'Your account' }).click()
    await page.getByRole('menuitem', { name: 'Switch light or dark theme' }).click()
  } else await page.getByRole('button', { name: 'Switch light or dark theme' }).click()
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

test('the sidebar can be folded away, and stays folded', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone has a bar along the bottom instead.')
  await signIn(page)
  const navigation = page.getByRole('navigation', { name: 'Main' })
  const width = async () => (await navigation.boundingBox())!.width
  const open = await width()
  await page.getByRole('button', { name: 'Show or hide the menu' }).click()
  await expect.poll(width).toBeLessThan(open / 2)
  await expect(navigation.getByRole('link', { name: 'Settings' })).toBeVisible()
  await page.reload()
  await expect.poll(width).toBeLessThan(open / 2)
})

test('the account menu says who is in, leads to Settings, and closes with Escape', async ({ page }) => {
  await signIn(page)
  const account = page.getByRole('button', { name: 'Your account' })
  await account.click()
  const menu = page.getByRole('menu')
  await expect(menu).toContainText('owner@example.com')
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(account).toBeFocused()
  await account.click()
  await menu.getByRole('menuitem', { name: 'Settings' }).click()
  await expect(page).toHaveURL('/settings')
})

test('someone who was invited has Review and can add, like everyone', async ({ page }) => {
  const guest = await createGuest('guest')
  try {
    await signIn(page, guest)
    const navigation = page.getByRole('navigation', { name: 'Main' })
    await expect(navigation.getByRole('link', { name: 'Library' })).toBeVisible()
    await expect(navigation.getByRole('link', { name: 'Review' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add episodes' })).toBeVisible()
  } finally {
    await removePerson(guest)
  }
})

test('a slow phone never holds the page twice while it arrives', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Only a phone had it.')
  await signIn(page)
  await page.addInitScript(() => {
    const seen = window as unknown as { most: number }
    seen.most = 0
    new MutationObserver(() => {
      seen.most = Math.max(seen.most, document.querySelectorAll('[data-slot=empty-title]').length)
    }).observe(document, { subtree: true, childList: true })
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  for (let load = 0; load < 8; load++) {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    expect(await page.evaluate(() => (window as unknown as { most: number }).most)).toBe(1)
  }
})
