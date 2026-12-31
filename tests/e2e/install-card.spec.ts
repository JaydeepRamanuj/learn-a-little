import { expect, type Page } from '@playwright/test'
import { test } from './library-person'

/**
 * Pretends to be a browser that is ready to install the app. Real browsers decide for themselves when, so the event is
 * made up. Returns how many times its prompt was opened.
 */
async function offerInstall(page: Page) {
  await page.evaluate(() => {
    const offer = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>
      userChoice: Promise<{ outcome: string }>
    }
    const opened = window as unknown as { opened: number }
    opened.opened = 0
    offer.prompt = async () => void opened.opened++
    offer.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(offer)
  })
  return () => page.evaluate(() => (window as unknown as { opened: number }).opened)
}

// Signed in, as someone new, before each.
test.beforeEach(({ person }) => expect(person.id).toBeTruthy())

const installed = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))

test('the library offers to install the app, and “Not now” keeps it away on this device', async ({ page }) => {
  const card = page.getByRole('region', { name: 'Install Learn-a-little' })
  await expect(card).toBeHidden()
  const opened = await offerInstall(page)
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Install' }).click()
  await expect.poll(opened).toBe(1)
  await installed(page)
  await expect(card).toBeHidden()

  await page.reload()
  await offerInstall(page)
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Not now' }).click()
  await expect(card).toBeHidden()
  await page.reload()
  await offerInstall(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeAttached()
  await expect(card).toBeHidden()
  // Settings still has it.
  await page.goto('/settings')
  await offerInstall(page)
  await expect(
    page.getByRole('region', { name: 'Install app' }).getByRole('button', { name: 'Install app' }),
  ).toBeVisible()
})

test('Settings opens the browser’s install prompt, and then says the app is installed', async ({ page }) => {
  await page.goto('/settings')
  const section = page.getByRole('region', { name: 'Install app' })
  await expect(section).toContainText('menu')
  const opened = await offerInstall(page)
  await section.getByRole('button', { name: 'Install app' }).click()
  await expect.poll(opened).toBe(1)
  await installed(page)
  await expect(section).toContainText('Installed on this device')
  await expect(section.getByRole('button')).toHaveCount(0)
})

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1',
  })

  test('Settings and the card say how to add it to the Home Screen', async ({ page }) => {
    const card = page.getByRole('region', { name: 'Install Learn-a-little' })
    await expect(card).toContainText('Add to Home Screen')
    await expect(card.getByRole('button', { name: 'Install' })).toHaveCount(0)
    await page.goto('/settings')
    await expect(page.getByRole('region', { name: 'Install app' })).toContainText('Share, then Add to Home Screen')
  })
})

test('an installed app says so, and offers nothing', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      const list = real(query)
      if (query.includes('display-mode: standalone')) Object.defineProperty(list, 'matches', { value: true })
      return list
    }
  })
  await page.goto('/settings')
  await expect(page.getByRole('region', { name: 'Install app' })).toContainText('Installed on this device')
  await page.goto('/')
  await offerInstall(page)
  await expect(page.getByRole('region', { name: 'Install Learn-a-little' })).toBeHidden()
})
