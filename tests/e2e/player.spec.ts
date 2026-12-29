import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import type { PlayablePart } from '@/components/player/controller'
import { createLocalDriver } from '@/lib/storage/local'
import { makeVideo } from '../helpers/media'
import { inFront, openPlayer, stateOf } from '../helpers/player-page'

// As strict as a phone: nothing plays until the page has been tapped.
test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } })

const storage = createLocalDriver('.local-storage')
const stored: string[] = []
let parts: PlayablePart[]
let join1: number
let duration: number

test.beforeAll(async () => {
  const folder = mkdtempSync(join(tmpdir(), 'player-'))
  parts = []
  let startSeconds = 0
  for (const seconds of [4, 3]) {
    const path = makeVideo(folder, { name: `${startSeconds}.mp4`, seconds, from: startSeconds })
    const info = await storage.uploadFile({ path, kind: 'video' })
    stored.push(info.storageId)
    const durationSeconds = info.durationSeconds!
    parts.push({ index: parts.length, startSeconds, durationSeconds, url: storage.playbackUrl(info.storageId) })
    startSeconds += durationSeconds
  }
  join1 = parts[1]!.startSeconds
  duration = startSeconds
  rmSync(folder, { recursive: true })
})
test.afterAll(async () => {
  await Promise.all(stored.splice(0).map((storageId) => storage.remove(storageId)))
})

const tap = (page: Page) => page.getByRole('button', { name: 'Tap' }).click()
const play = (page: Page) => page.evaluate(() => window.player.play())
const pause = (page: Page) => page.evaluate(() => window.player.pause())
const seek = (page: Page, seconds: number) => page.evaluate((to) => window.player.seek(to), seconds)
const secondsReach = (page: Page, seconds: number) =>
  expect.poll(async () => (await stateOf(page)).seconds).toBeGreaterThan(seconds)

/** The picture on screen is the one that belongs to this moment of the episode. */
async function expectPicture(page: Page, seconds: number, within = 0.15) {
  await expect.poll(async () => Math.abs((await inFront(page)).picture - seconds)).toBeLessThan(within)
}

test('two files play through their join as one video, to the end', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  await seek(page, join1 - 1)
  await play(page)
  await secondsReach(page, join1 + 0.5)

  const front = await inFront(page)
  expect(front).toMatchObject({ src: parts[1]!.url, paused: false })
  expect(Math.abs(front.picture - (await stateOf(page)).seconds)).toBeLessThan(0.4)

  await expect.poll(async () => (await stateOf(page)).status).toBe('ended')
  expect((await stateOf(page)).seconds).toBeCloseTo(duration, 3)

  const states = await page.evaluate(() => window.states)
  const playing = states.slice(states.findIndex((state) => state.status === 'playing'))
  // Nobody watching the time could tell that there was a join.
  expect(playing.map((state) => state.seconds)).toEqual(playing.map((state) => state.seconds).sort((a, b) => a - b))
  expect(playing.filter((state) => state.status === 'paused')).toEqual([])
  expect(playing.filter((state) => state.status === 'ended')).toHaveLength(1)
})

test('seeking across the join and back keeps playing at the same speed', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  await page.evaluate(() => window.player.setRate(1.5))
  await play(page)
  await secondsReach(page, 0.2)

  await seek(page, 5)
  await secondsReach(page, 5.1)
  expect(await inFront(page)).toMatchObject({ src: parts[1]!.url, rate: 1.5, paused: false })
  expect(await stateOf(page)).toMatchObject({ status: 'playing', rate: 1.5 })

  await seek(page, 1)
  await expect.poll(async () => (await stateOf(page)).seconds).toBeLessThan(3)
  await secondsReach(page, 1.1)
  expect(await inFront(page)).toMatchObject({ src: parts[0]!.url, rate: 1.5, paused: false })
  await pause(page)
  await expectPicture(page, (await stateOf(page)).seconds)
})

test('the part after the join starts at its beginning, even if it was watched before', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  await seek(page, 6)
  await expectPicture(page, 6)
  await seek(page, join1 - 0.6)
  await play(page)
  await expect.poll(async () => (await inFront(page)).src).toBe(parts[1]!.url)
  await pause(page)
  const { seconds } = await stateOf(page)
  expect(seconds).toBeGreaterThanOrEqual(join1)
  expect(seconds).toBeLessThan(join1 + 0.9)
  await expectPicture(page, seconds)
})

