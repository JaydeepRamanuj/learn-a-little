// Google's transcription, answering in the shape its documentation gives (read on 27 December 2026). Not recorded:
// there was no key. The refusal of a wrong key is real.
import { vi } from 'vitest'

export const FILE = {
  name: 'files/abc',
  uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc',
  state: 'ACTIVE',
}
export const word = (text: string, start: string, end: string, start_index?: number, end_index?: number) => ({
  type: 'word_info',
  text,
  start_offset: start,
  end_offset: end,
  start_index,
  end_index,
})
export const answerOf = (text: string, annotations: unknown[]) => ({
  id: 'v1_one',
  status: 'completed',
  steps: [{ type: 'model_output', content: [{ type: 'text', text, annotations }] }],
})
export const DONE = answerOf('Hello, world. यह है।', [
  word('Hello', '0.100s', '0.400s', 0, 5),
  word('world', '0.500s', '0.800s', 7, 12),
  word('यह', '1s', '1.2s', 14, 20),
  word('है', '1.300s', '1.500s', 21, 27),
])
export const WRONG_KEY = {
  error: {
    code: 400,
    message: 'API key not valid. Please pass a valid API key.',
    status: 'INVALID_ARGUMENT',
    details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
  },
}

export type Reply = [status: number, body: unknown] | Error
/**
 * Google, with one answer after the other for each address; the last one is repeated. Everything else, such as the
 * database, is asked for real. Gives what Google was asked.
 */
export function googleTranscribes(changes: Record<string, Reply[]> = {}) {
  const answers: Record<string, Reply[]> = {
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
  const real = globalThis.fetch
  vi.stubGlobal('fetch', async (address: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(address instanceof Request ? address.url : address)
    if (!url.hostname.endsWith('googleapis.com')) return real(address, init)
    const what = `${init.method ?? 'GET'} ${url.pathname}`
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
