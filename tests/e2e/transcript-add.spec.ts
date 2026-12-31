// Adding a transcript in the app: a subtitle file for everyone, and Transcribe for those who may ask. Google is the
// server's business and is tested in tests/db/transcribe-in-app.test.ts; here the page's own work is real, the sound
// taken out in a worker included, and /api/transcribe answers from the test.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page, type Route } from '@playwright/test'
import { admin, createGuest, createSeries, must, removePerson } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, signIn, test } from './library-person'
import { openPaused } from './watching'

// The video must not play to its end, and ask for a recap, while a test works in the tab.
test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } })

let folder: string
let start: string
let end: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'transcript-add-'))
  start = makeVideo(folder, { name: 'start.mp4', seconds: 5 })
  end = makeVideo(folder, { name: 'end.mp4', seconds: 8, from: 5 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const panel = (page: Page) => page.getByRole('tabpanel', { name: 'Transcript' })
const file = (name: string, text: string) => {
  const path = join(folder, name)
  writeFileSync(path, text)
  return path
}
const SRT = '1\n00:00:01,000 --> 00:00:02,000\nFirst\n\n2\n00:00:06,500 --> 00:00:08,000\nAfter the join\n'

async function openTranscript(page: Page, id: string) {
  await page.goto(`/watch/${id}`)
  await page.getByRole('tab', { name: 'Transcript' }).click()
  return panel(page)
}
async function addFile(page: Page, path: string) {
  const chooser = page.waitForEvent('filechooser')
  await panel(page).getByRole('button', { name: 'Add a subtitle file' }).click()
  await (await chooser).setFiles(path)
}

test('someone without Ask adds an SRT file to their episode and reads along, past a join', async ({ page }) => {
  const guest = await createGuest('subtitles')
  try {
    const series = await createSeries(guest, 'Rivers')
    const id = await addEpisode(guest, series.id, 'Deltas', [start, end], 'video')
    await page.context().clearCookies()
    await signIn(page, guest)
    const tab = await openTranscript(page, id)
    await expect(tab).toContainText('No transcript yet. Add the subtitles you have.')
    // Listening is the admin's key, and the laptop is the admin's.
    await expect(tab.getByRole('button', { name: 'Transcribe' })).toHaveCount(0)
    await expect(tab).not.toContainText('pnpm')

    await addFile(page, file('notes.txt', SRT))
    await expect(tab.getByRole('alert')).toHaveText(/Choose an SRT or VTT file/)
    await addFile(page, file('broken.srt', 'Just words, no times'))
    await expect(tab.getByRole('alert')).toHaveText(/no lines with times/)
    await addFile(page, file('later.srt', '1\n00:05:00,000 --> 00:05:02,000\nToo late\n'))
    await expect(tab.getByRole('alert')).toHaveText(/go on to 5:00, but the episode ends at 0:13/)

    await addFile(page, file('deltas.srt', SRT))
    await expect(page.getByText('Transcript added: 2 lines')).toBeVisible()
    await expect(tab.getByRole('listitem')).toHaveText([/0:01\s*First/, /0:06\s*After the join/])
    await tab.getByRole('button', { name: /After the join/ }).click()
    await expect(tab.locator('[aria-current="true"]')).toContainText('After the join')
  } finally {
    await removePerson(guest)
  }
})

test('a subtitle file of more than 1 MB is taken, as a long episode’s would be', async ({ page }) => {
  // Without Ask, so that the test is about the size alone.
  const guest = await createGuest('long')
  try {
    const series = await createSeries(guest, 'Long')
    const id = await addEpisode(guest, series.id, 'Long', [end], 'video')
    const time = (ms: number) => `00:00:0${Math.floor(ms / 1000)},${String(ms % 1000).padStart(3, '0')}`
    const words = 'a line of words said in a long talk, '.repeat(4)
    const srt = Array.from(
      { length: 9000 },
      (_, index) => `${index + 1}\n${time(index % 7000)} --> ${time((index % 7000) + 1)}\n${index} ${words}\n`,
    ).join('\n')
    expect(srt.length).toBeGreaterThan(1_300_000)
    await page.context().clearCookies()
    await signIn(page, guest)
    const paused = await openPaused(page, `/watch/${id}`)
    await paused.getByRole('tab', { name: 'Transcript' }).click()
    await addFile(paused, file('long.srt', srt))
    await expect(paused.getByText('Transcript added: 9000 lines')).toBeVisible({ timeout: 20_000 })
  } finally {
    await removePerson(guest)
  }
})

test('someone else who watches the series is told only that there is none yet', async ({ page, person }) => {
  const guest = await createGuest('viewer')
  try {
    const series = await createSeries(person, 'Shared')
    const id = await addEpisode(person, series.id, 'Open', [start], 'video')
    must(await admin.from('series').update({ visibility: 'public' }).eq('id', series.id).select())
    await page.context().clearCookies()
    await signIn(page, guest)
    const tab = await openTranscript(page, id)
    await expect(tab).toHaveText('No transcript yet. The owner of this series can add one.')
  } finally {
    await removePerson(guest)
  }
})

/** Answers each piece with a line at its place, and says which pieces were asked for. */
function answerPieces(
  page: Page,
  fail: (count: number) => boolean = () => false,
  hold: (count: number) => Promise<void> | void = () => {},
) {
  const asked: number[] = []
  void page.route('/api/transcribe', async (route: Route) => {
    const form = route.request().postDataBuffer()!.toString('latin1')
    const start = Number(/name="start"\r\n\r\n([\d.]+)/.exec(form)![1])
    // The sound is really there, as Ogg.
    expect(form).toContain('OggS')
    expect(form).toContain('Content-Type: audio/ogg')
    asked.push(start)
    await hold(asked.length)
    if (fail(asked.length)) return route.fulfill({ json: { ok: false, message: 'Google took too long to answer.' } })
    await route.fulfill({ json: { ok: true, data: [{ start: start + 1, end: start + 2, text: `Heard at ${start}` }] } })
  })
  return asked
}

test('Transcribe listens piece by piece, goes on where it stopped, and saves one transcript', async ({
  page,
  person,
}) => {
  const series = await createSeries(person, 'Talks')
  const id = await addEpisode(person, series.id, 'Two parts', [start, end], 'video')
  const tab = await openTranscript(page, id)
  // The admin also sees the laptop command.
  await expect(tab).toContainText(`pnpm transcribe --series ${series.slug} --episode 1`)
  const asked = answerPieces(page, (count) => count === 2)
  await tab.getByRole('button', { name: 'Transcribe' }).click()
  await expect(tab.getByRole('alert')).toHaveText('Google took too long to answer.')
  expect(asked).toEqual([0, 5])

  // Reloaded, the piece that was heard is still known.
  await page.reload()
  await page.getByRole('tab', { name: 'Transcript' }).click()
  await tab.getByRole('button', { name: 'Go on transcribing (1 of 2 done)' }).click()
  await expect(page.getByText('Transcript added: 2 lines')).toBeVisible()
  expect(asked).toEqual([0, 5, 5])
  await expect(tab.getByRole('listitem')).toHaveText([/0:01\s*Heard at 0/, /0:06\s*Heard at 5/])
  const saved = must(await admin.from('transcript_segments').select('text').eq('episode_id', id))
  expect(saved).toHaveLength(2)
})

test('Transcribe can be stopped, and started again from the beginning', async ({ page, person }) => {
  const series = await createSeries(person, 'Talks')
  const id = await addEpisode(person, series.id, 'Two parts', [start, end], 'video')
  const tab = await openTranscript(page, id)
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const asked = answerPieces(page, undefined, (count) => (count === 2 ? held : undefined))
  await tab.getByRole('button', { name: 'Transcribe' }).click()
  await expect(tab.getByText('Listening, piece 2 of 2')).toBeVisible()
  await expect.poll(() => asked.length).toBe(2)
  await tab.getByRole('button', { name: 'Stop' }).click()
  release()
  await tab.getByRole('button', { name: 'Start again' }).click()
  await expect(tab.getByRole('button', { name: 'Transcribe' })).toBeVisible()
  await tab.getByRole('button', { name: 'Transcribe' }).click()
  await expect(page.getByText('Transcript added: 2 lines')).toBeVisible()
  // Both pieces again, not only the second.
  expect(asked).toEqual([0, 5, 0, 5])
  await expect(tab.getByRole('listitem')).toHaveText([/Heard at 0/, /Heard at 5/])
  expect(must(await admin.from('transcript_segments').select('id').eq('episode_id', id))).toHaveLength(2)
})

test.describe('with the app kept on the device', () => {
  test.use({ serviceWorkers: 'allow' })

  test('the sound is still taken out in its worker', async ({ page, person }) => {
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await page.reload()
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    const series = await createSeries(person, 'Kept')
    const id = await addEpisode(person, series.id, 'One part', [start], 'video')
    const tab = await openTranscript(page, id)
    const asked = answerPieces(page)
    await tab.getByRole('button', { name: 'Transcribe' }).click()
    await expect(page.getByText('Transcript added: 1 line')).toBeVisible()
    expect(asked).toEqual([0])
  })
})
