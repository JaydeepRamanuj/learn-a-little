import 'server-only'
import { z } from 'zod'
import type { PlayablePart } from '@/components/player/controller'
import type { Item } from '@/lib/capture/items'
import { storage } from '@/lib/storage'
import { createClient } from '@/lib/supabase/server'
import { CAPTURED_COLUMNS, capturedOf } from './capture'
import { ORIGIN_COLUMNS, originOf, PROGRESS_COLUMNS, progressOf, type EpisodeSummary } from './library'

export interface EpisodePage extends EpisodeSummary {
  parts: PlayablePart[]
  /** Its place in the series, from 1. */
  number: number
  count: number
  next: { id: string; title: string } | null
  /** The person's notes and unclear moments, by time. */
  captured: Item[]
  series: { id: string; slug: string; title: string }
}

/** Null when there is no such episode, or it isn't theirs to see. Signs addresses only after reading the rows. */
export async function getEpisode(id: string): Promise<EpisodePage | null> {
  if (!z.uuid().safeParse(id).success) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('episodes')
    .select(
      `id, title, kind, duration_seconds, poster_storage_id,
       episode_parts (part_index, storage_id, start_seconds, duration_seconds),
       progress (${PROGRESS_COLUMNS}),
       episode_origins (${ORIGIN_COLUMNS}),
       ${CAPTURED_COLUMNS},
       series (id, slug, title, episodes (id, title, position))`,
    )
    .eq('id', id)
    .order('part_index', { referencedTable: 'episode_parts' })
    .maybeSingle()
  if (error) {
    if (error.code === '42501') return null
    throw error
  }
  if (!data?.episode_parts.length) return null
  const { episodes, ...series } = data.series
  const inOrder = episodes.toSorted((a, b) => a.position - b.position)
  const place = inOrder.findIndex((one) => one.id === id)
  const next = inOrder[place + 1]
  return {
    id: data.id,
    title: data.title,
    kind: data.kind === 'audio' ? 'audio' : 'video',
    duration: data.duration_seconds,
    posterUrl: data.poster_storage_id ? storage.playbackUrl(data.poster_storage_id) : null,
    ...progressOf(data.progress),
    origin: originOf(data.episode_origins),
    parts: data.episode_parts.map((part) => ({
      index: part.part_index,
      startSeconds: part.start_seconds,
      durationSeconds: part.duration_seconds,
      url: storage.playbackUrl(part.storage_id),
    })),
    number: place + 1,
    count: inOrder.length,
    next: next ? { id: next.id, title: next.title } : null,
    captured: capturedOf(data),
    series,
  }
}