for (const [name, first] of [
  ['the first time', null],
  ['when it was watched before', 6],
] as const)
  test(`the next file waits at its beginning before the join, so there is no gap: ${name}`, async ({ page }) => {
    await openPlayer(page, parts)
    await tap(page)
    if (first) {
      await seek(page, first)
      await expectPicture(page, first)
    }
    await seek(page, 1)
    await play(page)
    await page.waitForFunction(() => {
      const behind = document.querySelector<HTMLVideoElement>('video[hidden]')!
      return behind.readyState === HTMLMediaElement.HAVE_ENOUGH_DATA && behind.currentTime === 0 && !behind.seeking
    })
    expect((await stateOf(page)).seconds).toBeLessThan(join1)
    expect((await inFront(page)).src).toBe(parts[0]!.url)
  })

test('while paused, seeking shows the right picture on both sides of the join', async ({ page }) => {
  await openPlayer(page, parts)
  for (const [seconds, part] of [
    [2.5, 0],
    [5.5, 1],
    [join1 - 0.2, 0],
    [join1, 1],
    [0, 0],
  ] as const) {
    await seek(page, seconds)
    await expect.poll(async () => (await stateOf(page)).status).toBe('paused')
    await expectPicture(page, seconds)
    expect((await inFront(page)).src).toBe(parts[part]!.url)
    expect((await stateOf(page)).seconds).toBeCloseTo(seconds, 1)
  }
})

test('several quick seeks land on the last one', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  await page.evaluate(() => {
    for (const seconds of [1, 6, 2, 5, 0.5, 6.5, 3, 4.5, 1.5]) window.player.seek(seconds)
  })
  expect((await stateOf(page)).seconds).toBe(1.5)
  await expectPicture(page, 1.5)
  await play(page)
  await secondsReach(page, 1.6)
  await page.evaluate(() => {
    for (const seconds of [6, 1, 5]) window.player.seek(seconds)
  })
  await secondsReach(page, 5.1)
  expect(await inFront(page)).toMatchObject({ src: parts[1]!.url, paused: false })
})

test('seeking past either end stops at it, and playing after the end starts again', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  await seek(page, -10)
  expect((await stateOf(page)).seconds).toBe(0)
  await play(page)
  await page.evaluate(() => window.player.skip(500))
  await expect.poll(() => stateOf(page)).toMatchObject({ status: 'ended', seconds: duration })
  await play(page)
  await expect.poll(async () => (await stateOf(page)).status).toBe('playing')
  expect((await stateOf(page)).seconds).toBeLessThan(2)
})

test('pausing from headphones or the lock screen is noticed', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  await play(page)
  await secondsReach(page, 0.1)
  await page.evaluate(() => document.querySelector<HTMLVideoElement>('video:not([hidden])')!.pause())
  await expect.poll(async () => (await stateOf(page)).status).toBe('paused')
  await page.evaluate(() => void document.querySelector<HTMLVideoElement>('video:not([hidden])')!.play())
  await expect.poll(async () => (await stateOf(page)).status).toBe('playing')
})

test('when the browser blocks playing without a tap, the player is simply paused', async ({ page }) => {
  await openPlayer(page, parts, { onOpen: 'player.seek(1); player.play().then(() => (window.settled = true))' })
  await page.waitForFunction('window.settled')
  expect((await inFront(page)).paused).toBe(true)
  await expect.poll(async () => (await stateOf(page)).status).toBe('paused')
  await tap(page)
  await play(page)
  await secondsReach(page, 1.1)
})

test('a file that doesn’t load is an error, the rest still plays, and trying again works', async ({ page }) => {
  await openPlayer(page, parts)
  await tap(page)
  const broken = '**' + parts[1]!.url.split('?')[0]! + '**'
  await page.route(broken, (route) => route.fulfill({ status: 404 }))
  await seek(page, 5)
  await expect.poll(async () => (await stateOf(page)).status).toBe('error')
  await seek(page, 1)
  await expectPicture(page, 1)
  await seek(page, 5)
  await expect.poll(async () => (await stateOf(page)).status).toBe('error')
  expect((await stateOf(page)).seconds).toBe(5)
  await page.unroute(broken)
  await play(page)
  await secondsReach(page, 5.1)
})

test('nothing is fetched before it is needed, and nothing is left running afterwards', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => request.url().includes('dev-storage') && asked.push(new URL(request.url()).pathname))
  await openPlayer(page, parts)
  expect(await stateOf(page)).toMatchObject({ status: 'idle', seconds: 0, duration })
  await seek(page, 5)
  await expectPicture(page, 5)
  expect(new Set(asked)).toEqual(new Set([parts[1]!.url.split('?')[0]]))
  await page.evaluate(() => window.player.destroy())
  expect(await page.evaluate(() => [...document.querySelectorAll('video')].map((v) => v.getAttribute('src')))).toEqual([
    null,
    null,
  ])
})
