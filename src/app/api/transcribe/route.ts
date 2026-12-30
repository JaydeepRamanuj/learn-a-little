import { z } from 'zod'
import { env } from '@/lib/env'
import { askOnce } from '@/lib/gemini/request'
import { listenTo } from '@/lib/gemini/transcribe'
import { wait } from '@/lib/gemini/wait'
import { createClient } from '@/lib/supabase/server'
import { LARGEST_PIECE, PIECE_SECONDS, SOUND_TYPE } from '@/lib/transcript/listening'
import { linesFrom } from '@/lib/transcript/words'
import { googleSaid } from '@/server/google-said'
import { currentPerson, mayAsk } from '@/server/person'
import { no } from '@/server/result'

/** Vercel's free plan allows 300 seconds (read on 30 December 2026). Ten minutes of sound take far less. */
export const maxDuration = 300
/** Gives up a while before Vercel does, so that the person hears why. */
const PATIENCE = 240_000

const fields = z.object({ episodeId: z.uuid(), start: z.coerce.number().finite().min(0) })
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

/**
 * One piece of an episode's sound, sent by the browser, to Google and back as lines at their place in the episode. A
 * route and not an action: actions wait for each other, and listening takes a while. Nothing is saved here; the page
 * saves all lines at the end, as one transcript.
 */
export async function POST(request: Request) {
  const person = await currentPerson()
  if (!person) return new Response(null, { status: 401 })
  // It runs on the admin's key (D144). Checked before anything else is read.
  if (!(await mayAsk())) return new Response(null, { status: 403 })
  const length = Number(request.headers.get('content-length'))
  if (length > LARGEST_PIECE + 10_000) return new Response(null, { status: 413 })
  const form = await request.formData().catch(() => null)
  const wanted = fields.safeParse({ episodeId: form?.get('episodeId'), start: form?.get('start') })
  const sound = form?.get('sound')
  if (!wanted.success || !(sound instanceof Blob)) return new Response(null, { status: 400 })
  if (sound.size > LARGEST_PIECE) return new Response(null, { status: 413 })
  if (sound.type !== SOUND_TYPE || !sound.size) return new Response(null, { status: 400 })

  const supabase = await createClient()
  const { data: episode, error } = await supabase
    .from('episodes')
    .select('duration_seconds')
    .eq('id', wanted.data.episodeId)
    .eq('owner_id', person.id)
    .maybeSingle()
  if (error) return json(no("This didn't work. Try again in a moment."), 500)
  if (!episode) return new Response(null, { status: 404 })
  const { start } = wanted.data
  if (start >= episode.duration_seconds) return new Response(null, { status: 400 })

  const key = env().GEMINI_API_KEY
  if (!key) return json(no('Transcribing needs a Gemini key. It isn’t set yet.'), 503)
  // Stop in the page stops this too, so the admin's limit isn't spent on nothing.
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(PATIENCE)])
  try {
    const words = await listenTo({
      ask: askOnce(key, signal),
      key,
      sound,
      mimeType: SOUND_TYPE,
      signal,
      wait,
    })
    const end = Math.min(start + PIECE_SECONDS + 5, episode.duration_seconds)
    const lines = linesFrom(words)
      .map((line) => ({
        start: Math.round((start + line.start) * 1000) / 1000,
        end: Math.round((start + line.end) * 1000) / 1000,
        text: line.text,
      }))
      .filter((line) => line.start <= end)
    return json({ ok: true, data: lines })
  } catch (error) {
    return json(googleSaid(error, 'A piece of sound got no words'))
  }
}
