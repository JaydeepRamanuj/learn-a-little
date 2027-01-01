import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { admin, createPerson, createSeries, must, removePerson, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, signIn, takenOver, test } from './library-person'
import { button, isPlaying, noteBox, pictureAt, reaches, seconds } from './watching'
import { smallest } from './sizes'

// These tests are about writing while something plays, so the video may start by itself.
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
let start: string
let end: string
let long: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'capture-'))
  // Together one episode of 9 seconds.
  start = makeVideo(folder, { name: 'start.mp4', seconds: 5 })
  end = makeVideo(folder, { name: 'end.mp4', seconds: 4, from: 5 })
  long = makeVideo(folder, { name: 'long.mp4', seconds: 60 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function series(person: Person, episodes: Record<string, string[]>) {
  const made = await createSeries(person, 'Agents')
  const ids: string[] = []
  for (const [title, files] of Object.entries(episodes))
    ids.push(await addEpisode(person, made.id, title, files, 'video'))
  return { ...made, ids }
}
const addNote = async (person: Person, episode_id: string, at_seconds: number, body_md: string) =>
  must(await person.client.from('notes').insert({ episode_id, at_seconds, body_md }).select('id').single()).id
const addMark = async (person: Person, episode_id: string, at_seconds: number, reason = '') =>
  must(await person.client.from('marks').insert({ episode_id, at_seconds, reason }).select('id').single()).id
const notesOf = async (person: Person) =>
  must(await admin.from('notes').select('id, at_seconds, body_md').eq('owner_id', person.id).order('at_seconds'))
const marksOf = async (person: Person) =>
  must(await admin.from('marks').select('id, at_seconds, reason, resolved_at').eq('owner_id', person.id))

const newNote = (page: Page) => page.getByRole('textbox', { name: 'New note' })
const tab = (page: Page, name: 'Notes' | 'Unclear' | 'Episodes') => page.getByRole('tab', { name })
const isPhone = (info: { project: { name: string } }) => info.project.name === 'phone'

test('a note is written with the keyboard while the video plays on, Enter adds a line, Ctrl+Enter saves, and it keeps the time it was begun', async ({
  page,
  person,
}, info) => {
  test.skip(isPhone(info), 'There is a test for a finger below')
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}?t=10`)
  await isPlaying(page)
  await reaches(page, 10.5)
  await page.keyboard.press('n')
  await expect(newNote(page)).toBeFocused()
  // The letter that got one here isn't part of the note.
  await expect(newNote(page)).toHaveValue('')
  const begun = await seconds(page)
  await reaches(page, begun + 2)
  await page.keyboard.type('Tools are **functions**, m n < >')
  await page.keyboard.press('Enter')
  await page.keyboard.type('that a model may call')
  await isPlaying(page)
  await expect(newNote(page)).toHaveValue('Tools are **functions**, m n < >\nthat a model may call')
  await page.keyboard.press('Control+Enter')

  const notes = page.getByRole('tabpanel', { name: 'Notes' })
  await expect(notes.getByRole('listitem')).toHaveCount(1)
  await expect(notes.locator('strong')).toHaveText('functions')
  await expect(notes.locator('br')).toHaveCount(1)
  await expect(newNote(page)).toHaveValue('')
  await isPlaying(page)
  await expect.poll(async () => (await notesOf(person)).length).toBe(1)
  const [note] = await notesOf(person)
  expect(note!.body_md).toBe('Tools are **functions**, m n < >\nthat a model may call')
  expect(Math.abs(note!.at_seconds - begun)).toBeLessThan(0.7)

  // The keys belong to the player again.
  await page.keyboard.press('Space')
  await expect(button(page, 'Play')).toBeVisible()
  // And the time leads back.
  await notes.getByRole('button', { name: /^Go to 0:1/ }).click()
  await expect.poll(() => seconds(page)).toBeCloseTo(note!.at_seconds, 0)
})

test('with a finger, Note opens a sheet with the time it was opened, Enter adds a line, and the button saves', async ({
  page,
  person,
}, info) => {
  test.skip(!isPhone(info), 'Only a phone has the sheet')
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}?t=10`)
  await isPlaying(page)
  await reaches(page, 10.5)
  // Not on the page: the keyboard would leave no room for it beside the video.
  await expect(newNote(page)).toHaveCount(0)
  const opened = await seconds(page)
  await page.getByRole('main').getByRole('button', { name: 'Note', exact: true }).tap()
  const sheet = page.getByRole('dialog', { name: 'New note' })
  await expect(newNote(page)).toBeFocused()
  // Behind the sheet the timeline is hidden from roles, but goes on.
  await expect
    .poll(async () => Number(await page.locator('input[aria-label="Position"]').inputValue()))
    .toBeGreaterThan(opened + 2)
  await page.keyboard.type('one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two')
  await expect(newNote(page)).toHaveValue('one\ntwo')
  // Closed by mistake, the words wait for the next time.
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await page.getByRole('main').getByRole('button', { name: 'Note', exact: true }).tap()
  await expect(newNote(page)).toHaveValue('one\ntwo')
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap()
  await expect(sheet).toBeHidden()
  await isPlaying(page)
  await expect.poll(async () => (await notesOf(person)).map((note) => note.body_md)).toEqual(['one\ntwo'])
  expect(Math.abs((await notesOf(person))[0]!.at_seconds - opened)).toBeLessThan(0.7)
  // Several lines are kept, and shown as several lines.
  await expect(page.getByRole('tabpanel', { name: 'Notes' }).locator('br')).toHaveCount(1)
})

