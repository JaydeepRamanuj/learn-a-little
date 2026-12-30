'use server'

import { z } from 'zod'
import { codeHash } from '@/lib/people/code'
import { passwordProblem } from '@/lib/people/password'
import { BAD_USERNAME, readUsername, USERNAME_TAKEN } from '@/lib/people/username'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { no, TRY_AGAIN, type Result } from './result'

const input = z.object({
  code: z.string().max(1000),
  email: z.string().trim().max(320),
  username: z.string().max(1000),
  password: z.string().max(1000),
})
/** The same for a code that is unknown, used up, expired or revoked, so that nothing can be learned from it. */
const NO_CODE = no("This code doesn't work. Ask for a new one.")
const EMAIL_TAKEN = no("Couldn't make an account with this email. If you have one, sign in.")

/**
 * Makes an account with an invite code, and signs it in. Public sign-up is off in Supabase, so this is the only way in:
 * the account is made with the secret key, after a use of the code was taken. Whatever fails after that gives it back.
 */
export async function register(form: z.input<typeof input>): Promise<Result<{ next: string }>> {
  const wanted = input.safeParse(form)
  if (!wanted.success) return TRY_AGAIN
  const { email, password } = wanted.data
  const username = readUsername(wanted.data.username)
  if (!username) return no(BAD_USERNAME)
  if (!z.email().safeParse(email).success) return no('Enter your email address.')
  const problem = passwordProblem(password)
  if (problem) return no(problem)
  const hash = codeHash(wanted.data.code)
  if (!hash) return NO_CODE

  const admin = createAdminClient()
  const taken = await admin.rpc('take_code', { p_code_hash: hash })
  if (taken.error) return TRY_AGAIN
  const codeId = taken.data
  if (!codeId) return NO_CODE
  const giveBack = async () => {
    const { error } = await admin.rpc('give_back_code', { p_code_id: codeId })
    if (error) console.error('A use of an invite code could not be given back', error.code)
  }

  // Not verified: no email can be sent. Nothing trusts the address beyond signing in.
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (made.error || !made.data.user) {
    await giveBack()
    if (made.error?.code === 'email_exists') return EMAIL_TAKEN
    if (made.error?.code === 'weak_password') return no('This password is too easy to guess. Choose another one.')
    // Two requests for the same address at once: the second fails with a plain error (memory, 2026-12-27).
    const { data } = await admin.rpc('account_exists', { p_email: email })
    return data ? EMAIL_TAKEN : TRY_AGAIN
  }
  const id = made.data.user.id

  const named = await admin.from('profiles').update({ username }).eq('owner_id', id).select('owner_id')
  if (named.error || !named.data.length) {
    // Nothing of theirs exists yet, so deleting the account loses nothing.
    await admin.auth.admin.deleteUser(id)
    await giveBack()
    return named.error?.code === '23505' ? no(USERNAME_TAKEN) : TRY_AGAIN
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  // The account is there and the code used; signing in by hand will work.
  if (error) return no('Your account is made. Sign in with it.')
  return { ok: true, data: { next: '/' } }
}
