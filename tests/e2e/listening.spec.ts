import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, takenOver, test } from './library-person'

let folder: string
let video: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'listening-'))
  video = makeVideo(folder, { seconds: 8 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const set = async (person: Person, change: Record<string, unknown>) =>
  must(
    await admin
      .from('user_settings')
      .update(change as never)
      .eq('owner_id', person.id)
      .select(),
  )

async function episode(person: Person, said = true) {
  const series = await createSeries(person, 'Agents')
  const id = await addEpisode(person, series.id, 'Tools', [video], 'video')
  if (said)
    must(
      await admin
        .from('transcript_segments')
        .insert({ owner_id: person.id, episode_id: id, start_seconds: 0, end_seconds: 8, text: 'Said in the video' })
        .select(),
    )
  return id
}

/** Stands in for the browser's screen lock and voice, and remembers what was asked of them. */
const listenIn = (page: Page, { refuse = false } = {}) =>
  page.addInitScript((refuse) => {
    const asked: string[] = []
    Object.assign(window, { asked })
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          if (refuse) throw new Error('Battery saver')
          asked.push('awake')
          return Object.assign(new EventTarget(), { release: async () => void asked.push('asleep') })
        },
      },
    })
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel: () => asked.push('quiet'),
        speak: (one: SpeechSynthesisUtterance) => asked.push(`say ${one.lang} ${one.text}`),
      },
    })
  }, refuse)
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: string[] }).asked)
const play = (page: Page) => page.getByRole('button', { name: 'Play', exact: true })
/** Playing, whether by itself (as a browser may after signing in) or after the press it waited for. */
const playing = async (page: Page) => {
  await takenOver(page)
  const stage = page.locator('[data-status="playing"], [data-status="paused"]')
  await expect(stage).toBeVisible()
  if ((await stage.getAttribute('data-status')) === 'paused') await play(page).click()
  await expect(page.locator('[data-status="playing"]')).toBeVisible()
}
const watch = async (page: Page, id: string) => {
  await page.goto(`/watch/${id}`)
  await takenOver(page)
}

test('the screen stays on while a video plays, and may sleep once it is paused', async ({ page, person }) => {
  await listenIn(page)
  const id = await episode(person)
  await watch(page, id)
  await playing(page)
  await expect.poll(() => asked(page)).toContain('awake')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect.poll(() => asked(page)).toContain('asleep')

  await set(person, { keep_screen_on: false })
  await page.reload()
  await playing(page)
  expect(await asked(page)).not.toContain('awake')
})

test('a browser that won’t keep the screen on plays all the same', async ({ page, person }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  await listenIn(page, { refuse: true })
  await watch(page, await episode(person))
  await playing(page)
  expect(problems).toEqual([])
})

test('captions can be turned on at the video, show what is said, and are remembered', async ({ page, person }) => {
  const id = await episode(person)
  await watch(page, id)
  const caption = page.getByTestId('caption')
  const button = page.getByRole('button', { name: 'Captions' })
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(caption).toHaveCount(0)
  await button.click()
  await expect(caption).toHaveText('Said in the video')
  await expect
    .poll(async () => must(await admin.from('user_settings').select('captions').eq('owner_id', person.id))[0]?.captions)
    .toBe(true)
  await page.reload()
  await takenOver(page)
  await expect(caption).toHaveText('Said in the video')
})

test('a video nothing was written down for says it has no captions', async ({ page, person }) => {
  await set(person, { captions: true })
  await page.goto(`/watch/${await episode(person, false)}`)
  await expect(page.getByRole('button', { name: 'No captions for this video' })).toBeDisabled()
  await expect(page.getByTestId('caption')).toHaveCount(0)
})

test('notes can be read aloud, in the voice of their script', async ({ page, person }) => {
  await listenIn(page)
  const id = await episode(person)
  must(await person.client.from('notes').insert({ episode_id: id, at_seconds: 1, body_md: 'ધ્યાન આપો' }).select())
  await page.goto(`/watch/${id}`)
  await expect(page.getByRole('button', { name: /^Listen/ })).toHaveCount(0)
  await set(person, { read_aloud: true })
  await page.reload()
  await page.getByRole('button', { name: 'Listen to the note at 0:01' }).click()
  await expect.poll(() => asked(page)).toContain('say gu-IN ધ્યાન આપો')
})
