import { spawn } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { MediaKind } from '@/lib/uploads/files'

/** What went wrong with one file, in words for the person at the laptop. */
export class FileProblem extends Error {
  override name = 'FileProblem'
}
export interface Probed {
  bytes: number
  seconds: number
  hasPicture: boolean
  hasSound: boolean
}

/** Runs a program without a shell, so that no file name can mean anything else. Aborting kills it at once. */
async function run(program: string, args: string[], signal?: AbortSignal, onLine?: (line: string) => void) {
  const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], signal, killSignal: 'SIGKILL' })
  let output = ''
  let problems = ''
  if (onLine) createInterface({ input: child.stdout }).on('line', onLine)
  else child.stdout.on('data', (data) => (output += data))
  child.stderr.on('data', (data) => (problems = (problems + data).slice(-2000)))
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  if (code !== 0) throw new Error(problems.trim().split('\n').at(-1) || `${program} stopped with code ${code}`)
  return output
}

/** `file:` keeps ffmpeg from reading a name as an address or an option. */
const at = (path: string) => `file:${path}`

/** Which of the two programs are missing. */
export async function missingPrograms(): Promise<string[]> {
  const works = await Promise.all(
    ['ffmpeg', 'ffprobe'].map((name) =>
      run(name, ['-version']).then(
        () => null,
        () => name,
      ),
    ),
  )
  return works.filter((name) => name !== null)
}

export async function probe(path: string, signal?: AbortSignal): Promise<Probed> {
  const entries = 'format=duration:stream=codec_type:stream_disposition=attached_pic'
  const args = ['-v', 'error', '-show_entries', entries, '-of', 'json', at(path)]
  const text = await run('ffprobe', args, signal).catch((error) => {
    if (signal?.aborted) throw error
    throw new FileProblem("It can't be read. It may be damaged, or not finished downloading.")
  })
  const { format, streams = [] } = JSON.parse(text) as {
    format?: { duration?: string }
    streams?: { codec_type: string; disposition?: { attached_pic?: number } }[]
  }
  const seconds = Number(format?.duration)
  if (!(seconds > 0)) throw new FileProblem("Its length can't be read. It may be damaged.")
  // Cover art on a recording is a picture, but not a video.
  const hasPicture = streams.some((stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic)
  const hasSound = streams.some((stream) => stream.codec_type === 'audio')
  return { bytes: (await stat(path)).size, seconds, hasPicture, hasSound }
}

const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y']
const SOUND = ['-c:a', 'aac', '-b:a', '96k']

/** A smaller copy in `folder`: at most 720 lines high, never enlarged. Gives its path. */
export async function shrink(
  input: string,
  folder: string,
  kind: MediaKind,
  { signal, onSeconds }: { signal?: AbortSignal; onSeconds?: (seconds: number) => void } = {},
): Promise<string> {
  const output = join(folder, kind === 'video' ? 'small.mp4' : 'small.m4a')
  const picture = [
    // The first real video and the first sound. Subtitles and data can't go into every file.
    ...['-map', '0:V:0', '-map', '0:a:0?', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow'],
    // Browsers don't play the 10-bit colours some recorders use, and x264 needs an even height.
    ...['-pix_fmt', 'yuv420p', '-vf', "scale=-2:'min(720,trunc(ih/2)*2)'"],
  ]
  await run(
    'ffmpeg',
    [
      ...[...QUIET, '-progress', 'pipe:1', '-i', at(input)],
      ...(kind === 'video' ? picture : ['-map', '0:a:0']),
      ...[...SOUND, '-movflags', '+faststart', '-f', 'mp4', at(output)],
    ],
    signal,
    (line) => {
      const [, time] = /^out_time_us=(\d+)/.exec(line) ?? []
      if (time) onSeconds?.(Number(time) / 1_000_000)
    },
  )
  return output
}

/** Cuts a file into parts of about this many seconds without changing what is in it. Gives their paths in order. */
export async function split(input: string, folder: string, seconds: number, signal?: AbortSignal): Promise<string[]> {
  const extension = input.split('.').at(-1)
  await run(
    'ffmpeg',
    [
      ...[...QUIET, '-i', at(input), '-map', '0', '-c', 'copy', '-f', 'segment', '-segment_time', String(seconds)],
      ...['-reset_timestamps', '1', '-segment_format', 'mp4', '-segment_format_options', 'movflags=+faststart'],
      at(join(folder, `part_%04d.${extension}`)),
    ],
    signal,
  )
  const names = (await readdir(folder)).filter((name) => name.startsWith('part_')).sort()
  return names.map((name) => join(folder, name))
}

/** The picture at a tenth of a video, at most 640 wide. */
export async function takePicture(input: string, folder: string, seconds: number, signal?: AbortSignal) {
  const output = join(folder, 'picture.jpg')
  await run(
    'ffmpeg',
    [
      ...[...QUIET, '-ss', String(seconds / 10), '-i', at(input), '-map', '0:V:0', '-frames:v', '1'],
      ...['-vf', "scale='min(640,iw)':-2", '-q:v', '4', '-update', '1', at(output)],
    ],
    signal,
  )
  return output
}

/**
 * The sound of an episode as one small file for a transcript: one channel, 16 kHz, nothing lost. Each file takes exactly
 * the time it has in the episode, however long its own sound is, so that times in the one are times in the other.
 */
export async function takeSound(
  files: { path: string; seconds: number }[],
  folder: string,
  signal?: AbortSignal,
): Promise<string> {
  const output = join(folder, 'sound.flac')
  const pieces = files.map(
    ({ seconds }, index) =>
      `[${index}:a:0]aresample=16000:async=1:first_pts=0,aformat=channel_layouts=mono,` +
      `apad=whole_dur=${seconds},atrim=end=${seconds}[s${index}]`,
  )
  const joined = `${files.map((_, index) => `[s${index}]`).join('')}concat=n=${files.length}:v=0:a=1[sound]`
  await run(
    'ffmpeg',
    [
      ...[...QUIET, ...files.flatMap(({ path }) => ['-i', at(path)])],
      ...['-filter_complex', [...pieces, joined].join(';'), '-map', '[sound]', '-c:a', 'flac', at(output)],
    ],
    signal,
  )
  return output
}
