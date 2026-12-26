'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { byName, LONGEST_TAG, tagName, type UsedTag } from '@/lib/tags'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const name = z
  .string()
  .transform(tagName)
  .pipe(
    z
      .string()
      .min(1, 'Give the tag a name.')
      .max(LONGEST_TAG, `This name is too long. Use ${LONGEST_TAG} characters or fewer.`),
  )
const tagging = z.object({ episodeId: z.uuid(), name })
const untagging = z.object({ episodeId: z.uuid(), tagId: z.uuid() })
const renaming = z.object({ id: z.uuid(), name })

const DONE = { ok: true, data: undefined } as const
const NOT_THERE = no("This tag isn't there any more. Reload the page.")

/** All tags of the person, by name. */
export async function listTags(): Promise<UsedTag[]> {
  if (!(await currentPerson())) return []
  const supabase = await createClient()
  const { data, error } = await supabase.from('tags').select('id, name, episode_tags (count)')
  if (error) throw error
  return byName(data.map((tag) => ({ id: tag.id, name: tag.name, episodes: tag.episode_tags[0]?.count ?? 0 })))
}

/** Uses the tag that has this name, whatever its capitals, or makes it. */
export async function tagEpisode(input: z.input<typeof tagging>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = tagging.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const supabase = await createClient()
  const { error } = await supabase.rpc('tag_episode', {
    p_episode_id: wanted.data.episodeId,
    p_name: wanted.data.name,
  })
  if (error) return error.code === '42501' ? no("This episode isn't there any more. Reload the page.") : TRY_AGAIN
  revalidatePath('/', 'layout')
  return DONE
}

export async function untagEpisode(input: z.input<typeof untagging>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = untagging.safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await createClient()
  const { error } = await supabase
    .from('episode_tags')
    .delete()
    .eq('episode_id', wanted.data.episodeId)
    .eq('tag_id', wanted.data.tagId)
  if (error) return TRY_AGAIN
  revalidatePath('/', 'layout')
  return DONE
}

export async function renameTag(input: z.input<typeof renaming>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = renaming.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tags')
    .update({ name: wanted.data.name })
    .eq('id', wanted.data.id)
    .select('id')
  if (error) return error.code === '23505' ? no(`You already have a tag called “${wanted.data.name}”.`) : TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return DONE
}

/** Takes it off every episode that has it. */
export async function deleteTag(id: string): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  if (!z.uuid().safeParse(id).success) return NOT_THERE
  const supabase = await createClient()
  const { data, error } = await supabase.from('tags').delete().eq('id', id).select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return DONE
}
