import { expect, type Page } from '@playwright/test'
import { inFront } from '../helpers/player-page'

export const button = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name, exact: true })
export const timeline = (page: Page) => page.getByRole('slider', { name: 'Position' })
export const seconds = async (page: Page) => Number(await timeline(page).inputValue())
export const reaches = (page: Page, time: number) =>
  expect.poll(() => seconds(page), { timeout: 15_000 }).toBeGreaterThan(time)
export const isPlaying = (page: Page) => expect(button(page, 'Pause')).toBeVisible()
/** Says nothing about what was learned, when an episode is over. */
export const skipRecap = (page: Page) =>
  page
    .getByRole('dialog', { name: 'What did you learn?' })
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 15_000 })
/** The picture on screen is the one that belongs to the time the page shows. */
export const pictureAt = (page: Page, time: number) =>
  // Not `expect.poll`, which gives up when asking fails: just after loading there is no video yet.
  // And often, because the video may be playing past that time.
  expect(async () => expect(Math.abs((await inFront(page)).picture - time)).toBeLessThan(0.3)).toPass({
    timeout: 5000,
    intervals: [100],
  })
/**
 * In a tab of its own, where nobody has tapped yet, so that the browser refuses to start. Signing in counts as a tap for
 * the pages after it, and so does everything Playwright asks a page; that is why the page itself says when it is ready.
 */
export async function openPaused(page: Page, address: string) {
  const fresh = await page.context().newPage()
  await fresh.addInitScript(() => {
    const timer = setInterval(() => {
      if (!document.querySelector('[data-status="paused"]')) return
      clearInterval(timer)
      console.log('paused')
    }, 50)
  })
  const paused = fresh.waitForEvent('console', { predicate: (message) => message.text() === 'paused' })
  await fresh.goto(address)
  await paused
  return fresh
}
/** The box for a new note: below the notes on a laptop, in a sheet opened by "Note" on a phone. */
export async function noteBox(page: Page, info: { project: { name: string } }) {
  const box = page.getByRole('textbox', { name: 'New note' })
  if (info.project.name === 'phone') {
    await page.getByRole('main').getByRole('button', { name: 'Note', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'New note' })).toBeVisible()
  }
  return box
}
