import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  AssetNotFoundError,
  FileTooLargeError,
  LIMITS,
  UnsupportedTypeError,
  type AssetKind,
  type StorageDriver,
  type UploadTicket,
} from '@/lib/storage/types'
import { makeAudio, makeAudioWithCover, makeImage, makePdf, makePlainM4a, makeVideo } from './media'

export type Send = (url: string, init?: RequestInit) => Promise<Response>

/** Sends a ticket the way a browser does. */
export async function sendTicket(send: Send, ticket: UploadTicket, path: string, changes: Record<string, string> = {}) {
  const form = new FormData()
  for (const [name, value] of Object.entries({ ...ticket.fields, ...changes })) form.append(name, value)
  form.append('file', new Blob([await readFile(path)]), 'file')
  return send(ticket.url, { method: 'POST', body: form })
}

/** What the app relies on, whichever driver is behind it. `send` reaches the addresses the driver hands out. */
export function storageContract(driver: StorageDriver, send: Send) {
  let folder: string
  const made: string[] = []

  const ticketFor = async (kind: AssetKind, contentType: string, bytes = 1000) => {
    const ticket = await driver.createUploadTicket({ kind, contentType, bytes })
    made.push(ticket.storageId)
    return ticket
  }
  const upload = async (kind: AssetKind, contentType: string, path: string) => {
    const ticket = await ticketFor(kind, contentType, (await stat(path)).size)
    const response = await sendTicket(send, ticket, path)
    expect(response.status, await response.clone().text()).toBe(200)
    return ticket.storageId
  }

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'storage-'))
  })
  afterAll(async () => {
    // Even after a failure, nothing stays in a real account.
    const results = await Promise.allSettled(made.map((storageId) => driver.remove(storageId)))
    await rm(folder, { recursive: true, force: true })
    expect(results.filter((result) => result.status === 'rejected')).toEqual([])
  })

  describe.concurrent('storage contract', () => {
    test('a video goes up through a ticket, plays back whole and in ranges, and is gone after removal', async () => {
      const path = makeVideo(folder, { name: 'whole.mp4', seconds: 2 })
      const original = await readFile(path)
      const storageId = await upload('video', 'video/mp4', path)

      const info = await driver.confirmUpload(storageId)
      expect(info).toEqual({ storageId, kind: 'video', bytes: original.length, durationSeconds: expect.any(Number) })
      expect(info.durationSeconds).toBeCloseTo(2, 1)

      const url = driver.playbackUrl(storageId)
      const whole = await send(url)
      expect(whole.status).toBe(200)
      expect(whole.headers.get('content-type')).toMatch(/^video\/mp4/)
      expect(Buffer.from(await whole.arrayBuffer()).equals(original)).toBe(true)

      const range = await send(url, { headers: { range: 'bytes=100-199' } })
      expect(range.status).toBe(206)
      expect(range.headers.get('content-range')).toBe(`bytes 100-199/${original.length}`)
      expect(Buffer.from(await range.arrayBuffer()).equals(original.subarray(100, 200))).toBe(true)
      // Without this, a frame drawn to a canvas can't be saved.
      expect(range.headers.get('access-control-allow-origin')).toBe('*')

      expect(await driver.remove(storageId)).toBe('deleted')
      expect(await driver.remove(storageId)).toBe('missing')
      await expect(driver.confirmUpload(storageId)).rejects.toThrow(AssetNotFoundError)
    })

    test('an address with a missing or changed signature is refused', async () => {
      const url = driver.playbackUrl(await upload('image', 'image/png', makeImage(folder, 'private.png')))
      expect((await send(url)).status).toBe(200)
      const signature = /s--([\w-]{8})--|signature=(\w+)/.exec(url)!
      const value = signature[1] ?? signature[2]!
      const changed = (value.startsWith('A') ? 'B' : 'A') + value.slice(1)
      expect((await send(url.replace(value, changed))).status).toBe(401)
      expect((await send(url.replace(/s--[\w-]{8}--\/|\?signature=\w+/, ''))).status).toBe(401)
    })

    test.each([
      ['audio', 'audio/mp4', 'm4a', (f: string) => makeAudio(f, 'sound.m4a')],
      ['audio', 'audio/x-m4a', 'm4a that is plain MP4 inside', makePlainM4a],
      ['audio', 'audio/mpeg', 'mp3', (f: string) => makeAudio(f, 'sound.mp3')],
      ['audio', 'audio/mpeg', 'mp3 with cover art', makeAudioWithCover],
      ['audio', 'audio/wav', 'wav', (f: string) => makeAudio(f, 'sound.wav')],
      ['video', 'video/quicktime', 'mov', (f: string) => makeVideo(f, { name: 'phone.mov' })],
    ] as const)('%s as %s: %s', async (kind, contentType, _, make) => {
      const path = make(folder)
      const storageId = await upload(kind, contentType, path)
      const info = await driver.confirmUpload(storageId)
      expect(info.kind).toBe(kind)
      expect(info.durationSeconds).toBeCloseTo(2, 0)
      // The original, not a converted copy.
      const played = await send(driver.playbackUrl(storageId))
      expect(Buffer.from(await played.arrayBuffer()).equals(await readFile(path))).toBe(true)
    })

    test('an image has no duration', async () => {
      const path = makeImage(folder, 'poster.webp')
      const storageId = await upload('image', 'image/webp', path)
      expect(await driver.confirmUpload(storageId)).toEqual({
        storageId,
        kind: 'image',
        bytes: (await stat(path)).size,
        durationSeconds: null,
      })
    })

    test('a video sent as audio is reported as a video', async () => {
      const storageId = await upload('audio', 'audio/mp4', makeVideo(folder, { name: 'disguised.mp4' }))
      expect((await driver.confirmUpload(storageId)).kind).toBe('video')
    })

    test('a PDF is stored, and comes back as it was, for a page to read', async () => {
      const path = makePdf(folder, 'paper.pdf')
      const storageId = await upload('pdf', 'application/pdf', path)
      expect((await driver.confirmUpload(storageId)).kind).toBe('pdf')
      const read = await send(driver.playbackUrl(storageId))
      // Cloudinary answers 401 until its setting for PDF files is turned on.
      expect(read.status).toBe(200)
      expect(read.headers.get('content-type')).toMatch(/^application\/pdf/)
      expect(read.headers.get('access-control-allow-origin')).toBe('*')
      expect(Buffer.from(await read.arrayBuffer()).equals(await readFile(path))).toBe(true)
    })

    test('a file whose content is something else is refused, and nothing is kept', async () => {
      const ticket = await ticketFor('video', 'video/mp4')
      expect((await sendTicket(send, ticket, makeImage(folder, 'not-a-video.png'))).status).toBe(400)
      await expect(driver.confirmUpload(ticket.storageId)).rejects.toThrow(AssetNotFoundError)
    })

    test('a ticket can’t be changed to write somewhere else', async () => {
      const ticket = await ticketFor('image', 'image/png')
      const other = await ticketFor('image', 'image/png')
      const name = 'public_id' in ticket.fields ? 'public_id' : 'storage_id'
      const path = makeImage(folder, 'elsewhere.png')
      const response = await sendTicket(send, ticket, path, { [name]: other.fields[name]! })
      expect(response.status).toBe(401)
      await expect(driver.confirmUpload(other.storageId)).rejects.toThrow(AssetNotFoundError)
    })

    test('a second file through the same ticket doesn’t replace the first', async () => {
      const first = makeImage(folder, 'first.png')
      const ticket = await ticketFor('image', 'image/png')
      expect((await sendTicket(send, ticket, first)).status).toBe(200)
      await sendTicket(send, ticket, makeImage(folder, 'second.jpg'))
      expect((await driver.confirmUpload(ticket.storageId)).bytes).toBe((await stat(first)).size)
    })

    test('a script can upload a file, with an id it was given before', async () => {
      const path = makeVideo(folder, { name: 'script.mp4' })
      const { storageId } = await ticketFor('video', 'video/mp4')
      const info = await driver.uploadFile({ path, kind: 'video', storageId })
      expect(info).toMatchObject({ storageId, kind: 'video', bytes: (await stat(path)).size })
      const without = await driver.uploadFile({ path, kind: 'video' })
      made.push(without.storageId)
      expect(without.storageId).not.toBe(storageId)
    })

    test('a script can fetch a file back as it was', async () => {
      const path = makeVideo(folder, { name: 'fetched.mp4' })
      const storageId = await upload('video', 'video/mp4', path)
      const copy = join(folder, 'copy.mp4')
      await driver.downloadFile({ storageId, path: copy })
      expect((await readFile(copy)).equals(await readFile(path))).toBe(true)
      const { storageId: never } = await ticketFor('video', 'video/mp4')
      await expect(driver.downloadFile({ storageId: never, path: copy })).rejects.toThrow(AssetNotFoundError)
    })

    test('a file that never arrived is not found, and removing it is not a failure', async () => {
      const { storageId } = await ticketFor('video', 'video/mp4')
      await expect(driver.confirmUpload(storageId)).rejects.toThrow(AssetNotFoundError)
      expect(await driver.remove(storageId)).toBe('missing')
    })

    test('no ticket for a file that is too large', async () => {
      const ask = (kind: AssetKind, contentType: string, bytes: number) =>
        driver.createUploadTicket({ kind, contentType, bytes })
      await expect(ask('video', 'video/mp4', LIMITS.mediaBytes + 1)).rejects.toThrow(FileTooLargeError)
      await expect(ask('audio', 'audio/mpeg', LIMITS.mediaBytes + 1)).rejects.toThrow(FileTooLargeError)
      await expect(ask('image', 'image/png', LIMITS.imageBytes + 1)).rejects.toThrow(FileTooLargeError)
      await expect(ask('pdf', 'application/pdf', LIMITS.pdfBytes + 1)).rejects.toThrow(FileTooLargeError)
      await expect(ask('video', 'video/mp4', LIMITS.mediaBytes)).resolves.toBeDefined()
    })

    test('no ticket for a type the app does not take', async () => {
      const ask = (kind: AssetKind, contentType: string) => driver.createUploadTicket({ kind, contentType, bytes: 1 })
      await expect(ask('video', 'video/x-msvideo')).rejects.toThrow(UnsupportedTypeError)
      await expect(ask('video', 'image/png')).rejects.toThrow(UnsupportedTypeError)
      await expect(ask('image', 'image/svg+xml')).rejects.toThrow(UnsupportedTypeError)
      await expect(ask('video', '')).rejects.toThrow(UnsupportedTypeError)
      await expect(ask('video', 'constructor')).rejects.toThrow(UnsupportedTypeError)
      await expect(ask('video', 'Video/MP4; codecs="avc1"')).resolves.toBeDefined()
    })

    test('an id from somewhere else is a mistake, not a missing file', async () => {
      const id = `elsewhere/${randomUUID()}`
      expect(() => driver.playbackUrl(id)).toThrow()
      await expect(driver.remove(id)).rejects.toThrow()
      await expect(driver.confirmUpload(id)).rejects.not.toThrow(AssetNotFoundError)
    })

    test('usage adds up', async () => {
      const usage = await driver.usage()
      expect(usage.creditsLimit).toBeGreaterThan(0)
      for (const value of Object.values(usage)) expect(value).toBeGreaterThanOrEqual(0)
      expect(usage.creditsUsed).toBeGreaterThanOrEqual(usage.storageCredits)
    })
  })
}
