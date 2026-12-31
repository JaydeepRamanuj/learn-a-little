import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { createSeries, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
let first: string
let second: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'full-screen-'))
  // One episode in two parts of 40 seconds, so that it plays on across a join.
  first = makeVideo(folder, { name: 'first.mp4', seconds: 40 })
  second = makeVideo(folder, { name: 'second.mp4', seconds: 40 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function episode(person: Person) {
  const made = await createSeries(person, 'Agents')
  return addEpisode(person, made.id, 'One', [first, second], 'video')
}

/** The timeline of the page, which stays behind the full screen view. */
const seconds = async (page: Page) =>
  Number(await page.locator('[data-player-tools] input[aria-label="Position"]').inputValue())
const playing = (page: Page) => expect(page.locator('[data-status="playing"]')).toBeAttached()
const paused = (page: Page) => expect(page.locator('[data-status="paused"]')).toBeAttached()
const view = (page: Page) => page.locator('[data-full]')
const leaveButton = (page: Page) => view(page).getByRole('button', { name: 'Leave full screen' })
const inView = (page: Page, name: string) => view(page).getByRole('button', { name, exact: true })
/** Where on the picture: a third of the way in from the left, the middle, or from the right. */
const at = async (page: Page, where: 'left' | 'middle' | 'right') => {
  const box = (await page.locator('[data-status]').boundingBox())!
  return {
    x: box.x + box.width * (where === 'left' ? 0.15 : where === 'right' ? 0.85 : 0.5),
    y: box.y + box.height * 0.45,
  }
}

test('full screen covers the screen, shows its controls on a tap and puts them away again, and is left by Escape or Back', async ({
  page,
  person,
}) => {
  const id = await episode(person)
  await page.goto(`/watch/${id}?t=30`)
  await playing(page)
  await page.getByRole('main').getByRole('button', { name: 'Full screen' }).click()
  await expect(view(page)).toBeAttached()
  const size = page.viewportSize()!
  await expect
    .poll(async () => {
      const box = (await page.locator('[data-status]').boundingBox())!
      return [Math.round(box.width), Math.round(box.height)]
    })
    .toEqual([size.width, size.height])
  // Where the browser has its own full screen, it is asked for.
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  // Only the picture, until it is tapped.
  await expect(leaveButton(page)).toHaveCount(0)
  const middle = await at(page, 'middle')
  await page.mouse.click(middle.x, middle.y)
  await expect(leaveButton(page)).toBeVisible()
  await expect(inView(page, "Didn't get this")).toBeVisible()
  await expect(inView(page, 'Note')).toBeVisible()
  // A tap on the picture keeps playing.
  await playing(page)

  // The buttons work, and keep the controls while they are used.
  const before = await seconds(page)
  await inView(page, 'Forward 10 seconds').click()
  await expect.poll(() => seconds(page)).toBeGreaterThan(before + 8)
  // Past the join into the second part, still playing.
  await expect.poll(() => seconds(page)).toBeGreaterThan(40.5)
  await playing(page)
  await view(page)
    .getByRole('button', { name: /^Speed 1×/ })
    .click()
  await expect(view(page).getByRole('button', { name: /^Speed 1.25×/ })).toBeVisible()
  // Then they go by themselves.
  await expect(leaveButton(page)).toHaveCount(0, { timeout: 6000 })

  // Paused, they stay.
  await page.keyboard.press('Space')
  await paused(page)
  await expect(leaveButton(page)).toBeVisible()
  await page.waitForTimeout(3500)
  await expect(leaveButton(page)).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(view(page)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await expect(page).toHaveURL(`/watch/${id}`)

  // The back button leaves full screen, not the page.
  await page.getByRole('main').getByRole('button', { name: 'Full screen' }).click()
  await expect(view(page)).toBeAttached()
  await page.goBack()
  await expect(view(page)).toHaveCount(0)
  await expect(page).toHaveURL(`/watch/${id}`)
  await expect(page.getByRole('heading', { name: 'One' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  // And the button to leave leaves without going back a page.
  await page.getByRole('main').getByRole('button', { name: 'Full screen' }).click()
  // Paused, so the controls are there without a tap.
  await leaveButton(page).click()
  await expect(view(page)).toHaveCount(0)
  await expect(page).toHaveURL(`/watch/${id}`)
})

test('in full screen a mark asks what wasn’t clear and a note opens its sheet, both over the picture', async ({
  page,
  person,
}) => {
  const id = await episode(person)
  await page.goto(`/watch/${id}?t=10`)
  await playing(page)
  await page.getByRole('main').getByRole('button', { name: 'Full screen' }).click()
  const middle = await at(page, 'middle')
  await page.mouse.click(middle.x, middle.y)
  await inView(page, "Didn't get this").click()
  const dialog = page.getByRole('dialog', { name: 'What wasn’t clear?' })
  await expect(dialog).toBeVisible()
  await page.keyboard.type('Too quick')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toBeHidden()
  // Still in full screen, playing again.
  await expect(view(page)).toBeAttached()
  await playing(page)

  await page.mouse.click(middle.x, middle.y)
  await inView(page, 'Note').click()
  const sheet = page.getByRole('dialog', { name: 'New note' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('textbox', { name: 'New note' })).toBeFocused()
  await page.keyboard.type('Written full screen')
  await sheet.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sheet).toBeHidden()
  await expect(view(page)).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tabpanel', { name: 'Notes' }).getByText('Written full screen')).toBeVisible()
})

test('a double tap on the left or right skips 10 seconds, holding plays at 2×, and a single tap still plays and pauses', async ({
  page,
  person,
}) => {
  const id = await episode(person)
  await page.goto(`/watch/${id}?t=30`)
  await playing(page)

  // Outside full screen a single tap plays and pauses, on the sides once no second tap came.
  const right = await at(page, 'right')
  const left = await at(page, 'left')
  await page.mouse.click(right.x, right.y)
  await paused(page)
  await page.mouse.click(left.x, left.y)
  await playing(page)

  let before = await seconds(page)
  await page.mouse.click(right.x, right.y)
  await page.mouse.click(right.x, right.y)
  await expect.poll(() => seconds(page)).toBeGreaterThan(before + 8)
  await playing(page)
  before = await seconds(page)
  await page.mouse.click(left.x, left.y)
  await page.mouse.click(left.x, left.y)
  await expect.poll(() => seconds(page)).toBeLessThan(before - 8)
  await playing(page)

  // Held: 2× until let go, and it isn't kept as one's speed.
  const middle = await at(page, 'middle')
  await page.mouse.move(middle.x, middle.y)
  await page.mouse.down()
  await expect(page.locator('[data-status]').getByText('2×')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.querySelector('video')?.playbackRate)).toBe(2)
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => document.querySelector('video')?.playbackRate)).toBe(1)
  await playing(page)

  // In full screen a single tap shows the controls instead, and a double tap still skips.
  await page.getByRole('main').getByRole('button', { name: 'Full screen' }).click()
  const wide = await at(page, 'right')
  before = await seconds(page)
  await page.mouse.click(wide.x, wide.y)
  await page.mouse.click(wide.x, wide.y)
  await expect.poll(() => seconds(page)).toBeGreaterThan(before + 8)
  await expect(leaveButton(page)).toHaveCount(0)
  await playing(page)
})

test('turning a phone sideways goes full screen, and turning it back leaves', async ({ page, person }, info) => {
  test.skip(info.project.name !== 'phone', 'Only a phone is turned')
  // Turning is not a tap, so the browser keeps its own full screen for itself, as iPhone always does. Here Playwright
  // would count as a tap, and then the window couldn't be turned back.
  await page.addInitScript(() => Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined }))
  const id = await episode(person)
  await page.goto(`/watch/${id}`)
  await playing(page)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(view(page)).toBeAttached()
  await playing(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(view(page)).toHaveCount(0)
  await expect(page).toHaveURL(`/watch/${id}`)
  // Not while writing: the keyboard would turn with it.
  await page.getByRole('main').getByRole('button', { name: 'Note', exact: true }).click()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.getByRole('dialog', { name: 'New note' })).toBeVisible()
  await expect(view(page)).toHaveCount(0)
})

test('a swipe goes between the tabs, and scrolling or selecting text doesn’t', async ({ page, person }, info) => {
  test.skip(info.project.name !== 'phone', 'Swiping is for a finger')
  const id = await episode(person)
  await page.goto(`/watch/${id}`)
  const touch = await page.context().newCDPSession(page)
  const panel = (await page.getByRole('tabpanel', { name: 'Notes' }).boundingBox())!
  const swipe = async (dx: number, dy: number) => {
    const x = panel.x + panel.width / 2 - dx / 2
    const y = panel.y + 40
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let step = 1; step <= 8; step++)
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + (dx * step) / 8, y: y + (dy * step) / 8 }],
      })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const selected = (name: string) =>
    expect(page.getByRole('tab', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-selected', 'true')

  await swipe(-150, 10)
  await selected('Unclear')
  await swipe(-150, 0)
  await selected('Transcript')
  await swipe(150, 0)
  await selected('Unclear')
  // Mostly up or down is scrolling.
  await swipe(-80, 120)
  await selected('Unclear')
  // Short of the first tab there is nothing, and with text selected nothing moves.
  await swipe(150, 0)
  await selected('Notes')
  await swipe(150, 0)
  await selected('Notes')
  await page.evaluate(() => {
    const text = document.querySelector('[role="tabpanel"] p')!
    window.getSelection()!.selectAllChildren(text)
  })
  await swipe(-150, 0)
  await selected('Notes')
})
