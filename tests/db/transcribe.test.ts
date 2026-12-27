import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { storage } from '@/lib/storage'
import { transcribe, type TranscribeOptions } from '../../scripts/transcribe/run'
import { ingestFolder, SPLIT } from '../helpers/ingest-folder'
import { admin, must } from './helpers'

const here = ingestFolder()

const said: string[] = []
const run = (options: Partial<TranscribeOptions> = {}) => {
  said.length = 0
  return transcribe({
    ownerId: here.person.id,
    seriesId: here.series.id,
    say: (line) => said.push(line),
    ...options,
  })
}
const linesOf = async (title: string) =>
  must(
    await admin
      .from('episodes')
      .select('transcript_segments (start_seconds, end_seconds, text)')
      .eq('series_id', here.series.id)
      .eq('title', title)
      .order('start_seconds', { referencedTable: 'transcript_segments' })
      .single(),
  ).transcript_segments.map((line) => [line.start_seconds, line.end_seconds, line.text])
const subtitles = (name: string, ...lines: [start: string, end: string, text: string][]) => {
  const path = join(here.folder, name)
  writeFileSync(
    path,
    lines.map(([start, end, text], i) => `${i + 1}\n00:00:${start} --> 00:00:${end}\n${text}`).join('\n\n'),
  )
  return path
}
const probeSound = (path: string) =>
  JSON.parse(
    execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration:stream=channels,sample_rate', '-of', 'json', path],
      {
        encoding: 'utf8',
      },
    ),
  ) as { format: { duration: string }; streams: unknown[] }

test('an SRT file becomes the transcript of one episode, and is left alone the next time', async () => {
  here.put('1 - One.mp4')
  here.put('2 - Two.mp4')
  await here.run()
  const path = subtitles('two.srt', ['00,500', '01,000', 'Hello'], ['01,200', '09,000', 'and goodbye'])
  expect(await run({ episode: 2, subtitles: path })).toEqual(['done'])
  // The last line went on after the end of the video.
  expect(await linesOf('Two')).toEqual([
    [0.5, 1, 'Hello'],
    [1.2, expect.closeTo(2, 1), 'and goodbye'],
  ])
  expect(await linesOf('One')).toEqual([])
  expect(said.join('\n')).toMatch(/2\. Two: 2 lines[^]*0:00 {2}Hello/)

  const other = subtitles('other.srt', ['00,100', '01,000', 'New'])
  expect(await run({ episode: 2, subtitles: other })).toEqual(['skipped'])
  expect(await linesOf('Two')).toHaveLength(2)
  expect(await run({ episode: 2, subtitles: other, force: true })).toEqual(['done'])
  expect(await linesOf('Two')).toEqual([[0.1, 1, 'New']])
})

test('a file for another video, or without lines, changes nothing', async () => {
  here.put('1.mp4', here.small)
  await here.run()
  expect(await run({ subtitles: subtitles('long.srt', ['01,000', '02,000', 'a'], ['40,000', '41,000', 'b']) })).toEqual(
    ['failed'],
  )
  expect(said.join()).toMatch(/0:40[^]*0:02/)
  const path = join(here.folder, 'empty.srt')
  writeFileSync(path, 'nothing here')
  expect(await run({ subtitles: path })).toEqual(['failed'])
  expect(said.join()).toMatch(/SRT or VTT/)
  here.put('2.mp4', here.small)
  await here.run()
  await expect(run({ subtitles: path })).rejects.toThrow('--episode')
  await expect(run({ episode: 3, subtitles: path })).rejects.toThrow('no episode 3')
})

test('an episode in several parts is heard as one, as long as it plays, and nothing is left behind', async () => {
  here.put('1 - Busy.mp4', here.busy)
  await here.run(SPLIT)
  const [episode] = await here.episodes()
  expect(episode!.episode_parts.length).toBeGreaterThan(1)
  const hear = vi.fn(async ({ path }: { path: string }) => {
    const { format, streams } = probeSound(path)
    expect(streams).toEqual([{ channels: 1, sample_rate: '16000' }])
    expect(Number(format.duration)).toBeCloseTo(episode!.duration_seconds, 1)
    // One at a time is on the disk.
    expect(readdirSync(join(path, '..')).filter((name) => name.endsWith('.flac'))).toHaveLength(1)
    return [
      { start: 1, end: 1.5, text: 'One. ' },
      { start: 21, end: 21.5, text: 'Two.' },
    ]
  })
  expect(await run({ hear })).toEqual(['done'])
  expect(await linesOf('Busy')).toEqual([
    [1, 1.5, 'One.'],
    [21, 21.5, 'Two.'],
  ])
  expect(await run({ hear })).toEqual(['skipped'])
  expect(hear).toHaveBeenCalledOnce()
})