test('where the keyboard covers the page instead, as in Safari, the sheet moves above it', async ({
  page,
  person,
}, info) => {
  test.skip(!isPhone(info), 'Only a phone has a keyboard on its screen')
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}`)
  await (await noteBox(page, info)).tap()
  await page.evaluate(() => {
    // The browser shows 500 of the 844 pixels, and has pushed the page up by 40.
    const view = window.visualViewport!
    Object.defineProperty(view, 'height', { value: 500, configurable: true })
    Object.defineProperty(view, 'offsetTop', { value: 40, configurable: true })
    view.dispatchEvent(new Event('resize'))
  })
  await expect
    .poll(async () => {
      const box = (await newNote(page).boundingBox())!
      return box.y + box.height
    })
    .toBeLessThanOrEqual(540)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.scrollTo(0, 200))
  // The video stays at the top of what can be seen.
  await expect.poll(async () => (await page.locator('[data-status]').boundingBox())!.y).toBeCloseTo(40, 0)
})

test('what is being written survives a reload, with its time, which can be changed to now', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person, { One: [long], Two: [long] })
  await page.goto(`/watch/${ids[0]}?t=20`)
  await isPlaying(page)
  await (await noteBox(page, info)).fill('Half a tho')
  await expect(page.getByText(/^Note at 0:2\d$/)).toBeVisible()
  const time = (await page.getByText(/^Note at 0:2\d$/).textContent())!
  await page.reload()
  await expect(await noteBox(page, info)).toHaveValue('Half a tho')
  await expect(page.getByText(time, { exact: true })).toBeVisible()

  // Each episode has its own.
  await page.goto(`/watch/${ids[1]}`)
  await expect(await noteBox(page, info)).toHaveValue('')

  await page.goto(`/watch/${ids[0]}?t=40`)
  await isPlaying(page)
  await noteBox(page, info)
  await page.getByRole('button', { name: /^Change to 0:4\d$/ }).click()
  await expect(page.getByText(/^Note at 0:4\d$/)).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await notesOf(person))[0]?.at_seconds).toBeGreaterThan(39)
  await page.reload()
  await expect(page.getByRole('tabpanel', { name: 'Notes' }).getByText('Half a tho')).toBeVisible()
  await expect(await noteBox(page, info)).toHaveValue('')
})

test('a note that can’t be saved says so, survives a reload, and is saved once the network is back', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person, { One: [long] })
  const old = await addNote(person, ids[0]!, 3, 'Old')
  await page.goto(`/watch/${ids[0]}`)
  // Not with `page.route`: what a closing page sends gets past it.
  await page.addInitScript(() => {
    const real = window.fetch
    window.fetch = (address, options) =>
      String(address).startsWith('/api/capture') && !('online' in window)
        ? Promise.reject(new TypeError())
        : real(address, options)
  })
  await page.reload()
  await (await noteBox(page, info)).fill('Precious')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Not saved, retrying')).toBeVisible()
  await page.getByText('Old', { exact: true }).click()
  await page.getByRole('textbox', { name: 'Note at 0:03' }).fill('Old, but better')
  await page.reload()
  await expect(page.getByText('Precious')).toBeVisible()
  await expect(page.getByText('Old, but better')).toBeVisible()
  expect(await notesOf(person)).toMatchObject([{ id: old, body_md: 'Old' }])

  await page.evaluate(() => {
    Object.assign(window, { online: true })
    window.dispatchEvent(new Event('online'))
  })
  await expect
    .poll(async () => (await notesOf(person)).map((note) => note.body_md).toSorted())
    .toEqual(['Old, but better', 'Precious'])
  await expect(page.getByText('Not saved, retrying')).toBeHidden()
})

test('a note is changed where it stands and saves itself; deleted, it can come back as itself', async ({
  page,
  person,
}) => {
  const { ids } = await series(person, { One: [long] })
  const id = await addNote(person, ids[0]!, 12, 'First')
  await page.goto(`/watch/${ids[0]}`)
  const menu = page.getByRole('button', { name: 'More for the note at 0:12' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const box = page.getByRole('textbox', { name: 'Note at 0:12' })
  await expect(box).toBeFocused()
  await box.fill('First, changed')
  // Nobody presses anything.
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  expect(await notesOf(person)).toMatchObject([{ id, body_md: 'First, changed' }])
  await box.fill('')
  await page.keyboard.press('Escape')
  await expect(box).toBeHidden()
  await expect(menu).toBeFocused()
  await expect(page.getByText('First', { exact: true })).toBeVisible()
  await expect.poll(async () => (await notesOf(person))[0]?.body_md).toBe('First')

  // Deleting right after typing: the words on their way don't bring it back.
  await page.getByText('First', { exact: true }).click()
  await box.fill('First, and last')
  await menu.click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByText('No notes yet.')).toBeVisible()
  await expect.poll(() => notesOf(person)).toEqual([])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('First, and last')).toBeVisible()
  await expect.poll(() => notesOf(person)).toEqual([{ id, at_seconds: 12, body_md: 'First, and last' }])
})

test('HTML in a note does nothing, and its links open elsewhere', async ({ page, person }) => {
  const { ids } = await series(person, { One: [long] })
  const body =
    '<script>document.title = "taken"</script><img src=x onerror="document.title = \'taken\'">\n\n[bad](javascript:alert(1)) [good](https://example.com/)'
  await addNote(person, ids[0]!, 1, body)
  await page.goto(`/watch/${ids[0]}`)
  const notes = page.getByRole('tabpanel', { name: 'Notes' })
  await expect(notes.getByRole('link', { name: 'good' })).toHaveAttribute('target', '_blank')
  await expect(notes.getByRole('link')).toHaveCount(1)
  await expect(notes.locator('img, script')).toHaveCount(0)
  await expect(page).toHaveTitle(/One/)
})

test('a press saves the moment of the press, pauses and asks what wasn’t clear; Save keeps the words and plays on', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}?t=30`)
  await isPlaying(page)
  const press = () => (isPhone(info) ? button(page, "Didn't get this").tap() : page.keyboard.press('m'))
  const pressed = await seconds(page)
  await press()
  const dialog = page.getByRole('dialog', { name: 'What wasn’t clear?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'What wasn’t clear' })).toBeFocused()
  await expect(page.locator('[data-status="paused"]')).toBeAttached()
  // Saved already, with the time of the press, however long the question takes.
  await expect.poll(() => marksOf(person)).toHaveLength(1)
  expect(Math.abs((await marksOf(person))[0]!.at_seconds - pressed)).toBeLessThan(0.7)
  await page.keyboard.type('Too fast')
  await page.keyboard.press('Enter')
  await page.keyboard.type('and why keys?')
  await page.keyboard.press(isPhone(info) ? 'Tab' : 'Control+Enter')
  if (isPhone(info)) await dialog.getByRole('button', { name: 'Save', exact: true }).tap()
  await expect(dialog).toBeHidden()
  await isPlaying(page)
  await expect.poll(() => marksOf(person)).toMatchObject([{ reason: 'Too fast\nand why keys?', resolved_at: null }])
  await expect(page.getByText(/^Saved 0:3\d to come back to$/)).toBeVisible()

  // Pressing again near it opens its words, as before.
  await press()
  const why = page.getByRole('textbox', { name: /^What was unclear at 0:3/ })
  await expect(why).toBeFocused()
  await expect(why).toHaveValue('Too fast\nand why keys?')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /^Change why: Too fast/ })).toBeFocused()
  expect(await marksOf(person)).toHaveLength(1)
})

