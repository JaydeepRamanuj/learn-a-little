'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { expiry, newInvitation } from '@/lib/share/invitation'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const invitation = z.object({
  seriesId: z.uuid(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(320, 'This address is too long.')
    .pipe(z.email('Enter a full email address, like name@example.com.')),
})
const showing = z.object({ id: z.uuid(), show: z.boolean() })
const NOT_THERE = no("This person isn't in the list any more. Reload the page.")
const DONE = { ok: true, data: undefined } as const
const UNIQUE = '23505'

/** For whom, and what stands at the end of the link. Nobody can ask for that a second time. */
export interface Invited {
  id: string
  token: string
}

/** Inviting someone again who hasn't accepted yet gives a new link, and the old one stops working. */
export async function invite(input: z.input<typeof invitation>): Promise<Result<Invited>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = invitation.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { seriesId, email } = wanted.data
  if (email === person.email.toLowerCase()) return no('This is your own address. Enter the one of someone else.')
  const supabase = await createClient()
  const { token, token_hash } = newInvitation()
  const { data, error } = await supabase
    .from('series_members')
    .insert({ series_id: seriesId, invited_email: email, token_hash })
    .select('id')
    .single()
  if (data) {
    revalidatePath('/', 'layout')
    return { ok: true, data: { id: data.id, token } }
  }
  if (error.code === '42501') return no("This series isn't there any more. Reload the page.")
  if (error.code !== UNIQUE) return TRY_AGAIN
  const { data: before } = await supabase
    .from('series_members')
    .select('id, accepted_at')
    .eq('series_id', seriesId)
    .eq('invited_email', email)
    .is('removed_at', null)
    .maybeSingle()
  if (!before) return TRY_AGAIN
  return before.accepted_at ? no('This person can already watch the series.') : renewInvitation(before.id)
}

/** A new link in place of the old one, which stops working. */
export async function renewInvitation(id: string): Promise<Result<Invited>> {
  if (!(await currentPerson())) return SIGNED_OUT
  if (!z.uuid().safeParse(id).success) return NOT_THERE
  const supabase = await createClient()
  const { token, token_hash } = newInvitation()
  const { data, error } = await supabase
    .from('series_members')
    .update({ token_hash, expires_at: expiry(new Date()) })
    .eq('id', id)
    .is('accepted_at', null)
    .is('removed_at', null)
    .select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return no('This person has accepted meanwhile, or was removed. Reload the page.')
  revalidatePath('/', 'layout')
  return { ok: true, data: { id, token } }
}

/** Takes back an invitation, or someone's access. What they wrote is kept for when they are invited again. */
export async function removeMember(id: string): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  if (!z.uuid().safeParse(id).success) return NOT_THERE
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series_members')
    .update({ removed_at: new Date().toISOString() })
    .eq('id', id)
    .is('removed_at', null)
    .select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return DONE
}

export async function showMyNotes(input: z.input<typeof showing>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = showing.safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series_members')
    .update({ show_owner_notes: wanted.data.show })
    .eq('id', wanted.data.id)
    .is('removed_at', null)
    .select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return NOT_THERE
  revalidatePath('/', 'layout')
  return DONE
}
