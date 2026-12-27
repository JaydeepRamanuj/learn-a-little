'use server'

import { z } from 'zod'
import { hashInLink } from '@/lib/share/invitation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { readInvitation } from './member-rows'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const SHORTEST = 10
/** What the sign-in service can take, in bytes. */
const LONGEST = 72

const input = z.object({ token: z.string().max(100), password: z.string().min(1, 'Enter a password.').max(1000) })
/** The same for a link that is used, replaced, expired or made up, so that nothing can be learned from it. */
const NO_USE = no("This invitation doesn't work any more. Ask for a new link.")
const TOO_MANY = no('Too many tries in a short time. Wait a quarter of an hour, then try again.')

type Joined = Result<{ next: string }>

/** Uses up the link for this person. The database checks the address, and lets the same person do it twice. */
async function accept(token: string, personId: string): Promise<Joined> {
  const hash = hashInLink(token)
  if (!hash) return NO_USE
  const { data, error } = await createAdminClient().rpc('accept_invitation', {
    p_token_hash: hash,
    p_user_id: personId,
  })
  if (error) return TRY_AGAIN
  return data ? { ok: true, data: { next: `/series/${data}` } } : NO_USE
}

/** For someone who isn't signed in: makes their account if they have none, signs them in, and lets them in. */
export async function join(form: z.input<typeof input>): Promise<Joined> {
  const wanted = input.safeParse(form)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { token, password } = wanted.data
  const invitation = await readInvitation(token, true).catch(() => undefined)
  if (invitation === undefined) return TRY_AGAIN
  if (!invitation) return NO_USE
  if (invitation.tooMany) return invitation.acceptedBy ? NO_USE : TOO_MANY
  const { email } = invitation

  if (!invitation.hasAccount) {
    if (password.length < SHORTEST) return no(`Use at least ${SHORTEST} characters for the password.`)
    if (Buffer.byteLength(password) > LONGEST) return no('This password is too long. Use a shorter one.')
    // Never with an address from the form: only the one the owner invited.
    const { error } = await createAdminClient().auth.admin.createUser({ email, password, email_confirm: true })
    if (error?.code === 'weak_password') return no('This password is too easy to guess. Choose another one.')
    // A double click may have made the account in the other request, and this one then fails in more than one way. If it
    // is there now, the password decides.
    if (error && !(await readInvitation(token).catch(() => null))?.hasAccount) return TRY_AGAIN
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    if (invitation.acceptedBy) return NO_USE
    if (error.status === 429) return TOO_MANY
    return error.code === 'invalid_credentials'
      ? no("This isn't the password of that account. Check it and try again.")
      : TRY_AGAIN
  }
  return accept(token, data.user.id)
}

/** For someone who is signed in already, with the address that was invited. */
export async function joinSignedIn(token: string): Promise<Joined> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!z.string().max(100).safeParse(token).success) return NO_USE
  return accept(token, person.id)
}
