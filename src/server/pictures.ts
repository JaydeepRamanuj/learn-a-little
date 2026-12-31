'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'
import { confirmUpload, processDueDeletions } from './uploads'

const target = z.object({ of: z.enum(['series', 'episode']), id: z.uuid() })
const change = target.extend({ storageId: z.string().min(1).max(500) })

const DONE = { ok: true, data: undefined } as const
const notThere = (of: 'series' | 'episode') => no(`This ${of} isn't there any more, or isn't yours. Reload the page.`)

/** Writes the column of the series' or episode's picture. Row-level security lets only the owner. */
async function write(of: 'series' | 'episode', id: string, storageId: string | null) {
  const supabase = await createClient()
  return of === 'series'
    ? supabase.from('series').update({ cover_storage_id: storageId }).eq('id', id).select('id')
    : supabase.from('episodes').update({ poster_storage_id: storageId }).eq('id', id).select('id')
}

async function current(of: 'series' | 'episode', id: string) {
  const supabase = await createClient()
  if (of === 'series') {
    const { data } = await supabase.from('series').select('cover_storage_id').eq('id', id).maybeSingle()
    return data?.cover_storage_id
  }
  const { data } = await supabase.from('episodes').select('poster_storage_id').eq('id', id).maybeSingle()
  return data?.poster_storage_id
}

/** A picture uploaded with a ticket takes the place of the old one, whose file is then deleted. */
export async function changePicture(input: z.input<typeof change>): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = change.safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const { of, id, storageId } = wanted.data
  // The answer to an earlier try may have been lost on its way back.
  if ((await current(of, id)) === storageId) return DONE
  const asset = await confirmUpload(person.id, storageId, 'image')
  if (!asset.ok) return asset
  const { data, error } = await write(of, id, storageId)
  if (error) return error.code === '23514' ? no("This upload isn't available any more. Add the file again.") : TRY_AGAIN
  if (!data.length) return notThere(of)
  after(() => processDueDeletions(person.id))
  revalidatePath('/', 'layout')
  return DONE
}

/** Back to the drawing. The file is deleted. */
export async function removePicture(input: z.input<typeof target>): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = target.safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const { data, error } = await write(wanted.data.of, wanted.data.id, null)
  if (error) return TRY_AGAIN
  if (!data.length) return notThere(wanted.data.of)
  after(() => processDueDeletions(person.id))
  revalidatePath('/', 'layout')
  return DONE
}
