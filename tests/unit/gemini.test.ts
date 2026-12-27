import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest'
import { hear, wordsFrom } from '../../scripts/transcribe/gemini'

// Answers in the shape the documentation gives (read on 27 December 2026). Not recorded: there was no key.
// The refusal of a wrong key is real.
const FILE = { name: 'files/abc', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', state: 'ACTIVE' }
const word = (text: string, start: string, end: string, start_index?: number, end_index?: number) => ({
  type: 'word_info',
  text,
  start_offset: start,
  end_offset: end,
  start_index,
  end_index,
})
const answerOf = (text: string, annotations: unknown[]) => ({
  id: 'v1_one',
  status: 'completed',
  steps: [{ type: 'model_output', content: [{ type: 'text', text, annotations }] }],
})
const DONE = answerOf('Hello, world. यह है।', [
  word('Hello', '0.100s', '0.400s', 0, 5),
  word('world', '0.500s', '0.800s', 7, 12),
  word('यह', '1s', '1.2s', 14, 20),
  word('है', '1.300s', '1.500s', 21, 27),
])
const WRONG_KEY = {
  error: {
    code: 400,
    message: 'API key not valid. Please pass a valid API key.',
    status: 'INVALID_ARGUMENT',
    details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
  },
}

let folder: string
let path: string
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'gemini-'))
  path = join(folder, 'sound.flac')
  writeFileSync(path, 'sound')
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))
afterEach(() => vi.unstubAllGlobals())

