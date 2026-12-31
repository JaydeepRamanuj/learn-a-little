import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeAudio, makeImage, makePdf, makeVideo, secondsShown } from '../helpers/media'
import { addEpisode, stored, test } from './library-person'
import { button, isPlaying, reaches } from './watching'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
let video: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'materials-'))
  video = makeVideo(folder, { seconds: 9 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function series(person: Person, titles = ['One'], path = video, kind: 'video' | 'audio' = 'video') {
  const made = await createSeries(person, 'Agents')
  const ids: string[] = []
  for (const title of titles) ids.push(await addEpisode(person, made.id, title, [path], kind))
  return { ...made, ids }
}
const notesOf = async (person: Person) =>
  must(await admin.from('notes').select('at_seconds, body_md, frame_storage_id').eq('owner_id', person.id))
const materialsOf = async (person: Person) =>
  must(await admin.from('materials').select().eq('owner_id', person.id).order('created_at'))
const isPhone = (info: { project: { name: string } }) => info.project.name === 'phone'
const tab = (page: Page, name: 'Notes' | 'Materials') => page.getByRole('tab', { name })
const saveFrame = (page: Page) => button(page, 'Save frame to notes')
const isStored = (storageId: string) =>
  stored.confirmUpload(storageId).then(
    () => true,
    () => false,
  )

/** The time that the picture in a note shows. */
const timeIn = (page: Page) =>
  page.getByRole('button', { name: /^Open the picture/ }).evaluate(async (element) => {
    const image = element.querySelector('img')!
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    const context = canvas.getContext('2d')!
    context.drawImage(image, image.naturalWidth / 2, image.naturalHeight / 2, 1, 1, 0, 0, 1, 1)
    return context.getImageData(0, 0, 1, 1).data[0]!
  })

async function openAdd(page: Page) {
  await tab(page, 'Materials').click()
  await page.getByRole('button', { name: 'Add material' }).click()
  return page.getByRole('dialog', { name: 'Add material' })
}

test('a frame saved while the video plays is in a note at the right time, also after a reload', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await reaches(page, 2)
  if (isPhone(info)) await saveFrame(page).tap()
  else await page.keyboard.press('f')
  await isPlaying(page)
  // Its note opens at once, to say what the picture shows. Left empty, it says what it is.
  const words = page.getByRole('textbox', { name: /^Note at 0:0\d$/ })
  await expect(words).toBeFocused()
  await expect(words).toHaveValue('')
  await expect(words).toHaveAttribute('placeholder', 'What this picture shows')
  await page.keyboard.press('Escape')
  const row = page.getByRole('tabpanel', { name: 'Notes' }).getByRole('listitem')
  await expect(row).toContainText('Saved frame')
  await expect.poll(async () => (await notesOf(person))[0]?.frame_storage_id).toBeTruthy()

  const [note] = await notesOf(person)
  expect(note!.at_seconds).toBeGreaterThan(1.9)
  expect(Math.abs(secondsShown(await timeIn(page)) - note!.at_seconds)).toBeLessThan(0.3)
  await page.reload()
  await expect(row).toHaveCount(1)
  expect(Math.abs(secondsShown(await timeIn(page)) - note!.at_seconds)).toBeLessThan(0.3)
  // It is also on the page of the series, and opens there.
  await page.goto(
    `/series/${(await admin.from('series').select('slug').eq('owner_id', person.id).single()).data!.slug}`,
  )
  await tab(page, 'Notes').click()
  await page.getByRole('button', { name: /^Open the picture/ }).click()
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /^Open the picture/ })).toBeFocused()
})

