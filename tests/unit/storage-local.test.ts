import { mkdtempSync, rmSync, truncateSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { createLocalDriver } from '@/lib/storage/local'
import { FileTooLargeError, LIMITS } from '@/lib/storage/types'
import { makeImage } from '../helpers/media'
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
