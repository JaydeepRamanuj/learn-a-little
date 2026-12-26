import { rmSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FileTooLargeError, storage, UnsupportedTypeError, type AssetInfo, type AssetKind } from '@/lib/storage'
import { contentTypeOf } from '@/lib/storage/formats'
import { createAdminClient } from '@/lib/supabase/admin'
import { titleFrom } from '@/lib/uploads/files'
import { confirmUpload, createUpload } from '@/server/uploads'
import { FileProblem, probe, shrink, split, takePicture, type Probed } from './ffmpeg'
import { mediaIn, partLengths, stepsFor, stillGood, type Row } from './plan'
import { loadState, saveState, type FileRecord } from './state'

/** Under what storage accepts, because sizes are counted in different ways. */
export const MOST_BYTES = 95_000_000

export interface IngestOptions {
  folder: string
  ownerId: string
  /** Null only in a dry run, for a series that would be made. */
  seriesId: string | null
  dryRun?: boolean
  signal?: AbortSignal
  say: (line: string) => void
  /** What it is busy with right now, for a line that replaces itself. */
  progress?: (text: string) => void
  /** Smaller in tests. */
  limit?: number
  /** Seconds. */
  firstPart?: number
  shortestPart?: number
}

/** Adds every video and recording in a folder to a series. What was added before is left alone. */
export async function ingest(options: IngestOptions): Promise<Row[]> {
  const { folder, signal, say, dryRun } = options
  const { media, others } = mediaIn(await filesIn(folder))
  if (others.length) say(`Not a video or recording this app plays, so left out: ${others.join(', ')}`)
  const { state, damaged } = await loadState(folder)
  if (damaged) say('The notes of earlier runs were damaged. Going by titles and lengths instead.')

  const temporary = await mkdtemp(join(tmpdir(), 'learn-a-little-'))
  // Not left to `finally`: after Ctrl-C the process ends at once.
  const clear = () => rmSync(temporary, { recursive: true, force: true, maxRetries: 5 })
  signal?.addEventListener('abort', clear, { once: true })
  try {
    // Fails now, and not after an hour of work, when the folder can't be written to.
    if (!dryRun) await saveState(folder, state)
    const run = new Run(options, media, state.files, () => saveState(folder, state), temporary)
    const rows: Row[] = []
    for (const [index, name] of media.entries()) {
      signal?.throwIfAborted()
      const row = await run.add(name, `${index + 1} of ${media.length}: ${name}`)
      rows.push(row)
      say(`${index + 1} of ${media.length}: ${name}: ${row.result}${row.note && `, ${row.note}`}`)
    }
    return rows
  } finally {
    signal?.removeEventListener('abort', clear)
    clear()
  }
}

async function filesIn(folder: string) {
  const names = await readdir(folder)
  const files = await Promise.all(
    names.map((name) =>
      stat(join(folder, name)).then(
        (found) => found.isFile(),
        () => false,
      ),
    ),
  )
  return names.filter((_, i) => files[i])
}

/** The same name, however the system writes its accents. */
const keyOf = (name: string) => name.normalize('NFC')

class Run {
  private readonly admin = createAdminClient()
  private readonly limit: number
  private readonly lengths: number[]
  private readonly shortest: number
  /** Episodes that belong to a file already. Two files can have the same title and length. */
  private readonly taken: Set<string>

  constructor(
    private readonly options: IngestOptions,
    private readonly names: string[],
    private readonly records: Record<string, FileRecord>,
    private readonly save: () => Promise<void>,
    private readonly temporary: string,
  ) {
    this.limit = options.limit ?? MOST_BYTES
    this.shortest = options.shortestPart ?? 30
    this.lengths = partLengths(options.firstPart ?? 600, this.shortest)
    this.taken = new Set(Object.values(records).flatMap((record) => record.episodeId ?? []))
  }

