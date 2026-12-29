import { mkdtempSync, rmSync } from 'node:fs'
import { readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AssetNotFoundError, storage } from '@/lib/storage'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatTime } from '@/lib/timeline'
import type { Segment } from '@/lib/transcript/segments'
import { readSubtitles } from '@/lib/transcript/subtitles'
import { linesFrom, type Word } from '@/lib/transcript/words'
import { FileProblem, probe, takeSound } from '../ingest/ffmpeg'
import { loadState } from '../ingest/state'
import { Stop } from '../stop'
import type { Hearing } from './gemini'

export interface TranscribeOptions {
  ownerId: string
  seriesId: string
  /** From 1, as the app counts. All of them when left out. */
  episode?: number
  force?: boolean
  /** An SRT or VTT file to use instead of listening. */
  subtitles?: string
  /** Where the videos were added from. Saves fetching them from storage. */
  folder?: string
  /** Turns a recording into words. */
  hear?: (hearing: Pick<Hearing, 'path' | 'signal' | 'busy'>) => Promise<Word[]>
  /** Makes a new transcript ready for questions, and says in how many pieces. */
  prepare?: (episodeId: string, busy: (what: string) => void) => Promise<number>
  signal?: AbortSignal
  say: (line: string) => void
  progress?: (text: string) => void
}
export type Outcome = 'done' | 'skipped' | 'failed'

/** Subtitles often end a little after the video does. More than this, and they are for another one. */
const PAST_THE_END = 5
const SAMPLES = 5

/** Gives the episodes of a series a transcript. One that has one is left alone. */
export async function transcribe(options: TranscribeOptions): Promise<Outcome[]> {
  const { ownerId, seriesId, signal, say } = options
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('episodes')
    .select(
      'id, title, duration_seconds, episode_parts (storage_id, duration_seconds, part_index), transcript_segments (id)',
    )
    .eq('series_id', seriesId)
    .eq('owner_id', ownerId)
    .order('position')
    .order('part_index', { referencedTable: 'episode_parts' })
    .limit(1, { referencedTable: 'transcript_segments' })
  if (error) throw new Stop(`Couldn't read the episodes: ${error.message}`)
  if (!data.length) throw new Stop('This series has no episodes yet.')
  const all = data.map((episode, index) => ({ ...episode, number: index + 1 }))
  const chosen = options.episode === undefined ? all : all.filter((one) => one.number === options.episode)
  if (!chosen.length) throw new Stop(`This series has no episode ${options.episode}. It has ${all.length}.`)
  if (options.subtitles && chosen.length > 1)
    throw new Stop('One file is for one episode. Say which with --episode <number>.')

  const temporary = mkdtempSync(join(tmpdir(), 'learn-a-little-'))
  // Not left to `finally`: after Ctrl-C the process ends at once.
  const clear = () => rmSync(temporary, { recursive: true, force: true, maxRetries: 5 })
  signal?.addEventListener('abort', clear, { once: true })
  try {
    const originals = await originalsIn(options.folder)
    const outcomes: Outcome[] = []
    let { prepare } = options
    for (const episode of chosen) {
      signal?.throwIfAborted()
      const name = `${episode.number}. ${episode.title}`
      if (episode.transcript_segments.length && !options.force) {
        say(`${name}: skipped, it has a transcript. --force makes it again`)
        outcomes.push('skipped')
        continue
      }
      try {
        const lines = options.subtitles
          ? await linesOf(options.subtitles)
          : await listen(options, episode, originals.get(episode.id), temporary, (what) =>
              options.progress?.(`${name}: ${what}`),
            )
        const segments = within(lines, episode.duration_seconds)
        const { error: problem } = await admin.rpc('replace_transcript', {
          p_owner_id: ownerId,
          p_episode_id: episode.id,
          p_segments: segments.map(({ start, end, text }) => ({ start_seconds: start, end_seconds: end, text })),
        })
        if (problem) throw new FileProblem(`It couldn't be saved: ${problem.message}`)
        say(`${name}: ${segments.length} ${segments.length === 1 ? 'line' : 'lines'}. Compare some with the video:`)
        for (const { start, text } of spread(segments, SAMPLES)) say(`  ${formatTime(start).padStart(7)}  ${text}`)
        outcomes.push('done')
        // The transcript is saved, so what goes wrong from here on doesn't undo it.
        await prepare?.(episode.id, (what) => options.progress?.(`${name}: ${what}`)).catch((error: unknown) => {
          signal?.throwIfAborted()
          // A limit or a refused key: the next episode would only wait for the same.
          if (error instanceof Stop) prepare = undefined
          say(`  Not ready for questions yet. ${explain(error)}\n  Later: pnpm embed with the same --series`)
        })
      } catch (error) {
        signal?.throwIfAborted()
        if (error instanceof Stop) throw error
        say(`${name}: failed. ${explain(error)}`)
        outcomes.push('failed')
      }
    }
    return outcomes
  } finally {
    signal?.removeEventListener('abort', clear)
    clear()
  }
}

