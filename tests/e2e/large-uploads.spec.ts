import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo, pad } from '../helpers/media'
import { test } from './library-person'
import { MEDIA_BYTES } from './limits'
import { isPlaying, reaches } from './watching'

// An episode opened at a time starts there by itself.
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

/** Over three times the limit, so that it is not split as it is. */
const VERY_LARGE = MEDIA_BYTES * 3 + 1_000_000

let folder: string
let long: string
let medium: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'large-'))
  // Two and a half minutes. Made smaller at the server's lowered limit, that is three parts of 50 seconds.
  long = pad(makeVideo(folder, { name: 'long talk.mp4', seconds: 150 }), VERY_LARGE)
  // A minute at a steady 3 Mbit/s: about 23 MB of real picture, between the limit and three times it.
  medium = join(folder, 'medium talk.mov')
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=60'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=440:duration=60', '-c:v', 'libx264', '-preset', 'ultrafast'],
    ...['-b:v', '3M', '-minrate', '3M', '-maxrate', '3M', '-bufsize', '1M', '-x264-params', 'nal-hrd=cbr'],
    ...['-g', '50', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', medium],
  ])
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

async function openAdd(page: Page, person: Person) {
  await createSeries(person, 'Long talks')
  await page.reload()
  await page.getByRole('button', { name: 'Add episodes' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add episodes' })
  await dialog.getByRole('button', { name: 'Long talks' }).click()
  return dialog
}
const choose = (page: Page, path: string) => page.getByLabel('Videos or audio', { exact: true }).setInputFiles(path)

const partsOf = async (person: Person) =>
  must(
    await admin
      .from('episode_parts')
      .select('storage_id, start_seconds, duration_seconds, bytes')
      .eq('owner_id', person.id)
      .order('part_index'),
  )

/** What is in a stored file, as ffprobe sees it. */
function streamsOf(storageId: string) {
  const path = join('.local-storage', storageId.split('/')[1]!)
  const answer = execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_name,height',
    '-of',
    'json',
    path,
  ])
  return (JSON.parse(answer.toString()) as { streams: { codec_name: string; height?: number }[] }).streams
}

/** Files the page left in the browser's own storage. */
const leftInBrowser = (page: Page) =>
  page.evaluate(async () => {
    const names: string[] = []
    const walk = async (folder: FileSystemDirectoryHandle, path: string) => {
      for await (const [name, entry] of folder as unknown as AsyncIterable<[string, FileSystemHandle]>) {
        if (entry.kind === 'directory') await walk(entry as FileSystemDirectoryHandle, `${path}${name}/`)
        else names.push(path + name)
      }
    }
    await walk(await navigator.storage.getDirectory(), '')
    return names
  })

/** A fingerprint of every picture in a video, in order. */
const picturesOf = (path: string) =>
  execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-map', '0:v', '-f', 'framemd5', '-'], { maxBuffer: 1e8 })
    .toString()
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(',').at(-1)!.trim())

test('a video up to three times the limit is split as it is, unasked, and plays past the join', async ({
  page,
  person,
}) => {
  test.setTimeout(120_000)
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  const dialog = await openAdd(page, person)
  await choose(page, medium)
  const row = dialog.getByRole('listitem', { name: 'medium talk.mov' })
  await expect(row).toContainText('Added', { timeout: 60_000 })

  const parts = await partsOf(person)
  expect(parts).toHaveLength(2)
  for (const part of parts) {
    expect(part.bytes).toBeLessThanOrEqual(MEDIA_BYTES)
    // The picture keeps its size.
    expect(streamsOf(part.storage_id)).toEqual([{ codec_name: 'h264', height: 360 }, { codec_name: 'aac' }])
  }
  // Nothing was encoded anew: every picture is the one that was there, none lost and none twice.
  const stored = parts.flatMap((part) => picturesOf(join('.local-storage', part.storage_id.split('/')[1]!)))
  expect(stored).toEqual(picturesOf(medium))
  expect(await leftInBrowser(page)).toEqual([])
  await dialog.getByRole('button', { name: 'Close' }).last().click()

  const { data: episode } = await admin.from('episodes').select('id').eq('owner_id', person.id).single()
  const join_ = parts[1]!.start_seconds
  await page.goto(`/watch/${episode!.id}?t=${Math.floor(join_ - 2)}`)
  await isPlaying(page)
  await reaches(page, join_ + 1.5)
  expect(problems).toEqual([])
})

