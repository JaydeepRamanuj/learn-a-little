'use server'

import { z } from 'zod'
import { passwordProblem } from '@/lib/people/password'
import { hashInLink } from '@/lib/share/invitation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { no, TRY_AGAIN, type Result } from './result'

/** The same for a link that is used, replaced, expired or made up. */
const NO_LINK = no("This link doesn't work. Ask for a new one.")

/** The unused, unexpired request a link stands for. */
async function requestFor(token: string) {
  const hash = hashInLink(token)
  if (!hash) return null
  const { data, error } = await createAdminClient()
    .from('password_resets')
    .select('id, owner_id')
    .eq('token_hash', hash)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  if (error) throw error
  return data
}

/** Whose password a link sets, by username, or null when it doesn't work. Opening it changes nothing. */
export async function readReset(token: string): Promise<{ username: string } | null> {
  if (!z.string().max(100).safeParse(token).success) return null
  const found = await requestFor(token)
  if (!found) return null
  const { data, error } = await createAdminClient()
    .from('profiles')
    .select('username')
    .eq('owner_id', found.owner_id)
    .single()
  if (error) throw error
  return data
}

const input = z.object({ token: z.string().max(100), password: z.string().max(1000) })

/** Sets the new password, signs them in here, and ends every other session they had. The link is used once. */
export async function resetPassword(form: z.input<typeof input>): Promise<Result<{ next: string }>> {
  const wanted = input.safeParse(form)
  if (!wanted.success) return NO_LINK
  const { token, password } = wanted.data
  const problem = passwordProblem(password)
  if (problem) return no(problem)
  const hash = hashInLink(token)
  if (!hash) return NO_LINK
  const admin = createAdminClient()
  // Taken in one statement, so two tabs can't both use it.
  const { data: used, error } = await admin
    .from('password_resets')
    .update({ used_at: new Date().toISOString() })
    .eq('token_hash', hash)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('owner_id')
  if (error) return TRY_AGAIN
  const personId = used[0]?.owner_id
  if (!personId) return NO_LINK

  const changed = await admin.auth.admin.updateUserById(personId, { password })
  if (changed.error) {
    // The link stays good for a second try.
    await admin.from('password_resets').update({ used_at: null }).eq('token_hash', hash).eq('owner_id', personId)
    return changed.error.code === 'weak_password'
      ? no('This password is too easy to guess. Choose another one.')
      : TRY_AGAIN
  }
  const email = changed.data.user.email!
  const supabase = await createClient()
  const signedIn = await supabase.auth.signInWithPassword({ email, password })
  // A disabled account can't sign in, and gets nothing more than that.
  if (signedIn.error) return no('Your password is changed. Sign in with it.')
  // Whoever had the old password is let out on every other device.
  await supabase.auth.signOut({ scope: 'others' })
  return { ok: true, data: { next: '/' } }
}