test('what is written in a saved frame’s note is kept with the picture, on several lines', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await reaches(page, 1)
  await saveFrame(page).click()
  const words = page.getByRole('textbox', { name: /^Note at 0:0\d$/ })
  await expect(words).toBeFocused()
  await page.keyboard.type('A loop')
  await page.keyboard.press('Enter')
  await page.keyboard.type('of tools')
  if (isPhone(info)) await tab(page, 'Notes').tap()
  else await page.keyboard.press('Control+Enter')
  await expect(words).toBeHidden()
  await expect.poll(async () => (await notesOf(person)).map((note) => note.body_md)).toEqual(['A loop\nof tools'])
  await expect.poll(async () => (await notesOf(person))[0]?.frame_storage_id).toBeTruthy()

  // Back from another tab, the note shows its words, and its box doesn't open again empty.
  await tab(page, 'Materials').click()
  await tab(page, 'Notes').click()
  const row = page.getByRole('tabpanel', { name: 'Notes' }).getByRole('listitem')
  await expect(row).toContainText('A loop')
  await expect(words).toBeHidden()
})

test('a frame saved while jumping is never the old picture with the new time', async ({ page, person }, info) => {
  test.skip(isPhone(info), 'Needs a keyboard')
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await reaches(page, 1)
  await page.keyboard.press('Space')
  // Both keys in one go, so that the video has had no time to move.
  await page.evaluate(() => {
    for (const key of ['ArrowRight', 'f'])
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
  await expect(page.getByText('The picture is still loading.')).toBeVisible()
  expect(await notesOf(person)).toEqual([])
  await expect(async () => {
    await page.keyboard.press('f')
    await expect(page.getByRole('button', { name: /^Open the picture/ })).toBeVisible({ timeout: 300 })
  }).toPass()
  const [note] = await expect
    .poll(() => notesOf(person))
    .toHaveLength(1)
    .then(() => notesOf(person))
  expect(Math.abs(secondsShown(await timeIn(page)) - note!.at_seconds)).toBeLessThan(0.3)
})

test('when a frame can’t be sent the note stays, and trying again sends the same picture', async ({ page, person }) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  await reaches(page, 1)
  await page.route('**/api/dev-storage', (route) => route.abort())
  await saveFrame(page).click()
  // Nothing to say about it: on a phone the timeline is put away while the box is open.
  await expect(page.getByRole('textbox', { name: /^Note at/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByText('The picture wasn’t saved.')).toBeVisible()
  await expect.poll(async () => (await notesOf(person)).map((note) => note.frame_storage_id)).toEqual([null])
  const [note] = await notesOf(person)
  await reaches(page, note!.at_seconds + 1)
  await page.unroute('**/api/dev-storage')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(async () => (await notesOf(person))[0]!.frame_storage_id).toBeTruthy()
  await expect(page.getByText('The picture wasn’t saved.')).toBeHidden()
  await page.reload()
  expect(Math.abs(secondsShown(await timeIn(page)) - note!.at_seconds)).toBeLessThan(0.3)
})

test('leaving the page while a frame is on its way doesn’t lose it', async ({ page, person }) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  await reaches(page, 1)
  let go = () => {}
  const waits = new Promise<void>((resolve) => (go = resolve))
  await page.route('**/api/dev-storage', async (route) => {
    await waits
    await route.continue()
  })
  const sending = page.waitForRequest('**/api/dev-storage')
  await saveFrame(page).click()
  await sending
  await page.getByRole('main').getByRole('link', { name: 'Agents' }).click()
  await page.waitForURL('**/series/**')
  go()
  await expect.poll(async () => (await notesOf(person))[0]?.frame_storage_id).toBeTruthy()
  await tab(page, 'Notes').click()
  await expect(page.getByRole('button', { name: /^Open the picture/ })).toBeVisible()
})

test('a deleted note comes back with its picture', async ({ page, person }) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  await reaches(page, 1)
  await saveFrame(page).click()
  await expect.poll(async () => (await notesOf(person))[0]?.frame_storage_id).toBeTruthy()
  const [before] = await notesOf(person)
  await page.getByRole('button', { name: /^More for the note/ }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect.poll(async () => (await notesOf(person)).length).toBe(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => notesOf(person)).toEqual([before])
  await page.reload()
  await expect(page.getByRole('button', { name: /^Open the picture/ })).toBeVisible()
  expect(await isStored(before!.frame_storage_id!)).toBe(true)
})

test('a recording has no frame to save', async ({ page, person }, info) => {
  const { ids } = await series(person, ['One'], makeAudio(folder, `${info.project.name}.m4a`, 9), 'audio')
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await expect(saveFrame(page)).toHaveCount(0)
  await page.keyboard.press('f')
  await page.keyboard.press('m')
  await page.getByRole('dialog', { name: 'What wasn’t clear?' }).getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByText(/^Saved \d+:\d+ to come back to$/)).toBeVisible()
  expect(await notesOf(person)).toEqual([])
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog')).toContainText('Write a note')
  await expect(page.getByRole('dialog')).not.toContainText('Save this picture')
})

test('a ten-page PDF is added while watching and read to its end, larger and smaller', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  const add = await openAdd(page)
  await add
    .getByLabel('PDF or image', { exact: true })
    .setInputFiles(makePdf(folder, `${info.project.name}_paper.pdf`, 10))
  await expect(add.getByLabel('Title')).toHaveValue(`${info.project.name} paper`)
  await add.getByLabel('Title').fill('Attention')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(add).toBeHidden()

  await page.getByRole('button', { name: 'Attention PDF' }).click()
  const reader = page.getByRole('dialog', { name: 'Attention' })
  const pages = reader.getByRole('region', { name: 'Pages' })
  await expect(pages.getByRole('group')).toHaveCount(10)
  for (const number of [1, 5, 10]) {
    const one = pages.getByRole('group', { name: `Page ${number} of 10` })
    await one.scrollIntoViewIfNeeded()
    await expect(one.getByText(`Page ${number} of 10`, { exact: true })).toBeVisible()
    // The words are there for the eye too: something dark was drawn.
    await expect
      .poll(() =>
        one.locator('canvas').evaluateAll(([canvas]) => {
          if (!(canvas instanceof HTMLCanvasElement)) return 255
          const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
          let darkest = 255
          for (let at = 0; at < data.length; at += 4) if (data[at + 3]) darkest = Math.min(darkest, data[at]!)
          return darkest
        }),
      )
      .toBeLessThan(80)
  }
  // Far away pages are given up again.
  await expect(pages.getByRole('group', { name: 'Page 1 of 10' }).locator('canvas')).toHaveCount(0)

  const last = pages.getByRole('group', { name: 'Page 10 of 10' })
  const before = (await last.boundingBox())!
  await reader.getByRole('button', { name: 'Zoom in' }).click()
  await expect(reader.getByText('125%')).toBeVisible()
  await expect.poll(async () => (await last.boundingBox())!.width / before.width).toBeGreaterThan(1.2)
  await expect(last).toBeInViewport()
  await reader.getByRole('button', { name: 'Zoom out' }).click()
  await expect.poll(async () => (await last.boundingBox())!.width).toBeCloseTo(before.width, 0)

  // The keys are for reading now, and not for the video behind.
  await page.keyboard.press('m')
  await page.keyboard.press('Escape')
  await expect(reader).toBeHidden()
  expect(must(await admin.from('marks').select().eq('owner_id', person.id))).toEqual([])
})