test('a video over three times the limit is made smaller here and becomes one episode that plays past every join', async ({
  page,
  person,
}) => {
  test.setTimeout(240_000)
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  const dialog = await openAdd(page, person)
  await choose(page, long)
  const row = dialog.getByRole('listitem', { name: 'long talk.mp4' })
  await expect(row).toContainText('46 MB')
  await expect(row).toContainText('It can be made smaller here')
  // Nothing happens before it is asked for.
  expect(must(await admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id))).toEqual([])
  await row.getByRole('button', { name: 'Make it smaller' }).click()
  // That button goes away; the focus stays in the row.
  await expect(row.getByRole('button', { name: 'Cancel long talk.mp4' })).toBeFocused()
  await expect(row).toContainText(/Making part 1 of 3|Sending part 1 of 3/)
  await expect(dialog).toContainText('Keep this tab open')
  await expect(row.getByRole('progressbar')).toBeVisible()
  await expect(row).toContainText('Added', { timeout: 200_000 })

  const parts = await partsOf(person)
  expect(parts).toHaveLength(3)
  for (const part of parts) {
    expect(part.bytes).toBeLessThanOrEqual(MEDIA_BYTES)
    expect(part.duration_seconds).toBeCloseTo(50, 0)
    // Picture and sound both kept, and never made larger than they were.
    expect(streamsOf(part.storage_id)).toEqual([{ codec_name: 'h264', height: 180 }, { codec_name: 'aac' }])
  }
  expect(parts.reduce((sum, part) => sum + part.duration_seconds, 0)).toBeCloseTo(150, 0)
  expect(await leftInBrowser(page)).toEqual([])
  await dialog.getByRole('button', { name: 'Close' }).last().click()

  const { data: episode } = await admin.from('episodes').select('id, title').eq('owner_id', person.id).single()
  expect(episode!.title).toBe('long talk')
  for (const join of [parts[1]!.start_seconds, parts[2]!.start_seconds]) {
    await page.goto(`/watch/${episode!.id}?t=${Math.floor(join - 2)}`)
    await isPlaying(page)
    await reaches(page, join + 1.5)
  }
  expect(problems).toEqual([])
})

test('cancelled halfway, nothing is saved and nothing is left in the browser', async ({ page, person }) => {
  test.setTimeout(120_000)
  const dialog = await openAdd(page, person)
  await choose(page, long)
  const row = dialog.getByRole('listitem', { name: 'long talk.mp4' })
  await row.getByRole('button', { name: 'Make it smaller' }).click()
  await expect(row).toContainText(/part 2 of 3/, { timeout: 100_000 })
  await row.getByRole('button', { name: 'Cancel long talk.mp4' }).click()
  await expect(row).toBeHidden()

  // What was sent waits to be deleted by the daily job; none of it belongs to an episode.
  expect(await partsOf(person)).toEqual([])
  expect(must(await admin.from('episodes').select('id').eq('owner_id', person.id))).toEqual([])
  const waiting = must(await admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id))
  expect(waiting.length).toBeGreaterThanOrEqual(1)
  await expect.poll(() => leftInBrowser(page)).toEqual([])
  // And leaving the page asks nothing.
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/settings$/)
})

test('a file this browser can’t read is refused with the laptop command, before anything is sent', async ({
  page,
  person,
}) => {
  const broken = join(folder, 'broken.mp4')
  writeFileSync(broken, '')
  truncateSync(broken, MEDIA_BYTES + 1)
  const dialog = await openAdd(page, person)
  await choose(page, broken)
  const row = dialog.getByRole('listitem', { name: 'broken.mp4' })
  await expect(row).toContainText('This browser can’t read this video')
  await expect(row).toContainText(/pnpm ingest \.\/downloads --series s-/)
  expect(must(await admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id))).toEqual([])
})

test('a video whose sound this browser can’t read is refused, not made silent', async ({ page, person }) => {
  // AC-3 sound, which Chromium can't decode.
  const path = join(folder, 'cinema sound.mp4')
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y', '-i', makeVideo(folder, { name: 'plain.mp4', seconds: 3 })],
    ...['-c:v', 'copy', '-c:a', 'ac3', path],
  ])
  pad(path, MEDIA_BYTES + 1_000_000)
  const dialog = await openAdd(page, person)
  await choose(page, path)
  const row = dialog.getByRole('listitem', { name: 'cinema sound.mp4' })
  await expect(row).toContainText('This video can’t be split as it is')
  // No part of it was sent. Its picture may have been, and is deleted a day later.
  const sent = must(await admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id))
  expect(sent.filter(({ storage_id }) => !storage_id.endsWith('.jpg'))).toEqual([])
  await row.getByRole('button', { name: 'Make it smaller' }).click()
  await expect(row).toContainText('This browser can’t make the sound of this video smaller. It would be left out.')
  await expect(row).toContainText(/pnpm ingest/)
  expect(await partsOf(person)).toEqual([])
})

test.describe('with the app kept on the device', () => {
  test.use({ serviceWorkers: 'allow' })

  test('the browser still starts making a file into parts', async ({ page, person }) => {
    // The worker's first file reads its settings from its own address, which a kept copy would lose.
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await page.reload()
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    const broken = join(folder, 'kept.mp4')
    writeFileSync(broken, '')
    truncateSync(broken, MEDIA_BYTES + 1)
    const dialog = await openAdd(page, person)
    await choose(page, broken)
    const row = dialog.getByRole('listitem', { name: 'kept.mp4' })
    // Only the worker can tell.
    await expect(row).toContainText('This browser can’t read this video')
  })
})
