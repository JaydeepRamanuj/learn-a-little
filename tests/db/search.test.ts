import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { GET } from '@/app/api/search/route'
import { search, type Found } from '@/server/search'
import { admin, createEpisode, createPerson, createSeries, must, removePerson, signedOut, type Person } from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))

let owner: Person
let second: Person
let tools: string
let memory: string

const NOTES: [body: string, at: number][] = [
  ['A **tool** is a function that a model may call, with memory/context beside it', 12.5],
  ["Don't confuse GPT-3.5 with v2: it's 50% cheaper", 20],
  ['मॉडल को क्षमता चाहिए। ज़रूरी बात', 30],
  ['Matlab agent khud decide karta hai', 40],
  ['Call bind_tools(model) & read `config.max_tokens`', 50],
  ['An <b>angle</b> bracket', 60],
]

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  const series = await createSeries(owner, 'Agents')
  tools = await createEpisode(owner, series.id, [100], 'Tools and function calls')
  memory = await createEpisode(owner, series.id, [100], 'Memory, explained')
  for (const [body_md, at_seconds] of NOTES)
    must(await owner.client.from('notes').insert({ episode_id: tools, at_seconds, body_md }).select())
  must(
    await admin.rpc('replace_transcript', {
      p_owner_id: owner.id,
      p_episode_id: memory,
      p_segments: [
        { start_seconds: 70.25, end_seconds: 75, text: 'The scratchpad is where a model keeps its working memory' },
        { start_seconds: 12, end_seconds: 15, text: 'यह scratchpad क्या है?' },
      ],
    }),
  )
  const theirs = await createEpisode(second, (await createSeries(second, 'Theirs')).id, [60], 'Tools of the second')
  must(await second.client.from('notes').insert({ episode_id: theirs, at_seconds: 1, body_md: 'My tool' }).select())
  request.client = owner.client
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const all = async (query: string, client = owner.client) =>
  must(await client.rpc('search_all', { p_query: query, p_limit: 20 }))
const notesFor = async (query: string) =>
  (await all(query)).filter((row) => row.kind === 'note').map((row) => row.at_seconds)
const episodesFor = async (query: string) =>
  (await all(query)).filter((row) => row.kind === 'episode').map((row) => row.episode_id)

test('words match in any order, whatever their capitals, and all of them must be there', async () => {
  expect(await notesFor('model function')).toEqual([12.5])
  expect(await notesFor('FUNCTION Model')).toEqual([12.5])
  expect(await notesFor('model banana')).toEqual([])
})

test('the last word may be unfinished, the others may not', async () => {
  expect(await notesFor('model func')).toEqual([12.5])
  expect(await notesFor('func model')).toEqual([])
  expect(await notesFor('khud dec')).toEqual([40])
})

test('words stuck together with signs are found one by one', async () => {
  expect(await notesFor('context')).toEqual([12.5])
  expect(await notesFor('3.5')).toEqual([20])
  expect(await notesFor('GPT-3.5')).toEqual([20])
  expect(await notesFor('bind_tools')).toEqual([50])
  expect(await notesFor('tokens')).toEqual([50])
})

test('nothing typed is search syntax', async () => {
  expect(await notesFor("don't")).toEqual([20])
  expect(await notesFor('don’t')).toEqual([20])
  expect(await notesFor("it's:50%")).toEqual([20])
  expect(await notesFor('model & call')).toEqual(await notesFor('model call'))
  // "or" and "not" are words, and are not in these notes.
  expect(await notesFor('model | banana')).toEqual([])
  expect(await notesFor('!model')).toEqual(await notesFor('model'))
  expect(await notesFor('model <-> function')).toEqual([12.5])
  for (const query of ["'", ':', '&', '%', '(', ')', '\\', '!', "':*", '& |', '<->', '*', '   ', '', '\t\n'])
    expect(await all(query), query).toEqual([])
  for (const query of ["model'", 'model:', 'model:*', 'model &', '(model', 'model\\', '"model"', '%model%'])
    expect(await notesFor(query), query).toContain(12.5)
})

test('Devanagari is found, unfinished words too, and however its letters are put together', async () => {
  expect(await notesFor('क्षमता')).toEqual([30])
  expect(await notesFor('क्षम')).toEqual([30])
  expect(await notesFor('बात मॉडल')).toEqual([30])
  // One letter with its dot, or a letter and a dot.
  expect(await notesFor('\u095bरूरी')).toEqual([30])
  expect(await notesFor('\u091c\u093cरूरी')).toEqual([30])
})

