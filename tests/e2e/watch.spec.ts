import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createPerson, createSeries, must, removePerson, type Person } from '../db/helpers'
import { makeAudio, makeVideo } from '../helpers/media'
import { inFront } from '../helpers/player-page'
import { addEpisode, signIn, test } from './library-person'

// As strict as a phone: nothing plays until the page has been tapped.
test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } })

let folder: string
let start: string
let end: string
let short: string
let long: string
let sound: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'watch-'))
  // The first two are one episode of 9 seconds.
  start = makeVideo(folder, { name: 'start.mp4', seconds: 5 })
  end = makeVideo(folder, { name: 'end.mp4', seconds: 4, from: 5 })
  short = makeVideo(folder, { name: 'short.mp4', seconds: 2 })
  long = makeVideo(folder, { name: 'long.mp4', seconds: 60 })
  sound = makeAudio(folder, 'sound.m4a', 6)
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const button = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name, exact: true })
const timeline = (page: Page) => page.getByRole('slider', { name: 'Position' })
const seconds = async (page: Page) => Number(await timeline(page).inputValue())
const reaches = (page: Page, time: number) =>
  expect.poll(() => seconds(page), { timeout: 15_000 }).toBeGreaterThan(time)
const isPlaying = (page: Page) => expect(button(page, 'Pause')).toBeVisible()
/** The picture on screen is the one that belongs to the time the page shows. */
const pictureAt = (page: Page, time: number) =>
  expect.poll(async () => Math.abs((await inFront(page)).picture - time)).toBeLessThan(0.3)
const saved = async (episodeId: string) =>
  must(await admin.from('progress').select('position_seconds, completed_at').eq('episode_id', episodeId))[0]
const savedAt = (episodeId: string, time: number) =>
  expect.poll(async () => Math.abs(((await saved(episodeId))?.position_seconds ?? -99) - time)).toBeLessThan(1)

/**
 * In a tab of its own, where nobody has tapped yet, so that the browser refuses to start. Signing in counts as a tap for
 * the pages after it, and so does everything Playwright asks a page; that is why the page itself says when it is ready.
 */
async function openPaused(page: Page, address: string) {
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

async function series(person: Person, episodes: Record<string, string[]>, kind: 'video' | 'audio' = 'video') {
  const made = await createSeries(person, 'Agents')
  const ids: string[] = []
  for (const [title, files] of Object.entries(episodes)) ids.push(await addEpisode(person, made.id, title, files, kind))
  return { ...made, ids }
}

test('one tap in the library and it plays on, through a join, and remembers where it stopped', async ({
  page,
  person,
  browser,
}) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  const { ids } = await series(person, { 'What tools are': [start, end], 'After that': [short] })
  await page.reload()
  await expect(page.getByText('Agents, episode 1')).toBeVisible()
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'What tools are' })).toBeVisible()
  await expect(page.getByText('Episode 1 of 2')).toBeVisible()
  await isPlaying(page)
  await reaches(page, 5.5)
  await button(page, 'Pause').click()
  const stopped = await seconds(page)
  await pictureAt(page, stopped)
  await savedAt(ids[0]!, stopped)

  await page.reload()
  await expect.poll(() => seconds(page)).toBeGreaterThan(stopped - 1)
  await pictureAt(page, stopped)

  // The same person on another device.
  const other = await browser.newContext()
  const phone = await other.newPage()
  await signIn(phone, person)
  await expect(phone.getByText(/^0:0\d of 0:09$/)).toBeVisible()
  await phone.getByRole('link', { name: 'Resume', exact: true }).click()
  await expect.poll(() => seconds(phone)).toBeGreaterThan(stopped - 1)
  await other.close()
  expect(problems).toEqual([])
})

test('going back to the library and to the episode again never shows an old place', async ({ page, person }) => {
  const { ids } = await series(person, { One: [long] })
  await page.goto('/')
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  await isPlaying(page)
  await timeline(page).focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await reaches(page, 30)
  await page.goBack()
  await expect(page.getByText(/^0:3\d of 1:00$/)).toBeVisible()
  await savedAt(ids[0]!, 31)
  await page.goForward()
  await expect(page.getByRole('heading', { level: 1, name: 'One' })).toBeVisible()
  await expect.poll(() => seconds(page)).toBeGreaterThan(29)
})