test('a PDF that storage refuses is explained, and so is one that is damaged', async ({ page, person }) => {
  const { ids } = await series(person)
  const bad = join(folder, 'damaged.pdf')
  writeFileSync(bad, '%PDF-1.4\nnothing else')
  await page.goto(`/watch/${ids[0]}`)
  const add = await openAdd(page)
  await add.getByLabel('PDF or image', { exact: true }).setInputFiles(bad)
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'damaged PDF' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('may be damaged')
  await page.getByRole('button', { name: 'Close' }).click()

  await page.route('**/api/dev-storage/*.pdf?*', (route) => route.fulfill({ status: 401 }))
  await page.getByRole('button', { name: 'damaged PDF' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Allow delivery of PDF and ZIP files')
})

test('an image is added to the whole series, opens with zoom, and its file goes when it is deleted', async ({
  page,
  person,
}, info) => {
  const { ids, slug } = await series(person, ['One', 'Two'])
  await page.goto(`/watch/${ids[0]}`)
  const add = await openAdd(page)
  await add
    .getByLabel('PDF or image', { exact: true })
    .setInputFiles(makeImage(folder, `${info.project.name} loop.png`))
  await add.getByRole('button', { name: 'The whole series' }).click()
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(add).toBeHidden()
  await page.goto(`/watch/${ids[1]}`)
  await tab(page, 'Materials').click()
  await page.getByRole('button', { name: `${info.project.name} loop Image, for the whole series` }).click()
  const picture = page.getByRole('dialog').getByRole('img')
  await expect(picture).toBeVisible()
  // Not its box on the screen, which still grows while the dialog opens.
  const widthOf = () => picture.evaluate((element) => (element as HTMLElement).offsetWidth)
  const width = await widthOf()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(async () => Math.abs((await widthOf()) - width * 1.25)).toBeLessThan(2)
  await page.getByRole('button', { name: 'Close' }).click()

  await page.goto(`/series/${slug}`)
  await tab(page, 'Materials').click()
  const [row] = await materialsOf(person)
  expect(row).toMatchObject({ episode_id: null, kind: 'image' })
  await page.getByRole('button', { name: /^More for .* loop$/ }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete image' }).click()
  await expect(page.getByRole('button', { name: 'Add material' })).toBeFocused()
  await expect.poll(() => isStored(row!.storage_id!)).toBe(false)
})

test('a file over 10 MB is refused with its size and the limit, and nothing is sent', async ({ page, person }) => {
  const { ids } = await series(person)
  await page.goto(`/watch/${ids[0]}`)
  let asked = false
  await page.route('**/api/uploads/ticket', (route) => {
    asked = true
    return route.continue()
  })
  const add = await openAdd(page)
  const input = add.getByLabel('PDF or image', { exact: true })
  await input.setInputFiles({ name: 'book.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(12_300_000) })
  await expect(add.getByRole('alert')).toHaveText('“book.pdf” is 13 MB. The most that can be stored is 10 MB.')
  await input.setInputFiles({ name: 'letter.docx', mimeType: '', buffer: Buffer.alloc(10) })
  await expect(add.getByRole('alert')).toContainText('Choose a PDF')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(add.getByText('Choose a file first.')).toBeVisible()
  expect(asked).toBe(false)
})

test('a link opens in a new tab, and one that runs code is refused', async ({ page, person }) => {
  const { slug } = await series(person)
  await page.goto(`/series/${slug}`)
  const add = await openAdd(page)
  await add.getByRole('button', { name: 'Link' }).click()
  await add.getByLabel('Link').last().fill('javascript:alert(1)')
  await add.getByLabel('Title').fill('Explainer')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(add.getByText('Use a full link, starting with https://')).toBeVisible()
  expect(await materialsOf(person)).toEqual([])
  await add.getByLabel('Link').last().fill('example.com/explainer')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(add).toBeHidden()
  const link = page.getByRole('link', { name: /^Explainer/ })
  await expect(link).toHaveAttribute('href', 'https://example.com/explainer')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', /noopener/)
})

test('a text is written, read and changed, does no harm, and isn’t lost by pressing Escape', async ({
  page,
  person,
}) => {
  const { slug } = await series(person)
  await page.goto(`/series/${slug}`)
  let harmed = false
  page.on('dialog', (dialog) => {
    harmed = true
    void dialog.dismiss()
  })
  const add = await openAdd(page)
  await add.getByRole('button', { name: 'Text' }).click()
  await add.getByLabel('Title').fill('Summary')
  await add
    .getByLabel('Text')
    .last()
    .fill('**Query** asks\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>')
  await page.keyboard.press('Escape')
  await expect(add).toBeVisible()
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(add).toBeHidden()

  await page.getByRole('button', { name: 'Summary Text' }).click()
  const reader = page.getByRole('dialog', { name: 'Summary' })
  await expect(reader.locator('strong')).toHaveText('Query')
  await expect(reader.locator('script, img')).toHaveCount(0)
  expect(harmed).toBe(false)
  await reader.getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit text' })
  await edit.getByLabel('Text').fill('*Key* offers')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(edit).toBeHidden()
  await page.getByRole('button', { name: 'Summary Text' }).click()
  await expect(reader.locator('em')).toHaveText('Key')
})
