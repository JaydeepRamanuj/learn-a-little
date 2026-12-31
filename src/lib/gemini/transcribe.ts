// Google's dedicated transcription model. Read on 27 December 2026, and again on 30 December 2026:
// https://ai.google.dev/gemini-api/docs/transcription. It takes up to 8 hours, Ogg and Opus among other kinds of sound.
import { z } from 'zod'
import type { Word } from '@/lib/transcript/words'
import { GeminiProblem, GOOGLE, read, type Ask } from './request'

export const TRANSCRIBE_MODEL = 'gemini-transcribe-1'

export const storedFile = z.object({
  name: z.string(),
  uri: z.string(),
  state: z.string().optional(),
  error: z.object({ message: z.string().optional() }).optional(),
})
export const interaction = z.object({
  id: z.string().optional(),
  status: z.string(),
  errors: z.array(z.object({ code: z.string().optional(), message: z.string().optional() })).optional(),
  steps: z
    .array(
      z.object({
        type: z.string(),
        content: z
          .array(
            z.object({
              type: z.string(),
              text: z.string().optional(),
              annotations: z.array(z.looseObject({ type: z.string() })).optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
})
const offset = z
  .string()
  .regex(/^\d+(\.\d+)?s$/)
  .transform((text) => Number(text.slice(0, -1)))
const wordInfo = z.object({
  text: z.string(),
  start_offset: offset,
  end_offset: offset,
  /** Where it is in the text. Bytes, not letters. */
  start_index: z.number().int().optional(),
})

const otherForm = () => new GeminiProblem('form', "Google's answer has a different form than this app knows.")

/** What is asked of the model, for a file that Google keeps. */
export const transcriptionRequest = (uri: string, mimeType: string) => ({
  model: TRANSCRIBE_MODEL,
  // In the background, because a long recording takes longer than a connection stays open.
  background: true,
  input: [{ type: 'audio', uri, mime_type: mimeType }],
  generation_config: {
    transcription_config: { mode: { type: 'verbatim', timestamp_granularities: ['word'] } },
  },
})

/** The words of a finished answer, each with the signs and the space that follow it in the text. Maybe none. */
export function wordsOf(answer: unknown): Word[] {
  const { steps = [] } = read(interaction, answer)
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  return steps
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .flatMap(({ text = '', annotations = [] }) => {
      const bytes = encoder.encode(text)
      const found = z.array(wordInfo).safeParse(annotations.filter((annotation) => annotation.type === 'word_info'))
      if (!found.success || (text.trim() && !found.data.length)) throw otherForm()
      return found.data.map((word, index): Word => {
        const from = word.start_index
        const next = found.data[index + 1]
        const to = next ? next.start_index : bytes.length
        const whole = from !== undefined && to !== undefined && to > from
        return {
          start: word.start_offset,
          end: Math.max(word.start_offset, word.end_offset),
          text: whole ? decoder.decode(bytes.subarray(from, to)) : `${word.text} `,
        }
      })
    })
}

export interface Listening {
  /** One try for each request; the person can send the piece again. */
  ask: Ask
  key: string
  sound: Blob
  mimeType: string
  /** Gives up when it is aborted, and still cleans up at Google. */
  signal: AbortSignal
  /** Seconds. Replaced in tests. */
  wait: (seconds: number) => Promise<unknown>
}

const POLL_SECONDS = 3

/**
 * Sends a short recording to Google and gives back its words, for the server, where someone is waiting. What was sent
 * is deleted there afterwards. Throws `GeminiProblem`, or the signal's reason when time is up.
 */
export async function listenTo({ ask, key, sound, mimeType, signal, wait }: Listening): Promise<Word[]> {
  const started = await ask(`${GOOGLE}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-upload-protocol': 'resumable',
      'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(sound.size),
      'x-goog-upload-header-content-type': mimeType,
    },
    // Not the title: that is nobody's business.
    body: JSON.stringify({ file: { display_name: 'sound' } }),
  })
  const address = started.headers.get('x-goog-upload-url')
  if (!address) throw otherForm()
  const sent = await ask(address, {
    method: 'POST',
    headers: { 'x-goog-upload-offset': '0', 'x-goog-upload-command': 'upload, finalize' },
    body: sound,
  })
  let stored = read(z.object({ file: storedFile }), await sent.json()).file
  let id: string | undefined
  try {
    while (stored.state === 'PROCESSING') {
      await wait(POLL_SECONDS)
      signal.throwIfAborted()
      stored = read(storedFile, await (await ask(`${GOOGLE}/v1beta/${stored.name}`)).json())
    }
    if (stored.state === 'FAILED')
      throw new GeminiProblem('failed', `Google can't use the sound: ${stored.error?.message ?? 'no reason given'}`)
    const asked = await ask(`${GOOGLE}/v1beta/interactions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(transcriptionRequest(stored.uri, mimeType)),
    })
    let answer: unknown = await asked.json()
    let now = read(interaction, answer)
    id = now.id
    while (now.status === 'in_progress') {
      if (!id) throw otherForm()
      await wait(POLL_SECONDS)
      signal.throwIfAborted()
      answer = await (await ask(`${GOOGLE}/v1beta/interactions/${id}`)).json()
      now = read(interaction, answer)
    }
    if (now.status === 'completed') return wordsOf(answer)
    const problem = now.errors?.[0]
    // In the background a limit comes as a failure, not as status 429.
    if (problem?.code?.includes('RESOURCE_EXHAUSTED')) throw new GeminiProblem('limit', problem.message ?? '')
    throw new GeminiProblem('failed', `${now.status}: ${problem?.message ?? 'no reason given'}`)
  } finally {
    // Google deletes them by itself after a day or two, so failing here is no reason to fail.
    const forget = (what: string) =>
      fetch(`${GOOGLE}/v1beta/${what}`, {
        method: 'DELETE',
        headers: { 'x-goog-api-key': key },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => {})
    await Promise.all([forget(stored.name), id && forget(`interactions/${id}`)])
  }
}
