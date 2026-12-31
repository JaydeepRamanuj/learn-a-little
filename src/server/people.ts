'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { CODE_DAYS, CODE_USES, newCode } from '@/lib/people/code'
import { newInvitation } from '@/lib/share/invitation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { currentPerson, isAppOwner } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const DAY = 86_400_000
/** As long as Supabase allows: a hundred years. */
const FOR_GOOD = '876000h'
const ONLY_ADMIN = no('Only the admin can do this.')

/** Who is asking, when it is the admin. */
async function theAdmin() {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!(await isAppOwner())) return ONLY_ADMIN
  return person
}
const isPerson = (asking: Awaited<ReturnType<typeof theAdmin>>) => 'id' in asking

const codeInput = z.object({
  note: z.string().trim().max(100, 'Keep the note to 100 characters.'),
  uses: z.union(CODE_USES.map((uses) => z.literal(uses))),
  days: z.union(CODE_DAYS.map((days) => z.literal(days))),
})

/** Gives back the code itself, which is shown once: only its hash is stored. */
export async function makeCode(form: z.input<typeof codeInput>): Promise<Result<{ id: string; code: string }>> {
  const asking = await theAdmin()
  if (!isPerson(asking)) return asking
  const wanted = codeInput.safeParse(form)
  if (!wanted.success) return no(wanted.error.issues[0]!.message)
  const { code, code_hash } = newCode()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('invite_codes')
    .insert({
      owner_id: asking.id,
      code_hash,
      note: wanted.data.note,
      max_uses: wanted.data.uses,
      expires_at: new Date(Date.now() + wanted.data.days * DAY).toISOString(),
    })
    .select('id')
    .single()
  if (error) return TRY_AGAIN
  revalidatePath('/people')
  return { ok: true, data: { id: data.id, code } }
}

/** From the next try on. Accounts made with it stay. */
export async function revokeCode(id: string): Promise<Result> {
  const asking = await theAdmin()
  if (!isPerson(asking)) return asking
  if (!z.uuid().safeParse(id).success) return TRY_AGAIN
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('invite_codes')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_id', asking.id)
    .is('revoked_at', null)
    .select('id')
  if (error || !data.length) return TRY_AGAIN
  revalidatePath('/people')
  return { ok: true, data: undefined }
}

const forPerson = z.object({ personId: z.uuid() })

/** Someone else's account, which exists. */
async function another(personId: string, adminId: string) {
  if (personId === adminId) return null
  const { data, error } = await createAdminClient().auth.admin.getUserById(personId)
  return error || !data.user ? null : data.user
}

export async function allowAsk(form: { personId: string; on: boolean }): Promise<Result> {
  const asking = await theAdmin()
  if (!isPerson(asking)) return asking
  const wanted = forPerson.extend({ on: z.boolean() }).safeParse(form)
  if (!wanted.success) return TRY_AGAIN
  const { error, data } = await createAdminClient()
    .from('profiles')
    .update({ can_ask: wanted.data.on })
    .eq('owner_id', wanted.data.personId)
    .select('owner_id')
  if (error || !data.length) return TRY_AGAIN
  revalidatePath('/people')
  return { ok: true, data: undefined }
}

/**
 * Disabling works at once: the database refuses the account on its next request. It is banned in Supabase Auth too, so
 * it can't sign in or get a new token. Enabling undoes both. Nothing of theirs is deleted.
 */
export async function setDisabled(form: { personId: string; disabled: boolean }): Promise<Result> {
  const asking = await theAdmin()
  if (!isPerson(asking)) return asking
  const wanted = forPerson.extend({ disabled: z.boolean() }).safeParse(form)
  if (!wanted.success) return TRY_AGAIN
  const { personId, disabled } = wanted.data
  if (personId === asking.id) return no('You can’t disable your own account.')
  if (!(await another(personId, asking.id))) return TRY_AGAIN
  const admin = createAdminClient()
  const flag = async () => {
    const { data, error } = await admin
      .from('profiles')
      .update({ disabled_at: disabled ? new Date().toISOString() : null })
      .eq('owner_id', personId)
      .select('owner_id')
    return !error && data.length > 0
  }
  const ban = async () =>
    !(await admin.auth.admin.updateUserById(personId, { ban_duration: disabled ? FOR_GOOD : 'none' })).error
  // Whatever fails in between, the account is never open by halves: closed first, opened last.
  const done = disabled ? (await flag()) && (await ban()) : (await ban()) && (await flag())
  if (!done) return TRY_AGAIN
  revalidatePath('/people')
  return { ok: true, data: undefined }
}

/** A link for setting a new password, valid for 24 hours and once. It replaces the one made before. */
export async function makeResetLink(personId: string): Promise<Result<{ token: string }>> {
  const asking = await theAdmin()
  if (!isPerson(asking)) return asking
  if (!z.uuid().safeParse(personId).success || !(await another(personId, asking.id))) return TRY_AGAIN
  const admin = createAdminClient()
  const gone = await admin.from('password_resets').delete().eq('owner_id', personId)
  if (gone.error) return TRY_AGAIN
  const { token, token_hash } = newInvitation()
  const { error } = await admin.from('password_resets').insert({ owner_id: personId, token_hash })
  if (error) return TRY_AGAIN
  return { ok: true, data: { token } }
}
