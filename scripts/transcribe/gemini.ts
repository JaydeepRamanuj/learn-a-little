// Google's dedicated transcription model. Read on 27 December 2026: https://ai.google.dev/gemini-api/docs/transcription
import { openAsBlob } from 'node:fs'
import { z } from 'zod'
import { GeminiProblem, GOOGLE } from '@/lib/gemini/request'
import { interaction, storedFile, transcriptionRequest, wordsOf } from '@/lib/gemini/transcribe'
import type { Word } from '@/lib/transcript/words'
import { patiently, pause, POLL_SECONDS, type Asking } from '../google'
import { FileProblem } from '../ingest/ffmpeg'
import { Stop } from '../stop'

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
  let words: Word[]
  try {
    words = wordsOf(answer)
  } catch (error) {
    throw error instanceof GeminiProblem ? otherForm() : error
  }
  if (!words.length) throw new FileProblem('No words were heard in it.')
  return words
}

export interface Hearing extends Asking {
  /** A FLAC file. */
  path: string
}

/** Sends a recording to Google and gives back its words. What was sent is deleted there afterwards. */
export async function hear({ path, key, signal, busy, wait = pause }: Hearing): Promise<Word[]> {
  const { ask, waitForLimit } = patiently({ key, signal, busy, wait })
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
  let stored = read(z.object({ file: storedFile }), await sent.json()).file
  let id: string | undefined
  try {
    while (stored.state === 'PROCESSING') {
      await wait(POLL_SECONDS, signal)
      stored = read(storedFile, await (await ask(`${GOOGLE}/v1beta/${stored.name}`)).json())
    }
    if (stored.state === 'FAILED')
      throw new FileProblem(`Google can't use its sound: ${stored.error?.message ?? 'no reason given'}`)

    for (let tried = 1; ; tried++) {
      busy?.('listening')
      const asked = await ask(
        `${GOOGLE}/v1beta/interactions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(transcriptionRequest(stored.uri, 'audio/flac')),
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
