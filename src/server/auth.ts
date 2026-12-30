'use server'

import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { z } from 'zod'
import { safeNext } from '@/lib/safe-next'
import { createClient } from '@/lib/supabase/server'
import type { Result } from './result'

const credentials = z.object({
  email: z.string().trim().min(1),
  password: z.string().min(1),
  next: z.string().optional(),
})

export async function signIn(form: FormData): Promise<Result<{ next: string }>> {
  const input = credentials.safeParse(Object.fromEntries(form))
  if (!input.success) return { ok: false, message: 'Enter your email and password.' }
  const { email, password, next } = input.data

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (!error) return { ok: true, data: { next: safeNext(next) } }
  // One message for a wrong password and an unknown address, so nobody can find out who has an account.
  if (error.code === 'invalid_credentials' || error.code === 'validation_failed')
    return { ok: false, message: "That email and password don't match. Check both and try again." }
  // Only who knows the password learns this.
  if (error.code === 'user_banned')
    return { ok: false, message: 'This account is turned off. Ask the admin if you think it shouldn’t be.' }
  if (error.status === 429)
    return { ok: false, message: 'Too many tries in a short time. Wait a few minutes, then try again.' }
  if (isAuthRetryableFetchError(error))
    return { ok: false, message: "Couldn't reach Learn-a-little. Wait a moment, then try again." }
  return { ok: false, message: "Signing in didn't work. Try again in a moment." }
}

/** Says that it worked, and doesn't go to another page: the browser first removes what it kept. */
export async function signOut(): Promise<Result> {
  const supabase = await createClient()
  // This device only. Signing out on the laptop shouldn't stop the phone.
  await supabase.auth.signOut({ scope: 'local' })
  return { ok: true, data: undefined }
}
