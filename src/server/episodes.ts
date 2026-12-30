'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import type { PlayablePart } from '@/components/player/controller'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'
import { confirmUpload, processDueDeletions } from './uploads'
import { getEpisode } from './watch'

const title = z
  .string()
  .trim()
  .min(1, 'Give the episode a title.')
  .max(300, 'This title is too long. Use 300 characters or fewer.')
const storageId = z.string().min(1).max(500)

const newEpisode = z.object({
  seriesId: z.uuid(),
  title,
  kind: z.enum(['video', 'audio']),
  /** In order. More than one when the file was made smaller in parts. */
  storageIds: z
    .array(storageId)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'The same file is in this episode twice.'),
  posterStorageId: storageId.optional(),
  /** The episode to stand in front of. Without it, or when it is gone, the new one goes last. */
  before: z.uuid().optional(),
})
const rename = z.object({ id: z.uuid(), title })
const order = z.object({ seriesId: z.uuid(), ids: z.array(z.uuid()) })
const origin = z.object({
  episodeId: z.uuid(),
  googleAccount: z.string().trim().max(320, 'This account is too long. Use 320 characters or fewer.'),
  // z.union passes on the message of the option that came closest, so it belongs there.
  notebookUrl: z.union([
    z.literal(''),
    z
      .url({ protocol: /^https?$/, error: 'Use a full link to the notebook, starting with https://' })
      .max(2000, 'This link is too long. Use 2,000 characters or fewer.'),
  ]),
  prompt: z.string().max(50_000, 'This prompt is too long. Use 50,000 characters or fewer.'),
  generatedAt: z.union([z.literal(''), z.iso.date("This date doesn't exist.")]),
  wholeSeries: z.boolean(),
})
const NOT_THERE = no("This episode isn't there any more. Reload the page.")

export async function saveEpisode(input: z.input<typeof newEpisode>): Promise<Result<{ id: string }>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = newEpisode.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { seriesId, kind, posterStorageId, before } = wanted.data
  const supabase = await createClient()

  // The answer to an earlier try may have been lost on its way back.
  const { data: earlier } = await supabase
    .from('episode_parts')
    .select('episode_id')
    .eq('storage_id', wanted.data.storageIds[0]!)
    .eq('owner_id', person.id)
    .maybeSingle()
  if (earlier) {
    revalidatePath('/', 'layout')
    return { ok: true, data: { id: earlier.episode_id } }
  }

  const [parts, poster] = await Promise.all([
    Promise.all(wanted.data.storageIds.map((id) => confirmUpload(person.id, id, kind))),
    // An episode without a picture is better than no episode.
    posterStorageId ? confirmUpload(person.id, posterStorageId, 'image').catch(() => null) : null,
  ])
  const refused = parts.find((part) => !part.ok)
  if (refused) return refused
  const assets = parts.map((part) => (part.ok ? part.data : null)!)
  if (assets.some((asset) => !asset.durationSeconds)) return no("This file's length can't be read. It may be damaged.")

  const { data: id, error } = await supabase.rpc('create_episode', {
    p_series_id: seriesId,
    p_title: wanted.data.title,
    p_kind: kind,
    p_parts: assets.map((asset) => ({
      storage_id: asset.storageId,
      duration_seconds: asset.durationSeconds,
      bytes: asset.bytes,
    })),
    p_poster: poster?.ok ? poster.data.storageId : undefined,
  })
  if (error) return error.code === '42501' ? no("This series isn't there any more. Choose another one.") : TRY_AGAIN

  if (before) {
    const { data: rows } = await supabase.from('episodes').select('id').eq('series_id', seriesId).order('position')
    const ids = (rows ?? []).map((row) => row.id).filter((other) => other !== id)
    const place = ids.indexOf(before)
    // If this fails the episode is saved all the same, only last.
    if (place >= 0)
      await supabase.rpc('reorder_episodes', { p_series_id: seriesId, p_ids: ids.toSpliced(place, 0, id) })
  }
  revalidatePath('/', 'layout')
  return { ok: true, data: { id } }
}

export async function renameEpisode(input: z.input<typeof rename>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = rename.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('episodes')
    .update({ title: wanted.data.title })
    .eq('id', wanted.data.id)
    .select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

export async function deleteEpisode(id: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!z.uuid().safeParse(id).success) return NOT_THERE
  const supabase = await createClient()
  const { data, error } = await supabase.from('episodes').delete().eq('id', id).select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  after(() => processDueDeletions(person.id))
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

export async function reorderEpisodes(input: z.input<typeof order>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = order.safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await createClient()
  const { error } = await supabase.rpc('reorder_episodes', {
    p_series_id: wanted.data.seriesId,
    p_ids: wanted.data.ids,
  })
  if (error)
    return error.code === '22023'
      ? no('This series changed in the meantime. Reload the page, then try again.')
      : TRY_AGAIN
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

/** With `wholeSeries`, the same details replace those of every episode in the series. */
export async function saveOrigin(input: z.input<typeof origin>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = origin.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { episodeId, wholeSeries } = wanted.data
  const supabase = await createClient()

  const { data: episode, error: problem } = await supabase
    .from('episodes')
    .select('id, series (episodes (id))')
    .eq('id', episodeId)
    .maybeSingle()
  if (problem) return TRY_AGAIN
  if (!episode) return NOT_THERE
  const ids = wholeSeries ? episode.series.episodes.map((one) => one.id) : [episodeId]
  // One statement, so either every episode gets the details or none does.
  const { error } = await supabase.from('episode_origins').upsert(
    ids.map((episode_id) => ({
      episode_id,
      google_account: wanted.data.googleAccount || null,
      notebook_url: wanted.data.notebookUrl || null,
      prompt: wanted.data.prompt.trim() ? wanted.data.prompt : null,
      generated_at: wanted.data.generatedAt || null,
    })),
    { onConflict: 'episode_id' },
  )
  if (error) return TRY_AGAIN
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

/** The same files at newly signed addresses, for an episode that didn't load. */
export async function freshParts(id: string): Promise<Result<PlayablePart[]>> {
  if (!(await currentPerson())) return SIGNED_OUT
  const episode = await getEpisode(id).catch(() => undefined)
  if (episode === undefined) return TRY_AGAIN
  return episode ? { ok: true, data: episode.parts } : NOT_THERE
}
