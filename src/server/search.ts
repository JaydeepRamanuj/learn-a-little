import 'server-only'
import { plainText } from '@/lib/capture/items'
import { excerpt, marked, type Piece } from '@/lib/search/words'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'

export interface Found {
  /** Its own, among all that was found. */
  key: string
  episodeId: string
  /** Episode seconds, or null for an episode itself. */
  at: number | null
  text: Piece[]
  /** The episode of a note, or the series of an episode. */
  where: string
}
export interface Results {
  /** Nothing was typed, so these are the latest notes. */
  recent: boolean
  episodes: Found[]
  notes: Found[]
  /** Lines of transcripts. */
  transcripts: Found[]
}

const OF_EACH = 8
const RECENT = 4

/** What the person has that holds these words. Nothing in the query is search syntax. */
export async function search(query: string): Promise<Results> {
  const supabase = await createClient()
  const person = await currentPerson()
  if (!person) return { recent: true, episodes: [], notes: [], transcripts: [] }
  if (!query.trim()) {
    const { data, error } = await supabase
      .from('notes')
      .select('id, episode_id, at_seconds, body_md, episodes (title)')
      // The notes an owner shows them aren't theirs.
      .eq('owner_id', person.id)
      .order('created_at', { ascending: false })
      .limit(RECENT)
    if (error) throw error
    return {
      recent: true,
      episodes: [],
      transcripts: [],
      notes: data.map((note) => ({
        key: note.id,
        episodeId: note.episode_id,
        at: note.at_seconds,
        text: marked(excerpt(plainText(note.body_md), ''), ''),
        where: note.episodes.title,
      })),
    }
  }
  const { data, error } = await supabase.rpc('search_all', { p_query: query, p_limit: OF_EACH })
  if (error) throw error
  const found = (kind: string): Found[] =>
    data
      .filter((row) => row.kind === kind)
      .map((row, index) => ({
        key: `${kind}-${index}`,
        episodeId: row.episode_id,
        at: row.at_seconds,
        // Only notes are markdown.
        text: marked(kind === 'note' ? excerpt(plainText(row.snippet), query) : excerpt(row.snippet, query), query),
        where: kind === 'episode' ? row.series_title : row.episode_title,
      }))
  return {
    recent: false,
    episodes: found('episode'),
    notes: found('note'),
    transcripts: found('transcript'),
  }
}
