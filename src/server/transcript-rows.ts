import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Segment } from '@/lib/transcript/segments'
import type { Database } from '@/lib/supabase/database.types'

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
