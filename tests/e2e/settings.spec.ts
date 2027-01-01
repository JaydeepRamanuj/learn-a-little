import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { filesOf, test } from './library-person'
import { smallest } from './sizes'

/** What the storage provider said last, for this person. */
const report = async (person: Person, creditsUsed: number, hoursAgo = 0) =>
  must(
    await admin
      .from('storage_usage')
      .upsert({
        owner_id: person.id,
        payload: {
          creditsUsed,
          creditsLimit: 25,
          storageCredits: creditsUsed * 0.6,
          bandwidthCredits: creditsUsed * 0.4,
          storageBytes: creditsUsed * 600_000_000,
          bandwidthBytes: creditsUsed * 400_000_000,
        },
        fetched_at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
      })
      .select(),
  )

const openSettings = async (page: Page) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
}

test('settings show how much storage is used, and fit the screen', async ({ page, person }) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  await report(person, 10.3)
  await openSettings(page)
  const storage = page.getByRole('region', { name: 'Storage' })
  await expect(storage).toContainText('10.3 of 25 credits used')
  await expect(storage.getByRole('img')).toHaveAccessibleName(
    '6.2 GB stored, 4.1 GB streamed, last 30 days, 14.7 credits free',
  )
  await expect(storage.getByRole('alert')).toBeHidden()

  await report(person, 20.5)
  await page.reload()
  await expect(storage.getByRole('alert')).toContainText('Storage is 82% used')

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  // The input of a slider is only its dot. What can be pressed is the whole slider.
  const controls = 'a:visible, button:visible, input:not([type=range]):visible, [data-slot=slider]:visible'
  for (const control of await page.getByRole('main').locator(controls).all()) {
    const box = (await control.boundingBox())!
    expect(Math.min(box.width, box.height), await control.evaluate((one) => one.outerHTML)).toBeGreaterThanOrEqual(
      smallest(test.info().project.name),
    )
  }
  expect(problems).toEqual([])
})

