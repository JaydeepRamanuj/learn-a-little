// Asking Google from the laptop, where there is time to wait.
import { setTimeout as sleep } from 'node:timers/promises'
import { reasonOf } from '@/lib/gemini/request'
import { FileProblem } from './ingest/ffmpeg'
import { Stop } from './stop'

export const POLL_SECONDS = 5
/** How long to wait for the free plan, which counts what is sent each minute. */
const LIMIT_SECONDS = 60
const TRIES = 5

export interface Asking {
  key: string
  signal?: AbortSignal
  busy?: (what: string) => void
  /** Seconds. Replaced in tests. */
  wait?: (seconds: number, signal?: AbortSignal) => Promise<unknown>
}

export const pause = (seconds: number, signal?: AbortSignal) => sleep(seconds * 1000, undefined, { signal })

/** Waits when the free plan is at its limit, and tries again what was lost on the way. */
export function patiently({ key, signal, busy, wait = pause }: Asking) {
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
  return { ask, waitForLimit }
}
