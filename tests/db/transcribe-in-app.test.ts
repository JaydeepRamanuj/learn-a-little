// Adding a transcript from the app: a subtitle file for everyone, listening and preparing for those who may ask.
// Google answers from recorded replies, in the shape its documentation gives; the database is real.
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest'
import { POST } from '@/app/api/transcribe/route'
import { addSubtitles, prepareForQuestions, saveTranscribed } from '@/server/transcribing'
import { DIMENSIONS } from '@/lib/gemini/embed'
import { googleTranscribes } from '../helpers/transcribe-replies'
import {
  admin,
  createEpisode,
  createGuest,
  createPerson,
  createSeries,
  must,
  removePerson,
  signedOut,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown, key: 'a-key' as string | undefined }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('@/lib/env', () => ({ env: () => ({ GEMINI_API_KEY: request.key }) }))
vi.mock('react', async (original) => ({ ...(await original<object>()), cache: <T>(f: T) => f }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/gemini/wait', () => ({ wait: async () => {} }))

let appOwner: Person
let guest: Person
let ownEpisode: string
let guestEpisode: string
beforeAll(async () => {
  ;[appOwner, guest] = await Promise.all([createPerson('app-owner'), createGuest('guest')])
  ownEpisode = await createEpisode(appOwner, (await createSeries(appOwner)).id, [100])
  guestEpisode = await createEpisode(guest, (await createSeries(guest)).id, [100])
})
afterAll(async () => {
  await Promise.all([appOwner, guest].map(removePerson))
})
afterEach(() => {
  vi.unstubAllGlobals()
  request.key = 'a-key'
})

const as = (person: Person | null) => {
  request.client = person ? person.client : signedOut()
}
const lines = async (episodeId: string) =>
  must(
    await admin
      .from('transcript_segments')
      .select('start_seconds, end_seconds, text')
      .eq('episode_id', episodeId)
      .order('start_seconds'),
  )
const pieces = async (episodeId: string) =>
  must(await admin.from('transcript_chunks').select('id').eq('episode_id', episodeId)).length

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello <i>there</i>.

2
00:00:04,000 --> 00:00:06,000
Second line
`

/** Counts what goes to Google, and answers embeddings with vectors of the right size. */
function googleCounted() {
  const asked: string[] = []
  const real = globalThis.fetch
  vi.stubGlobal('fetch', async (address: string | URL | Request, init?: RequestInit) => {
    const url = String(address instanceof Request ? address.url : address)
    if (!url.includes('googleapis.com')) return real(address, init)
    asked.push(url)
    const body = JSON.parse(String(init?.body ?? '{}')) as { requests?: unknown[] }
    return Response.json({
      embeddings: (body.requests ?? []).map(() => ({ values: Array<number>(DIMENSIONS).fill(0.1) })),
    })
  })
  return asked
}

test('someone without Ask adds an SRT file to their own episode, and nothing goes to Google', async () => {
  const asked = googleCounted()
  as(guest)
  expect(await addSubtitles({ episodeId: guestEpisode, file: SRT })).toEqual({
    ok: true,
    data: { lines: 2, ready: false },
  })
  expect(await lines(guestEpisode)).toEqual([
    { start_seconds: 1, end_seconds: 3.5, text: 'Hello there.' },
    { start_seconds: 4, end_seconds: 6, text: 'Second line' },
  ])
  expect(asked).toEqual([])
})

test('a file for those who may ask is made ready for questions at once', async () => {
  const asked = googleCounted()
  as(appOwner)
  expect(await addSubtitles({ episodeId: ownEpisode, file: SRT })).toEqual({
    ok: true,
    data: { lines: 2, ready: true },
  })
  expect(await pieces(ownEpisode)).toBe(1)
  expect(asked).toHaveLength(1)
})

test.each([
  ['a file with no times in it', 'Just some words\nand more', /no lines with times/],
  ['lines for a longer video', '1\n00:10:00,000 --> 00:10:02,000\nToo late\n', /goes on to 10:00|go on to 10:00/],
  ['a huge file', `${SRT}\n${'x'.repeat(2_000_001)}`, /too large/i],
])('%s is refused, and the transcript there stays', async (_, file, message) => {
  as(guest)
  must(
    await guest.client.rpc('save_transcript', {
      p_episode_id: guestEpisode,
      p_segments: [{ start_seconds: 7, end_seconds: 8, text: 'Kept' }],
    }),
  )
  const result = await addSubtitles({ episodeId: guestEpisode, file })
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.message).toMatch(message)
  expect((await lines(guestEpisode)).map((line) => line.text)).toEqual(['Kept'])
})

test('nobody adds a transcript to an episode that is not theirs, nor when signed out', async () => {
  as(guest)
  must(
    await guest.client.rpc('save_transcript', {
      p_episode_id: guestEpisode,
      p_segments: [{ start_seconds: 7, end_seconds: 8, text: 'Kept' }],
    }),
  )
  for (const person of [appOwner, null]) {
    as(person)
    expect((await addSubtitles({ episodeId: guestEpisode, file: SRT })).ok).toBe(false)
    expect((await saveTranscribed({ episodeId: guestEpisode, lines: [{ start: 1, end: 2, text: 'No' }] })).ok).toBe(
      false,
    )
  }
  expect((await lines(guestEpisode)).map((line) => line.text)).toEqual(['Kept'])
})

const piece = (episodeId: string, start = 0, sound: Blob = new Blob(['sound'], { type: 'audio/ogg' })) => {
  const form = new FormData()
  form.set('episodeId', episodeId)
  form.set('start', String(start))
  form.set('sound', sound, 'piece.ogg')
  return new Request('http://localhost/api/transcribe', { method: 'POST', body: form })
}

test('a piece of sound comes back as lines at their place in the episode, and nothing stays at Google', async () => {
  const asked = googleTranscribes()
  as(appOwner)
  const answer = await POST(piece(ownEpisode, 60))
  expect(answer.status).toBe(200)
  expect(await answer.json()).toEqual({
    ok: true,
    data: [
      { start: 60.1, end: 60.8, text: 'Hello, world.' },
      { start: 61, end: 61.5, text: 'यह है।' },
    ],
  })
  expect(asked.map((one) => one.what)).toContain('DELETE /v1beta/files/abc')
  const sent = JSON.parse(asked.find((one) => one.what === 'POST /v1beta/interactions')!.body as string)
  expect(sent.input).toEqual([{ type: 'audio', uri: expect.any(String), mime_type: 'audio/ogg' }])
})

test('listening and preparing are refused without Ask, before Google is asked', async () => {
  const asked = googleTranscribes()
  must(
    await guest.client.rpc('save_transcript', {
      p_episode_id: guestEpisode,
      p_segments: [{ start_seconds: 1, end_seconds: 2, text: 'A line' }],
    }),
  )
  as(guest)
  expect((await POST(piece(guestEpisode))).status).toBe(403)
  expect((await prepareForQuestions(guestEpisode)).ok).toBe(false)
  as(null)
  expect((await POST(piece(guestEpisode))).status).toBe(401)
  expect((await prepareForQuestions(guestEpisode)).ok).toBe(false)
  // Someone who may ask, with an episode that isn't theirs.
  as(appOwner)
  expect((await POST(piece(guestEpisode))).status).toBe(404)
  expect((await prepareForQuestions(guestEpisode)).ok).toBe(false)
  expect(asked).toEqual([])
  expect(await pieces(guestEpisode)).toBe(0)
})

test('a piece that is too large, starts past the end, or is not sound is refused before Google is asked', async () => {
  const asked = googleTranscribes()
  as(appOwner)
  expect((await POST(piece(ownEpisode, 0, new Blob([new Uint8Array(4_200_001)], { type: 'audio/ogg' })))).status).toBe(
    413,
  )
  expect((await POST(piece(ownEpisode, 100))).status).toBe(400)
  expect((await POST(piece(ownEpisode, 0, new Blob(['<html>'], { type: 'text/html' })))).status).toBe(400)
  request.key = undefined
  expect((await POST(piece(ownEpisode))).status).toBe(503)
  expect(asked).toEqual([])
})

test('Google at its limit, or refusing the key, says so plainly', async () => {
  as(appOwner)
  googleTranscribes({
    'GET /v1beta/interactions/v1_one': [
      [200, { id: 'v1_one', status: 'failed', errors: [{ code: 'RESOURCE_EXHAUSTED', message: 'Quota' }] }],
    ],
  })
  const limited = await (await POST(piece(ownEpisode))).json()
  expect(limited).toEqual({ ok: false, message: expect.stringMatching(/limit/) })
  googleTranscribes({
    'POST /upload/v1beta/files': [
      [400, { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }],
    ],
  })
  expect(await (await POST(piece(ownEpisode))).json()).toEqual({ ok: false, message: expect.stringMatching(/key/) })
})

test('the lines heard are saved as one transcript, in place of the one there, and made ready', async () => {
  googleCounted()
  as(appOwner)
  const heard = [
    { start: 61, end: 61.5, text: 'Later' },
    { start: 1, end: 2, text: 'First' },
  ]
  expect(await saveTranscribed({ episodeId: ownEpisode, lines: heard })).toEqual({
    ok: true,
    data: { lines: 2, ready: true },
  })
  expect((await lines(ownEpisode)).map((line) => line.text)).toEqual(['First', 'Later'])
  // Again, as after a run that was started again: still two lines, not four.
  expect((await saveTranscribed({ episodeId: ownEpisode, lines: heard })).ok).toBe(true)
  expect(await lines(ownEpisode)).toHaveLength(2)
  expect((await saveTranscribed({ episodeId: ownEpisode, lines: [{ start: -1, end: 2, text: 'x' }] })).ok).toBe(false)
})
