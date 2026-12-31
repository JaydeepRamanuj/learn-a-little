import 'server-only'
import { z } from 'zod'
import { LONGEST_TEXT, type CapturedInAll, type Item, type Note } from '@/lib/capture/items'
import { storage } from '@/lib/storage'
import { createClient } from '@/lib/supabase/server'
import { confirmUpload } from './uploads'

const at = z.number().min(0).max(9_999_999)
const item = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('note'),
    id: z.uuid(),
    episodeId: z.uuid(),
    kind: z.enum(['note', 'recap']),
    at,
    body: z.string().max(LONGEST_TEXT).regex(/\S/),
    frame: z.string().min(1).max(500).nullable(),
  }),
  z.object({
    type: z.literal('mark'),
    id: z.uuid(),
    episodeId: z.uuid(),
    at,
    reason: z.string().max(LONGEST_TEXT),
    cleared: z.boolean(),
  }),
])
export const changeInput = z.union([
  z.strictObject({ put: item }),
  z.strictObject({ remove: z.object({ type: z.enum(['note', 'mark']), id: z.uuid(), episodeId: z.uuid() }) }),
])

export const CAPTURED_COLUMNS =
  'notes (id, owner_id, episode_id, kind, at_seconds, body_md, frame_storage_id, created_at), marks (id, episode_id, at_seconds, reason, resolved_at, created_at)'

interface NoteRow {
  id: string
  owner_id: string
  episode_id: string
  kind: string
  at_seconds: number
  body_md: string
  frame_storage_id: string | null
  created_at: string
}
const byTime = <T extends { at_seconds: number; created_at: string }>(rows: T[]) =>
  rows.toSorted((a, b) => a.at_seconds - b.at_seconds || Date.parse(a.created_at) - Date.parse(b.created_at))
const asNote = (note: NoteRow): Note => ({
  type: 'note',
  id: note.id,
  episodeId: note.episode_id,
  kind: note.kind === 'recap' ? 'recap' : 'note',
  at: note.at_seconds,
  body: note.body_md,
  frame: note.frame_storage_id,
})

/** The notes in these rows that the owner of the series shows to this person, by time. */
export const shownNotes = (row: { notes: NoteRow[] }, personId: string): Note[] =>
  byTime(row.notes.filter((note) => note.owner_id !== personId)).map(asNote)

/** What this person made. Row-level security also lets through the notes that the owner of a series shows them. */
export function capturedOf(
  row: {
    notes: NoteRow[]
    marks: {
      id: string
      episode_id: string
      at_seconds: number
      reason: string
      resolved_at: string | null
      created_at: string
    }[]
  },
  personId: string,
): Item[] {
  return [
    ...byTime(row.notes.filter((note) => note.owner_id === personId)).map(asNote),
    ...byTime(row.marks).map((mark) => ({
      type: 'mark' as const,
      id: mark.id,
      episodeId: mark.episode_id,
      at: mark.at_seconds,
      reason: mark.reason,
      cleared: !!mark.resolved_at,
    })),
  ]
}

/** Where the pictures in these notes are, by their storage id. Signed, so only for rows the person was allowed to read. */
export const picturesOf = (items: Item[]): Record<string, string> =>
  Object.fromEntries(
    items.flatMap((item) =>
      item.type === 'note' && item.frame ? [[item.frame, storage.playbackUrl(item.frame)]] : [],
    ),
  )

/**
 * The picture to save with a note, if there is one to add. A picture that can't be had any more, or that was never
 * theirs, is left out: that is no reason to lose the words.
 */
async function newFrame(personId: string, note: Extract<Item, { type: 'note' }>): Promise<string | undefined> {
  if (!note.frame) return
  const supabase = await createClient()
  const { data, error } = await supabase.from('notes').select('frame_storage_id').eq('id', note.id).maybeSingle()
  if (error) throw error
  if (data?.frame_storage_id === note.frame) return
  return (await confirmUpload(personId, note.frame, 'image')).ok ? note.frame : undefined
}

