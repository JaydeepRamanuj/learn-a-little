import { admin, must } from '../db/helpers'
import { direction } from './vectors'

/** Gives an episode a transcript whose lines are ready for questions, each so many degrees from the question. */
export async function readyForQuestions(
  ownerId: string,
  episodeId: string,
  pieces: [start: number, degrees: number, text: string][],
) {
  must(
    await admin.rpc('replace_transcript', {
      p_owner_id: ownerId,
      p_episode_id: episodeId,
      p_segments: pieces.map(([start, , text]) => ({ start_seconds: start, end_seconds: start + 1, text })),
    }),
  )
  const { created_at } = must(
    await admin.from('transcript_segments').select('created_at').eq('episode_id', episodeId).limit(1).single(),
  )
  must(
    await admin.rpc('replace_chunks', {
      p_owner_id: ownerId,
      p_episode_id: episodeId,
      p_transcript_at: created_at,
      p_chunks: pieces.map(([start, degrees, text]) => ({
        start_seconds: start,
        end_seconds: start + 1,
        text,
        embedding: direction(degrees),
      })),
    }),
  )
}
