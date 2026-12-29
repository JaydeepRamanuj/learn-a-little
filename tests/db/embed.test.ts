import { spawnSync } from 'node:child_process'
import { afterEach, expect, test, vi } from 'vitest'
import { prepareSeries, type PrepareOptions } from '../../scripts/embed/run'
import { transcribe } from '../../scripts/transcribe/run'
import { ingestFolder } from '../helpers/ingest-folder'
import { direction } from '../helpers/vectors'
import { admin, createEpisode, must, removePerson, createPerson } from './helpers'

const here = ingestFolder()
const real = globalThis.fetch
afterEach(() => vi.unstubAllGlobals())

type Answer = { status: number; body: unknown }
/** Google's part of the internet. The rest, the database above all, stays real. */
function google(answer: (texts: string[], time: number) => Answer | Promise<Answer>) {
  const asked: string[][] = []
  vi.stubGlobal('fetch', async (address: string | URL | Request, init?: RequestInit) => {
    if (!String(address instanceof Request ? address.url : address).includes('googleapis.com'))
      return real(address, init)
    const { requests } = JSON.parse(init!.body as string) as { requests: { content: { parts: { text: string }[] } }[] }
    const texts = requests.map(({ content }) => content.parts[0]!.text)
    asked.push(texts)
    const { status, body } = await answer(texts, asked.length)
    return Response.json(body, { status })
  })
  return asked
}
const good = (texts: string[]): Answer => ({
  status: 200,
  body: { embeddings: texts.map((_, index) => ({ values: direction(index) })) },
})

const said: string[] = []
const run = (options: Partial<PrepareOptions> = {}) => {
  said.length = 0
  return prepareSeries({
    ownerId: here.person.id,
    seriesId: here.series.id,
    key: 'a-key',
    wait: async () => {},
    say: (line) => said.push(line),
    ...options,
  })
}
const write = async (episodeId: string, count: number) =>
  must(
    await admin.rpc('replace_transcript', {
      p_owner_id: here.person.id,
      p_episode_id: episodeId,
      p_segments: Array.from({ length: count }, (_, index) => ({
        start_seconds: index * 10,
        end_seconds: index * 10 + 10,
        text: `Line ${index}`,
      })),
    }),
  )
const pieces = async (episodeId: string) =>
  must(
    await admin
      .from('transcript_chunks')
      .select('start_seconds, end_seconds, text')
      .eq('episode_id', episodeId)
      .order('start_seconds'),
  )
const addEpisode = (title: string) => createEpisode(here.person, here.series.id, [3000], title)

test('every episode with a transcript gets its pieces, once, and no title goes to Google', async () => {
  const one = await addEpisode('Secret title')
  await addEpisode('Silent')
  await write(one, 200)
  const asked = google(good)
  expect(await run()).toEqual(['done', 'skipped'])
  expect(said[1]).toContain('no transcript')
  const made = await pieces(one)
  expect(made[0]).toEqual({ start_seconds: 0, end_seconds: 60, text: 'Line 0 Line 1 Line 2 Line 3 Line 4 Line 5' })
  expect(made.at(-1)!.end_seconds).toBe(2000)
  expect(asked.flat()).toHaveLength(made.length)
  expect(asked.length).toBeGreaterThan(1)
  expect(asked.flat()[0]).toBe(`title: none | text: ${made[0]!.text}`)

  expect(await run()).toEqual(['skipped', 'skipped'])
  expect(await run({ episode: 1, force: true })).toEqual(['done'])
  expect(await pieces(one)).toEqual(made)
  await expect(run({ episode: 3 })).rejects.toThrow('no episode 3')
})

test('a limit halfway saves nothing by half, and what was ready stays', async () => {
  const one = await addEpisode('One')
  await write(one, 200)
  google((texts, time) => (time === 1 ? good(texts) : { status: 429, body: { error: { message: 'Quota' } } }))
  await expect(run()).rejects.toThrow(/limit[^]*later/)
  expect(await pieces(one)).toEqual([])
})

test('a transcript that is replaced meanwhile is not given the old pieces', async () => {
  const one = await addEpisode('One')
  await write(one, 3)
  google(async (texts) => {
    await write(one, 2)
    return good(texts)
  })
  expect(await run()).toEqual(['failed'])
  expect(said.join()).toContain('replaced meanwhile')
  expect(await pieces(one)).toEqual([])
})

test('someone else’s episodes are not there', async () => {
  await write(await addEpisode('One'), 2)
  const other = await createPerson('other')
  await expect(run({ ownerId: other.id })).rejects.toThrow('no episodes')
  await removePerson(other)
})

test('after listening an episode is made ready, and stays transcribed when that fails', async () => {
  here.put('1.mp4', here.small)
  here.put('2.mp4', here.small)
  await here.run()
  const lines: string[] = []
  const prepare = vi.fn(async (): Promise<number> => {
    throw new Error('Google is away')
  })
  const listened = await transcribe({
    ownerId: here.person.id,
    seriesId: here.series.id,
    hear: async () => [{ start: 0, end: 1, text: 'Hello.' }],
    prepare,
    say: (line) => lines.push(line),
  })
  expect(listened).toEqual(['done', 'done'])
  expect(prepare).toHaveBeenCalledTimes(2)
  expect(lines.join('\n')).toContain('Not ready for questions yet. Google is away')
})

test('the command says what is missing, all at once', () => {
  const call = (args: string[], env = {}) =>
    spawnSync('pnpm', ['--silent', 'embed', ...args], {
      env: { ...process.env, INGEST_OWNER_EMAIL: '', GEMINI_API_KEY: '', ...env },
      encoding: 'utf8',
    })
  const missing = call(['--series', 'x'])
  expect(missing.status).toBe(1)
  expect(missing.stderr).toMatch(/INGEST_OWNER_EMAIL[^]*GEMINI_API_KEY/)
  expect(call([]).stderr).toContain('--series')
  const wrong = call(['--series', 'nothing'], { INGEST_OWNER_EMAIL: here.person.email, GEMINI_API_KEY: 'a-key' })
  expect(wrong.stderr).toContain('You have no series "nothing"')
  expect(wrong.stderr).not.toContain('a-key')
})
