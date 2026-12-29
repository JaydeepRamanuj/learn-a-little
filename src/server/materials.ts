'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { LONGEST_MATERIAL } from '@/lib/materials'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'
import { confirmUpload, processDueDeletions } from './uploads'

const title = z
  .string()
  .trim()
  .min(1, 'Give it a title.')
  .max(300, 'This title is too long. Use 300 characters or fewer.')
const url = z
  .url({ protocol: /^https?$/, error: 'Use a full link, starting with https://' })
  .max(2000, 'This link is too long. Use 2,000 characters or fewer.')
const body = z
  .string()
  .max(LONGEST_MATERIAL, `This text is too long. Use ${LONGEST_MATERIAL.toLocaleString('en')} characters or fewer.`)
  .regex(/\S/, 'Write something first.')

const beside = { id: z.uuid(), title, seriesId: z.uuid().optional(), episodeId: z.uuid().optional() }
const newMaterial = z
  .discriminatedUnion('kind', [
    z.object({ ...beside, kind: z.enum(['pdf', 'image']), storageId: z.string().min(1).max(500) }),
    z.object({ ...beside, kind: z.literal('link'), url }),
    z.object({ ...beside, kind: z.literal('markdown'), body }),
  ])
  .refine((one) => !one.seriesId !== !one.episodeId, 'Choose a series or an episode.')
const changed = z.discriminatedUnion('kind', [
  z.object({ id: z.uuid(), title, kind: z.enum(['pdf', 'image']) }),
  z.object({ id: z.uuid(), title, kind: z.literal('link'), url }),
  z.object({ id: z.uuid(), title, kind: z.literal('markdown'), body }),
])

const NOT_THERE = no("This material isn't there any more. Reload the page.")
const DONE = { ok: true, data: undefined } as const

/** The browser chooses the id, so that sending the same again after a lost answer adds nothing. */
export async function addMaterial(input: z.input<typeof newMaterial>): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = newMaterial.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const material = wanted.data
  const supabase = await createClient()

  const { data: earlier } = await supabase
    .from('materials')
    .select('id')
    .eq('id', material.id)
    .eq('owner_id', person.id)
    .maybeSingle()
  if (!earlier) {
    if ('storageId' in material) {
      const asset = await confirmUpload(person.id, material.storageId, material.kind)
      if (!asset.ok) return asset
    }
    const { error } = await supabase.from('materials').insert({
      id: material.id,
      series_id: material.seriesId,
      episode_id: material.episodeId,
      kind: material.kind,
      title: material.title,
      storage_id: 'storageId' in material ? material.storageId : undefined,
      url: 'url' in material ? material.url : undefined,
      body_md: 'body' in material ? material.body : undefined,
    })
    if (error)
      return error.code === '42501'
        ? no(`This ${material.episodeId ? 'episode' : 'series'} isn't there any more. Reload the page.`)
        : TRY_AGAIN
  }
  revalidatePath('/', 'layout')
  return DONE
}

/** Its title, and where a link goes or what a text says. A file stays the same file. */
export async function changeMaterial(input: z.input<typeof changed>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = changed.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const material = wanted.data
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('materials')
    .update({
      title: material.title,
      ...('url' in material && { url: material.url }),
      ...('body' in material && { body_md: material.body }),
    })
    .eq('id', material.id)
    .eq('kind', material.kind)
    .select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return DONE
}

export async function deleteMaterial(id: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!z.uuid().safeParse(id).success) return NOT_THERE
  const supabase = await createClient()
  const { data, error } = await supabase.from('materials').delete().eq('id', id).select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  after(() => processDueDeletions(person.id))
  revalidatePath('/', 'layout')
  return DONE
}