test('Skip keeps the moment without words, closing is Skip, Undo takes it away, and Play that again goes back 10 seconds', async ({
  page,
  person,
}) => {
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}?t=30`)
  const dialog = page.getByRole('dialog', { name: 'What wasn’t clear?' })
  await button(page, "Didn't get this").click()
  await dialog.getByRole('button', { name: 'Undo' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Nothing marked in this episode.')).toBeVisible()
  await expect.poll(() => marksOf(person)).toEqual([])

  await button(page, "Didn't get this").click()
  await dialog.getByRole('button', { name: 'Skip' }).click()
  await expect.poll(() => marksOf(person)).toMatchObject([{ reason: '' }])
  const [first] = await marksOf(person)
  await expect(page.getByRole('button', { name: 'Add why: No reason added' })).toBeVisible()

  // Escape, as any other way out, is Skip too.
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click()
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click()
  await button(page, "Didn't get this").click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect.poll(() => marksOf(person)).toHaveLength(2)

  // From the message, and from the moment.
  await page.getByRole('button', { name: 'Play that again' }).first().click()
  await isPlaying(page)
  const second = (await marksOf(person)).find((mark) => mark.id !== first!.id)!
  expect(await seconds(page)).toBeLessThan(second.at_seconds - 8)
  await page.getByRole('button', { name: /^Play that again, from 10 seconds before 0:3/ }).click()
  await isPlaying(page)
  expect(Math.abs((await seconds(page)) - (first!.at_seconds - 10))).toBeLessThan(1.5)
})

test('marking a moment in the middle of a note leaves the note alone', async ({ page, person }, info) => {
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}?t=30`)
  await (await noteBox(page, info)).fill('Half a tho')
  if (isPhone(info)) await page.keyboard.press('Escape')
  await button(page, "Didn't get this").click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(tab(page, 'Unclear')).toContainText('1')
  await expect(await noteBox(page, info)).toHaveValue('Half a tho')
})

