import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { processDueDeletions } from './uploads'

/** Supabase pauses a free project that nothing asks anything of for a week. These count rows of everyone, and only that. */
async function keepAwake() {
  const admin = createAdminClient()
  const count = async (table: 'series' | 'episodes' | 'progress') => {
    const { count, error } = await admin.from(table).select('*', { count: 'exact', head: true })
    if (error) throw new Error(`${table} couldn't be counted: ${error.message || 'no reason given'}`)
    return count ?? 0
  }
  // One after the other: several small questions are the point.
  return { series: await count('series'), episodes: await count('episodes'), progress: await count('progress') }
}

/** Every step runs, whatever happened to the ones before it. The slowest is last, in case time runs out. */
export async function runDaily() {
  const steps = { awake: keepAwake, deletions: () => processDueDeletions() }
  const results: Record<string, unknown> = {}
  let ok = true
  for (const [name, step] of Object.entries(steps)) {
    try {
      results[name] = await step()
    } catch (error) {
      ok = false
      results[name] = 'failed'
      console.error(`Daily job, ${name}:`, (error as { message?: string } | null)?.message ?? 'Unknown problem')
    }
  }
  return { ok, ...results }
}
