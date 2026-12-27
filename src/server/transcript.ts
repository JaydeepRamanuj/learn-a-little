import 'server-only'
import type { Segment } from '@/lib/transcript/segments'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { createClient } from '@/lib/supabase/server'
import { no, type Result } from './result'

/** The database gives no more rows than this in one answer. */
const PAGE = 1000

/** Every line of an episode, in order. With a client that skips row-level security, `ownerId` must be given. */
export async function transcriptLines(
  supabase: SupabaseClient<Database>,
  episodeId: string,
  ownerId?: string,
): Promise<Segment[]> {
  const lines: Segment[] = []
  for (;;) {
    let query = supabase
      .from('transcript_segments')
      .select('start_seconds, end_seconds, text')
      .eq('episode_id', episodeId)
    if (ownerId) query = query.eq('owner_id', ownerId)
    const { data, error } = await query
      .order('start_seconds')
      .order('end_seconds')
      .order('id')
      .range(lines.length, lines.length + PAGE - 1)
    if (error) throw error
    for (const row of data) lines.push({ start: row.start_seconds, end: row.end_seconds, text: row.text })
    if (data.length < PAGE) return lines
  }
}

/**
 * What is said in an episode, in order. Empty when there is no transcript, or the episode isn't theirs to see. Never
 * throws: the page doesn't wait for it, and works without.
 */
export async function getTranscript(episodeId: string): Promise<Result<Segment[]>> {
  try {
    return { ok: true, data: await transcriptLines(await createClient(), episodeId) }
  } catch (error) {
    console.error('The transcript could not be read', error)
    return no("The transcript didn't load. Try again in a moment.")
  }
}