  async add(name: string, label: string): Promise<Row> {
    const folder = join(this.temporary, 'file')
    try {
      await mkdir(folder)
      return { name, ...(await this.addFile(name, folder, (what) => this.options.progress?.(`${label}: ${what}`))) }
    } catch (error) {
      this.options.signal?.throwIfAborted()
      return { name, result: 'failed', note: explain(error) }
    } finally {
      if (!this.options.signal?.aborted) await rm(folder, { recursive: true, force: true })
    }
  }

  private async addFile(name: string, folder: string, busy: (what: string) => void): Promise<Omit<Row, 'name'>> {
    const { ownerId, seriesId, signal, dryRun } = this.options
    const path = join(this.options.folder, name)
    const { size, mtimeMs } = await stat(path)
    const modified = Math.floor(mtimeMs)
    const earlier = this.records[keyOf(name)]
    const known =
      earlier?.size === size && earlier.modified === modified && earlier.seriesId === seriesId ? earlier : undefined
    const title = titleFrom(name)

    if (known && (await this.isThere(known))) return { result: 'skipped', note: 'already there' }
    const probed = await probe(path, signal)
    const same = await this.findSame(title, probed.seconds)
    if (same && seriesId) {
      this.taken.add(same)
      if (!dryRun) await this.remember(name, { size, modified, seriesId, parts: [], episodeId: same })
      return { result: 'skipped', note: 'already there, going by its title and length' }
    }
    const { kind, convert } = stepsFor({ name, ...probed }, this.limit)
    if (dryRun || !seriesId)
      return {
        result: 'planned',
        note: convert
          ? `${megabytes(size)}: would be made smaller, and split if that isn't enough`
          : `${megabytes(size)}: would be uploaded as it is`,
      }

    const parts = convert ? await this.prepare(path, folder, kind, probed, busy) : [{ path, ...probed }]
    const record: FileRecord = { size, modified, seriesId, parts: stillGood(known?.parts ?? [], parts) }
    await this.remember(name, record)
    const stored: AssetInfo[] = []
    for (const [index, part] of parts.entries()) {
      signal?.throwIfAborted()
      const sent = record.parts[index]
      // After a day an unused file may be gone, and can't be used any more.
      const before = sent && (await confirmUpload(ownerId, sent.storageId, kind))
      if (before?.ok) {
        stored.push(before.data)
        continue
      }
      busy(parts.length > 1 ? `uploading part ${index + 1} of ${parts.length}` : 'uploading')
      const asset = await this.send(part.path, kind)
      stored.push(asset)
      record.parts[index] = { storageId: asset.storageId, bytes: part.bytes, seconds: part.seconds }
      await this.save()
    }

    // An episode without a picture is better than no episode.
    const picture =
      kind === 'video'
        ? await takePicture(path, folder, probed.seconds, signal)
            .then((file) => this.send(file, 'image'))
            .catch(() => null)
        : null
    signal?.throwIfAborted()
    record.episodeId = await this.createEpisode(title, kind, stored, picture)
    this.taken.add(record.episodeId)
    await this.save()
    await this.putInPlace(name, record.episodeId)
    const count = parts.length > 1 ? `, in ${parts.length} parts` : ''
    return { result: 'uploaded', note: convert ? `made smaller${count}` : '' }
  }

  private async remember(name: string, record: FileRecord) {
    this.records[keyOf(name)] = record
    await this.save()
  }

  /** Whether the episode of an earlier run still exists. It may have been saved just before that run was stopped. */
  private async isThere(record: FileRecord): Promise<boolean> {
    const { ownerId } = this.options
    if (record.episodeId) {
      const { data, error } = await this.admin
        .from('episodes')
        .select('id')
        .eq('id', record.episodeId)
        .eq('owner_id', ownerId)
      if (error) throw error
      return data.length > 0
    }
    const [part] = record.parts
    if (!part) return false
    const { data, error } = await this.admin
      .from('episode_parts')
      .select('episode_id')
      .eq('storage_id', part.storageId)
      .eq('owner_id', ownerId)
      .maybeSingle()
    if (error) throw error
    if (!data) return false
    record.episodeId = data.episode_id
    this.taken.add(data.episode_id)
    if (!this.options.dryRun) await this.save()
    return true
  }