test('the theme can follow the device again', async ({ page, person }) => {
  await report(person, 1)
  await page.emulateMedia({ colorScheme: 'light' })
  await openSettings(page)
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
  const theme = page.getByRole('group', { name: 'Theme' })
  await expect(theme.getByRole('button', { name: 'Same as device' })).toHaveAttribute('aria-pressed', 'true')
  await theme.getByRole('button', { name: 'Dark' }).click()
  await expect.poll(scheme).toBe('dark')
  await page.reload()
  await expect(theme.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
  await theme.getByRole('button', { name: 'Same as device' }).click()
  await expect.poll(scheme).toBe('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(scheme).toBe('dark')
})

test('the time zone is found by typing, with the keyboard alone, and stays', async ({ page, person }) => {
  await report(person, 1)
  must(await admin.from('user_settings').upsert({ owner_id: person.id, timezone: 'Europe/Paris' }).select())
  await openSettings(page)
  await page.reload()
  const box = page.getByRole('combobox', { name: 'Time zone' })
  await expect(box).toHaveValue('Paris, Europe')
  const saved = async () =>
    must(await admin.from('user_settings').select('timezone').eq('owner_id', person.id).single()).timezone

  // Typed over and left alone: nothing changes.
  await box.fill('')
  await box.press('Escape')
  await page.getByRole('heading', { level: 1 }).click()
  await expect(box).toHaveValue('Paris, Europe')

  await box.fill('nowhere at all')
  await expect(page.getByText('No time zone found')).toBeVisible()
  await box.fill('india')
  await expect(page.getByRole('option', { name: 'Kolkata, Asia' })).toBeVisible()
  await box.fill('calcutta')
  await expect(page.getByRole('option')).toHaveText(['Kolkata, Asia'])
  await box.press('ArrowDown')
  await box.press('Enter')
  await expect(page.getByText('Your days now follow Kolkata, Asia')).toBeVisible()
  await expect(box).toHaveValue('Kolkata, Asia')
  expect(await saved()).toBe('Asia/Kolkata')
  await page.reload()
  await expect(box).toHaveValue('Kolkata, Asia')

  // One that can't be saved goes back, and says why.
  await page.route('**/settings', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()))
  await box.fill('tokyo')
  await page.getByRole('option', { name: 'Tokyo, Asia' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText("Couldn't reach Learn-a-little")
  await expect(box).toHaveValue('Kolkata, Asia')
  expect(await saved()).toBe('Asia/Kolkata')
})

test('adding episodes asks first when storage would get nearly full', async ({ page, person }) => {
  const folder = mkdtempSync(join(tmpdir(), 'room-'))
  try {
    await createSeries(person, 'Agents')
    await report(person, 19.9999999)
    await page.reload()
    await page.getByRole('button', { name: 'Add episodes' }).filter({ visible: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add episodes' })
    const files = dialog.getByRole('list', { name: 'Files' }).getByRole('listitem')
    const choose = (name: string) =>
      page.getByLabel('Videos or audio', { exact: true }).setInputFiles(makeVideo(folder, { name }))

    await choose('1 - Tools.mp4')
    const question = dialog.getByRole('alert')
    await expect(question).toContainText('Storage is getting full')
    await expect(question).toContainText('about 20 of 25 credits')
    await question.getByRole('button', { name: 'Don’t upload' }).click()
    await expect(question).toBeHidden()
    await expect(files).toHaveCount(0)
    expect(await filesOf(person)).toEqual([])

    await choose('1 - Tools.mp4')
    await question.getByRole('button', { name: 'Upload anyway' }).click()
    await expect(files.filter({ hasText: 'Added' })).toHaveCount(1)
    // Once is enough.
    await choose('2 - Memory.mp4')
    await expect(files.filter({ hasText: 'Added' })).toHaveCount(2)
    await expect(question).toBeHidden()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('files someone was asked about wait for the answer, whatever happens to a later look-up', async ({
  page,
  person,
}) => {
  const folder = mkdtempSync(join(tmpdir(), 'room-'))
  try {
    await createSeries(person, 'Agents')
    await report(person, 21)
    await page.reload()
    await page.getByRole('button', { name: 'Add episodes' }).filter({ visible: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add episodes' })
    const question = dialog.getByRole('alert')
    const choose = (name: string) =>
      page.getByLabel('Videos or audio', { exact: true }).setInputFiles(makeVideo(folder, { name }))
    await choose('1 - Tools.mp4')
    await expect(question).toContainText('With this file')

    let fail = () => {}
    const held = new Promise<void>((resolve) => (fail = resolve))
    await page.route('**/api/storage-usage', async (route) => {
      await held
      await route.abort()
    })
    await choose('2 - Memory.mp4')
    await expect(dialog.getByText('Checking how much room is left')).toBeVisible()
    await expect(question).toBeHidden()
    fail()
    await expect(question).toContainText('With these 2 files')
    await question.getByRole('button', { name: 'Don’t upload' }).click()
    await expect(question).toBeHidden()
    await expect(dialog.getByRole('list', { name: 'Files' })).toBeHidden()
    expect(await filesOf(person)).toEqual([])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('closing the dialog while the room is looked up loses no files', async ({ page, person }) => {
  const folder = mkdtempSync(join(tmpdir(), 'room-'))
  try {
    await createSeries(person, 'Agents')
    await report(person, 21)
    await page.reload()
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/api/storage-usage', async (route) => {
      await held
      await route.continue()
    })
    await page.getByRole('button', { name: 'Add episodes' }).filter({ visible: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add episodes' })
    await page
      .getByLabel('Videos or audio', { exact: true })
      .setInputFiles(makeVideo(folder, { name: '1 - Tools.mp4' }))
    await expect(dialog.getByText('Checking how much room is left')).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).last().click()
    await expect(dialog).toBeHidden()
    answer()
    await dialog.getByRole('alert').getByRole('button', { name: 'Upload anyway' }).click()
    await expect(dialog.getByRole('list', { name: 'Files' }).getByText('Added')).toBeVisible()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('without an answer about the room, files are simply added', async ({ page, person }) => {
  const folder = mkdtempSync(join(tmpdir(), 'room-'))
  try {
    await createSeries(person, 'Agents')
    await page.reload()
    await page.route('**/api/storage-usage', (route) => route.abort())
    await page.getByRole('button', { name: 'Add episodes' }).filter({ visible: true }).first().click()
    await page
      .getByLabel('Videos or audio', { exact: true })
      .setInputFiles(makeVideo(folder, { name: '1 - Tools.mp4' }))
    await expect(page.getByRole('dialog').getByRole('list', { name: 'Files' }).getByText('Added')).toBeVisible()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
