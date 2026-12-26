import 'server-only'
import { z } from 'zod'
import { dayIn } from '@/lib/progress/day'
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
})

/** False when there is no such episode for this person. Sending the same again after a failure is safe. */
export async function recordProgress(input: z.output<typeof progressInput>): Promise<boolean> {
  const supabase = await createClient()
  const recordedAt = new Date(Math.max(Date.now() - input.age, 0))
  const { error } = await supabase.rpc('save_progress', {
    p_episode_id: input.episodeId,
    p_position: input.position,
    p_recorded_at: recordedAt.toISOString(),
    p_complete: input.complete,
  })
  if (error?.code === '42501') return false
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
  return true
}
