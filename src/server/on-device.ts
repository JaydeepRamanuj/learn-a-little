import 'server-only'
import { z } from 'zod'
import { MOST_AT_ONCE, type DeviceCopy } from '@/lib/offline/copy'
import { picturesOf } from './capture'
import type { Person } from './person'
import { getTranscript } from './transcript'
import { getEpisode } from './watch'

/**
 * Whether the signed-in person is the one this comes from. A device can hold what someone wrote before somebody else
 * signed in on it. Such a request says whose it is.
 */
export function askedFor(request: Request, person: Person): boolean {
  const asked = new URL(request.url).searchParams.get('person')
  return asked === null || asked === person.id
}

const ids = z.array(z.uuid()).min(1).max(MOST_AT_ONCE)

/** The episodes in the address, or null when they make no sense. */
export function episodeIds(request: Request): string[] | null {
  return ids.safeParse(new URL(request.url).searchParams.get('episodes')?.split(',')).data ?? null
}

/** An episode as a device keeps it. Null when it isn't there, or isn't theirs to see. */
export async function deviceCopy(id: string): Promise<DeviceCopy | null> {
  const episode = await getEpisode(id)
  if (!episode) return null
  const { title, kind, duration, number, count, series, isOwn, position, finished, recordedAt, lastRecap } = episode
  const { captured, parts, posterUrl } = episode
  const lines = await getTranscript(id)
  return {
    ...{ id, title, kind, duration, number, count, series, isOwn, position, finished, recordedAt, lastRecap },
    // Without the notes the owner shows them: those aren't theirs to keep.
    ...{ captured, parts, posterUrl, pictures: picturesOf(captured) },
    transcript: lines.ok ? lines.data : null,
  }
}
