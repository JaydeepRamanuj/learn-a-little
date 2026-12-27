'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { isTimeZone } from '@/lib/progress/day'
import { GOAL } from '@/lib/progress/week'
import { createClient } from '@/lib/supabase/server'
import { currentPerson } from './person'
import { no, SIGNED_OUT, TRY_AGAIN, type Result } from './result'

/** Null when that failed. The row may not be there yet, and changing one that isn't there looks like success. An upsert can't be used: it would need the right to change whose row it is. */
async function clientWithRow(ownerId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('user_settings')
    .upsert({ owner_id: ownerId }, { ignoreDuplicates: true, onConflict: 'owner_id' })
  return error ? null : supabase
}

const speed = z.literal([0.75, 1, 1.25, 1.5, 1.75, 2])

/** Doesn't render the page again: the player already plays at this speed. */
export async function saveSpeed(input: number): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = speed.safeParse(input)
  if (!wanted.success) return no("This speed can't be used.")
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const { error } = await supabase
    .from('user_settings')
    .update({ playback_speed: wanted.data })
    .eq('owner_id', person.id)
  return error ? TRY_AGAIN : { ok: true, data: undefined }
}

export async function savePauseWhileTyping(input: boolean): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = z.boolean().safeParse(input)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const { error } = await supabase
    .from('user_settings')
    .update({ pause_while_typing: wanted.data })
    .eq('owner_id', person.id)
  if (error) return TRY_AGAIN
  revalidatePath('/settings')
  return { ok: true, data: undefined }
}

const goal = z.number().min(GOAL.min).max(GOAL.max).multipleOf(GOAL.step)

export async function saveWeeklyGoal(input: number): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = goal.safeParse(input)
  if (!wanted.success) return no("This goal can't be used.")
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const { error } = await supabase
    .from('user_settings')
    .update({ weekly_goal_minutes: wanted.data })
    .eq('owner_id', person.id)
  if (error) return TRY_AGAIN
  revalidatePath('/settings')
  return { ok: true, data: undefined }
}

const timeZone = z.string().min(1).max(64).refine(isTimeZone)

/** From then on. Days that were counted before stay as they were. */
export async function saveTimeZone(input: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = timeZone.safeParse(input)
  if (!wanted.success) return no("This time zone isn't known.")
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const { error } = await supabase.from('user_settings').update({ timezone: wanted.data }).eq('owner_id', person.id)
  if (error) return TRY_AGAIN
  revalidatePath('/settings')
  return { ok: true, data: undefined }
}

/** Keeps what the browser says only while nothing is known, so that a journey doesn't move someone's days. */
export async function noticeTimeZone(input: string): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = timeZone.safeParse(input)
  if (!wanted.success) return no("This time zone isn't known.")
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const { error } = await supabase
    .from('user_settings')
    .update({ timezone: wanted.data })
    .eq('owner_id', person.id)
    .is('timezone', null)
  return error ? TRY_AGAIN : { ok: true, data: undefined }
}