test('a laptop left behind goes to where the phone got to, paused or playing, and never overwrites it', async ({
  page: signedIn,
  person,
  browser,
}) => {
  // A tab may wait 10 seconds before it saves, and that happens twice here.
  test.setTimeout(60_000)
  const { ids } = await series(person, { One: [long] })
  const laptop = await openPaused(signedIn, `/watch/${ids[0]}`)
  await button(laptop, 'Play').click()
  await reaches(laptop, 0.5)
  await button(laptop, 'Pause').click()
  await savedAt(ids[0]!, await seconds(laptop))

  const other = await browser.newContext()
  const signedInToo = await other.newPage()
  await signIn(signedInToo, person)
  const phone = await openPaused(signedInToo, `/watch/${ids[0]}?t=30`)
  await button(phone, 'Play').click()
  await reaches(phone, 30.5)
  await button(phone, 'Pause').click()
  const left = await seconds(phone)
  await savedAt(ids[0]!, left)

  // Played again long after: the last save is no longer recent.
  const moved = laptop.getByText('Moved to 0:3')
  await button(laptop, 'Play').click()
  await expect(moved).toBeVisible({ timeout: 15_000 })
  await expect(button(laptop, 'Play')).toBeVisible()
  expect(await seconds(laptop)).toBeCloseTo(left, 1)
  await savedAt(ids[0]!, left)
  await button(laptop, 'Play').click()
  await reaches(laptop, left + 0.5)
  await expect(moved).toBeHidden()

  // The phone moves on while the laptop plays.
  await timeline(phone).focus()
  await phone.keyboard.press('ArrowRight')
  await expect(laptop.getByText('Moved to 0:4')).toBeVisible({ timeout: 15_000 })
  await expect(button(laptop, 'Play')).toBeVisible()
  await savedAt(ids[0]!, await seconds(phone))
  await other.close()
})

test('closing the page right after a jump still saves the place', async ({ page: signedIn, person }) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  await timeline(page).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => seconds(page)).toBeCloseTo(20, 0)
  await page.goto('about:blank')
  await savedAt(ids[0]!, 20)
})

test('without a tap the browser may refuse to start: then there is a play button, not an error', async ({
  page: signedIn,
  person,
}) => {
  const { ids } = await series(person, { One: [start] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(page.getByText("didn't load")).toHaveCount(0)
  expect(await saved(ids[0]!)).toBeUndefined()
  // Tapping the picture works too.
  const box = (await page.locator('[data-status]').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await isPlaying(page)
  await reaches(page, 0.5)
})

test('after an episode the next one starts by itself, and after the last one it is over', async ({ page, person }) => {
  const { slug, ids } = await series(person, { One: [short], Two: [short] })
  await page.goto(`/series/${slug}`)
  await page.getByRole('link', { name: 'Play episode 1' }).click()
  await expect(page.getByText('Next episode', { exact: true })).toBeVisible()
  await expect(page.getByText(/^Starts in \d$/)).toBeVisible()
  await expect(page.getByText('Episode 1 of 2, finished')).toBeVisible()
  await expect(page).toHaveURL(`/watch/${ids[1]}`, { timeout: 10_000 })
  await expect(page.getByText('That was the last episode of')).toBeVisible({ timeout: 10_000 })
  await expect.poll(async () => !!(await saved(ids[1]!))?.completed_at).toBe(true)
  await button(page, 'Back to the series').click()
  await expect(page.getByRole('tabpanel').getByText('Finished')).toHaveCount(2)
  await page.goto('/')
  await expect(page.getByText('2 episodes, 2 finished')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Progress in Agents' })).toHaveAttribute('aria-valuenow', '100')
  // Everything is finished, so there is nothing to continue with.
  await expect(page.getByRole('link', { name: 'Resume' })).toHaveCount(0)
})

test('the next episode can be stopped from starting, or started at once', async ({ page, person }) => {
  const { ids } = await series(person, { One: [short], Two: [long] })
  await page.goto('/')
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  await button(page, 'Cancel').click()
  await expect(page.getByText(/^Starts in/)).toHaveCount(0)
  // Longer than the countdown would have taken.
  await page.waitForTimeout(6000)
  await expect(page).toHaveURL(`/watch/${ids[0]}`)
  await button(page, 'Play now').click()
  await expect(page).toHaveURL(`/watch/${ids[1]}`)
  await isPlaying(page)
})

test('an episode is finished by hand, starts from the beginning next time, and can be unfinished', async ({
  page: signedIn,
  person,
}) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}?t=20`)
  await expect.poll(() => seconds(page)).toBe(20)
  await button(page, 'Finish episode').click()
  await expect(page.getByText('That was the last episode of')).toBeVisible()
  await expect.poll(async () => !!(await saved(ids[0]!))?.completed_at).toBe(true)
  await page.reload()
  await expect(page.getByText('Episode 1 of 1, finished')).toBeVisible()
  expect(await seconds(page)).toBe(0)
  await button(page, 'Mark as not finished').click()
  await expect(button(page, 'Finish episode')).toBeVisible()
  await expect.poll(async () => (await saved(ids[0]!))?.completed_at).toBeNull()
})

test('a time in the address wins once, and reloading goes back to where one was', async ({
  page: signedIn,
  person,
}) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}?t=12.5`)
  await expect.poll(() => seconds(page)).toBe(12.5)
  await expect(page).toHaveURL(`/watch/${ids[0]}`)
  await timeline(page).focus()
  await page.keyboard.press('ArrowRight')
  await savedAt(ids[0]!, 22.5)
  await page.reload()
  await expect.poll(() => seconds(page)).toBeCloseTo(22.5, 0)
})

test('the timeline follows a finger, a click and the keyboard, and doesn’t flood the server', async ({
  page: signedIn,
  person,
}, info) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  const saves: number[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/progress')) saves.push(request.postDataJSON().position)
  })
  const track = (await page.locator('[data-slot="slider-track"]').boundingBox())!
  const y = track.y + track.height / 2
  const x = (part: number) => track.x + track.width * part
  await page.mouse.click(x(0.25), y)
  await expect.poll(() => seconds(page)).toBeCloseTo(15, 0)

  if (info.project.name === 'phone') {
    const touch = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', part?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: part === undefined ? [] : [{ x: x(part), y }] })
    await send('touchStart', 0.25)
    for (let step = 1; step <= 20; step++) await send('touchMove', 0.25 + step * 0.0125)
    await expect(timeline(page)).toHaveAttribute('aria-valuetext', /^0:(29|30) of 1:00$/)
    await send('touchEnd')
  } else {
    await page.mouse.move(x(0.25), y)
    await page.mouse.down()
    await page.mouse.move(x(0.5), y, { steps: 20 })
    await expect(timeline(page)).toHaveAttribute('aria-valuetext', /^0:(29|30) of 1:00$/)
    await page.mouse.up()
  }
  await savedAt(ids[0]!, 30)
  await timeline(page).focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => seconds(page)).toBeCloseTo(20, 0)
  await page.keyboard.press('Home')
  await expect.poll(() => seconds(page)).toBe(0)
  await savedAt(ids[0]!, 0)
  expect(saves.length).toBeLessThanOrEqual(4)
})