/** Files that `pnpm ingest` added from this folder, by episode. Read only. */
async function originalsIn(folder: string | undefined): Promise<Map<string, string>> {
  if (!folder) return new Map()
  const { state } = await loadState(folder)
  const found = await Promise.all(
    Object.entries(state.files).map(async ([name, { episodeId, size }]) => {
      const path = join(folder, name)
      const same = await stat(path).then(
        (file) => file.size === size,
        () => false,
      )
      return episodeId && same ? ([[episodeId, path]] as const) : []
    }),
  )
  return new Map(found.flat())
}

async function linesOf(path: string): Promise<Segment[]> {
  const lines = readSubtitles(await readFile(path, 'utf8'))
  if (!lines.length) throw new FileProblem('There are no lines with times in this file. Is it an SRT or VTT file?')
  return lines
}

interface Episode {
  duration_seconds: number
  episode_parts: { storage_id: string; duration_seconds: number }[]
}

async function listen(
  { hear, signal }: TranscribeOptions,
  episode: Episode,
  original: string | undefined,
  folder: string,
  busy: (what: string) => void,
): Promise<Segment[]> {
  if (!hear) throw new Stop('Listening needs GEMINI_API_KEY. Or give a file with --srt. See docs/guides/transcribe.md')
  const files: { path: string; seconds: number }[] = []
  let sound: string | undefined
  try {
    if (original) files.push({ path: original, seconds: episode.duration_seconds })
    else
      for (const [index, part] of episode.episode_parts.entries()) {
        busy(`fetching it${episode.episode_parts.length > 1 ? `, part ${index + 1}` : ''}`)
        const path = join(folder, `part-${index}`)
        files.push({ path, seconds: part.duration_seconds })
        await storage.downloadFile({ storageId: part.storage_id, path, signal })
      }
    for (const { path } of files) if (!(await probe(path, signal)).hasSound) throw new FileProblem('It has no sound.')
    busy('taking the sound out')
    sound = await takeSound(files, folder, signal)
    return linesFrom(await hear({ path: sound, signal, busy }))
  } finally {
    // An hour of video each, so not all of them at once.
    if (!signal?.aborted) {
      if (!original) await Promise.all(files.map(({ path }) => rm(path, { force: true })))
      if (sound) await rm(sound, { force: true })
    }
  }
}

/** Refuses lines that can't belong to an episode of this length, and keeps the rest inside it. */
function within(lines: Segment[], duration: number): Segment[] {
  const last = Math.max(...lines.map((line) => line.start), 0)
  if (last > duration + PAST_THE_END)
    throw new FileProblem(
      `The lines go on to ${formatTime(last)}, but the episode ends at ${formatTime(duration)}. Are they for another one?`,
    )
  if (!lines.length) throw new FileProblem('No words were heard in it.')
  return lines.map(({ start, end, text }) => ({ start: Math.min(start, duration), end: Math.min(end, duration), text }))
}

/** Some of them, from the beginning to the end: a time that drifts shows at the end. */
function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items
  return Array.from({ length: count }, (_, index) => items[Math.round((index * (items.length - 1)) / (count - 1))]!)
}

function explain(error: unknown): string {
  if (error instanceof FileProblem || error instanceof Stop) return error.message
  if (error instanceof AssetNotFoundError) return "Its file isn't in storage any more."
  if (error instanceof TypeError && error.message === 'fetch failed')
    return 'The connection was lost. Run the same command again.'
  const { message } = error as { message?: unknown }
  return typeof message === 'string' && message ? message : 'Something went wrong. Run the same command again.'
}
