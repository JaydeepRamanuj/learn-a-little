'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { z } from 'zod'
import { freeSlug, slugFrom } from '@/lib/library/slug'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'
import { processDueDeletions } from './uploads'

const details = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Give the series a title.')
    .max(300, 'This title is too long. Use 300 characters or fewer.'),
  description: z.string().trim().max(5000, 'This description is too long. Use 5,000 characters or fewer.'),
})
const changes = details.extend({ id: z.uuid() })
const NOT_THERE = no("This series isn't there any more. Reload the page.")

export async function createSeries(input: z.input<typeof details>): Promise<Result<{ id: string; slug: string }>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = details.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)

  const supabase = await createClient()
  const slug = slugFrom(wanted.data.title, randomUUID().slice(0, 8))
  // Another tab can take the address between looking and saving. The database refuses that, and we look again.
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data: near, error: problem } = await supabase
      .from('series')
      .select('slug')
      .eq('owner_id', person.id)
      .like('slug', `${slug}%`)
    if (problem) return TRY_AGAIN
    const { data, error } = await supabase
      .from('series')
      .insert({
        ...wanted.data,
        slug: freeSlug(
          slug,
          near.map((row) => row.slug),
        ),
      })
      .select('id, slug')
      .single()
    if (data) {
      revalidatePath('/', 'layout')
      return { ok: true, data }
    }
    if (error.code !== '23505') return TRY_AGAIN
  }
  return TRY_AGAIN
}

/** The address stays the same, so links and the laptop script keep working. */
export async function updateSeries(input: z.input<typeof changes>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = changes.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { id, ...values } = wanted.data
  const supabase = await createClient()
  const { data, error } = await supabase.from('series').update(values).eq('id', id).select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

/** Goes to the library when it worked, because the page of the series is gone. */
export async function deleteSeries(id: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!z.uuid().safeParse(id).success) return NOT_THERE
  const supabase = await createClient()
  const { data, error } = await supabase.from('series').delete().eq('id', id).select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  after(() => processDueDeletions(person.id))
  revalidatePath('/', 'layout')
  redirect('/')
}

export async function reorderSeries(ids: string[]): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = z.array(z.uuid()).safeParse(ids)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await createClient()
  const { error } = await supabase.rpc('reorder_series', { p_ids: wanted.data })
  if (error)
    return error.code === '22023'
      ? no('Your library changed in the meantime. Reload the page, then try again.')
      : TRY_AGAIN
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}
