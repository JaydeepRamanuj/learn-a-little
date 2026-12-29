import 'server-only'
import type { Segment } from '@/lib/transcript/segments'
import { createClient } from '@/lib/supabase/server'
import { no, type Result } from './result'
import { transcriptLines } from './transcript-rows'

/**
 * What is said in an episode, in order. Empty when there is no transcript, or the episode isn't theirs to see. Never
 * throws: the page doesn't wait for it, and works without.
 */
export async function getTranscript(episodeId: string): Promise<Result<Segment[]>> {
  try {
    return { ok: true, data: await transcriptLines(await createClient(), episodeId) }
  } catch (error) {
    console.error('The transcript could not be read', error)
    return no("The transcript didn't load. Try again in a moment.")
  }
}
