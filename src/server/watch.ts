import 'server-only'
import { z } from 'zod'
import type { PlayablePart } from '@/components/player/controller'
import type { Item, Note } from '@/lib/capture/items'
import type { Material } from '@/lib/materials'
import { storage } from '@/lib/storage'
import { createClient } from '@/lib/supabase/server'
import { CAPTURED_COLUMNS, capturedOf, picturesOf, shownNotes } from './capture'
import { ORIGIN_COLUMNS, originOf, PROGRESS_COLUMNS, progressOf, type EpisodeSummary } from './library'
import { MATERIAL_COLUMNS, materialsOf } from './material-rows'
import { currentPerson } from './person'

export interface EpisodePage extends Omit<EpisodeSummary, 'tags' | 'bytes'> {
  parts: (PlayablePart & { bytes: number })[]
  /** Its place in the series, from 1. */
  number: number
  count: number
  next: { id: string; title: string } | null
  /** What the person wrote at the end of the episode before this one. */
  lastRecap: { title: string; body: string } | null
  /** The person's notes and unclear moments, by time. */
  captured: Item[]
  /** The notes of the owner, for someone they show them to. */
  shown: Note[]
  /** Addresses of the pictures in the notes, by storage id. */
  pictures: Record<string, string>
  /** Its own, and then those of the whole series. */
  materials: Material[]
  series: { id: string; slug: string; title: string }
  /** Not one they were invited to. */
  isOwn: boolean
}

/** Null when there is no such episode, or it isn't theirs to see. Signs addresses only after reading the rows. */
export async function getEpisode(id: string): Promise<EpisodePage | null> {
  if (!z.uuid().safeParse(id).success) return null
  const person = await currentPerson()
  if (!person) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('episodes')
    .select(
      `id, owner_id, title, kind, duration_seconds, poster_storage_id,
       episode_parts (part_index, storage_id, start_seconds, duration_seconds, bytes),
       progress (${PROGRESS_COLUMNS}),
       episode_origins (${ORIGIN_COLUMNS}),
       ${CAPTURED_COLUMNS},
       ${MATERIAL_COLUMNS},
       series (id, slug, title, ${MATERIAL_COLUMNS}, episodes (id, title, position))`,
    )
    .eq('id', id)
    .order('part_index', { referencedTable: 'episode_parts' })
    .maybeSingle()
  if (error) {
    if (error.code === '42501') return null
    throw error
  }
  if (!data?.episode_parts.length) return null
  const { episodes, materials, ...series } = data.series
  const captured = capturedOf(data, person.id)
  const shown = shownNotes(data, person.id)
  const inOrder = episodes.toSorted((a, b) => a.position - b.position)
  const place = inOrder.findIndex((one) => one.id === id)
  const next = inOrder[place + 1]
  const before = inOrder[place - 1]
  const { data: recaps, error: problem } = before
    ? await supabase
        .from('notes')
        .select('body_md')
        .eq('episode_id', before.id)
        .eq('owner_id', person.id)
        .eq('kind', 'recap')
        .order('created_at', { ascending: false })
        .limit(1)
    : { data: [], error: null }
  if (problem) throw problem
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
      bytes: part.bytes,
    })),
    number: place + 1,
    count: inOrder.length,
    next: next ? { id: next.id, title: next.title } : null,
    lastRecap: before && recaps[0] ? { title: before.title, body: recaps[0].body_md } : null,
    captured,
    shown,
    pictures: picturesOf([...captured, ...shown]),
    materials: [...materialsOf(data), ...materialsOf({ materials })],
    series,
    isOwn: data.owner_id === person.id,
  }
}
