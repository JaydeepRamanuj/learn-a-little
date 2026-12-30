// Saving a transcript, and the pieces for questions, from the app: as the person, never with the secret key.
import { afterAll, beforeAll, expect, test } from 'vitest'
import { direction } from '../helpers/vectors'
import {
  admin,
  createEpisode,
  createGuest,
  createPerson,
  createSeries,
  must,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

let appOwner: Person
let guest: Person
let stranger: Person
let ownEpisode: string
let guestEpisode: string
beforeAll(async () => {
  ;[appOwner, guest, stranger] = await Promise.all([
    createPerson('app-owner'),
    createGuest('guest'),
    createGuest('stranger'),
  ])
  ownEpisode = await createEpisode(appOwner, (await createSeries(appOwner)).id, [100])
  guestEpisode = await createEpisode(guest, (await createSeries(guest)).id, [100])
})
afterAll(async () => {
  await Promise.all([appOwner, guest, stranger].map(removePerson))
})

const line = (start: number, text = `Line at ${start}`) => ({ start_seconds: start, end_seconds: start + 1, text })
const save = (client: Client, episodeId: string, lines: unknown[]) =>
  client.rpc('save_transcript', { p_episode_id: episodeId, p_segments: lines as never })
const starts = async (episodeId: string) =>
  must(
    await admin.from('transcript_segments').select('start_seconds').eq('episode_id', episodeId).order('start_seconds'),
  ).map((row) => row.start_seconds)
const madeAt = async (episodeId: string) =>
  must(await admin.from('transcript_segments').select('created_at').eq('episode_id', episodeId).limit(1).single())
    .created_at
const piece = (start: number) => ({
  start_seconds: start,
  end_seconds: start + 60,
  text: 'A piece',
  embedding: direction(0),
})
const saveChunks = (client: Client, episodeId: string, at: string, chunks = [piece(0)]) =>
  client.rpc('save_chunks', { p_episode_id: episodeId, p_transcript_at: at, p_chunks: chunks as never })
const pieces = async (episodeId: string) =>
  must(await admin.from('transcript_chunks').select('id').eq('episode_id', episodeId)).length

test('someone without Ask saves a transcript of their own episode, in place of the one there', async () => {
  must(await save(guest.client, guestEpisode, [line(5), line(1)]))
  expect(await starts(guestEpisode)).toEqual([1, 5])
  expect(must(await save(guest.client, guestEpisode, [line(2)]))).toBe(1)
  expect(await starts(guestEpisode)).toEqual([2])
  // Owned by them, as if the script had saved it for them.
  expect(must(await admin.from('transcript_segments').select('owner_id').eq('episode_id', guestEpisode))).toEqual([
    { owner_id: guest.id },
  ])
})

test('nobody saves a transcript of an episode that is not theirs', async () => {
  must(await save(guest.client, guestEpisode, [line(7)]))
  for (const client of [stranger.client, appOwner.client])
    expect((await save(client, guestEpisode, [line(1)])).error?.code).toBe('42501')
  expect((await save(signedOut(), guestEpisode, [line(1)])).error?.code).toBe('42501')
  expect((await save(guest.client, crypto.randomUUID(), [line(1)])).error?.code).toBe('42501')
  expect(await starts(guestEpisode)).toEqual([7])
})

test.each([
  ['no lines', []],
  ['a line without words', [line(1), line(2, ' ')]],
  ['more lines than any episode needs', Array.from({ length: 20_001 }, (_, index) => line(index))],
])('%s changes nothing', async (_, lines) => {
  must(await save(guest.client, guestEpisode, [line(7)]))
  expect((await save(guest.client, guestEpisode, lines)).error).toBeTruthy()
  expect(await starts(guestEpisode)).toEqual([7])
})

test('a disabled account saves nothing', async () => {
  must(await save(guest.client, guestEpisode, [line(7)]))
  must(await admin.from('profiles').update({ disabled_at: new Date().toISOString() }).eq('owner_id', guest.id).select())
  try {
    expect((await save(guest.client, guestEpisode, [line(1)])).error?.code).toBe('42501')
  } finally {
    must(await admin.from('profiles').update({ disabled_at: null }).eq('owner_id', guest.id).select())
  }
  expect(await starts(guestEpisode)).toEqual([7])
})

test('pieces for questions are saved only by an owner who may ask', async () => {
  must(await save(appOwner.client, ownEpisode, [line(1)]))
  must(await saveChunks(appOwner.client, ownEpisode, await madeAt(ownEpisode)))
  expect(await pieces(ownEpisode)).toBe(1)

  must(await save(guest.client, guestEpisode, [line(1)]))
  const at = await madeAt(guestEpisode)
  // Ask is the admin's key: without it, not even on their own episode.
  expect((await saveChunks(guest.client, guestEpisode, at)).error?.code).toBe('42501')
  for (const client of [appOwner.client, stranger.client, signedOut()])
    expect((await saveChunks(client, guestEpisode, at)).error?.code).toBe('42501')
  expect(await pieces(guestEpisode)).toBe(0)

  must(await admin.from('profiles').update({ can_ask: true }).eq('owner_id', guest.id).select())
  try {
    must(await saveChunks(guest.client, guestEpisode, at))
    expect(await pieces(guestEpisode)).toBe(1)
    // A new transcript takes them along, and pieces of the old one are refused.
    must(await save(guest.client, guestEpisode, [line(2)]))
    expect(await pieces(guestEpisode)).toBe(0)
    expect((await saveChunks(guest.client, guestEpisode, at)).error?.code).toBe('55000')
  } finally {
    must(await admin.from('profiles').update({ can_ask: false }).eq('owner_id', guest.id).select())
  }
})
