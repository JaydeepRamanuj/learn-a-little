import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { createGuest, createPerson, createSeries, letIn, removePerson } from '../db/helpers'
import { makeImage, makeVideo } from '../helpers/media'
import { addEpisode, signIn } from './library-person'

let folder: string
let video: string
let image: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'pictures-'))
  video = makeVideo(folder, { name: 'one.mp4', seconds: 3 })
  image = makeImage(folder, 'cover.png')
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

/** Chooses a picture from the menu item that opens the file picker. */
async function choosePicture(page: Page, open: () => Promise<void>) {
  // The menu before may still be closing; one opened over it can end up under the page.
  await expect(page.getByRole('menu')).toHaveCount(0)
  const picker = page.waitForEvent('filechooser')
  await open()
  await page.getByRole('menuitem', { name: 'Change picture' }).click()
  await (await picker).setFiles(image)
}

const pictureOf = (page: Page, where: string) => page.locator(`${where} img[src*="dev-storage"]`)

test('the owner changes the pictures of a series and an episode, a viewer sees them, and they can be removed', async ({
  page,
  browser,
}) => {
  const [owner, viewer] = await Promise.all([createPerson('owner'), createGuest('viewer')])
  try {
    const title = `Rivers ${Date.now()}`
    const series = await createSeries(owner, title)
    await addEpisode(owner, series.id, 'Deltas', [video], 'video')
    await letIn(owner, series.id, viewer)
    await signIn(page, owner)
    await page.goto(`/series/${series.slug}`)

    const cover = page.getByRole('button', { name: 'Picture of this series' })
    // Nothing to remove yet.
    await cover.click()
    await expect(page.getByRole('menuitem', { name: 'Remove picture' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await choosePicture(page, () => cover.click())
    await expect(page.getByText('Picture changed')).toBeVisible()
    const top = page.locator('main > div').filter({ has: page.getByRole('heading', { level: 1 }) })
    await expect(top.locator('img')).toHaveAttribute('src', /dev-storage/)

    await choosePicture(page, () => page.getByRole('button', { name: 'More for Deltas' }).click())
    await expect(pictureOf(page, 'ol li')).toHaveCount(1)

    // Someone who may watch sees both, and may change neither.
    const context = await browser.newContext({ viewport: page.viewportSize(), serviceWorkers: 'block' })
    const theirs = await context.newPage()
    await signIn(theirs, viewer)
    await expect(
      theirs
        .getByRole('region', { name: 'Shared with you' })
        .getByRole('link', { name: new RegExp(title) })
        .locator('img'),
    ).toHaveAttribute('src', /dev-storage/)
    await theirs.goto(`/series/${series.slug}`)
    await expect(pictureOf(theirs, 'ol li')).toHaveCount(1)
    await expect(theirs.getByRole('button', { name: 'Picture of this series' })).toHaveCount(0)
    await theirs.getByRole('button', { name: 'More for Deltas' }).click()
    await expect(theirs.getByRole('menuitem', { name: 'Change picture' })).toHaveCount(0)
    await context.close()

    await cover.click()
    await page.getByRole('menuitem', { name: 'Remove picture' }).click()
    await expect(page.getByText('Picture removed')).toBeVisible()
    await expect(top.locator('img')).toHaveCount(0)
    await page.getByRole('button', { name: 'More for Deltas' }).click()
    await page.getByRole('menuitem', { name: 'Remove picture' }).click()
    await expect(pictureOf(page, 'ol li')).toHaveCount(0)
  } finally {
    await removePerson(owner)
    await removePerson(viewer)
  }
})

test('a file that isn’t a picture is refused before it is sent', async ({ page }) => {
  const owner = await createPerson('owner')
  try {
    const series = await createSeries(owner, 'Lakes')
    await signIn(page, owner)
    await page.goto(`/series/${series.slug}`)
    const picker = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Picture of this series' }).click()
    await page.getByRole('menuitem', { name: 'Change picture' }).click()
    let asked = false
    page.on('request', (request) => request.url().includes('/api/uploads/ticket') && (asked = true))
    await (await picker).setFiles(video)
    await expect(page.getByText('isn’t a JPEG, PNG or WebP picture')).toBeVisible()
    expect(asked).toBe(false)
  } finally {
    await removePerson(owner)
  }
})
