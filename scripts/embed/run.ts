import { asMaterial, embed } from '@/lib/gemini/embed'
import { GeminiProblem } from '@/lib/gemini/request'
import { createAdminClient } from '@/lib/supabase/admin'
import { chunksOf } from '@/lib/transcript/chunks'
import { transcriptLines } from '@/server/transcript-rows'
import { patiently, type Asking } from '../google'
import { FileProblem } from '../ingest/ffmpeg'
import { Stop } from '../stop'

/** Pieces in one request. Few enough for the limit of a minute, which counts words. */
const AT_ONCE = 20

/** Makes the transcript of an episode ready for questions. Gives back in how many pieces. */
export async function prepare(ownerId: string, episodeId: string, asking: Asking): Promise<number> {
  const admin = createAdminClient()
  // Before the lines: when they are replaced while this runs, the database refuses the pieces.
  const { data: made, error } = await admin
    .from('transcript_segments')
    .select('created_at')
    .eq('episode_id', episodeId)
    .eq('owner_id', ownerId)
    .limit(1)
    .maybeSingle()
  if (error) throw new FileProblem(`Its transcript couldn't be read: ${error.message}`)
  if (!made) throw new FileProblem('It has no transcript.')
  const chunks = chunksOf(await transcriptLines(admin, episodeId, ownerId))
  const { ask } = patiently(asking)
  const vectors: number[][] = []
  try {
    while (vectors.length < chunks.length) {
      asking.busy?.(`preparing it for questions, ${vectors.length} of ${chunks.length}`)
      const some = chunks.slice(vectors.length, vectors.length + AT_ONCE)
      vectors.push(
        ...(await embed(
          ask,
          some.map(({ text }) => asMaterial(text)),
        )),
      )
    }
  } catch (error) {
    if (error instanceof GeminiProblem) throw new Stop(`${error.message} Its API may have changed. Nothing was saved.`)
    throw error
  }
  const { error: problem } = await admin.rpc('replace_chunks', {
    p_owner_id: ownerId,
    p_episode_id: episodeId,
    p_transcript_at: made.created_at,
    p_chunks: chunks.map(({ start, end, text }, index) => ({
      start_seconds: start,
      end_seconds: end,
      text,
      embedding: vectors[index]!,
    })),
  })
  if (problem?.code === '55000') throw new FileProblem('Its transcript was replaced meanwhile. Run this again.')
  if (problem) throw new FileProblem(`It couldn't be saved: ${problem.message}`)
  return chunks.length
}

export interface PrepareOptions extends Asking {
  ownerId: string
  seriesId: string
  /** From 1, as the app counts. All of them when left out. */
  episode?: number
  force?: boolean
  say: (line: string) => void
}

/** Makes a series ready for questions. An episode that is ready is left alone, one without a transcript passed over. */
export async function prepareSeries(options: PrepareOptions): Promise<('done' | 'skipped' | 'failed')[]> {
  const { ownerId, seriesId, say, signal, busy } = options
  const { data, error } = await createAdminClient()
    .from('episodes')
    .select('id, title, transcript_segments (id), transcript_chunks (id)')
    .eq('series_id', seriesId)
    .eq('owner_id', ownerId)
    .order('position')
    .limit(1, { referencedTable: 'transcript_segments' })
    .limit(1, { referencedTable: 'transcript_chunks' })
  if (error) throw new Stop(`Couldn't read the episodes: ${error.message}`)
  if (!data.length) throw new Stop('This series has no episodes yet.')
  const all = data.map((episode, index) => ({ ...episode, name: `${index + 1}. ${episode.title}` }))
  const chosen = options.episode === undefined ? all : all.slice(options.episode - 1, options.episode)
  if (!chosen.length) throw new Stop(`This series has no episode ${options.episode}. It has ${all.length}.`)
  const outcomes: ('done' | 'skipped' | 'failed')[] = []
  for (const { id, name, transcript_segments: lines, transcript_chunks: pieces } of chosen) {
    signal?.throwIfAborted()
    if (!lines.length || (pieces.length && !options.force)) {
      say(`${name}: skipped, ${lines.length ? 'it is ready. --force makes it again' : 'it has no transcript'}`)
      outcomes.push('skipped')
      continue
    }
    try {
      const count = await prepare(ownerId, id, { ...options, busy: (what) => busy?.(`${name}: ${what}`) })
      say(`${name}: ready for questions, in ${count} ${count === 1 ? 'piece' : 'pieces'}`)
      outcomes.push('done')
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof Stop) throw error
      say(`${name}: failed. ${error instanceof FileProblem ? error.message : 'Run the same command again.'}`)
      outcomes.push('failed')
    }
  }
  return outcomes
}