test('unclear moments open 15 seconds earlier, are cleared, and are found again among the cleared', async ({
  page,
  person,
}) => {
  const { ids, slug } = await series(person, { One: [long], Two: [long] })
  await addMark(person, ids[0]!, 40, 'Keys and values')
  await addMark(person, ids[0]!, 8)
  await addNote(person, ids[0]!, 41, 'A note')
  await page.goto(`/series/${slug}`)
  await expect(page.getByRole('img', { name: '0% watched, 1 note, 2 unclear moments' })).toBeVisible()
  await tab(page, 'Unclear').click()
  await expect(page.getByRole('link', { name: 'Go to 15 seconds before 0:08' })).toHaveAttribute('href', /t=0$/)
  await page.getByRole('button', { name: 'Clear now, moment at 0:08' }).click()
  await expect(tab(page, 'Unclear')).toContainText('1')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tab(page, 'Unclear')).toContainText('2')
  await page.getByRole('button', { name: 'Clear now, moment at 0:08' }).click()
  await page.getByRole('button', { name: 'Show cleared (1)' }).click()
  await expect(page.getByRole('button', { name: 'Still unclear, moment at 0:08' })).toBeVisible()
  await tab(page, 'Episodes').click()
  await expect(page.getByRole('img', { name: '0% watched, 1 note, 1 unclear moment' })).toBeVisible()

  await tab(page, 'Unclear').click()
  await page.getByRole('link', { name: 'Go to 15 seconds before 0:40' }).click()
  await isPlaying(page)
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(25)
  expect(await seconds(page)).toBeLessThan(32)
  // Where it is open already, the same.
  await tab(page, 'Unclear').click()
  await reaches(page, 27)
  await page.getByRole('button', { name: 'Go to 15 seconds before 0:40' }).click()
  await expect.poll(() => seconds(page)).toBeLessThan(27)
  expect(await seconds(page)).toBeGreaterThanOrEqual(24.9)

  await page.getByRole('button', { name: 'Clear now, moment at 0:40' }).click()
  await expect(page.getByText('Nothing marked in this episode.')).toBeVisible()
  // The page one goes back to was made before that.
  await page.goBack()
  await expect(page.getByRole('img', { name: /1 note$/ })).toBeVisible()
  await expect.poll(async () => (await marksOf(person)).filter((mark) => !mark.resolved_at)).toEqual([])
})

