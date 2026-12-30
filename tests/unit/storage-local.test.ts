import { mkdtempSync, rmSync, truncateSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { createLocalDriver } from '@/lib/storage/local'
import { FileTooLargeError, LIMITS } from '@/lib/storage/types'
import { makeImage, makeVideo, pad } from '../helpers/media'
import { sendTicket, storageContract, type Send } from '../helpers/storage-contract'

const folder = mkdtempSync(join(tmpdir(), 'local-driver-'))
const driver = createLocalDriver(folder)
afterAll(() => rmSync(folder, { recursive: true, force: true }))

/** The routes without a server: they only pass the request on. */
const send: Send = (url, init) => {
  const { pathname } = new URL(url, 'http://app.test')
  const request = new Request(new URL(url, 'http://app.test'), init)
  return init?.method === 'POST' ? driver.receive(request) : driver.serve(pathname.split('/').at(-1)!, request)
}

storageContract(driver, send)

describe('local driver', () => {
  test('the real size counts, whatever the ticket was for', async () => {
    const ticket = await driver.createUploadTicket({ kind: 'image', contentType: 'image/png', bytes: 10 })
    const path = makeImage(folder, 'huge.png')
    truncateSync(path, LIMITS.imageBytes + 1)
    await sendTicket(send, ticket, path)
    await expect(driver.confirmUpload(ticket.storageId)).rejects.toThrow(FileTooLargeError)
  })

  test('can be told to take smaller videos than the real limit, for browser tests', async () => {
    const small = createLocalDriver(folder, { mediaBytes: 1000 })
    expect(small.limits).toEqual({ ...LIMITS, mediaBytes: 1000 })
    expect(driver.limits).toEqual(LIMITS)
    await expect(small.createUploadTicket({ kind: 'video', contentType: 'video/mp4', bytes: 1001 })).rejects.toThrow(
      FileTooLargeError,
    )
    const ticket = await small.createUploadTicket({ kind: 'video', contentType: 'video/mp4', bytes: 1000 })
    await sendTicket(send, ticket, makeVideo(folder, { name: 'over.mp4' }))
    await expect(small.confirmUpload(ticket.storageId)).rejects.toThrow(FileTooLargeError)
    // It never takes more than the real limit.
    expect(() => createLocalDriver(folder, { mediaBytes: LIMITS.mediaBytes + 1 })).toThrow()
  })

  test('ranges: open, from the end, past the end, and outside', async () => {
    const { storageId, bytes } = await driver.uploadFile({ path: makeImage(folder, 'ranges.png'), kind: 'image' })
    const ask = async (range: string) => {
      const response = await send(driver.playbackUrl(storageId), { headers: { range } })
      await response.arrayBuffer()
      return [response.status, response.headers.get('content-range')]
    }
    expect(await ask('bytes=10-')).toEqual([206, `bytes 10-${bytes - 1}/${bytes}`])
    expect(await ask('bytes=-5')).toEqual([206, `bytes ${bytes - 5}-${bytes - 1}/${bytes}`])
    expect(await ask('bytes=0-9999999')).toEqual([206, `bytes 0-${bytes - 1}/${bytes}`])
    expect(await ask(`bytes=${bytes}-`)).toEqual([416, `bytes */${bytes}`])
    expect(await ask('bytes=0-1,5-6')).toEqual([200, null])
  })

  test('a player that stops reading a large file halfway breaks nothing', async () => {
    const path = pad(makeVideo(folder, { name: 'dropped.mp4' }), 60_000_000)
    const { storageId } = await driver.uploadFile({ path, kind: 'video' })
    const problems: unknown[] = []
    const note = (problem: unknown) => problems.push(problem)
    process.on('uncaughtException', note)
    process.on('unhandledRejection', note)
    try {
      for (const range of ['bytes=0-', 'bytes=1000-']) {
        const response = await send(driver.playbackUrl(storageId), { headers: { range } })
        const reader = response.body!.getReader()
        await reader.read()
        await reader.cancel()
      }
      // What a dropped request breaks shows up a moment later.
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(problems).toEqual([])
      // And the file is still served whole afterwards.
      const whole = await send(driver.playbackUrl(storageId), { headers: { range: 'bytes=59999990-' } })
      expect((await whole.arrayBuffer()).byteLength).toBe(10)
    } finally {
      process.off('uncaughtException', note)
      process.off('unhandledRejection', note)
    }
  })

  test('an address can’t leave the folder', async () => {
    expect((await driver.serve('../.env.local', new Request('http://app.test/'))).status).toBe(404)
    expect((await driver.serve('.key', new Request('http://app.test/'))).status).toBe(404)
  })

  test('a second driver on the same folder accepts the same signatures, and no drafts are left', async () => {
    const { storageId } = await driver.uploadFile({ path: makeImage(folder, 'shared.png'), kind: 'image' })
    expect(createLocalDriver(folder).playbackUrl(storageId)).toBe(driver.playbackUrl(storageId))
    expect((await readdir(folder)).filter((name) => name.startsWith('.'))).toEqual(['.key'])
  })
})
