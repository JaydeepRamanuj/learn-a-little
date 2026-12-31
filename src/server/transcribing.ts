'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { env } from '@/lib/env'
import { asMaterial, embed } from '@/lib/gemini/embed'
import { askOnce } from '@/lib/gemini/request'
import { createClient } from '@/lib/supabase/server'
import { chunksOf } from '@/lib/transcript/chunks'
import { fitLines, LONGEST_LINE, LONGEST_SUBTITLE_FILE, MOST_LINES } from '@/lib/transcript/fit'
import type { Segment } from '@/lib/transcript/segments'
import { readSubtitles } from '@/lib/transcript/subtitles'
import { currentPerson, mayAsk } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'
import { NOT_SWITCHED_ON } from './ask'
import { googleSaid } from './google-said'
import { transcriptLines } from './transcript-rows'

/** `ready`: whether it can be asked about now. Only those who may ask have it made ready. */
export interface Saved {
  lines: number
  ready: boolean
}

const NOT_YOURS = no('Only the owner of this episode can add its transcript.')
/** Pieces for questions in one request: few enough for the limit of a minute, which counts words. */
const AT_ONCE = 20
/** For one request. Someone is waiting. */
const PATIENCE = 30_000

const time = z
  .number()
  .finite()
  .min(0)
  .max(100 * 3600)
const subtitles = z.object({
  episodeId: z.uuid(),
  file: z.string().max(LONGEST_SUBTITLE_FILE, 'This file is too large for subtitles. Is it the right one?'),
})
const heard = z.object({
  episodeId: z.uuid(),
  lines: z
    .array(z.object({ start: time, end: time, text: z.string().trim().min(1).max(LONGEST_LINE) }))
    .min(1, 'No words were heard in it.')
    .max(MOST_LINES, `That is more than ${MOST_LINES} lines, more than this app keeps for one episode.`),
})

/** The person's own episode, with its length. Null when it isn't theirs. */
async function ownEpisode(episodeId: string, ownerId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('episodes')
    .select('id, duration_seconds')
    .eq('id', episodeId)
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Puts the lines in place of the transcript there, and makes them ready for questions if the person may ask. */
async function save(episode: { id: string; duration_seconds: number }, ownerId: string, lines: Segment[]) {
  const fitted = fitLines(
    [...lines].sort((a, b) => a.start - b.start),
    episode.duration_seconds,
  )
  if ('problem' in fitted) return no(fitted.problem)
  const supabase = await createClient()
  const { error } = await supabase.rpc('save_transcript', {
    p_episode_id: episode.id,
    p_segments: fitted.lines.map(({ start, end, text }) => ({ start_seconds: start, end_seconds: end, text })),
  })
  if (error) return error.code === '42501' ? NOT_YOURS : TRY_AGAIN
  revalidatePath('/', 'layout')
  // The transcript is saved, so what goes wrong from here on doesn't undo it. The Ask tab offers to try again.
  const ready = (await mayAsk()) && (await prepare(episode.id, ownerId)).ok
  return { ok: true as const, data: { lines: fitted.lines.length, ready } }
}

/** An SRT or VTT file, for everyone. Read here, never trusted as it comes. */
export async function addSubtitles(input: z.input<typeof subtitles>): Promise<Result<Saved>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = subtitles.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  try {
    const episode = await ownEpisode(wanted.data.episodeId, person.id)
    if (!episode) return NOT_YOURS
    const lines = readSubtitles(wanted.data.file)
    if (!lines.length) return no('There are no lines with times in this file. Is it an SRT or VTT file?')
    return await save(episode, person.id, lines)
  } catch (error) {
    console.error('Subtitles could not be added', error)
    return TRY_AGAIN
  }
}

/** The lines that listening to each piece gave, saved at the end as one transcript. */
export async function saveTranscribed(input: z.input<typeof heard>): Promise<Result<Saved>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = heard.safeParse(input)
  if (!wanted.success) {
    const issue = wanted.error.issues[0]!
    return issue.path.length === 1 && issue.path[0] === 'lines' ? no(issue.message) : TRY_AGAIN
  }
  try {
    const episode = await ownEpisode(wanted.data.episodeId, person.id)
    if (!episode) return NOT_YOURS
    return await save(episode, person.id, wanted.data.lines)
  } catch (error) {
    console.error('A transcript could not be saved', error)
    return TRY_AGAIN
  }
}

/** Makes the transcript of the person's own episode ready for questions, with the admin's key. */
export async function prepareForQuestions(episodeId: string): Promise<Result<{ pieces: number }>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!z.uuid().safeParse(episodeId).success) return TRY_AGAIN
  // Before Google is asked.
  if (!(await mayAsk())) return no(NOT_SWITCHED_ON)
  const result = await prepare(episodeId, person.id)
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

async function prepare(episodeId: string, ownerId: string): Promise<Result<{ pieces: number }>> {
  const key = env().GEMINI_API_KEY
  if (!key) return no('Asking needs a Gemini key. It isn’t set yet.')
  try {
    const supabase = await createClient()
    // Before the lines: when they are replaced while this runs, the database refuses the pieces.
    const { data: made, error } = await supabase
      .from('transcript_segments')
      .select('created_at')
      .eq('episode_id', episodeId)
      .eq('owner_id', ownerId)
      .limit(1)
      .maybeSingle()
    if (error) throw error
    if (!made) return no('This episode has no transcript of yours yet.')
    const chunks = chunksOf(await transcriptLines(supabase, episodeId, ownerId))
    const vectors: number[][] = []
    while (vectors.length < chunks.length) {
      const some = chunks.slice(vectors.length, vectors.length + AT_ONCE)
      // Each request has its own time: a long transcript takes many.
      const ask = askOnce(key, AbortSignal.timeout(PATIENCE))
      vectors.push(
        ...(await embed(
          ask,
          some.map(({ text }) => asMaterial(text)),
        )),
      )
    }
    const { error: problem } = await supabase.rpc('save_chunks', {
      p_episode_id: episodeId,
      p_transcript_at: made.created_at,
      p_chunks: chunks.map(({ start, end, text }, index) => ({
        start_seconds: start,
        end_seconds: end,
        text,
        embedding: vectors[index]!,
      })),
    })
    if (problem?.code === '55000') return no('Its transcript was replaced meanwhile. Try again.')
    if (problem) throw problem
    return { ok: true, data: { pieces: chunks.length } }
  } catch (error) {
    return googleSaid(error, 'A transcript could not be made ready for questions')
  }
}