test('notes just before and just after a join open in the right file', async ({ page, person }) => {
  const { ids, slug } = await series(person, { One: [start, end] })
  await addNote(person, ids[0]!, 4.8, 'Before')
  await addNote(person, ids[0]!, 5.2, 'After')
  await page.goto(`/watch/${ids[0]}`)
  await button(page, 'Pause').click()
  for (const [name, time] of [
    ['Go to 0:05', 5.2],
    ['Go to 0:04', 4.8],
  ] as const) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect.poll(() => seconds(page)).toBeCloseTo(time, 1)
    await pictureAt(page, time)
  }
  await page.goto(`/series/${slug}`)
  await tab(page, 'Notes').click()
  await expect(page.getByRole('heading', { level: 3, name: 'One' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to 0:05' })).toHaveAttribute('href', `/watch/${ids[0]}?t=5.2`)
})

test('pins stand along the timeline and lead to their moment, however close they are', async ({
  page,
  person,
}, info) => {
  const { ids } = await series(person, { One: [long] })
  await addNote(person, ids[0]!, 15, 'Left')
  await addNote(person, ids[0]!, 15.2, 'Right beside it')
  await addMark(person, ids[0]!, 45)
  await page.goto(`/watch/${ids[0]}?t=2`)
  await button(page, 'Pause').click()
  await expect(page.locator('[data-pin="note"]')).toHaveCount(2)
  await expect(page.getByRole('tabpanel', { name: 'Notes' }).getByRole('listitem')).toHaveCount(2)
  const line = (await page.locator('[data-slot="slider-track"]').boundingBox())!
  const pin = (await page.locator('[data-pin="mark"]').boundingBox())!
  expect((pin.x + pin.width / 2 - line.x) / line.width).toBeCloseTo(0.75, 2)
  if (isPhone(info)) return
  await page.locator('[data-pin="mark"]').hover()
  await expect(page.getByText('0:45 Unclear')).toBeVisible()
  await page.locator('[data-pin="mark"]').click()
  await expect.poll(() => seconds(page)).toBeCloseTo(30, 0)
})

test('the library shows the last note and the latest three moments that are still unclear', async ({
  page,
  person,
}) => {
  const { ids } = await series(person, { One: [long] })
  await page.goto('/')
  await expect(page.getByText('Nothing marked.')).toBeVisible()
  must(
    await person.client
      .from('progress')
      .insert({ episode_id: ids[0]!, position_seconds: 20, recorded_at: new Date().toISOString() })
      .select(),
  )
  await addNote(person, ids[0]!, 10, 'Tools are **functions**')
  await addNote(person, ids[0]!, 30, 'Not there yet')
  for (const [at, reason] of [
    [50, 'Oldest'],
    [40, 'Second'],
    [20, ''],
    [30, 'Newest'],
  ] as const)
    await addMark(person, ids[0]!, at, reason)
  await page.reload()
  await expect(page.getByText('Your last note: Tools are functions')).toBeVisible()
  await expect(page.getByRole('img', { name: '33% watched, 2 notes, 4 unclear moments' })).toBeVisible()
  const moments = page.getByRole('region', { name: 'Still unclear' }).getByRole('link')
  await expect(moments).toHaveText([/0:30Newest/, /0:20No reason added/, /0:40Second/])
  await moments.first().click()
  await isPlaying(page)
  expect(await seconds(page)).toBeLessThan(18)
  expect(await seconds(page)).toBeGreaterThanOrEqual(15)
})

test('the video waits while someone types only if they asked for that', async ({ page, person }, info) => {
  test.skip(isPhone(info), 'On a phone the box is in a sheet: the next test')
  const { ids } = await series(person, { One: [long] })
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await newNote(page).pressSequentially('Plays on')
  await isPlaying(page)
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await page.goto('/settings')
  const choice = page.getByRole('switch', { name: 'Pause while typing' })
  await expect(choice).not.toBeChecked()
  await choice.click()
  await expect
    .poll(async () => must(await admin.from('user_settings').select('pause_while_typing').eq('owner_id', person.id)))
    .toEqual([{ pause_while_typing: true }])
  await page.reload()
  await expect(choice).toBeChecked()

  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  await newNote(page).click()
  await isPlaying(page)
  await newNote(page).pressSequentially('Waits')
  await expect(button(page, 'Play')).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await isPlaying(page)

  // Leaving the box, too.
  await newNote(page).pressSequentially('Half')
  await expect(button(page, 'Play')).toBeVisible()
  await tab(page, 'Notes').focus()
  await isPlaying(page)
  // And leaving it with the play button plays, not plays and stops again.
  await newNote(page).pressSequentially(' a thought')
  await button(page, 'Play').click()
  await isPlaying(page)
  const now = await seconds(page)
  await reaches(page, now + 0.7)
  await isPlaying(page)
  // Someone who had stopped the video themselves finds it as they left it.
  await button(page, 'Pause').click()
  await newNote(page).pressSequentially(', done')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Half a thought, done')).toBeVisible()
  await expect(button(page, 'Play')).toBeVisible()
})

test('in the sheet on a phone, the video waits while someone types, and goes on when it is closed', async ({
  page,
  person,
}, info) => {
  test.skip(!isPhone(info), 'Only a phone has the sheet')
  const { ids } = await series(person, { One: [long] })
  await person.client.from('user_settings').update({ pause_while_typing: true }).eq('owner_id', person.id)
  await page.goto(`/watch/${ids[0]}`)
  await isPlaying(page)
  const box = await noteBox(page, info)
  await box.pressSequentially('Waits')
  // Behind the sheet.
  await expect(page.locator('[data-status="paused"]')).toBeAttached()
  await page.getByRole('dialog', { name: 'New note' }).getByRole('button', { name: 'Save', exact: true }).tap()
  await isPlaying(page)
  // Closing it without saving, too.
  await (await noteBox(page, info)).pressSequentially('Half')
  await expect(page.locator('[data-status="paused"]')).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'New note' })).toBeHidden()
  await isPlaying(page)
})

