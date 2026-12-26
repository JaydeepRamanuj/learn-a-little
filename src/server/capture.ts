import 'server-only'
import { z } from 'zod'
import { LONGEST_TEXT, type Item } from '@/lib/capture/items'
import { createClient } from '@/lib/supabase/server'

const at = z.number().min(0).max(9_999_999)
const item = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('note'),
    id: z.uuid(),
    episodeId: z.uuid(),
    kind: z.enum(['note', 'recap']),
    at,
    body: z.string().max(LONGEST_TEXT).regex(/\S/),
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
  z.strictObject({ remove: z.object({ type: z.enum(['note', 'mark']), id: z.uuid() }) }),
])

export const CAPTURED_COLUMNS =
  'notes (id, episode_id, kind, at_seconds, body_md, created_at), marks (id, episode_id, at_seconds, reason, resolved_at, created_at)'

/** Row-level security leaves only what the person made. */
export function capturedOf(row: {
  notes: { id: string; episode_id: string; kind: string; at_seconds: number; body_md: string; created_at: string }[]
  marks: {
    id: string
    episode_id: string
    at_seconds: number
    reason: string
    resolved_at: string | null
    created_at: string
  }[]
}): Item[] {
  const sorted = <T extends { at_seconds: number; created_at: string }>(rows: T[]) =>
    rows.toSorted((a, b) => a.at_seconds - b.at_seconds || Date.parse(a.created_at) - Date.parse(b.created_at))
  return [
    ...sorted(row.notes).map((note) => ({
      type: 'note' as const,
      id: note.id,
      episodeId: note.episode_id,
      kind: note.kind === 'recap' ? ('recap' as const) : ('note' as const),
      at: note.at_seconds,
      body: note.body_md,
    })),
    ...sorted(row.marks).map((mark) => ({
      type: 'mark' as const,
      id: mark.id,
      episodeId: mark.episode_id,
      at: mark.at_seconds,
      reason: mark.reason,
      cleared: !!mark.resolved_at,
    })),
  ]
}

const UNIQUE = '23505'
const REFUSED = '42501'

/**
 * Makes the database say what the person's screen says. `missing` when there is no such episode for this person, or the
 * id belongs to someone else. Sending the same again after a failure is safe.
 */
export async function applyChange(change: z.output<typeof changeInput>): Promise<'saved' | 'missing'> {
  const supabase = await createClient()
  if ('remove' in change) {
    const { type, id } = change.remove
    const { error } = await supabase
      .from(type === 'note' ? 'notes' : 'marks')
      .delete()
      .eq('id', id)
    if (error) throw error
    return 'saved'
  }
  const { put } = change
  const common = { id: put.id, episode_id: put.episodeId, at_seconds: put.at }
  // Changing comes first, because it can't tell a row that isn't there from success, and adding can.
  const isThere = async () => {
    const { data, error } =
      put.type === 'note'
        ? await supabase.from('notes').update({ body_md: put.body }).eq('id', put.id).select('id')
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
      ? await supabase.from('notes').insert({ ...common, kind: put.kind, body_md: put.body })
      : await supabase
          .from('marks')
          .insert({ ...common, reason: put.reason, resolved_at: put.cleared ? new Date().toISOString() : null })
  // The same change may have arrived twice at once.
  if (error?.code === UNIQUE) return (await isThere()) ? 'saved' : 'missing'
  if (error?.code === REFUSED) return 'missing'
  if (error) throw error
  return 'saved'
}

/** What the person captured in one episode. */
export async function capturedIn(episodeId: string): Promise<Item[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('episodes').select(CAPTURED_COLUMNS).eq('id', episodeId).maybeSingle()
  if (error) throw error
  return data ? capturedOf(data) : []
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