  private async findSame(title: string, seconds: number): Promise<string | undefined> {
    if (!this.options.seriesId) return
    const { data, error } = await this.admin
      .from('episodes')
      .select('id, duration_seconds')
      .eq('series_id', this.options.seriesId)
      .eq('owner_id', this.options.ownerId)
      .eq('title', title)
      .order('position')
    if (error) throw error
    return data.find((one) => !this.taken.has(one.id) && Math.abs(one.duration_seconds - seconds) <= 1)?.id
  }

  /** A smaller copy, in as many parts as it takes for each to fit. */
  private async prepare(
    path: string,
    folder: string,
    kind: 'video' | 'audio',
    { seconds }: Probed,
    busy: (what: string) => void,
  ) {
    const { signal } = this.options
    busy('making it smaller')
    const small = await shrink(path, folder, kind, {
      signal,
      onSeconds: (done) => busy(`making it smaller, ${Math.min(99, Math.floor((done / seconds) * 100))}%`),
    })
    const measure = async (file: string) => ({ path: file, ...(await probe(file, signal)) })
    const whole = await measure(small)
    if (whole.bytes <= this.limit) return [whole]
    busy('splitting it')
    for (const length of this.lengths) {
      const parts = await Promise.all((await split(small, folder, length, signal)).map(measure))
      if (parts.every((part) => part.bytes <= this.limit)) return parts
      // A shorter length gives more parts, but these must not be taken for them.
      await Promise.all(parts.map((part) => rm(part.path)))
    }
    throw new FileProblem(`Even parts of ${this.shortest} seconds are over ${megabytes(this.limit)}.`)
  }

  /** Leaves a trace first, so that a file no episode ever uses is deleted a day later. */
  private async send(path: string, kind: AssetKind): Promise<AssetInfo> {
    const { size: bytes } = await stat(path)
    const ticket = await createUpload(this.options.ownerId, { kind, contentType: contentTypeOf(kind, path), bytes })
    if (!ticket.ok) throw new FileProblem(ticket.message)
    return storage.uploadFile({ path, kind, storageId: ticket.data.storageId })
  }

  private async createEpisode(title: string, kind: string, parts: AssetInfo[], picture: AssetInfo | null) {
    const { data, error } = await this.admin.rpc('create_episode', {
      p_series_id: this.options.seriesId!,
      p_title: title,
      p_kind: kind,
      p_parts: parts.map((part) => ({
        storage_id: part.storageId,
        duration_seconds: part.durationSeconds,
        bytes: part.bytes,
      })),
      p_poster: picture?.storageId,
    })
    if (error?.code === '42501') throw new FileProblem("The series isn't there any more.")
    if (error) throw error
    return data
  }

  /** A new episode goes last. One that failed the first time belongs before the files that come after it. */
  private async putInPlace(name: string, id: string) {
    const later = this.names
      .slice(this.names.indexOf(name) + 1)
      .flatMap((other) => this.records[keyOf(other)]?.episodeId ?? [])
    if (!later.length) return
    const { data } = await this.admin
      .from('episodes')
      .select('id')
      .eq('series_id', this.options.seriesId!)
      .eq('owner_id', this.options.ownerId)
      .order('position')
    const ids = (data ?? []).map((row) => row.id).filter((other) => other !== id)
    const place = ids.findIndex((other) => later.includes(other))
    // If this fails the episode is there all the same, only last.
    if (place >= 0)
      await this.admin.rpc('reorder_episodes', {
        p_series_id: this.options.seriesId!,
        p_ids: ids.toSpliced(place, 0, id),
      })
  }
}

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`

function explain(error: unknown): string {
  if (error instanceof FileProblem) return error.message
  if (error instanceof FileTooLargeError) return 'It is too large to store.'
  if (error instanceof UnsupportedTypeError)
    return "Storage doesn't take it. It may be damaged, or not be what its name says."
  if (error instanceof TypeError && error.message === 'fetch failed')
    return 'The connection was lost. Run the same command again to go on.'
  // Database problems are plain objects with a message.
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : 'Something went wrong. Run the same command again to go on.'
}