test('going away in the middle of a word still saves it', async ({ page, person }) => {
  const { ids, slug } = await series(person, { One: [long] })
  await addNote(person, ids[0]!, 5, 'First')
  await page.goto(`/series/${slug}`)
  await tab(page, 'Notes').click()
  await page.getByText('First', { exact: true }).click()
  await page.getByRole('textbox', { name: 'Note at 0:05' }).pressSequentially(', more')
  await page.goto('about:blank')
  await expect.poll(async () => (await notesOf(person))[0]?.body_md).toBe('First, more')
})

test('everything about notes fits the screen and a thumb, whatever is written', async ({ page, person }) => {
  const { ids, slug } = await series(person, { [`${'Long title '.repeat(11)}`.trim()]: [long] })
  await addNote(person, ids[0]!, 5, `${'x'.repeat(300)}\n\n    ${'code '.repeat(60)}`)
  await addMark(person, ids[0]!, 20, 'ध्यान कैसे काम करता है? '.repeat(6))
  await addMark(person, ids[0]!, 30, 'y'.repeat(300))
  const fits = async (shown: Locator) => {
    // Until React takes the page over, a phone has the laptop's note box (`usePhone` is false on the server).
    await takenOver(page)
    // The phone's layout comes in the drawing after that one. Its note box is in a sheet, not on the page.
    if (test.info().project.name === 'phone')
      await expect(page.getByRole('main').getByRole('textbox', { name: 'New note' })).toHaveCount(0)
    // A tab that was left is still there for a moment, and would go away in the middle of measuring.
    await expect(shown).toBeVisible()
    await expect.poll(() => page.getByRole('tabpanel').count()).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const least = smallest(test.info().project.name)
    const small = await page
      .getByRole('main')
      .locator('a:visible:not(p a), button:visible:not([data-pin])')
      .evaluateAll(
        (controls, least) =>
          controls
            .filter((control) => {
              const { width, height } = control.getBoundingClientRect()
              return Math.min(width, height) < least
            })
            .map((control) => control.outerHTML),
        least,
      )
    expect(small).toEqual([])
  }
  await page.goto(`/watch/${ids[0]}`)
  await fits(page.getByText(/^x+$/))
  await tab(page, 'Unclear').click()
  await fits(page.getByText(/^(Change why: )?y+$/))
  await page.goto(`/series/${slug}`)
  await tab(page, 'Notes').click()
  await fits(page.getByText(/^x+$/))
  await tab(page, 'Unclear').click()
  await fits(page.getByText(/^(Change why: )?y+$/))
  await page.goto('/')
  await fits(page.getByRole('region', { name: 'Still unclear' }))
})

