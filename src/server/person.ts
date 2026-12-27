import 'server-only'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

export interface Person {
  id: string
  email: string
}

/** The signed-in person, or null. The token is verified, not just read. */
export const currentPerson = cache(async (): Promise<Person | null> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  return data ? { id: data.claims.sub, email: data.claims.email ?? '' } : null
})

/** For pages: every one calls this itself, because a layout doesn't run again when moving between pages. */
export async function requirePerson(): Promise<Person> {
  return (await currentPerson()) ?? redirect('/login')
}

/**
 * Whether the app is theirs. Invited people have an account too, but can't make or upload anything. The database refuses
 * them by itself; this is for what to show, and for what the server does with its own keys.
 */
export const isAppOwner = cache(async (): Promise<boolean> => {
  const person = await currentPerson()
  if (!person) return false
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('user_settings')
    .select('is_owner')
    .eq('owner_id', person.id)
    .maybeSingle()
  if (error) throw error
  return data?.is_owner ?? false
})

export interface Settings {
  /** Null until the browser has told us. */
  timeZone: string | null
  speed: number
  /** Off until the person turns it on. */
  pauseWhileTyping: boolean
  /** Of real time, from Monday to Sunday. */
  weeklyGoalMinutes: number
}

/** The same as in the database, for someone who has no row there yet. */
const USUAL_GOAL = 90

/** The signed-in person's settings, or the usual ones for someone who never changed any. */
export const currentSettings = cache(async (): Promise<Settings> => {
  const person = await currentPerson()
  if (!person) return { timeZone: null, speed: 1, pauseWhileTyping: false, weeklyGoalMinutes: USUAL_GOAL }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('user_settings')
    .select('timezone, playback_speed, pause_while_typing, weekly_goal_minutes')
    .eq('owner_id', person.id)
    .maybeSingle()
  if (error) throw error
  return {
    timeZone: data?.timezone ?? null,
    speed: data?.playback_speed ?? 1,
    pauseWhileTyping: data?.pause_while_typing ?? false,
    weeklyGoalMinutes: data?.weekly_goal_minutes ?? USUAL_GOAL,
  }
})
