import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { POST } from '@/app/api/capture/route'
import { lastNoteBefore, type Mark, type Note } from '@/lib/capture/items'
import { latestUnclear } from '@/server/capture'
import { getSeries } from '@/server/library'
import { getEpisode } from '@/server/watch'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  removePerson,
  signedOut,
  type Client,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
const as = (client: Client) => void (request.client = client)

let owner: Person
let second: Person
let slug: string
let first: string
let next: string

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
beforeEach(async () => {
  as(owner.client)
  must(await admin.from('series').delete().eq('owner_id', owner.id).select())
  const series = await createSeries(owner, 'Agents')
  slug = series.slug
  first = await createEpisode(owner, series.id, [60, 40], 'Tools')
  next = await createEpisode(owner, series.id, [30], 'Memory')
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/capture', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
const status = async (body: unknown) => (await post(body)).status
const note = (rest: Partial<Note> = {}): Note => ({
  type: 'note',
  id: randomUUID(),
  episodeId: first,
  kind: 'note',
  at: 12.5,
  body: 'Tools are *functions*',
  ...rest,
})
const mark = (rest: Partial<Mark> = {}): Mark => ({
  type: 'mark',
  id: randomUUID(),
  episodeId: first,
  at: 40,
  reason: '',
  cleared: false,
  ...rest,
})
const notes = async () => must(await admin.from('notes').select().eq('owner_id', owner.id).order('at_seconds'))
const marks = async () => must(await admin.from('marks').select().eq('owner_id', owner.id).order('at_seconds'))

describe('notes', () => {
  test('are kept with their time, changed, and shown on the episode and the series', async () => {
    const mine = note()
    expect(await status({ put: mine })).toBe(204)
    const [made] = await notes()
    expect(made).toMatchObject({ id: mine.id, at_seconds: 12.5, body_md: mine.body, kind: 'note' })

    expect(await status({ put: { ...mine, body: 'Changed\n' } })).toBe(204)
    const [changed] = await notes()
    expect(changed).toMatchObject({ id: mine.id, body_md: 'Changed\n', created_at: made!.created_at })
    expect(Date.parse(changed!.updated_at)).toBeGreaterThan(Date.parse(made!.updated_at))

    const shown = { ...mine, body: 'Changed\n' }
    expect((await getEpisode(first))!.captured).toEqual([shown])
    expect((await getEpisode(next))!.captured).toEqual([])
    expect((await getSeries(slug))!.captured).toEqual([shown])
  })

  test('sending the same again after a lost answer makes no second one', async () => {
    const mine = note()
    await Promise.all([post({ put: mine }), post({ put: mine }).catch(() => {})])
    expect(await status({ put: mine })).toBe(204)
    expect(await notes()).toHaveLength(1)
  })

  test('a deleted one comes back under the same id', async () => {
    const mine = note()
    await post({ put: mine })
    expect(await status({ remove: { type: 'note', id: mine.id } })).toBe(204)
    expect(await notes()).toEqual([])
    // Deleting twice is fine too.
    expect(await status({ remove: { type: 'note', id: mine.id } })).toBe(204)
    expect(await status({ put: mine })).toBe(204)
    expect(await notes()).toMatchObject([{ id: mine.id, body_md: mine.body }])
  })

  test('without words, too long, or at an impossible time are refused, by the database too', async () => {
    for (const wrong of [{ body: ' \n ' }, { body: 'x'.repeat(10_001) }, { at: -1 }, { kind: 'poem' as never }])
      expect(await status({ put: note(wrong) })).toBe(400)
    for (const wrong of [{ body_md: ' \n ' }, { body_md: 'x'.repeat(10_001) }, { at_seconds: -1 }, { kind: 'poem' }]) {
      const row: { episode_id: string; at_seconds: number; body_md: string; kind?: string } = {
        ...{ episode_id: first, at_seconds: 1, body_md: 'Fine' },
        ...wrong,
      }
      expect((await owner.client.from('notes').insert(row)).error?.code).toBe('23514')
    }
    expect(await notes()).toEqual([])
  })

  test('go when their episode goes', async () => {
    await post({ put: note() })
    await post({ put: mark() })
    must(await owner.client.from('episodes').delete().eq('id', first).select())
    expect([...(await notes()), ...(await marks())]).toEqual([])
  })
})

describe('unclear moments', () => {
  test('are kept, get a reason, and are cleared and opened again', async () => {
    const mine = mark()
    expect(await status({ put: mine })).toBe(204)
    expect(await marks()).toMatchObject([{ id: mine.id, at_seconds: 40, reason: '', resolved_at: null }])
    expect(await status({ put: { ...mine, reason: 'Too fast', cleared: true } })).toBe(204)
    expect(await marks()).toMatchObject([{ reason: 'Too fast', resolved_at: expect.any(String) }])
    expect((await getEpisode(first))!.captured).toEqual([{ ...mine, reason: 'Too fast', cleared: true }])
    expect(await status({ put: { ...mine, reason: 'Too fast' } })).toBe(204)
    expect(await marks()).toMatchObject([{ resolved_at: null }])
  })

  test('the library gets the latest three that are still unclear', async () => {
    const all = [mark({ at: 50 }), mark({ at: 1, episodeId: next }), mark({ at: 3 }), mark({ at: 2 }), mark({ at: 9 })]
    for (const one of all) await post({ put: one })
    await post({ put: { ...all[3]!, cleared: true } })
    expect(await latestUnclear()).toEqual([
      { id: all[4]!.id, episodeId: first, episodeTitle: 'Tools', at: 9, reason: '' },
      { id: all[2]!.id, episodeId: first, episodeTitle: 'Tools', at: 3, reason: '' },
      { id: all[1]!.id, episodeId: next, episodeTitle: 'Memory', at: 1, reason: '' },
    ])
  })
})

test('the last note is the one closest before the place where someone stopped', () => {
  const [early, late, later] = [note({ at: 5 }), note({ at: 20 }), note({ at: 30 })]
  const all = [early!, late!, mark({ at: 22 }), later!]
  expect(lastNoteBefore(all, 20)).toEqual(late)
  expect(lastNoteBefore(all, 19.9)).toEqual(early)
  expect(lastNoteBefore(all, 1)).toBeUndefined()
})

describe('someone else', () => {
  test('can’t add to, change, delete or see what isn’t theirs, whatever id they send', async () => {
    const [mine, unclear] = [note(), mark()]
    await post({ put: mine })
    await post({ put: unclear })
    const before = [await notes(), await marks()]

    as(second.client)
    for (const put of [note(), mark(), { ...mine, body: 'Taken' }, { ...unclear, reason: 'Taken' }])
      expect(await status({ put })).toBe(404)
    // Nothing of theirs has that id, and that is all the answer says.
    for (const { type, id } of [mine, unclear]) expect(await status({ remove: { type, id } })).toBe(204)
    expect(await latestUnclear()).toEqual([])
    expect([await notes(), await marks()]).toEqual(before)
    expect(must(await admin.from('notes').select().eq('owner_id', second.id))).toEqual([])
  })

  test('an owner can’t move a note to another episode or give it away', async () => {
    const mine = note()
    await post({ put: mine })
    for (const change of [{ episode_id: next }, { owner_id: second.id }]) {
      const { error } = await owner.client.from('notes').update(change).eq('id', mine.id)
      expect(error?.code).toBe('42501')
    }
  })

  test('signed out, nothing works', async () => {
    as(signedOut())
    expect(await status({ put: note() })).toBe(401)
    expect(await status({ remove: { type: 'note', id: randomUUID() } })).toBe(401)
  })

  test('nonsense is refused', async () => {
    for (const body of ['', '{', '[]', {}, { put: {} }, { remove: { type: 'series', id: randomUUID() } }])
      expect(await status(body)).toBe(400)
  })
})