test('the original is used when its folder is given, and nothing is fetched', async () => {
  here.put('1 - One.mp4')
  await here.run()
  const fetched = vi.spyOn(storage, 'downloadFile')
  const hear = async () => [{ start: 1, end: 1.5, text: 'Hi' }]
  expect(await run({ hear, folder: here.folder })).toEqual(['done'])
  expect(fetched).not.toHaveBeenCalled()
  // The file was replaced by another one since.
  here.put('1 - One.mp4', here.busy)
  expect(await run({ hear, folder: here.folder, force: true })).toEqual(['done'])
  expect(fetched).toHaveBeenCalledOnce()
})

test('one that fails doesn’t stop the others, and keeps the transcript it had', async () => {
  here.put('1 - One.mp4')
  here.put('2 - Two.mp4')
  await here.run()
  await run({ episode: 1, subtitles: subtitles('one.srt', ['00,100', '01,000', 'Old']) })
  let count = 0
  const hear = async () => {
    if (!count++) throw new TypeError('fetch failed')
    return [{ start: 0, end: 1, text: 'New' }]
  }
  expect(await run({ hear, force: true })).toEqual(['failed', 'done'])
  expect(said.join()).toContain('connection was lost')
  expect(await linesOf('One')).toEqual([[0.1, 1, 'Old']])
  expect(await linesOf('Two')).toEqual([[0, 1, 'New']])
})

test('a video without sound is said to be so', async () => {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-i', here.small, '-an', '-c', 'copy', join(here.folder, '1.mp4')])
  await here.run()
  expect(await run({ hear: async () => [] })).toEqual(['failed'])
  expect(said.join()).toContain('no sound')
})

test('someone else’s series has nothing in it for the script', async () => {
  here.put('1.mp4')
  await here.run()
  await expect(run({ ownerId: crypto.randomUUID() })).rejects.toThrow('no episodes')
})

test('the command imports a file, and says what is wrong before any work starts', async () => {
  here.put('1 - One.mp4')
  await here.run()
  const path = subtitles('one.srt', ['00,500', '01,000', 'Hello'])
  const env = (rest = {}) => ({ ...process.env, INGEST_OWNER_EMAIL: here.person.email, GEMINI_API_KEY: '', ...rest })
  const series = ['--series', here.series.slug]
  const cases: [string[], Record<string, string>, RegExp][] = [
    [[], {}, /--series/],
    [[...series, '--episode', 'two'], {}, /counted from 1/],
    [[...series, '--srt', join(here.folder, 'nowhere.srt')], {}, /nothing at/],
    [['--series', 'not-there', '--srt', path], {}, new RegExp(here.series.slug)],
    [series, {}, /GEMINI_API_KEY[^]*docs\/guides\/transcribe\.md/],
    [series, { INGEST_OWNER_EMAIL: '' }, /INGEST_OWNER_EMAIL[^]*GEMINI_API_KEY/],
  ]
  await Promise.all(
    cases.map(async ([args, rest, message]) => {
      const child = spawn('pnpm', ['--silent', 'transcribe', ...args], { env: env(rest) })
      let text = ''
      child.stderr.on('data', (data) => (text += data))
      const status = await new Promise((resolve) => child.on('close', resolve))
      expect([status, text]).toEqual([1, expect.stringMatching(message)])
      expect(text).not.toMatch(/ at .*\.ts:/)
    }),
  )
  expect(await linesOf('One')).toEqual([])
  const { stdout, stderr, status } = spawnSync('pnpm', ['--silent', 'transcribe', ...series, '--srt', path], {
    env: env(),
    encoding: 'utf8',
  })
  expect([stderr, status]).toEqual(['', 0])
  expect(stdout).toContain('Hello')
  expect(await linesOf('One')).toEqual([[0.5, 1, 'Hello']])
})
