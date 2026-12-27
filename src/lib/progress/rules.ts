export interface Watched {
  id: string
  duration: number
  position: number
  finished: boolean
  /** When it was last watched, as the database writes it, or null. */
  recordedAt: string | null
}

const time = (episode: Watched) => (episode.recordedAt ? Date.parse(episode.recordedAt) : 0)
const latest = <T extends Watched>(episodes: T[]) =>
  episodes.reduce<T | undefined>((best, one) => (time(one) > (best ? time(best) : 0) ? one : best), undefined)

/** Where to go on in one series: the episode watched last, or the next unfinished one after it. */
function unfinishedIn<T extends Watched>(episodes: T[]): T | undefined {
  const last = latest(episodes)
  if (last && !last.finished) return last
  const from = last ? episodes.indexOf(last) + 1 : 0
  return [...episodes.slice(from), ...episodes.slice(0, from)].find((episode) => !episode.finished)
}

/** The same, for the button on a series page. A finished series starts again. */
export const nextInSeries = <T extends Watched>(episodes: T[]): T | undefined => unfinishedIn(episodes) ?? episodes[0]

/**
 * The one episode to offer first. The series watched last goes on until it is finished; then the one before it. What
 * was never watched comes last.
 */
export function continueWatching<S extends { episodes: Watched[] }>(
  all: S[],
): { series: S; episode: S['episodes'][number]; number: number } | undefined {
  const lastWatched = (series: S) => {
    const last = latest(series.episodes)
    return last ? time(last) : 0
  }
  for (const series of all.toSorted((a, b) => lastWatched(b) - lastWatched(a))) {
    const episode: S['episodes'][number] | undefined = unfinishedIn(series.episodes)
    if (episode) return { series, episode, number: series.episodes.indexOf(episode) + 1 }
  }
}

/** From 0 to 1, or null for a series without episodes. */
export function seriesProgress(episodes: Watched[]): number | null {
  const total = episodes.reduce((sum, { duration }) => sum + duration, 0)
  if (!total) return null
  const covered = episodes.reduce(
    (sum, { duration, position, finished }) => sum + (finished ? duration : Math.min(position, duration)),
    0,
  )
  return covered / total
}

/** Closer to the end than this, opening an episode would end it at once. */
const NEAR_END = 1

/** The latest moment to go to. At the very end an episode would only be over. */
export const beforeEnd = (seconds: number, duration: number) => Math.min(seconds, Math.max(duration - NEAR_END, 0))

/** Where an episode opens. `t` is what the address asks for. */
export function startAt({
  t,
  position,
  finished,
  duration,
}: {
  t?: string | string[]
  position: number
  finished: boolean
  duration: number
}): number {
  const asked = typeof t === 'string' && t.trim() ? Number(t) : NaN
  const latestStart = Math.max(duration - NEAR_END, 0)
  if (Number.isFinite(asked) && asked >= 0) return beforeEnd(asked, duration)
  return finished || position > latestStart ? 0 : position
}
