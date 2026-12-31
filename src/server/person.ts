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

/**
 * Whether the account of whoever is signed in may still be used. A disabled one keeps a valid token for a while; the
 * database gives it nothing, and this is for the server's own key and for what to show. False when signed out.
 */
export const isActive = cache(async (): Promise<boolean> => {
  if (!(await currentPerson())) return false
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('is_active')
  if (error) throw error
  return data
})

/** Whether Ask may go to Google for them: the admin, and those the admin switched it on for. */
export const mayAsk = cache(async (): Promise<boolean> => {
  if (!(await currentPerson())) return false
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('may_ask')
  if (error) throw error
  return data
})

/**
 * For pages: every one calls this itself, because a layout doesn't run again when moving between pages. A disabled
 * account is signed out, by a route, because a page can't change cookies.
 */
export async function requirePerson(): Promise<Person> {
  const person = (await currentPerson()) ?? redirect('/login')
  if (!(await isActive())) redirect('/signed-out')
  return person
}

/**
 * Whether they are the admin, who runs the app: invite codes, people, the storage meter, invitations by email and the
 * laptop commands. Everyone has a library of their own; this is not about that. The database asks `is_app_owner()` itself.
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

/** The signed-in person's own username. */
export const currentUsername = cache(async (): Promise<string> => {
  const person = await currentPerson()
  if (!person) return ''
  const supabase = await createClient()
  const { data, error } = await supabase.from('profiles').select('username').eq('owner_id', person.id).maybeSingle()
  if (error) throw error
  return data?.username ?? ''
})
