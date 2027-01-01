import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createEpisode, createPerson, createSeries, must, removePerson } from '../db/helpers'
import { makeAudio, makeVideo } from '../helpers/media'
import { filesOf, seriesAction, stored, test } from './library-person'
import { smallest } from './sizes'

let folder: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'library-'))
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const rows = (page: Page) => page.getByRole('tabpanel').getByRole('listitem')
const names = async (page: Page) => (await rows(page).getByRole('link').allTextContents()).filter(Boolean)
const chooseFiles = (page: Page, files: string[]) =>
  page.getByLabel('Videos or audio', { exact: true }).setInputFiles(files)

/** The list starts listening to the arrow keys a moment after it says "Picked up", sooner than a person could press. */
const moveDown = (page: Page, says: string) =>
  expect(async () => {
    await page.keyboard.press('ArrowDown')
    await expect(page.getByText(says)).toBeAttached({ timeout: 1000 })
  }).toPass({ timeout: 5000 })

/** Holds uploads back until the test lets them go. */
async function holdUploads(page: Page) {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/dev-storage', async (route) => {
    await released
    await route.continue().catch(() => {})
  })
  return release
}

test('a library is made from nothing: a series, two videos, and one that is too large', async ({ page, person }) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))

  await expect(page.getByRole('main').getByText('Your library is empty')).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: 'New series' }).click()
  await page.getByLabel('Title').fill('Building AI agents')
  await page.getByLabel('What it is about').fill('Tools and memory.')
  await page.getByRole('button', { name: 'Create series' }).click()
  // Addresses are unique across everyone, so a new one has an ending.
  await expect(page).toHaveURL(/\/series\/building-ai-agents-[a-z2-9]{4}$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Building AI agents' })).toBeVisible()
  await expect(page.getByText('Tools and memory.')).toBeVisible()

  // 10 comes first in the alphabet and in the choice of files, but not in the series.
  const ten = makeVideo(folder, { name: '10 - Memory_and_context.mp4' })
  const two = makeVideo(folder, { name: '2 - Tools.mp4', seconds: 3 })
  const large = join(folder, '3 - Too large.mp4')
  writeFileSync(large, '')
  truncateSync(large, 142_000_000)
  const release = await holdUploads(page)
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add episodes' })
  await expect(dialog.getByRole('button', { name: 'Building AI agents' })).toHaveAttribute('aria-pressed', 'true')
  await chooseFiles(page, [ten, large, two])
  const files = dialog.getByRole('list', { name: 'Files' }).getByRole('listitem')
  await expect(files).toHaveCount(3)
  await expect(files.nth(1)).toContainText('142 MB')
  // Made smaller only when asked, so nothing happens to it here.
  await expect(files.nth(1)).toContainText('It can be made smaller here')

  // Closing the dialog stops nothing.
  await dialog.getByRole('button', { name: 'Close' }).last().click()
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Add episodes, 2 uploading' }).click()
  await expect(files).toHaveCount(3)
  release()
  await expect(files.filter({ hasText: 'Added' })).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Close' }).last().click()

  await expect(rows(page)).toHaveCount(2)
  await expect.poll(() => names(page)).toEqual(['1. Tools', '2. Memory and context'])
  await expect(rows(page).first()).toContainText('0:03')
  // The picture was taken from the video on this device.
  const picture = rows(page).first().locator('img')
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(320)

  await page.reload()
  await expect.poll(() => names(page)).toEqual(['1. Tools', '2. Memory and context'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  for (const control of await page.getByRole('main').locator('a:visible, button:visible').all()) {
    const box = (await control.boundingBox())!
    expect(Math.min(box.width, box.height), await control.innerHTML()).toBeGreaterThanOrEqual(
      smallest(test.info().project.name),
    )
  }
  // Two videos and two pictures, and nothing of the one that was too large.
  expect(await filesOf(person)).toHaveLength(4)
  expect(problems).toEqual([])
})

test('deleting a series says what goes with it, and its files leave storage', async ({ page, person }) => {
  await page.getByRole('main').getByRole('button', { name: 'New series' }).click()
  await page.getByLabel('Title').fill('Short lived')
  await page.getByRole('button', { name: 'Create series' }).click()
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  await chooseFiles(page, [makeVideo(folder, { name: 'a.mp4' }), makeAudio(folder, 'b.m4a')])
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Added', { exact: true })).toHaveCount(2)
  await page.keyboard.press('Escape')
  const files = await filesOf(person)
  expect(files).toHaveLength(3)

  await seriesAction(page, 'Delete')
  const question = page.getByRole('alertdialog', { name: 'Delete “Short lived”?' })
  await expect(question).toContainText('Its 2 episodes are deleted too')
  await question.getByRole('button', { name: 'Keep it' }).click()
  await expect(question).toBeHidden()
  await seriesAction(page, 'Delete')
  await question.getByRole('button', { name: 'Delete series' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('main').getByText('Your library is empty')).toBeVisible()
  await expect.poll(() => filesOf(person)).toEqual([])
  for (const file of files) await expect(stored.confirmUpload(file)).rejects.toThrow()
})

test('an upload can be cancelled, and one that lost its connection tried again', async ({ page, person }) => {
  const series = await createSeries(person, 'Shaky')
  await page.goto(`/series/${series.slug}`)
  await holdUploads(page)
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  const video = makeVideo(folder, { name: 'c.mp4' })
  await chooseFiles(page, [video])
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Cancel c.mp4' }).click()
  await expect(dialog.getByRole('listitem')).toHaveCount(0)

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/dev-storage', (route) => route.abort())
  await chooseFiles(page, [video])
  await expect(dialog.getByText('The upload stopped. Check your connection, then try again.')).toBeVisible()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await dialog.getByRole('button', { name: 'Try c.mp4 again' }).click()
  await expect(dialog.getByText('Added', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(1)
})

test('a video this browser can’t show is refused or saved, never stuck', async ({ page, person }) => {
  const series = await createSeries(person, 'Odd files')
  await page.goto(`/series/${series.slug}`)
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  const text = join(folder, 'text.mp4')
  writeFileSync(text, 'not a video')
  const pdf = join(folder, 'paper.pdf')
  writeFileSync(pdf, 'not a video')
  await chooseFiles(page, [text, pdf])
  const files = page.getByRole('dialog').getByRole('listitem')
  await expect(files.filter({ hasText: 'text.mp4' })).toContainText('Not added')
  await expect(files.filter({ hasText: 'paper.pdf' })).toContainText("This type of file can't be added.")
})

test('leaving while something uploads asks first', async ({ page, person }) => {
  const series = await createSeries(person, 'Waiting')
  await page.goto(`/series/${series.slug}`)
  await holdUploads(page)
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  await chooseFiles(page, [makeVideo(folder, { name: 'd.mp4' })])
  await expect(page.getByRole('button', { name: 'Cancel d.mp4' })).toBeVisible()
  const asked = page.waitForEvent('dialog')
  const leaving = page.reload().catch(() => {})
  const question = await asked
  expect(question.type()).toBe('beforeunload')
  await question.accept()
  await leaving
})

test('uploads go on while someone looks around in the app, and say when they are done', async ({ page, person }) => {
  const series = await createSeries(person, 'Meanwhile')
  await page.goto(`/series/${series.slug}`)
  const release = await holdUploads(page)
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  await chooseFiles(page, [makeVideo(folder, { name: 'f.mp4' })])
  await expect(page.getByRole('button', { name: 'Cancel f.mp4' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('main').getByRole('link', { name: 'Library' }).click()
  await expect(page.getByRole('main').getByText('No episodes yet')).toBeVisible()
  release()
  await expect(page.getByText('1 episode added')).toBeVisible()
  await expect(page.getByRole('main').getByText('1 episode', { exact: true })).toBeVisible()
})

test('a series can be made from the add dialog, before there is any', async ({ page, person }) => {
  await page.getByRole('button', { name: 'Add episodes' }).filter({ visible: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add episodes' })
  await dialog.getByLabel('Title of the new series').fill('इतिहास')
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'इतिहास' })).toHaveAttribute('aria-pressed', 'true')
  await chooseFiles(page, [makeAudio(folder, 'e.mp3')])
  await expect(dialog.getByText('Added', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('main').getByRole('link', { name: 'इतिहास' }).click()
  await expect(page).toHaveURL(/\/series\/series-[a-z2-9]{4}$/)
  await expect(rows(page)).toHaveCount(1)
  expect(must(await admin.from('series').select('title').eq('owner_id', person.id))).toEqual([{ title: 'इतिहास' }])
})

test('episodes are put in another order by keyboard and by dragging, and it stays', async ({ page, person }, info) => {
  const series = await createSeries(person, 'Order')
  for (const title of ['One', 'Two', 'Three']) await createEpisode(person, series.id, [60], title)
  await page.goto(`/series/${series.slug}`)
  await page.getByRole('button', { name: 'Change order' }).click()
  const order = async () => (await rows(page).allTextContents()).map((text) => text.replace(/^\d\./, ''))
  const saved = async () =>
    must(await admin.from('episodes').select('title').eq('series_id', series.id).order('position')).map(
      (row) => row.title,
    )

  await page.getByRole('button', { name: 'Move One' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Picked up One, 1 of 3.')).toBeAttached()
  await moveDown(page, 'One is now 2 of 3.')
  await page.keyboard.press('Space')
  await expect.poll(order).toEqual(['Two', 'One', 'Three'])
  await expect.poll(saved).toEqual(['Two', 'One', 'Three'])
  await expect(page.getByRole('button', { name: 'Move One' })).toBeFocused()

  // On a phone the end of the list can lie under the bar at the foot of the screen.
  await page.getByRole('button', { name: 'Done' }).evaluate((button) => button.scrollIntoView({ block: 'center' }))
  const from = (await page.getByRole('button', { name: 'Move Three' }).boundingBox())!
  const to = (await page.getByRole('button', { name: 'Move Two' }).boundingBox())!
  const middle = (box: typeof from) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
  if (info.project.name === 'phone') {
    // A real finger, as the browser sees it.
    const touch = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
    await send('touchStart', middle(from))
    for (let step = 1; step <= 8; step++)
      await send('touchMove', {
        x: middle(from).x,
        y: middle(from).y + ((middle(to).y - 5 - middle(from).y) * step) / 8,
      })
    await expect(page.getByText('Three is now 1 of 3.')).toBeAttached()
    await send('touchEnd')
  } else {
    await page.mouse.move(middle(from).x, middle(from).y)
    await page.mouse.down()
    await page.mouse.move(middle(to).x, middle(to).y - 5, { steps: 8 })
    await expect(page.getByText('Three is now 1 of 3.')).toBeAttached()
    await page.mouse.up()
  }
  await expect.poll(order).toEqual(['Three', 'Two', 'One'])
  await expect.poll(saved).toEqual(['Three', 'Two', 'One'])
  await page.getByRole('button', { name: 'Done' }).click()
  await expect.poll(() => names(page)).toEqual(['1. Three', '2. Two', '3. One'])
})

test('an order that can’t be saved goes back, and says so', async ({ page, person }) => {
  for (const title of ['First', 'Second']) await createSeries(person, title)
  await page.reload()
  await page.getByRole('button', { name: 'Change order' }).click()
  const order = async () =>
    (await page.getByRole('main').getByRole('listitem').allTextContents()).map((text) => text.replace(/^\d\./, ''))
  await page.route('/', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await page.getByRole('button', { name: 'Move First' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Picked up First, 1 of 2.')).toBeAttached()
  await moveDown(page, 'First is now 2 of 2.')
  await page.keyboard.press('Space')
  await expect(page.getByText("The new order wasn't saved, so it is back as it was.")).toBeVisible()
  await expect.poll(order).toEqual(['First', 'Second'])

  await page.unrouteAll()
  await page.keyboard.press('Space')
  await expect(page.getByText('Picked up First, 1 of 2.')).toBeAttached()
  await moveDown(page, 'First is now 2 of 2.')
  await page.keyboard.press('Space')
  await expect.poll(order).toEqual(['Second', 'First'])
  // Until it is saved the test isn't over: deleting the person meanwhile can deadlock with the reorder.
  const saved = async () =>
    must(await admin.from('series').select('title').eq('owner_id', person.id).order('position')).map((row) => row.title)
  await expect.poll(saved).toEqual(['Second', 'First'])
})

test('a series and an episode can be renamed, and an episode deleted', async ({ page, person }) => {
  const series = await createSeries(person, 'Old name')
  for (const title of ['Keep', 'Drop']) await createEpisode(person, series.id, [60], title)
  await page.goto(`/series/${series.slug}`)
  await seriesAction(page, 'Edit')
  await page.getByLabel('Title').fill('New name')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'New name' })).toBeVisible()
  await expect(page).toHaveURL(`/series/${series.slug}`)

  await page.getByRole('button', { name: 'More for Keep' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await expect(page.getByLabel('Title')).toBeFocused()
  await page.getByLabel('Title').fill('Kept')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: '1. Kept' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'More for Kept' })).toBeFocused()

  await page.getByRole('button', { name: 'More for Drop' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete episode' }).click()
  await expect(rows(page)).toHaveCount(1)
})

test('the day an episode was made can be chosen with the keyboard alone, and cleared', async ({ page, person }) => {
  await page.clock.setFixedTime(new Date('2026-12-26T12:00:00'))
  const series = await createSeries(person, 'Days')
  await createEpisode(person, series.id, [60], 'One')
  await page.goto(`/series/${series.slug}`)
  const saved = async () =>
    must(await admin.from('episode_origins').select('generated_at').eq('owner_id', person.id))[0]?.generated_at
  const dialog = page.getByRole('dialog', { name: 'Where this came from' })
  const day = dialog.getByRole('button', { name: 'Created on' })
  const calendar = page.getByRole('dialog', { name: 'Choose a day' })
  const open = async () => {
    await page.getByRole('button', { name: 'More for One' }).click()
    await page.getByRole('menuitem', { name: 'Where this came from' }).click()
    await day.focus()
    await page.keyboard.press('Enter')
    await expect(calendar).toBeVisible()
  }
  await open()
  // It fits on the screen, with every day large enough for a thumb.
  const box = (await calendar.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  for (const button of await calendar.getByRole('button').all()) {
    // Not boundingBox, which measures it while it is still growing into place.
    const size = await button.evaluate((it: HTMLElement) => Math.min(it.offsetWidth, it.offsetHeight))
    expect(size, await button.innerText()).toBeGreaterThanOrEqual(smallest(test.info().project.name))
  }
  // Escape closes only the calendar.
  await page.keyboard.press('Escape')
  await expect(calendar).toBeHidden()
  await expect(day).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(calendar.getByRole('button', { name: 'December 26th' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(calendar.getByRole('button', { name: 'December 19th' })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(calendar.getByRole('button', { name: 'December 18th' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(calendar).toBeHidden()
  await expect(day).toBeFocused()
  await expect(day).toHaveAccessibleName('Created on 18 Dec 2026')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  expect(await saved()).toBe('2026-12-18')

  await open()
  await expect(calendar.getByRole('button', { name: 'December 18th' })).toBeFocused()
  await calendar.getByRole('button', { name: 'Clear the day' }).click()
  await expect(day).toHaveAccessibleName('Created on Choose a day')
  await expect(day).toBeFocused()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  expect(await saved()).toBeNull()
})

test('where an episode came from is kept, copied and given to the whole series', async ({ page, person, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.clock.setFixedTime(new Date('2026-12-26T12:00:00'))
  const series = await createSeries(person, 'Origins')
  for (const title of ['One', 'Two']) await createEpisode(person, series.id, [60], title)
  await page.goto(`/series/${series.slug}`)
  const open = async (title: string) => {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Where this came from' }).click()
  }
  const dialog = page.getByRole('dialog', { name: 'Where this came from' })
  await open('One')
  await dialog.getByLabel('Google account').fill('Account 1')
  const day = dialog.getByRole('button', { name: 'Created on' })
  await expect(day).toHaveAccessibleName('Created on Choose a day')
  await day.click()
  const calendar = page.getByRole('dialog', { name: 'Choose a day' })
  await calendar.getByRole('button', { name: 'Previous Month' }).click()
  await calendar.getByRole('button', { name: '20th' }).click()
  await expect(calendar).toBeHidden()
  await expect(day).toHaveAccessibleName('Created on 20 Nov 2026')
  await dialog.getByLabel('Notebook link').fill('example.com')
  await dialog.getByLabel('Prompt used').fill('Explain tokens slowly.')
  await dialog.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Explain tokens slowly.')

  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByText('Use a full link to the notebook, starting with https://')).toBeVisible()
  // Nothing typed is lost.
  await expect(dialog.getByLabel('Google account')).toHaveValue('Account 1')
  await dialog.getByLabel('Notebook link').fill('https://example.com/notebook')
  await dialog.getByRole('checkbox', { name: 'Apply to all episodes in this series' }).check()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  await open('Two')
  await expect(dialog.getByLabel('Prompt used')).toHaveValue('Explain tokens slowly.')
  await expect(day).toHaveAccessibleName('Created on 20 Nov 2026')
  await expect(dialog.getByRole('link', { name: 'Open the notebook' })).toHaveAttribute(
    'href',
    'https://example.com/notebook',
  )
})

test('someone else’s series doesn’t exist for you', async ({ page, person }) => {
  const other = await createPerson('other')
  try {
    const { slug } = await createSeries(other, 'Private')
    await page.goto(`/series/${slug}`)
    await expect(page.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible()
    // The same page with a series of one's own, to be sure that the address was right.
    const own = await createSeries(person, 'Mine')
    await page.goto(`/series/${own.slug}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Mine' })).toBeVisible()
  } finally {
    await removePerson(other)
  }
})

test('the library counts what waits, and leads to every episode of what is being watched', async ({ page, person }) => {
  const series = await createSeries(person, 'Agents')
  const first = await createEpisode(person, series.id)
  await createEpisode(person, series.id)
  must(await person.client.from('marks').insert({ episode_id: first, at_seconds: 1 }).select())
  must(
    await person.client
      .from('progress')
      .insert({ episode_id: first, position_seconds: 2, recorded_at: new Date().toISOString() })
      .select(),
  )
  await page.reload()
  const numbers = page.getByRole('list', { name: 'In numbers' })
  await expect(numbers.getByRole('listitem')).toHaveText([
    /^To review\s*0/,
    /^Unclear moments\s*1/,
    /^Weekly goal\s*0 of 90 minutes this week/,
    /^Finished\s*0\s*of 2 episodes/,
  ])

  await page.getByRole('link', { name: 'All episodes' }).click()
  await expect(page).toHaveURL(`/series/${series.slug}`)

  must(await admin.from('user_settings').update({ simple_view: true }).eq('owner_id', person.id).select())
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your series' })).toBeVisible()
  await expect(numbers).toBeHidden()
})
