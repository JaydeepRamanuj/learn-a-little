import { z } from 'zod'

export const GOOGLE = 'https://generativelanguage.googleapis.com'

/** Asks Google, and throws unless the answer is a good one. The key and the trying again are its own business. */
export type Ask = (address: string, init?: RequestInit) => Promise<Response>

/** `form`: an answer this app doesn't know. It is never guessed at. */
export class GeminiProblem extends Error {
  override name = 'GeminiProblem'
  constructor(
    readonly reason: 'key' | 'limit' | 'form' | 'failed',
    message: string,
  ) {
    super(message)
  }
}

export function read<T>(schema: z.ZodType<T>, answer: unknown): T {
  const { data, success } = schema.safeParse(answer)
  if (!success) throw new GeminiProblem('form', "Google's answer has a different form than this app knows.")
  return data
}

export const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const errorBody = z.object({
  error: z.object({
    message: z.string().default('no reason given'),
    details: z.array(z.looseObject({ reason: z.string().optional() })).default([]),
  }),
})

/** Why Google refused. */
export async function reasonOf(response: Response) {
  // Some answers come as a list of one.
  const body: unknown = await response.json().catch(() => null)
  const { data } = errorBody.safeParse(Array.isArray(body) ? body[0] : body)
  return {
    message: data?.error.message ?? 'no reason given',
    wrongKey:
      response.status === 401 ||
      response.status === 403 ||
      !!data?.error.details.some(({ reason }) => reason === 'API_KEY_INVALID'),
  }
}

/** For the server, where someone is waiting: one try. */
export const askOnce =
  (key: string, signal?: AbortSignal): Ask =>
  async (address, init = {}) => {
    const response = await fetch(address, { ...init, headers: { 'x-goog-api-key': key, ...init.headers }, signal })
    if (response.ok) return response
    const { message, wrongKey } = await reasonOf(response)
    throw new GeminiProblem(wrongKey ? 'key' : response.status === 429 ? 'limit' : 'failed', message)
  }
