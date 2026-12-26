import { afterEach, describe, expect, test, vi } from 'vitest'
import { createCloudinaryDriver } from '@/lib/storage/cloudinary'
import { FileTooLargeError, LIMITS } from '@/lib/storage/types'

// Answers recorded from the real service on 26 December 2026, cut down and without anything about the account.
const VIDEO = {
  public_id: 'test-folder/one',
  format: 'mp4',
  resource_type: 'video',
  type: 'authenticated',
  bytes: 26512,
  width: 160,
  height: 120,
  duration: 2,
  has_video: true,
  has_audio: true,
}
const AUDIO = { ...VIDEO, format: 'm4a', bytes: 18765, width: 0, height: 0, is_audio: true, has_video: false }
/** Audio in a plain MP4: the lookup doesn't say that it is audio. */
const PLAIN_AUDIO = { ...VIDEO, bytes: 18785, width: 0, height: 0, has_video: undefined, has_audio: undefined }
const COVER_ART = { ...VIDEO, format: 'mp3', bytes: 22482, is_audio: true, has_video: false }
const PDF = { ...VIDEO, format: 'pdf', resource_type: 'image', bytes: 187, duration: undefined, pages: 1 }
const USAGE = {
  plan: 'Free',
  last_updated: '2026-12-25',
  transformations: { usage: 2, credits_usage: 0 },
  bandwidth: { usage: 720_000_000, credits_usage: 0.72 },
  storage: { usage: 540_000_000, credits_usage: 0.54 },
  credits: { usage: 1.26, limit: 25, used_percent: 5.04 },
}

const SECRET = 'a-secret'
const driver = createCloudinaryDriver({ cloudName: 'cloud', apiKey: 'a-key', apiSecret: SECRET, folder: 'test-folder' })
const answer = (body: unknown, status = 200) => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('upload ticket', () => {
  test('signs every field that limits what the ticket allows', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00Z') })
    const { url, fields, storageId } = await driver.createUploadTicket({
      kind: 'audio',
      contentType: 'audio/mpeg',
      bytes: 10,
    })
    expect(url).toBe('https://api.cloudinary.com/v1_1/cloud/video/upload')
    expect(storageId).toMatch(/^video\/test-folder\/[0-9a-f-]{36}$/)
    expect(fields).toEqual({
      public_id: storageId.replace('video/', ''),
      allowed_formats: 'm4a,mp3,wav,mp4',
      overwrite: 'false',
      type: 'authenticated',
      timestamp: '1798286400',
      api_key: 'a-key',
      signature: expect.stringMatching(/^[0-9a-f]{40}$/),
    })
    expect(JSON.stringify(fields)).not.toContain(SECRET)
  })
})

describe('playback address', () => {
  test('is signed, private and asks for the original', () => {
    const url = driver.playbackUrl('video/test-folder/one')
    // No extension and nothing between the signature and the version: either would be a transformation.
    expect(url).toMatch(
      /^https:\/\/res\.cloudinary\.com\/cloud\/video\/authenticated\/s--[\w-]{8}--\/v1\/test-folder\/one$/,
    )
  })
})

describe('looking a file up', () => {
  test.each([
    ['a video', VIDEO, 'video', 2],
    ['audio', AUDIO, 'audio', 2],
    ['audio that is not marked as audio', PLAIN_AUDIO, 'audio', 2],
    ['audio with cover art', COVER_ART, 'audio', 2],
    ['a PDF', PDF, 'pdf', null],
  ])('%s', async (_, recorded, kind, durationSeconds) => {
    const fetch = answer(recorded)
    const storageId = `${recorded.resource_type}/test-folder/one`
    expect(await driver.confirmUpload(storageId)).toEqual({ storageId, kind, bytes: recorded.bytes, durationSeconds })
    expect(String(fetch.mock.calls[0]![0])).toContain(
      `/resources/${recorded.resource_type}/authenticated/test-folder/one`,
    )
  })

  test('the real size counts', async () => {
    answer({ ...VIDEO, bytes: LIMITS.mediaBytes + 1 })
    await expect(driver.confirmUpload('video/test-folder/one')).rejects.toThrow(FileTooLargeError)
    answer({ ...PDF, bytes: LIMITS.pdfBytes + 1 })
    await expect(driver.confirmUpload('image/test-folder/one')).rejects.toThrow(FileTooLargeError)
  })

  test('a refusal or a limit is a failure, not a missing file', async () => {
    answer({ error: { message: 'Rate Limit Exceeded' } }, 420)
    await expect(driver.confirmUpload('video/test-folder/one')).rejects.toThrow('(420): Rate Limit Exceeded')
  })
})

test('removing asks for cached copies to go too', async () => {
  const fetch = answer({ result: 'ok' })
  expect(await driver.remove('video/test-folder/one')).toBe('deleted')
  const body = fetch.mock.calls[0]![1]!.body as URLSearchParams
  expect(Object.fromEntries(body)).toMatchObject({
    public_id: 'test-folder/one',
    type: 'authenticated',
    invalidate: 'true',
  })
  answer({ result: 'not found' })
  expect(await driver.remove('video/test-folder/one')).toBe('missing')
  answer({ error: { message: 'Invalid Signature' } }, 401)
  await expect(driver.remove('video/test-folder/one')).rejects.toThrow('Invalid Signature')
})

test('usage', async () => {
  answer(USAGE)
  expect(await driver.usage()).toEqual({
    creditsUsed: 1.26,
    creditsLimit: 25,
    storageCredits: 0.54,
    bandwidthCredits: 0.72,
    storageBytes: 540_000_000,
    bandwidthBytes: 720_000_000,
  })
})
