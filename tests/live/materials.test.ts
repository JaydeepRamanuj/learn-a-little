import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { expect, test } from 'vitest'
import { createCloudinaryDriver } from '@/lib/storage/cloudinary'
import { makePdf, makeVideo } from '../helpers/media'

const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env

test.skipIf(!cloudName || !apiKey || !apiSecret)(
  'a page can save a picture from a private video on Cloudinary, read a private PDF, and see when one is refused',
  async () => {
    const storage = createCloudinaryDriver({
      cloudName: cloudName!,
      apiKey: apiKey!,
      apiSecret: apiSecret!,
      folder: 'learn-a-little-test',
    })
    const folder = await mkdtemp(join(tmpdir(), 'live-materials-'))
    const stored: string[] = []
    const store = async (path: string, kind: 'video' | 'pdf') => {
      const { storageId } = await storage.uploadFile({ path, kind })
      stored.push(storageId)
      return storage.playbackUrl(storageId)
    }
    const server = process.env.HTTPS_PROXY
    const browser = await chromium.launch({ proxy: server ? { server } : undefined })
    try {
      const paper = makePdf(folder, 'paper.pdf', 10)
      const [video, pdf] = await Promise.all([store(makeVideo(folder), 'video'), store(paper, 'pdf')])
      const page = await browser.newPage()
      await page.route('https://materials.test/', (route) => route.fulfill({ contentType: 'text/html', body: '<p>' }))
      await page.goto('https://materials.test/')

      const picture = await page.evaluate(async (address) => {
        const element = document.createElement('video')
        element.crossOrigin = 'anonymous'
        element.src = address
        await new Promise((resolve, reject) => {
          element.onloadeddata = resolve
          element.onerror = reject
        })
        const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 })
        canvas.getContext('2d')!.drawImage(element, 0, 0)
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.8))
        return { type: blob?.type, bytes: blob?.size ?? 0 }
      }, video)
      expect(picture.type).toBe('image/webp')
      expect(picture.bytes).toBeGreaterThan(100)

      const read = (address: string) =>
        page.evaluate(async (url) => {
          const answer = await fetch(url)
          return { status: answer.status, bytes: (await answer.arrayBuffer()).byteLength }
        }, address)
      expect(await read(pdf)).toEqual({ status: 200, bytes: (await readFile(paper)).length })
      // The page can only explain a refusal if the browser lets it see the status.
      expect((await read(pdf.replace(/s--.{3}/, 's--AAA'))).status).toBe(401)
    } finally {
      await browser.close()
      await Promise.all(stored.map((storageId) => storage.remove(storageId)))
      await rm(folder, { recursive: true, force: true })
    }
  },
)
