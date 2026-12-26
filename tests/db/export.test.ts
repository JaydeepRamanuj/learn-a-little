import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { GET } from '@/app/api/export/[slug]/route'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  pendingUpload,
  removePerson,
  signedOut,
  type Person,
} from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))

let owner: Person
let second: Person
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  request.client = owner.client
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})
const get = (slug: string) => GET(new Request('http://localhost'), { params: Promise.resolve({ slug }) })

test('everything in a series comes out as one file, without the address of any stored file', async () => {
  const series = await createSeries(owner, 'एजेंट *बनाना*')
  const [one, two] = [
    await createEpisode(owner, series.id, [60], 'Tools'),
    await createEpisode(owner, series.id, [60], 'Memory'),
  ]
  // In another order than they were made.
  expect((await owner.client.rpc('reorder_episodes', { p_series_id: series.id, p_ids: [two, one] })).error).toBeNull()
  const [frame, pdf] = [await pendingUpload(owner.id), await pendingUpload(owner.id)]
  must(
    await owner.client
      .from('notes')
      .insert([
        { episode_id: one, at_seconds: 9, body_md: 'Later', kind: 'note' },
        { episode_id: one, at_seconds: 5, body_md: 'Saved frame', frame_storage_id: frame, kind: 'note' },
        { episode_id: one, at_seconds: 60, body_md: 'All of it', kind: 'recap' },
      ])
      .select('id'),
  )
  must(await owner.client.from('marks').insert({ episode_id: two, at_seconds: 7, reason: 'Why?' }).select('id'))
  must(
    await owner.client
      .from('materials')
      .insert([
        { series_id: series.id, kind: 'pdf', title: 'Paper', storage_id: pdf },
        { episode_id: one, kind: 'link', title: 'Site', url: 'https://example.com/a' },
      ])
      .select('id'),
  )
  const answer = await get(series.slug)
  expect(answer.status).toBe(200)
  expect(answer.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
  expect(answer.headers.get('content-disposition')).toBe(`attachment; filename="${series.slug}-notes.md"`)
  expect(answer.headers.get('cache-control')).toBe('private, no-store')
  const text = await answer.text()
  expect(text.startsWith('# एजेंट \\*बनाना\\*\n')).toBe(true)
  const order = [
    'Paper (PDF)',
    '## 1. Memory',
    'Why?',
    '## 2. Tools',
    'Saved frame',
    'at 0:05',
    'Later',
    '### Recap',
    'All of it',
    '[Site](<https://example.com/a>)',
  ]
  const places = order.map((words) => text.indexOf(words))
  expect(places).not.toContain(-1)
  expect(places).toEqual(places.toSorted((a, b) => a - b))
  expect(text).not.toContain('dev-storage')
  for (const id of [frame, pdf]) expect(text).not.toContain(id.replace('local/', '').replace('.mp4', ''))
})

test('nobody else gets it', async () => {
  const series = await createSeries(owner, 'Mine')
  request.client = second.client
  expect((await get(series.slug)).status).toBe(404)
  request.client = signedOut()
  expect((await get(series.slug)).status).toBe(401)
  request.client = owner.client
  expect((await get('no-such-series')).status).toBe(404)
  expect(must(await admin.from('series').select('id').eq('id', series.id))).toHaveLength(1)
})