test('every shortcut works, and none while typing or in a dialog', async ({ page: signedIn, person }) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => seconds(page)).toBeCloseTo(10, 0)
  await page.keyboard.press('Space')
  await isPlaying(page)
  await page.keyboard.press('Space')
  await expect(button(page, 'Play')).toBeVisible()
  const speed = page.getByRole('combobox', { name: 'Playback speed' })
  await page.keyboard.press('>')
  await page.keyboard.press('>')
  await expect(speed).toContainText('1.5×')
  await page.keyboard.press('<')
  await expect(speed).toContainText('1.25×')

  // Space on a button presses that button, and nothing else.
  await button(page, 'Forward 10 seconds').focus()
  const before = await seconds(page)
  await page.keyboard.press('Space')
  await expect.poll(() => seconds(page)).toBeCloseTo(before + 10, 0)
  await expect(button(page, 'Play')).toBeVisible()

  await page.keyboard.press('?')
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(help).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()

  await button(page, 'Where this episode came from').click()
  const field = page.getByLabel('Prompt used')
  await field.click()
  await page.keyboard.type('a < b? > c')
  await page.keyboard.press('ArrowLeft')
  await expect(field).toHaveValue('a < b? > c')
  await page.keyboard.press('Escape')
  await expect(field).toBeHidden()
  await page.keyboard.press('Control+ArrowLeft')
  await expect(speed).toContainText('1.25×')
  await expect(button(page, 'Play')).toBeVisible()
  expect(await seconds(page)).toBeCloseTo(before + 10, 0)
})

test('the speed is chosen from a list and remembered', async ({ page: signedIn, person }) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  const speed = page.getByRole('combobox', { name: 'Playback speed' })
  await expect(speed).toContainText('1×')
  await speed.click()
  await page.getByRole('option', { name: '1.75×' }).click()
  await expect(speed).toContainText('1.75×')
  // The closed list doesn't keep the shortcuts to itself.
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => seconds(page)).toBeCloseTo(10, 0)
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
  await expect
    .poll(
      async () =>
        must(await admin.from('user_settings').select('playback_speed').eq('owner_id', person.id))[0]?.playback_speed,
    )
    .toBe(1.75)
  const later = await openPaused(signedIn, `/watch/${ids[0]}`)
  await expect(later.getByRole('combobox', { name: 'Playback speed' })).toContainText('1.75×')
  await button(later, 'Play').click()
  await reaches(later, 10.3)
  expect((await inFront(later)).rate).toBe(1.75)
})

