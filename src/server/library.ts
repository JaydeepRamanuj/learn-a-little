import 'server-only'
import { storage } from '@/lib/storage'
import { createClient } from '@/lib/supabase/server'

export interface SeriesSummary {
  id: string
  slug: string
  title: string
  episodeCount: number
  onlyAudio: boolean
}
/** Empty text for what isn't filled in, ready for a form. */
export interface Origin {
  googleAccount: string
  notebookUrl: string
  prompt: string
  /** 2026-12-20 */
  generatedAt: string
}
export interface EpisodeSummary {
  id: string
  title: string
  kind: 'video' | 'audio'
  duration: number
  /** Episode seconds, of the person looking. */
  position: number
  finished: boolean
  posterUrl: string | null
  origin: Origin
}
export interface SeriesPage {
  id: string
  slug: string
  title: string
  description: string
  episodes: EpisodeSummary[]
}

export async function listSeries(): Promise<SeriesSummary[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('series').select('id, slug, title, episodes (kind)').order('position')
  if (error) {
    // A visitor without a session has no rights to the table at all.
    if (error.code === '42501') return []
    throw error
  }
  return data.map(({ episodes, ...series }) => ({
    ...series,
    episodeCount: episodes.length,
    onlyAudio: episodes.length > 0 && episodes.every((episode) => episode.kind === 'audio'),
  }))
}

/** Null when there is no such series, or it isn't theirs to see. */
export async function getSeries(slug: string): Promise<SeriesPage | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series')
    .select(
      `id, slug, title, description,
       episodes (
         id, title, kind, duration_seconds, poster_storage_id,
         progress (position_seconds, completed_at),
         episode_origins (google_account, notebook_url, prompt, generated_at)
       )`,
    )
    .eq('slug', slug)
    .order('position', { referencedTable: 'episodes' })
    .maybeSingle()
  if (error) {
    if (error.code === '42501') return null
    throw error
  }
  if (!data) return null
  return {
    ...data,
    episodes: data.episodes.map((episode) => {
      const progress = episode.progress[0]
      const origin = episode.episode_origins
      return {
        id: episode.id,
        title: episode.title,
        kind: episode.kind === 'audio' ? 'audio' : 'video',
        duration: episode.duration_seconds,
        position: progress?.position_seconds ?? 0,
        finished: !!progress?.completed_at,
        posterUrl: episode.poster_storage_id ? storage.playbackUrl(episode.poster_storage_id) : null,
        origin: {
          googleAccount: origin?.google_account ?? '',
          notebookUrl: origin?.notebook_url ?? '',
          prompt: origin?.prompt ?? '',
          generatedAt: origin?.generated_at ?? '',
        },
      }
    }),
  }
}
