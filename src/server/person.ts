import 'server-only'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

export interface Person {
  id: string
}

/** The signed-in person, or null. The token is verified, not just read. */
export const currentPerson = cache(async (): Promise<Person | null> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  return data ? { id: data.claims.sub } : null
})

/** For pages: every one calls this itself, because a layout doesn't run again when moving between pages. */
export async function requirePerson(): Promise<Person> {
  return (await currentPerson()) ?? redirect('/login')
}
