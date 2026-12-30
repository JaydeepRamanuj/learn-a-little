import 'server-only'
import { z } from 'zod'
import { LONGEST_QUESTION, type Answer, type Askable } from '@/lib/ask'
import { env } from '@/lib/env'
import { answerFrom } from '@/lib/gemini/answer'
import { asQuestion, embed } from '@/lib/gemini/embed'
import { askOnce, GeminiProblem } from '@/lib/gemini/request'
import { createClient } from '@/lib/supabase/server'
import { isAppOwner, mayAsk } from './person'
import { no, TRY_AGAIN, type Result } from './result'

const PIECES = 8
/**
 * Cosine distance. A guess: there was no key to try real questions with. It only keeps out what has nothing to do with
 * the series; whether the pieces really answer is for the model to say, so rather too far than too near.
 */
const TOO_FAR = 0.6
/** Someone is waiting for it. */
const PATIENCE = 40_000

export const NOT_SWITCHED_ON = 'Asking isn’t switched on for you. The admin can do that.'

const NOTHING: Answer = { text: '', moments: [] }

export const questionInput = z.object({
  seriesId: z.uuid(),
  question: z.string().trim().min(1).max(LONGEST_QUESTION),
})

/** Answers from what is said in the series, or not at all. Row-level security leaves only the person's own series. */
export async function askSeries({ seriesId, question }: z.infer<typeof questionInput>): Promise<Result<Answer>> {
  const key = env().GEMINI_API_KEY
  if (!key) return no('Asking needs a Gemini key. It isn’t set yet.')
  // It runs on the admin's key (D144).
  if (!(await mayAsk())) return no(NOT_SWITCHED_ON)
  try {
    const supabase = await createClient()
    // Before Google is asked: a question costs some of the owner's free limit.
    const { data: some, error } = await supabase
      .from('transcript_chunks')
      .select('id, episodes!inner (series_id)')
      .eq('episodes.series_id', seriesId)
      .limit(1)
    if (error) throw error
    if (!some.length) return no('No episode of this series is ready for questions yet.')

    const ask = askOnce(key, AbortSignal.timeout(PATIENCE))
    const [vector] = await embed(ask, [asQuestion(question)])
    const { data: found, error: problem } = await supabase.rpc('match_chunks', {
      p_series_id: seriesId,
      p_embedding: JSON.stringify(vector),
      p_limit: PIECES,
    })
    if (problem) throw problem
    const near = found.filter(({ distance }) => distance <= TOO_FAR)
    if (!near.length) return { ok: true, data: NOTHING }
    const answered = await answerFrom(
      ask,
      question,
      near.map(({ text }) => text),
    )
    if (!answered) return { ok: true, data: NOTHING }
    const moments = answered.used.map((place) => near[place]!)
    return {
      ok: true,
      data: {
        text: answered.text,
        moments: moments.map((one) => ({ episodeId: one.episode_id, at: one.start_seconds })),
      },
    }
  } catch (error) {
    // The message may repeat what was sent, so only its kind is written down.
    console.error('A question got no answer:', error instanceof GeminiProblem ? error.reason : error)
    if (error instanceof GeminiProblem) {
      if (error.reason === 'limit')
        return no('Google’s free limit is reached for now. Wait a minute, then ask again. If it stays, try tomorrow.')
      if (error.reason === 'key') return no('Google refused the Gemini key. Make a new one, and set it for the app.')
    }
    if (error instanceof DOMException && error.name === 'TimeoutError')
      return no('Google took too long to answer. Ask again in a moment.')
    return TRY_AGAIN
  }
}

/** What the tab needs to know before someone asks. Null when they may not ask, so there is no tab. */
export async function askable(seriesId: string): Promise<Askable | null> {
  if (!(await mayAsk())) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('episodes')
    .select('id, transcript_segments (id), transcript_chunks (id)')
    .eq('series_id', seriesId)
    .order('position')
    .limit(1, { referencedTable: 'transcript_segments' })
    .limit(1, { referencedTable: 'transcript_chunks' })
  if (error) throw error
  return {
    hasKey: !!env().GEMINI_API_KEY,
    episodes: data.length,
    transcribed: data.filter((episode) => episode.transcript_segments.length).length,
    ready: data.filter((episode) => episode.transcript_chunks.length).length,
    unready: data
      .filter((episode) => episode.transcript_segments.length && !episode.transcript_chunks.length)
      .map(({ id }) => id),
    runsApp: await isAppOwner(),
  }
}
