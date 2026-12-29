import 'server-only'
import { z } from 'zod'
import { storage, type StorageUsage } from '@/lib/storage'
import { createClient } from '@/lib/supabase/server'
import { currentPerson, isAppOwner } from './person'

const HOUR = 3_600_000
const KEEP = 6 * HOUR
/** The provider counts about once a day, so its report doesn't know the newest files. */
const BEHIND = 24 * HOUR

/** Less than the page waits before an upload, so that it still gets the last report. */
const PATIENCE = 3000

const amount = z.number().min(0)
const kept = z.object({
  creditsUsed: amount,
  creditsLimit: amount,
  storageCredits: amount,
  bandwidthCredits: amount,
  storageBytes: amount,
  bandwidthBytes: amount,
}) satisfies z.ZodType<StorageUsage>

export interface StorageReport {
  usage: StorageUsage
  fetchedAt: Date
  /** The provider didn't answer, so this is what it said last time. */
  old: boolean
}

/** An error once it takes too long. */
async function within<T>(milliseconds: number, answer: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('no answer in time')), milliseconds)
  })
  return Promise.race([answer, late]).finally(() => clearTimeout(timer))
}

/** How much of the storage plan is used. Asked for at most every six hours. Null when nothing is known, and for
 * people who were invited: it is the owner's account. */
export async function storageReport(now = new Date(), patience = PATIENCE): Promise<StorageReport | null> {
  const person = await currentPerson()
  if (!person || !(await isAppOwner())) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('storage_usage')
    .select('payload, fetched_at')
    .eq('owner_id', person.id)
    .maybeSingle()
  if (error) throw error
  const payload = kept.safeParse(data?.payload)
  const last = data && payload.success ? { usage: payload.data, fetchedAt: new Date(data.fetched_at) } : null
  const age = last ? now.getTime() - last.fetchedAt.getTime() : Infinity
  if (last && age >= 0 && age < KEEP) return { ...last, old: false }

  let usage: StorageUsage
  try {
    // With nothing to fall back on, it's worth the wait.
    usage = await (last ? within(patience, storage.usage()) : storage.usage())
  } catch (problem) {
    console.error('Storage report:', problem instanceof Error ? problem.message : problem)
    return last && { ...last, old: true }
  }
  const saved = await supabase
    .from('storage_usage')
    .upsert({ owner_id: person.id, payload: { ...usage }, fetched_at: now.toISOString() })
  // Then it is asked for again next time.
  if (saved.error) console.error('Storage report not kept:', saved.error.message)
  return { usage, fetchedAt: now, old: false }
}

export interface StorageRoom {
  usage: StorageUsage
  /** Added since a day before the report, so perhaps not in it. Counting some twice only warns a little early. */
  recentBytes: number
}

/** For the warning before an upload. */
export async function storageRoom(now = new Date()): Promise<StorageRoom | null> {
  const report = await storageReport(now)
  const person = await currentPerson()
  if (!report || !person) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('episode_parts')
    .select('bytes')
    .eq('owner_id', person.id)
    .gt('created_at', new Date(report.fetchedAt.getTime() - BEHIND).toISOString())
  if (error) throw error
  return { usage: report.usage, recentBytes: data.reduce((sum, part) => sum + part.bytes, 0) }
}
