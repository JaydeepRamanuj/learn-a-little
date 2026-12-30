'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const DONE = { ok: true, data: undefined } as const
const GONE = no("This series isn't shared with you any more. Reload the page.")

/** Puts a series someone shared with everyone in the library. Adding it twice is the same as once. */
export async function addToLibrary(seriesId: string): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  if (!z.uuid().safeParse(seriesId).success) return GONE
  const supabase = await createClient()
  const { error } = await supabase.from('series_saves').insert({ series_id: seriesId })
  if (error) {
    // Refused also when it is in their library already, by a click before or because it was shared with them.
    const { data } = await supabase.rpc('in_my_library', { series_id: seriesId })
    if (!data) return error.code === '42501' ? GONE : TRY_AGAIN
  }
  revalidatePath('/', 'layout')
  return DONE
}

/** Takes it out of the library. Their notes in it are kept. */
export async function removeFromLibrary(seriesId: string): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  if (!z.uuid().safeParse(seriesId).success) return GONE
  const supabase = await createClient()
  const { error } = await supabase.from('series_saves').delete().eq('series_id', seriesId)
  if (error) return TRY_AGAIN
  revalidatePath('/', 'layout')
  return DONE
}

/** Gives back a series that was shared with them by name. Their notes are kept, for when it is shared again. */
export async function leaveSeries(seriesId: string): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  if (!z.uuid().safeParse(seriesId).success) return GONE
  const supabase = await createClient()
  const { error } = await supabase.rpc('leave_series', { p_series_id: seriesId })
  if (error) return TRY_AGAIN
  revalidatePath('/', 'layout')
  return DONE
}
