import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { expect, test } from 'vitest'
import { createCloudinaryDriver } from '@/lib/storage/cloudinary'
import { makeVideo } from '../helpers/media'

const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env

// Asking for progress makes the browser first ask Cloudinary whether this site may send anything. Node never does.
test.skipIf(!cloudName || !apiKey || !apiSecret)(
  'a page may send a file straight to Cloudinary and follow its progress',
  async () => {
    const storage = createCloudinaryDriver({
      cloudName: cloudName!,
      apiKey: apiKey!,
      apiSecret: apiSecret!,
      folder: 'learn-a-little-test',
    })
    const folder = await mkdtemp(join(tmpdir(), 'live-upload-'))
    const file = await readFile(makeVideo(folder))
    const ticket = await storage.createUploadTicket({ kind: 'video', contentType: 'video/mp4', bytes: file.length })
    const server = process.env.HTTPS_PROXY
    const browser = await chromium.launch({ proxy: server ? { server } : undefined })
    try {
      const page = await browser.newPage()
      await page.route('https://upload.test/', (route) => route.fulfill({ contentType: 'text/html', body: '<p>' }))
      await page.goto('https://upload.test/')
      const result = await page.evaluate(
        async ({ url, fields, content }) => {
          const form = new FormData()
          for (const [name, value] of Object.entries(fields)) form.append(name, value)
          form.append('file', await (await fetch(`data:video/mp4;base64,${content}`)).blob())
          return new Promise<{ status: number; sent: number }>((resolve) => {
            const request = new XMLHttpRequest()
            let sent = 0
            request.upload.onprogress = (event) => (sent = event.loaded / event.total)
            // A refusal by the browser ends here too, with status 0.
            request.onloadend = () => resolve({ status: request.status, sent })
            request.open('POST', url)
            request.send(form)
          })
        },
        { ...ticket, content: file.toString('base64') },
      )
      expect(result).toEqual({ status: 200, sent: 1 })
      expect(await storage.confirmUpload(ticket.storageId)).toMatchObject({ kind: 'video', bytes: file.length })
    } finally {
      await browser.close()
      await storage.remove(ticket.storageId)
      await rm(folder, { recursive: true, force: true })
    }
  },
)