type Answer = [status: number, body: unknown] | Error
/** Google, with one answer after the other for each address. The last one is repeated. */
function google(changes: Record<string, Answer[]> = {}) {
  const answers: Record<string, Answer[]> = {
    'POST /upload/v1beta/files': [[200, {}]],
    'POST /sent': [[200, { file: FILE }]],
    'GET /v1beta/files/abc': [[200, FILE]],
    'POST /v1beta/interactions': [[200, { id: 'v1_one', status: 'in_progress' }]],
    'GET /v1beta/interactions/v1_one': [[200, DONE]],
    'DELETE /v1beta/files/abc': [[200, {}]],
    'DELETE /v1beta/interactions/v1_one': [[200, {}]],
    ...changes,
  }
  const asked: { what: string; headers: Headers; body: unknown }[] = []
  vi.stubGlobal('fetch', async (address: string, init: RequestInit = {}) => {
    const what = `${init.method ?? 'GET'} ${new URL(address).pathname}`
    asked.push({ what, headers: new Headers(init.headers), body: init.body })
    const list = answers[what]
    if (!list) throw new Error(`Nobody expected ${what}`)
    const answer = list.length > 1 ? list.shift()! : list[0]!
    if (answer instanceof Error) throw answer
    return Response.json(answer[1], {
      status: answer[0],
      headers: { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/sent?upload_id=1' },
    })
  })
  return asked
}
const waits: number[] = []
const listen = (signal?: AbortSignal) => {
  waits.length = 0
  return hear({ path, key: 'a-key', signal, wait: async (seconds) => void waits.push(seconds) })
}

test('sends the sound, waits for the words, and leaves nothing behind at Google', async () => {
  const asked = google({
    'POST /sent': [[200, { file: { ...FILE, state: 'PROCESSING' } }]],
    'GET /v1beta/files/abc': [
      [200, { ...FILE, state: 'PROCESSING' }],
      [200, FILE],
    ],
    'GET /v1beta/interactions/v1_one': [
      [200, { id: 'v1_one', status: 'in_progress' }],
      [200, DONE],
    ],
  })
  expect(await listen()).toEqual([
    { start: 0.1, end: 0.4, text: 'Hello, ' },
    { start: 0.5, end: 0.8, text: 'world. ' },
    { start: 1, end: 1.2, text: 'यह ' },
    { start: 1.3, end: 1.5, text: 'है।' },
  ])
  expect(
    asked
      .map((one) => one.what)
      .slice(-2)
      .sort(),
  ).toEqual(['DELETE /v1beta/files/abc', 'DELETE /v1beta/interactions/v1_one'])
  const ask = JSON.parse(asked.find((one) => one.what === 'POST /v1beta/interactions')!.body as string)
  expect(ask).toEqual({
    model: 'gemini-transcribe-1',
    background: true,
    input: [{ type: 'audio', uri: FILE.uri, mime_type: 'audio/flac' }],
    generation_config: {
      transcription_config: { mode: { type: 'verbatim', timestamp_granularities: ['word'] } },
    },
  })
  for (const one of asked) expect(one.headers.get('x-goog-api-key')).toBe('a-key')
})

test('words without places in the text are put together with spaces', () => {
  const answer = answerOf('Hello world', [word('Hello', '0s', '0.4s'), word('world', '0.5s', '0.8s')])
  expect(wordsFrom(answer)).toEqual([
    { start: 0, end: 0.4, text: 'Hello ' },
    { start: 0.5, end: 0.8, text: 'world ' },
  ])
})

test('times or an answer in another form are not guessed at', () => {
  expect(() => wordsFrom(answerOf('Hello', [word('Hello', '0:01', '0:02')]))).toThrow(/different form/)
  expect(() => wordsFrom(answerOf('Hello', []))).toThrow(/different form/)
  expect(() => wordsFrom({ status: 'completed' })).toThrow(/no words/i)
})

test('half a transcript is not taken for a whole one', async () => {
  google({ 'GET /v1beta/interactions/v1_one': [[200, { ...DONE, status: 'incomplete' }]] })
  await expect(listen()).rejects.toThrow(/only part/i)
})

test('a failure gives the reason, and the sound is still deleted', async () => {
  const asked = google({
    'GET /v1beta/interactions/v1_one': [
      [200, { id: 'v1_one', status: 'failed', errors: [{ code: 'x', message: 'Audio is broken' }] }],
    ],
  })
  await expect(listen()).rejects.toThrow('Audio is broken')
  expect(asked.map((one) => one.what)).toContain('DELETE /v1beta/files/abc')
})

test('sound that can’t be used is said to be so', async () => {
  google({ 'POST /sent': [[200, { file: { ...FILE, state: 'FAILED', error: { message: 'Bad audio' } } }]] })
  await expect(listen()).rejects.toThrow('Bad audio')
})

test('a limit is waited for, and a lost connection tried again', async () => {
  google({
    'POST /v1beta/interactions': [
      [429, { error: { message: 'Quota exceeded' } }],
      [200, { id: 'v1_one', status: 'in_progress' }],
    ],
    'GET /v1beta/interactions/v1_one': [new TypeError('fetch failed'), [503, {}], [200, DONE]],
  })
  expect(await listen()).toHaveLength(4)
  expect(waits).toContain(60)
})

test('a limit that stays ends it, with what to do', async () => {
  google({ 'POST /v1beta/interactions': [[429, { error: { message: 'Quota exceeded' } }]] })
  await expect(listen()).rejects.toThrow(/limit[^]*tomorrow/)
})

test('a limit that is reached while listening is waited for too', async () => {
  const asked = google({
    'GET /v1beta/interactions/v1_one': [
      [
        200,
        {
          id: 'v1_one',
          status: 'failed',
          errors: [{ code: 'https://example.com/RESOURCE_EXHAUSTED', message: 'Quota' }],
        },
      ],
      [200, DONE],
    ],
  })
  expect(await listen()).toHaveLength(4)
  expect(waits).toContain(60)
  // The sound is there already.
  expect(asked.filter((one) => one.what === 'POST /sent')).toHaveLength(1)
})

test('an answer that isn’t one is said to be so in words', async () => {
  google({ 'POST /v1beta/interactions': [[200, { hello: 'there' }]] })
  await expect(listen()).rejects.toThrow(/different form/)
  google({ 'POST /sent': [[200, {}]] })
  await expect(listen()).rejects.toThrow(/different form/)
})

test('stopping halfway still deletes the sound', async () => {
  const asked = google({ 'GET /v1beta/interactions/v1_one': [[200, { id: 'v1_one', status: 'in_progress' }]] })
  const stop = new AbortController()
  const heard = hear({
    path,
    key: 'a-key',
    signal: stop.signal,
    wait: async () => {
      stop.abort()
      stop.signal.throwIfAborted()
    },
  })
  await expect(heard).rejects.toThrow()
  expect(asked.map((one) => one.what)).toContain('DELETE /v1beta/files/abc')
})

test('a request that may have been taken is not made twice', async () => {
  const asked = google({ 'POST /v1beta/interactions': [new TypeError('fetch failed')] })
  await expect(listen()).rejects.toThrow()
  expect(asked.filter((one) => one.what === 'POST /v1beta/interactions')).toHaveLength(1)
})

test('a wrong key is named as the reason, without being shown', async () => {
  google({ 'POST /upload/v1beta/files': [[400, WRONG_KEY]] })
  const problem = await listen().catch((error: Error) => error)
  expect(problem).toMatchObject({ name: 'Stop', message: expect.stringContaining('GEMINI_API_KEY') })
  expect(String(problem)).not.toContain('a-key')
})
