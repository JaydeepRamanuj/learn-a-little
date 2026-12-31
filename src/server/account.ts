'use server'

import { createClient as createPlainClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { publicEnv } from '@/lib/env.public'
import { passwordProblem } from '@/lib/people/password'
import { BAD_USERNAME, readUsername, USERNAME_TAKEN } from '@/lib/people/username'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

export async function changeUsername(typed: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const username = readUsername(z.string().max(1000).catch('').parse(typed))
  if (!username) return no(BAD_USERNAME)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .update({ username })
    .eq('owner_id', person.id)
    .select('owner_id')
  if (error?.code === '23505') return no(USERNAME_TAKEN)
  if (error || !data.length) return TRY_AGAIN
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

const passwords = z.object({ current: z.string().max(1000), password: z.string().max(1000) })

/** With the current password first, so that a phone left open is not enough. Other devices are signed out. */
export async function changePassword(form: z.input<typeof passwords>): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = passwords.safeParse(form)
  if (!wanted.success) return TRY_AGAIN
  const { current, password } = wanted.data
  const problem = passwordProblem(password)
  if (problem) return no(problem)

  // Checked with a client of its own, which keeps no cookie and ends the session it made at once.
  const check = createPlainClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const tried = await check.auth.signInWithPassword({ email: person.email, password: current })
  if (tried.error) {
    if (tried.error.status === 429) return no('Too many tries in a short time. Wait a few minutes, then try again.')
    return tried.error.code === 'invalid_credentials' ? no('This isn’t your current password.') : TRY_AGAIN
  }
  await check.auth.signOut({ scope: 'local' })

  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password })
  if (error)
    return error.code === 'same_password'
      ? no('This is your current password. Choose a new one.')
      : error.code === 'weak_password'
        ? no('This password is too easy to guess. Choose another one.')
        : TRY_AGAIN
  await supabase.auth.signOut({ scope: 'others' })
  return { ok: true, data: undefined }
}