test('what one person changes is never saved as someone else’s who signed in meanwhile', async ({ page, person }) => {
  const { ids, slug } = await series(person, { One: [long] })
  await addMark(person, ids[0]!, 40, 'Mine')
  const second = await createPerson('second')
  const other = await page.context().newPage()
  try {
    await page.goto(`/series/${slug}`)
    await tab(page, 'Unclear').click()
    await page.context().clearCookies()
    await signIn(other, second)
    const answer = page.waitForResponse('**/api/capture*')
    await page.getByRole('button', { name: 'Clear now, moment at 0:40' }).click()
    // Not 404: that would be for good, and the first person can still save it.
    expect((await answer).status()).toBe(401)
    expect(await marksOf(second)).toEqual([])

    await page.context().clearCookies()
    await signIn(other, person)
    await expect.poll(async () => (await marksOf(person))[0]!.resolved_at, { timeout: 20_000 }).not.toBeNull()

    // A place in an episode says whose it is too.
    await page.goto(`/watch/${ids[0]}`)
    const place = page.waitForRequest('**/api/progress*')
    await isPlaying(page)
    await button(page, 'Pause').click()
    expect(new URL((await place).url()).searchParams.get('person')).toBe(person.id)
  } finally {
    await other.close()
    await removePerson(second)
  }
})
