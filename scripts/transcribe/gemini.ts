// Google's dedicated transcription model. Read on 27 December 2026: https://ai.google.dev/gemini-api/docs/transcription
import { openAsBlob } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import type { Word } from '@/lib/transcript/words'
import { FileProblem } from '../ingest/ffmpeg'
import { Stop } from '../stop'

const GOOGLE = 'https://generativelanguage.googleapis.com'
const MODEL = 'gemini-transcribe-1'
const POLL_SECONDS = 5
/** How long to wait for the free plan, which counts what is sent each minute. */
const LIMIT_SECONDS = 60
const TRIES = 5

const file = z.object({
  name: z.string(),
  uri: z.string(),
  state: z.string().optional(),
  error: z.object({ message: z.string().optional() }).optional(),
})
const interaction = z.object({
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

const otherForm = () =>
  new Stop(
    "Google's answer has a different form than this script knows, so nothing was saved. Its API may have changed.",
  )

function read<T>(schema: z.ZodType<T>, answer: unknown): T {
  const { data, success } = schema.safeParse(answer)
  if (!success) throw otherForm()
  return data
}

/** The words of a finished answer, each with the signs and the space that follow it in the text. */
export function wordsFrom(answer: unknown): Word[] {
  const { steps = [] } = read(interaction, answer)
  const words = steps
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .flatMap(({ text = '', annotations = [] }) => {
      const bytes = Buffer.from(text)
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
          text: whole ? bytes.toString('utf8', from, to) : `${word.text} `,
        }
      })
    })
  if (!words.length) throw new FileProblem('No words were heard in it.')
  return words
}

export interface Hearing {
  /** A FLAC file. */
  path: string
  key: string
  signal?: AbortSignal
  busy?: (what: string) => void
  /** Seconds. Replaced in tests. */
  wait?: (seconds: number, signal?: AbortSignal) => Promise<unknown>
}

/** Sends a recording to Google and gives back its words. What was sent is deleted there afterwards. */
export async function hear({ path, key, signal, busy, wait = pause }: Hearing): Promise<Word[]> {
  async function waitForLimit(tried: number, message: string) {
    if (tried >= TRIES)
      throw new Stop(
        `Google's limit for this key is reached: ${message}\nRun the same command again later, or tomorrow. What is done is kept.`,
      )
    busy?.('waiting a minute, because the free plan is at its limit')
    await wait(LIMIT_SECONDS, signal)
  }

  /** `again`: asking twice does no harm. */
  async function ask(address: string, init: RequestInit = {}, again = true): Promise<Response> {
    for (let tried = 1; ; tried++) {
      const response = await fetch(address, {
        ...init,
        headers: { 'x-goog-api-key': key, ...init.headers },
        signal,
      }).catch((error: unknown) => {
        signal?.throwIfAborted()
        if (!again || tried >= TRIES) throw error
        return null
      })
      if (response?.ok) return response
      if (response) {
        const { message, wrongKey } = await reasonOf(response)
        if (wrongKey)
          throw new Stop('Google refused the key in GEMINI_API_KEY. Make a new one: docs/guides/transcribe.md')
        if (response.status === 429) {
          await waitForLimit(tried, message)
          continue
        }
        if (response.status < 500 || !again || tried >= TRIES)
          throw new FileProblem(`Google answered ${response.status}: ${message}`)
      }
      await wait(POLL_SECONDS, signal)
    }
  }

  busy?.('sending the sound')
  const sound = await openAsBlob(path, { type: 'audio/flac' })
  const started = await ask(`${GOOGLE}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-upload-protocol': 'resumable',
      'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(sound.size),
      'x-goog-upload-header-content-type': 'audio/flac',
    },
    // Not the title: that is nobody's business.
    body: JSON.stringify({ file: { display_name: 'sound' } }),
  })
  const address = started.headers.get('x-goog-upload-url')
  if (!address) throw otherForm()
  const sent = await ask(
    address,
    {
      method: 'POST',
      headers: { 'x-goog-upload-offset': '0', 'x-goog-upload-command': 'upload, finalize' },
      body: sound,
    },
    false,
  )
  let stored = read(z.object({ file }), await sent.json()).file
  let id: string | undefined
  try {
    while (stored.state === 'PROCESSING') {
      await wait(POLL_SECONDS, signal)
      stored = read(file, await (await ask(`${GOOGLE}/v1beta/${stored.name}`)).json())
    }
    if (stored.state === 'FAILED')
      throw new FileProblem(`Google can't use its sound: ${stored.error?.message ?? 'no reason given'}`)

    for (let tried = 1; ; tried++) {
      busy?.('listening')
      // In the background, because a long recording takes longer than a connection stays open.
      const asked = await ask(
        `${GOOGLE}/v1beta/interactions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: MODEL,
            background: true,
            input: [{ type: 'audio', uri: stored.uri, mime_type: 'audio/flac' }],
            generation_config: {
              transcription_config: { mode: { type: 'verbatim', timestamp_granularities: ['word'] } },
            },
          }),
        },
        false,
      )
      let answer: unknown = await asked.json()
      let now = read(interaction, answer)
      id = now.id
      while (now.status === 'in_progress') {
        if (!id) throw otherForm()
        await wait(POLL_SECONDS, signal)
        answer = await (await ask(`${GOOGLE}/v1beta/interactions/${id}`)).json()
        now = read(interaction, answer)
      }
      if (now.status === 'completed') return wordsFrom(answer)
      if (now.status === 'incomplete')
        throw new FileProblem('Google gave only part of the words, so nothing was saved.')
      const problem = now.errors?.[0]
      const message = problem?.message ?? 'no reason given'
      // In the background a limit comes as a failure, not as status 429.
      if (!problem?.code?.includes('RESOURCE_EXHAUSTED'))
        throw new FileProblem(`Google couldn't do it (${now.status}): ${message}`)
      await waitForLimit(tried, message)
    }
  } finally {
    // Google deletes them by itself after a day or two, so failing here is no reason to fail. Without the signal: this is done after Ctrl-C too.
    const forget = (what: string) =>
      fetch(`${GOOGLE}/v1beta/${what}`, {
        method: 'DELETE',
        headers: { 'x-goog-api-key': key },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => {})
    await Promise.all([forget(stored.name), id && forget(`interactions/${id}`)])
  }
}

const pause = (seconds: number, signal?: AbortSignal) => sleep(seconds * 1000, undefined, { signal })

async function reasonOf(response: Response) {
  const shape = z.object({
    error: z.object({
      message: z.string().default('no reason given'),
      details: z.array(z.looseObject({ reason: z.string().optional() })).default([]),
    }),
  })
  // Some answers come as a list of one.
  const body: unknown = await response.json().catch(() => null)
  const { data } = shape.safeParse(Array.isArray(body) ? body[0] : body)
  return {
    message: data?.error.message ?? 'no reason given',
    wrongKey:
      response.status === 401 ||
      response.status === 403 ||
      !!data?.error.details.some(({ reason }) => reason === 'API_KEY_INVALID'),
  }
}
