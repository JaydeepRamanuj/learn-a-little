'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { isTimeZone } from '@/lib/progress/day'
import { GOAL } from '@/lib/progress/week'
import { LANGUAGES, PREFS_COOKIE, SIZES, type Prefs } from '@/lib/prefs'
import { PHOTO } from '@/lib/shrink-photo'
import { createClient } from '@/lib/supabase/server'
import { currentPerson, currentSettings } from './person'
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

/** The player already plays at this speed; Settings is drawn again, to show what was chosen. */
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
  if (error) return TRY_AGAIN
  revalidatePath('/settings')
  return { ok: true, data: undefined }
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

const prefs = z
  .strictObject({
    language: z.enum(LANGUAGES),
    textSize: z.enum(SIZES),
    controlSize: z.enum(SIZES),
    iconLabels: z.boolean(),
    highContrast: z.boolean(),
    simpleView: z.boolean(),
    captions: z.boolean(),
    readAloud: z.boolean(),
    keepScreenOn: z.boolean(),
    lessMotion: z.boolean(),
  })
  .partial()
  .refine((change) => Object.keys(change).length > 0)

/** Keeps a choice about how the app looks and behaves, and mirrors all of them in the browser's cookie. */
export async function savePrefs(change: Partial<Prefs>): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = prefs.safeParse(change)
  if (!wanted.success) return TRY_AGAIN
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const c = wanted.data
  // What is left undefined isn't sent, so it stays as it is.
  const { error } = await supabase
    .from('user_settings')
    .update({
      language: c.language,
      text_size: c.textSize,
      control_size: c.controlSize,
      icon_labels: c.iconLabels,
      high_contrast: c.highContrast,
      simple_view: c.simpleView,
      captions: c.captions,
      read_aloud: c.readAloud,
      keep_screen_on: c.keepScreenOn,
      less_motion: c.lessMotion,
    })
    .eq('owner_id', person.id)
  if (error) return TRY_AGAIN
  const all = await currentSettings()
  // Not encoded here: setting a cookie encodes it.
  // Readable by the page's own script, which applies it before the first paint. It holds nothing private.
  ;(await cookies()).set(PREFS_COOKIE, JSON.stringify(all.prefs), { path: '/', maxAge: 31_536_000, sameSite: 'lax' })
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}

const profile = z
  .strictObject({
    displayName: z.string().trim().max(80),
    avatar: z
      .string()
      .max(PHOTO.longest)
      .regex(/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/)
      .nullable(),
  })
  .partial()
  .refine((change) => Object.keys(change).length > 0)

/** The name and picture shown at the top of every page. */
export async function saveProfile(change: { displayName?: string; avatar?: string | null }): Promise<Result> {
  const person = await currentPerson()
  if (!person) return SIGNED_OUT
  const wanted = profile.safeParse(change)
  if (!wanted.success) return no("This name or picture can't be used.")
  const supabase = await clientWithRow(person.id)
  if (!supabase) return TRY_AGAIN
  const { error } = await supabase
    .from('user_settings')
    .update({ display_name: wanted.data.displayName, avatar: wanted.data.avatar })
    .eq('owner_id', person.id)
  if (error) return TRY_AGAIN
  revalidatePath('/', 'layout')
  return { ok: true, data: undefined }
}
