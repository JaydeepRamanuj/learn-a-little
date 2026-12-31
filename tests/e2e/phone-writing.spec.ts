import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
let long: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'phone-writing-'))
  long = makeVideo(folder, { name: 'long.mp4', seconds: 60 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function episode(person: Person) {
  const made = await createSeries(person, 'Agents')
  return addEpisode(person, made.id, 'One', [long], 'video')
}

const addNote = async (person: Person, episode_id: string, at_seconds: number, body_md: string) =>
  must(await person.client.from('notes').insert({ episode_id, at_seconds, body_md }).select('id').single()).id

type Way = 'android' | 'safari'
/**
 * The keyboard takes 360 of a 760-pixel phone. Android's way makes the page shorter (`resizes-content`); Safari's
 * covers it, shows the rest in the visual viewport, and may push the page up by some pixels.
 */
async function keyboardOpens(page: Page, way: Way) {
  if (way === 'android') await page.setViewportSize({ width: 360, height: 400 })
  else
    await page.evaluate(() => {
      const view = window.visualViewport!
      Object.defineProperty(view, 'height', { value: 400, configurable: true })
      Object.defineProperty(view, 'offsetTop', { value: 0, configurable: true })
      view.dispatchEvent(new Event('resize'))
    })
  // Both browsers then scroll the page until the field being typed in is above the keyboard. Chromium here doesn't.
  // Where the page can't scroll so far, Safari pushes it up behind the top of the screen.
  await page.evaluate((safari) => {
    const view = window.visualViewport!
    const { bottom } = document.activeElement!.getBoundingClientRect()
    if (bottom <= 400) return
    const before = window.scrollY
    window.scrollBy(0, bottom - 400 + 8)
    const left = bottom - 400 + 8 - (window.scrollY - before)
    if (!safari || left <= 0) return
    Object.defineProperty(view, 'offsetTop', { value: left, configurable: true })
    view.dispatchEvent(new Event('scroll'))
  }, way === 'safari')
}

async function keyboardCloses(page: Page) {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.evaluate(() => {
    const view = window.visualViewport!
    delete (view as { height?: number }).height
    delete (view as { offsetTop?: number }).offsetTop
    view.dispatchEvent(new Event('resize'))
  })
}

/** Nothing else is drawn over it, and all of it is on what the keyboard leaves of the screen. */
async function inSight(what: Locator) {
  await expect(what).toBeVisible()
  await expect
    .poll(() =>
      what.evaluate((element) => {
        const view = window.visualViewport!
        const { left, top, width, height } = element.getBoundingClientRect()
        const problems: string[] = []
        if (top < view.offsetTop - 1 || top + height > view.offsetTop + view.height + 1)
          problems.push(`from ${Math.round(top)} to ${Math.round(top + height)}, not within ${view.height}`)
        for (const y of [0.15, 0.5, 0.85])
          for (const x of [0.2, 0.5, 0.8]) {
            const there = document.elementFromPoint(left + width * x, top + height * y)
            if (there && !element.contains(there) && !there.contains(element))
              problems.push(`covered by ${there.outerHTML.slice(0, 60)}`)
          }
        return [...new Set(problems)]
      }),
    )
    .toEqual([])
}

for (const way of ['android', 'safari'] as const)
  test(`with the keyboard open ${way === 'android' ? 'as on Android' : 'as in Safari'}, nothing covers the box at 360 px`, async ({
    page,
    person,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'Only a phone has a keyboard on its screen')
    const id = await episode(person)
    await addNote(person, id, 5, 'An old note')
    await page.setViewportSize({ width: 360, height: 760 })
    await page.goto(`/watch/${id}`)

    // A new note, in its sheet.
    await page.getByRole('button', { name: 'Note', exact: true }).tap()
    const box = page.getByRole('dialog', { name: 'New note' }).getByRole('textbox', { name: 'New note' })
    await expect(box).toBeFocused()
    // Three lines at least, before anything is written.
    expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(88)
    await keyboardOpens(page, way)
    await page.keyboard.type('one')
    await page.keyboard.press('Enter')
    await page.keyboard.type('two')
    await inSight(box)
    await inSight(page.getByRole('button', { name: 'Save', exact: true }))
    await page.getByRole('button', { name: 'Save', exact: true }).tap()

    // Changing a note in the list.
    await keyboardCloses(page)
    await page.getByText('An old note').tap()
    await keyboardOpens(page, way)
    await inSight(page.getByRole('textbox', { name: 'Note at 0:05' }))
    expect((await page.getByRole('textbox', { name: 'Note at 0:05' }).boundingBox())!.height).toBeGreaterThanOrEqual(88)
    // The video stays in sight above it.
    await expect(page.locator('[data-status]')).toBeInViewport()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
    await page.keyboard.press('Escape')

    // A dialog on another page, with the dock of the app beneath it.
    await keyboardCloses(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'New series' }).tap()
    const dialog = page.getByRole('dialog', { name: 'New series' })
    const description = dialog.getByRole('textbox').last()
    await description.tap()
    await keyboardOpens(page, way)
    await inSight(description)
    await inSight(dialog.getByRole('button', { name: /^(Create|Save)/ }))
  })
