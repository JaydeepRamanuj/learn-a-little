'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { expiry, newInvitation } from '@/lib/share/invitation'
import { createClient } from '@/lib/supabase/server'
import { currentPerson, isAppOwner } from './person'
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
  // A link can make an account, so only the admin makes them. The database refuses anyone else as well.
  if (!(await isAppOwner())) return no('Only the admin invites by email. Share it by username.')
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

const byName = z.object({
  seriesId: z.uuid(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Choose someone from the list.')
    .max(20, 'Nobody has this username.'),
})
const NOBODY = no('Nobody with this username can be shared with. Check how it is spelled.')

/** Lets someone with an account watch at once. Sharing again with someone who can already watch changes nothing. */
export async function shareWith(input: z.input<typeof byName>): Promise<Result<{ id: string }>> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = byName.safeParse(input)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('share_with', {
    p_series_id: wanted.data.seriesId,
    p_username: wanted.data.username,
  })
  if (error) {
    // Unknown and turned off read the same.
    if (error.code === 'P0002') return NOBODY
    if (error.code === '22023') return no('This is you. Choose someone else.')
    if (error.code === '42501') return no("This series isn't there any more. Reload the page.")
    return TRY_AGAIN
  }
  revalidatePath('/', 'layout')
  return { ok: true, data: { id: data } }
}

/** Up to 8 usernames that start with or contain what was typed, not their own. Everyone may read usernames. */
export async function findPeople(query: string): Promise<Result<string[]>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const typed = z.string().trim().toLowerCase().max(20).safeParse(query)
  if (!typed.success) return { ok: true, data: [] }
  // Usernames hold only letters, digits and _, and _ alone matches any one character.
  const words = typed.data.replace(/[^a-z0-9_]/g, '').replace(/_/g, '\\_')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .select('username')
    .neq('owner_id', person.id)
    .ilike('username', `%${words}%`)
    .order('username')
    .limit(50)
  if (error) return TRY_AGAIN
  const names = data.map(({ username }) => username)
  // Those that start with it first.
  return {
    ok: true,
    data: [
      ...names.filter((name) => name.startsWith(typed.data)),
      ...names.filter((name) => !name.startsWith(typed.data)),
    ].slice(0, 8),
  }
}

const visibility = z.object({ seriesId: z.uuid(), everyone: z.boolean() })

/**
 * Shares a series with everyone who has an account, or makes it private again: then only those shared with by name
 * still watch it.
 */
export async function shareWithEveryone(input: z.input<typeof visibility>): Promise<Result> {
  if (!(await currentPerson())) return SIGNED_OUT
  const wanted = visibility.safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('series')
    .update({ visibility: wanted.data.everyone ? 'public' : 'private' })
    .eq('id', wanted.data.seriesId)
    .select('id')
  if (error) return TRY_AGAIN
  if (!data.length) return no("This series isn't there any more. Reload the page.")
  revalidatePath('/', 'layout')
  return DONE
}