test('episodes come first, by title', async () => {
  expect(await episodesFor('memory')).toEqual([memory])
  expect(await episodesFor('calls tools')).toEqual([tools])
  const rows = await all('tool')
  expect(rows.map((row) => row.kind)).toEqual(['episode', 'note', 'note'])
  expect(rows[0]).toMatchObject({ series_title: 'Agents', episode_title: 'Tools and function calls', at_seconds: null })
  expect(rows[1]).toMatchObject({ episode_id: tools, episode_title: 'Tools and function calls' })
})

test('what was said is found, after episodes and notes, at the second it was said', async () => {
  const rows = await all('memory')
  expect(rows.map((row) => row.kind)).toEqual(['episode', 'note', 'transcript'])
  expect(rows[2]).toMatchObject({ episode_id: memory, episode_title: 'Memory, explained', at_seconds: 70.25 })
  expect((await all('scratchpad')).map((row) => row.at_seconds)).toEqual([12, 70.25])
  expect((await all('क्या scratchp')).map((row) => row.at_seconds)).toEqual([12])
  expect(await all('scratchpad', second.client)).toEqual([])
  const { transcripts, notes } = await search('working mem')
  expect(notes).toEqual([])
  expect(transcripts).toMatchObject([{ episodeId: memory, at: 70.25, where: 'Memory, explained' }])
  expect(hits(transcripts[0]!)).toEqual(['working', 'mem'])
})

test('a changed note is found by its new words only', async () => {
  const { id } = must(
    await owner.client
      .from('notes')
      .insert({ episode_id: memory, at_seconds: 1, body_md: 'zebra' })
      .select('id')
      .single(),
  )
  expect(await notesFor('zebra')).toEqual([1])
  must(await owner.client.from('notes').update({ body_md: 'giraffe' }).eq('id', id).select('id'))
  expect(await notesFor('zebra')).toEqual([])
  expect(await notesFor('giraffe')).toEqual([1])
  must(await owner.client.from('notes').delete().eq('id', id).select('id'))
})

test('the longest note can be saved, one long word included', async () => {
  const { id } = must(
    await owner.client
      .from('notes')
      .insert({ episode_id: memory, at_seconds: 2, body_md: `quokka ${'x'.repeat(9990)}` })
      .select('id')
      .single(),
  )
  expect(await notesFor('quokka')).toEqual([2])
  must(await owner.client.from('notes').delete().eq('id', id).select('id'))
})

test('each person finds only what is theirs, and a visitor nothing', async () => {
  const theirs = await all('tool', second.client)
  expect(theirs.map((row) => row.episode_title)).toEqual(['Tools of the second', 'Tools of the second'])
  expect((await signedOut().rpc('search_all', { p_query: 'tool', p_limit: 5 })).error?.code).toBe('42501')
})

test('no more than asked for of each kind', async () => {
  const rows = must(await owner.client.rpc('search_all', { p_query: 'a', p_limit: 1 }))
  expect(rows.map((row) => row.kind)).toEqual(['episode', 'note', 'transcript'])
})

const text = (found: Found) => found.text.map(({ text }) => text).join('')
const hits = (found: Found) => found.text.filter(({ hit }) => hit).map(({ text }) => text)

test('the app shows a note as plain words, with what was typed marked', async () => {
  const { notes, episodes } = await search('function tool')
  expect(episodes).toHaveLength(1)
  expect(hits(episodes[0]!)).toEqual(['Tool', 'function'])
  expect(text(notes[0]!)).toBe('A tool is a function that a model may call, with memory/context beside it')
  expect(hits(notes[0]!)).toEqual(['tool', 'function'])
  expect(notes[0]).toMatchObject({ episodeId: tools, at: 12.5, where: 'Tools and function calls' })
})

test('without words it gives the latest notes, newest first', async () => {
  for (const query of ['', '   ']) {
    const { notes, episodes, recent } = await search(query)
    expect(recent).toBe(true)
    expect(episodes).toEqual([])
    expect(notes.map((note) => note.at)).toEqual([60, 50, 40, 30])
  }
  // Signs alone are not nothing: there is something typed, and nothing is found.
  expect(await search('&')).toEqual({ recent: false, episodes: [], notes: [], transcripts: [] })
})

test('the route answers whoever is signed in, and stays out of caches', async () => {
  const ask = (query: string) => GET(new Request(`http://localhost/api/search?q=${encodeURIComponent(query)}`))
  const answer = await ask('क्षमता')
  expect(answer.status).toBe(200)
  expect(answer.headers.get('cache-control')).toBe('private, no-store')
  expect((await answer.json()).notes).toHaveLength(1)
  expect((await ask('x'.repeat(5000))).status).toBe(200)
  request.client = signedOut()
  expect((await ask('tool')).status).toBe(401)
  request.client = owner.client
})
