import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { expect, test } from 'vitest'
import type { PlayablePart } from '@/components/player/controller'
import { createCloudinaryDriver } from '@/lib/storage/cloudinary'
import { makeVideo } from '../helpers/media'
import { inFront, openPlayer, stateOf } from '../helpers/player-page'

const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env

test.skipIf(!cloudName || !apiKey || !apiSecret)(
  'two private files on Cloudinary play as one video in a browser, and their pictures can be read',
  async () => {
    const storage = createCloudinaryDriver({
      cloudName: cloudName!,
      apiKey: apiKey!,
      apiSecret: apiSecret!,
      folder: 'learn-a-little-test',
    })
    const folder = await mkdtemp(join(tmpdir(), 'live-player-'))
    const stored: string[] = []
    const server = process.env.HTTPS_PROXY
    const browser = await chromium.launch({ proxy: server ? { server } : undefined })
    try {
      const parts: PlayablePart[] = []
      for (const [index, startSeconds] of [0, 3].entries()) {
        const path = makeVideo(folder, { name: `${index}.mp4`, seconds: 3, from: startSeconds })
        const { storageId, durationSeconds } = await storage.uploadFile({ path, kind: 'video' })
        stored.push(storageId)
        parts.push({ index, startSeconds, durationSeconds: durationSeconds!, url: storage.playbackUrl(storageId) })
      }
      expect(parts.map((part) => part.durationSeconds)).toEqual([3, 3])

      const page = await browser.newPage()
      // Any address will do: the page itself never leaves this process.
      await openPlayer(page, parts, { address: 'https://player.test/' })
      await page.evaluate(() => window.player.seek(2))
      await expect.poll(async () => (await inFront(page)).picture, { timeout: 15_000 }).toBeCloseTo(2, 0)
      await page.evaluate(() => window.player.play())
      await expect.poll(async () => (await stateOf(page)).seconds, { timeout: 15_000 }).toBeGreaterThan(3.5)
      expect((await inFront(page)).src === parts[1]!.url).toBe(true)
      // Reading the picture fails outright if Cloudinary doesn't allow other sites to.
      expect((await inFront(page)).picture).toBeGreaterThan(3.2)
      await page.evaluate(() => window.player.seek(1))
      await expect.poll(async () => (await inFront(page)).src === parts[0]!.url).toBe(true)
      await expect.poll(async () => (await stateOf(page)).status, { timeout: 15_000 }).toBe('playing')
    } finally {
      await browser.close()
      await Promise.all(stored.map((storageId) => storage.remove(storageId)))
      await rm(folder, { recursive: true, force: true })
    }
  },
)