test('an episode that doesn’t load says so, and trying again goes on from the same place', async ({ page, person }) => {
  const { ids } = await series(person, { One: [long] })
  await page.route('**/api/dev-storage/**', (route) => route.fulfill({ status: 404 }))
  await page.goto(`/watch/${ids[0]}?t=20`)
  await expect(page.getByText("This episode didn't load")).toBeVisible()
  await button(page, 'Try again').click()
  await expect(page.getByText("This episode didn't load")).toBeVisible()
  await page.unroute('**/api/dev-storage/**')
  await button(page, 'Try again').click()
  await isPlaying(page)
  await reaches(page, 20.2)
  expect(await seconds(page)).toBeLessThan(25)
})

test('when saving fails it says so, and catches up by itself', async ({ page: signedIn, person }) => {
  const { ids } = await series(person, { One: [long] })
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  await page.route('**/api/progress', (route) => route.abort())
  await timeline(page).focus()
  await page.keyboard.press('ArrowRight')
  const warning = page.getByText("Your place isn't being saved right now. Trying again.")
  await expect(warning).toBeVisible()
  await page.unroute('**/api/progress')
  await expect(warning).toBeHidden({ timeout: 15_000 })
  await savedAt(ids[0]!, 10)
})

test('audio plays with a drawing in place of the picture, and the lock screen can control it', async ({
  page: signedIn,
  person,
}) => {
  await signedIn.context().addInitScript(() => {
    const handlers = ((window as unknown as { handlers: object }).handlers = {} as Record<string, unknown>)
    const original = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession)
    navigator.mediaSession.setActionHandler = (action: MediaSessionAction, handler) => {
      handlers[action] = handler
      original(action, handler)
    }
  })
  const { ids } = await series(person, { 'Talk one': [sound] }, 'audio')
  const page = await openPaused(signedIn, `/watch/${ids[0]}`)
  const press = (action: string, details = {}) =>
    page.evaluate(
      ([name, rest]) =>
        (window as unknown as { handlers: Record<string, (details: object) => void> }).handlers[name]!(rest),
      [action, details] as const,
    )
  await expect(page.locator('[data-status] svg[data-art]')).toBeVisible()
  await button(page, 'Play').click()
  await reaches(page, 0.3)
  expect(await page.evaluate(() => navigator.mediaSession.metadata?.title)).toBe('Talk one')
  expect(await page.evaluate(() => navigator.mediaSession.metadata?.artist)).toBe('Agents')
  expect(await page.evaluate(() => navigator.mediaSession.playbackState)).toBe('playing')
  await press('pause')
  await expect(button(page, 'Play')).toBeVisible()
  await press('seekto', { seekTime: 4 })
  await expect.poll(() => seconds(page)).toBe(4)
  await press('seekbackward')
  await expect.poll(() => seconds(page)).toBe(0)
  await press('play')
  await isPlaying(page)
})

test('the first visit tells the server which time zone it is', async ({ browser }) => {
  const person = await createPerson('traveller')
  const context = await browser.newContext({ timezoneId: 'Europe/Paris' })
  try {
    await signIn(await context.newPage(), person)
    await expect
      .poll(async () => must(await admin.from('user_settings').select('timezone').eq('owner_id', person.id))[0])
      .toEqual({ timezone: 'Europe/Paris' })
  } finally {
    await context.close()
    await removePerson(person)
  }
})

test('the page fits its screen, with every control large enough for a thumb', async ({ page, person }, info) => {
  const { ids } = await series(person, {
    [`An episode with a very long title ${'that goes on and on '.repeat(5)}`]: [short],
    'ध्यान कैसे काम करता है': [short],
  })
  await page.goto(`/watch/${ids[0]}`)
  await expect(button(page, 'Play')).toBeVisible()
  // On a phone the video takes the place of the top bar.
  await expect(page.getByRole('banner')).toBeVisible({ visible: info.project.name !== 'phone' })
  const speed = page.getByRole('combobox', { name: 'Playback speed' })
  await expect(speed).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  for (const control of await page.getByRole('main').locator('a:visible, button:visible').all()) {
    const box = (await control.boundingBox())!
    expect(Math.min(box.width, box.height), await control.innerHTML()).toBeGreaterThanOrEqual(44)
  }
})

test('someone else’s episode doesn’t exist for you', async ({ page, person }) => {
  const other = await createPerson('other')
  try {
    const { ids } = await series(other, { Private: [short] })
    await page.goto(`/watch/${ids[0]}`)
    await expect(page.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible()
    const own = await series(person, { Mine: [short] })
    await page.goto(`/watch/${own.ids[0]}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Mine' })).toBeVisible()
  } finally {
    await removePerson(other)
  }
})
