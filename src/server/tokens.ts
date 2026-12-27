'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { newToken } from '@/lib/mcp/token'
import { createClient } from '@/lib/supabase/server'
import { currentPerson, isAppOwner } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

const nameInput = z.string().trim().min(1, 'Give it a name first.').max(100, 'This name is too long.')

/** Gives back the token itself. Nobody can ask for it a second time. */
export async function makeToken(input: string): Promise<Result<string>> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  if (!(await isAppOwner())) return no('Only the owner can let Claude in.')
  const name = nameInput.safeParse(input)
  if (!name.success) return no(name.error.issues[0]!.message)
  const { token, row } = newToken()
  const supabase = await createClient()
  const { error } = await supabase.from('mcp_tokens').insert({ owner_id: person.id, name: name.data, ...row })
  if (error) return TRY_AGAIN
  revalidatePath('/settings')
  return { ok: true, data: token }
}

/** From the next request on. A token that is revoked stays so. */
export async function revokeToken(id: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = z.uuid().safeParse(id)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await createClient()
  const { error } = await supabase
    .from('mcp_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', wanted.data)
    .eq('owner_id', person.id)
    .is('revoked_at', null)
  if (error) return TRY_AGAIN
  revalidatePath('/settings')
  return { ok: true, data: undefined }
}