const UNIQUE = '23505'
const REFUSED = '42501'

/**
 * Makes the database say what the person's screen says. `missing` when there is no such episode for this person, or the
 * id belongs to someone else. Sending the same again after a failure is safe.
 */
export async function applyChange(
  personId: string,
  change: z.output<typeof changeInput>,
): Promise<'saved' | 'missing'> {
  const supabase = await createClient()
  if ('remove' in change) {
    const { type, id, episodeId } = change.remove
    const { data, error } = await supabase
      .from(type === 'note' ? 'notes' : 'marks')
      .delete()
      .eq('id', id)
      .select('id')
    if (error) throw error
    if (data.length) return 'saved'
    // Deleted before, or out of reach because the person was removed from the series. Then it is still there.
    return (await visibleOf([episodeId])).length ? 'saved' : 'missing'
  }
  const { put } = change
  const frame_storage_id = put.type === 'note' ? await newFrame(personId, put) : undefined
  const common = { id: put.id, episode_id: put.episodeId, at_seconds: put.at }
  // Changing comes first, because it can't tell a row that isn't there from success, and adding can.
  const isThere = async () => {
    const { data, error } =
      put.type === 'note'
        ? await supabase.from('notes').update({ body_md: put.body, frame_storage_id }).eq('id', put.id).select('id')
        : await supabase
            .from('marks')
            .update({ reason: put.reason, resolved_at: put.cleared ? new Date().toISOString() : null })
            .eq('id', put.id)
            .select('id')
    if (error) throw error
    return data.length > 0
  }
  if (await isThere()) return 'saved'
  const { error } =
    put.type === 'note'
      ? await supabase.from('notes').insert({ ...common, kind: put.kind, body_md: put.body, frame_storage_id })
      : await supabase
          .from('marks')
          .insert({ ...common, reason: put.reason, resolved_at: put.cleared ? new Date().toISOString() : null })
  // The same change may have arrived twice at once.
  if (error?.code === UNIQUE) return (await isThere()) ? 'saved' : 'missing'
  if (error?.code === REFUSED) return 'missing'
  if (error) throw error
  return 'saved'
}

/** Those of these episodes that the person may see. */
async function visibleOf(episodeIds: string[]): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('episodes').select('id').in('id', episodeIds)
  if (error) throw error
  return data.map(({ id }) => id)
}

/** What the person captured in one episode. */
export async function capturedIn(episodeId: string, personId: string): Promise<Item[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('episodes').select(CAPTURED_COLUMNS).eq('id', episodeId).maybeSingle()
  if (error) throw error
  return data ? capturedOf(data, personId) : []
}

/** What the person captured in these episodes, and which of them aren't there or aren't theirs to see. */
export async function capturedInAll(episodeIds: string[], personId: string): Promise<CapturedInAll> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('episodes').select(`id, ${CAPTURED_COLUMNS}`).in('id', episodeIds)
  if (error) throw error
  return {
    items: data.flatMap((row) => capturedOf(row, personId)),
    missing: episodeIds.filter((id) => !data.some((row) => row.id === id)),
  }
}

export interface UnclearMoment {
  id: string
  episodeId: string
  episodeTitle: string
  at: number
  reason: string
}

/** The latest moments the person still doesn't understand, newest first. */
export async function latestUnclear(): Promise<UnclearMoment[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('marks')
    .select('id, episode_id, at_seconds, reason, episodes (title)')
    .is('resolved_at', null)
    .order('created_at', { ascending: false })
    .limit(3)
  if (error) throw error
  return data.map((mark) => ({
    id: mark.id,
    episodeId: mark.episode_id,
    episodeTitle: mark.episodes.title,
    at: mark.at_seconds,
    reason: mark.reason,
  }))
}

/** How many unclear moments of the signed-in person still wait. */
export async function unclearCount(): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('marks')
    .select('id', { count: 'exact', head: true })
    .is('resolved_at', null)
  if (error) throw error
  return count ?? 0
}
