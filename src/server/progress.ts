import 'server-only'
import { z } from 'zod'
import { dayIn } from '@/lib/progress/day'
import type { Place } from '@/lib/progress/saver'
import { createClient } from '@/lib/supabase/server'
import { currentSettings } from './person'

const DAY_SECONDS = 86_400

export const progressInput = z.object({
  episodeId: z.uuid(),
  position: z.number().min(0),
  /** Milliseconds since the person was there. See `Save` in src/lib/progress/saver.ts. */
  age: z.number().min(0),
  watched: z.number().min(0).max(DAY_SECONDS),
  complete: z.boolean().optional(),
  tab: z.uuid().optional(),
  known: z.iso.datetime({ offset: true }).nullish(),
})

/**
 * `missing` when there is no such episode for this person. A place when they have watched on elsewhere: then that one is
 * kept. Sending the same again after a failure is safe.
 */
export async function recordProgress(
  input: z.output<typeof progressInput>,
  arrivedAt: number,
): Promise<'saved' | 'missing' | Place> {
  const supabase = await createClient()
  const recordedAt = new Date(Math.max(arrivedAt - input.age, 0))
  const { data, error } = await supabase.rpc('save_progress', {
    p_episode_id: input.episodeId,
    p_position: input.position,
    p_recorded_at: recordedAt.toISOString(),
    p_complete: input.complete,
    p_tab: input.tab,
    p_known: input.known ?? undefined,
  })
  if (error?.code === '42501') return 'missing'
  if (error) throw error
  if (input.watched > 0) {
    // Second, because this one adds up: after a failure both are sent again.
    const { timeZone } = await currentSettings()
    const { error: problem } = await supabase.rpc('log_watch', {
      p_episode_id: input.episodeId,
      p_day: dayIn(timeZone, recordedAt),
      p_seconds: input.watched,
    })
    if (problem) throw problem
  }
  const newer = data[0]
  return newer ? { position: newer.position_seconds, finished: newer.finished, recordedAt: newer.recorded_at } : 'saved'
}
