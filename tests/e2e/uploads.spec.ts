import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { createLocalDriver } from '@/lib/storage/local'
import type { UploadTicket } from '@/lib/storage/types'
import { makeVideo } from '../helpers/media'
import { MEDIA_BYTES } from './limits'
import { signIn } from './people'

const wanted = { kind: 'video', contentType: 'video/mp4', bytes: 1000 }

test('a visitor who isn’t signed in gets no upload ticket', async ({ request }) => {
  const response = await request.post('/api/uploads/ticket', { data: wanted })
  expect(response.status()).toBe(401)
})

test('someone signed in uploads a file over 10 MB with a ticket, from the page', async ({ page }) => {
  await signIn(page)
  const folder = mkdtempSync(join(tmpdir(), 'upload-'))
  // A real video with padding: requests that pass through the proxy would be cut off at 10 MB.
  const file = Buffer.concat([readFileSync(makeVideo(folder)), Buffer.alloc(12_000_000)])
  rmSync(folder, { recursive: true })

  const answer = await page.request.post('/api/uploads/ticket', { data: { ...wanted, bytes: file.length } })
  expect(answer.status()).toBe(201)
  const ticket = (await answer.json()) as UploadTicket
  const sent = await page.request.post(ticket.url, {
    multipart: { ...ticket.fields, file: { name: 'clip.mp4', mimeType: 'video/mp4', buffer: file } },
  })
  expect(sent.status()).toBe(200)

  const storage = createLocalDriver('.local-storage')
  try {
    expect(await storage.confirmUpload(ticket.storageId)).toMatchObject({ kind: 'video', bytes: file.length })
    const played = await page.request.get(storage.playbackUrl(ticket.storageId), { headers: { range: 'bytes=0-9' } })
    expect(played.status()).toBe(206)
    expect((await page.request.get(`/api/dev-storage/${ticket.storageId.split('/')[1]}`)).status()).toBe(401)
  } finally {
    await storage.remove(ticket.storageId)
  }
})

test('a file that can’t be added is refused with a reason', async ({ page }) => {
  await signIn(page)
  const ask = async (data: unknown) => {
    const response = await page.request.post('/api/uploads/ticket', { data })
    return [response.status(), ((await response.json()) as { message: string }).message]
  }
  // The browser tests' server takes less than the real limit.
  expect(await ask({ ...wanted, bytes: MEDIA_BYTES + 1 })).toEqual([
    400,
    `This video is over ${MEDIA_BYTES / 1_000_000} MB, which is the most that can be stored.`,
  ])
  expect(await ask({ ...wanted, contentType: 'text/html' })).toEqual([400, "This type of video can't be added."])
  for (const bad of [{ ...wanted, bytes: -1 }, { ...wanted, bytes: 1.5 }, { ...wanted, kind: 'program' }, {}, 'no'])
    expect(await ask(bad)).toEqual([400, "This file can't be added."])
})
