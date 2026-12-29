import 'server-only'
import { cache } from 'react'
import { storage } from '@/lib/storage'
import type { Item, Note } from '@/lib/capture/items'
import type { Material } from '@/lib/materials'
import { byName, type Tag } from '@/lib/tags'
import { createClient } from '@/lib/supabase/server'
import { CAPTURED_COLUMNS, capturedOf, picturesOf, shownNotes } from './capture'
import { MATERIAL_COLUMNS, materialsOf } from './material-rows'
import { currentPerson } from './person'

export interface SeriesSummary {
  id: string
  slug: string
  title: string
  onlyAudio: boolean
  /** Not one they were invited to. */
  isOwn: boolean
  episodes: Omit<EpisodeSummary, 'origin' | 'tags' | 'bytes'>[]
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
  /** When they last watched it, or null. */
  recordedAt: string | null
  posterUrl: string | null
  /** The size of its video or audio. */
  bytes: number
  origin: Origin
  /** By name. */
  tags: Tag[]
}
export interface SeriesPage {
  id: string
  slug: string
  title: string
  description: string
  /** Not one they were invited to. */
  isOwn: boolean
  episodes: EpisodeSummary[]
  /** The person's notes and unclear moments, by episode and then by time. */
  captured: Item[]
  /** The notes of the owner, for someone they show them to. By episode and then by time. */
  shown: Note[]
  /** Addresses of the pictures in the notes, by storage id. */
  pictures: Record<string, string>
  /** Those of the whole series, and then by episode. */
  materials: Material[]
}

export const PROGRESS_COLUMNS = 'position_seconds, completed_at, recorded_at'
export const ORIGIN_COLUMNS = 'google_account, notebook_url, prompt, generated_at'
const EPISODE_COLUMNS = `id, title, kind, duration_seconds, poster_storage_id, progress (${PROGRESS_COLUMNS})` as const

/** Row-level security leaves at most one row: the person's own. */
export const progressOf = ([row]: {
  position_seconds: number
  completed_at: string | null
  recorded_at: string
}[]) => ({
  position: row?.position_seconds ?? 0,
  finished: !!row?.completed_at,
  recordedAt: row?.recorded_at ?? null,
})
export const originOf = (
  row: {
    google_account: string | null
    notebook_url: string | null
    prompt: string | null
    generated_at: string | null
  } | null,
): Origin => ({
  googleAccount: row?.google_account ?? '',
  notebookUrl: row?.notebook_url ?? '',
  prompt: row?.prompt ?? '',
  generatedAt: row?.generated_at ?? '',
})
const summaryOf = (episode: {
  id: string
  title: string
  kind: string
  duration_seconds: number
  poster_storage_id: string | null
  progress: Parameters<typeof progressOf>[0]
}) => ({
  id: episode.id,
  title: episode.title,
  kind: episode.kind === 'audio' ? ('audio' as const) : ('video' as const),
  duration: episode.duration_seconds,
  posterUrl: episode.poster_storage_id ? storage.playbackUrl(episode.poster_storage_id) : null,
  ...progressOf(episode.progress),
})

/** Asked for by the layout and by the library page, so it is remembered while one page is made. */
export const listSeries = cache(async (): Promise<SeriesSummary[]> => {
  const person = await currentPerson()
  if (!person) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series')
    .select(`id, slug, title, owner_id, episodes (${EPISODE_COLUMNS})`)
    .order('position')
    .order('position', { referencedTable: 'episodes' })
  if (error) {
    // A visitor without a session has no rights to the table at all.
    if (error.code === '42501') return []
    throw error
  }
  return data.map(({ episodes, owner_id, ...series }) => ({
    ...series,
    isOwn: owner_id === person.id,
    onlyAudio: episodes.length > 0 && episodes.every((episode) => episode.kind === 'audio'),
    episodes: episodes.map(summaryOf),
  }))
})

/** Null when there is no such series, or it isn't theirs to see. */
export async function getSeries(slug: string): Promise<SeriesPage | null> {
  const person = await currentPerson()
  if (!person) return null
  const supabase = await createClient()
  const { data: found, error } = await supabase
    .from('series')
    .select(
      `id, owner_id, slug, title, description, ${MATERIAL_COLUMNS},
       episodes (${EPISODE_COLUMNS}, episode_parts (bytes), episode_origins (${ORIGIN_COLUMNS}), episode_tags (tags (id, name)),
         ${CAPTURED_COLUMNS}, ${MATERIAL_COLUMNS})`,
    )
    .eq('slug', slug)
    .order('position', { referencedTable: 'episodes' })
  if (error) {
    if (error.code === '42501') return null
    throw error
  }
  // Two owners may use the same address. One's own comes first.
  const data = found.find(({ owner_id }) => owner_id === person.id) ?? found[0]
  if (!data) return null
  const captured = data.episodes.flatMap((episode) => capturedOf(episode, person.id))
  const shown = data.episodes.flatMap((episode) => shownNotes(episode, person.id))
  return {
    ...{ id: data.id, slug: data.slug, title: data.title, description: data.description },
    isOwn: data.owner_id === person.id,
    episodes: data.episodes.map((episode) => ({
      ...summaryOf(episode),
      bytes: episode.episode_parts.reduce((sum, { bytes }) => sum + bytes, 0),
      origin: originOf(episode.episode_origins),
      tags: byName(episode.episode_tags.map(({ tags }) => tags)),
    })),
    captured,
    shown,
    pictures: picturesOf([...captured, ...shown]),
    materials: [data, ...data.episodes].flatMap(materialsOf),
  }
}
