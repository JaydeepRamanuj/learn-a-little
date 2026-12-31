import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { POST as ticket } from '@/app/api/uploads/ticket/route'
import { newToken } from '@/lib/mcp/token'
import { joinSignedIn } from '@/server/join'
import { ownerOfToken } from '@/server/mcp'
import { isActive } from '@/server/person'
import { makeEverything, type Made } from './every-table'
import { admin, createGuest, createPerson, invite, must, removePerson, type Client, type Person } from './helpers'

const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('react', async (original) => ({ ...(await original<object>()), cache: <T>(f: T) => f }))
const as = (client: Client) => void (request.client = client)

/** Someone with a library of their own, then disabled while their session is still valid. */
let person: Person
let theirs: Made
let token: string
let owner: Person
let seriesId: string

beforeAll(async () => {
  ;[person, owner] = await Promise.all([createPerson('disabled'), createPerson('owner')])
  theirs = await makeEverything(person)
  const made = newToken()
  token = made.token
  must(
    await person.client
      .from('mcp_tokens')
      .insert({ name: 'Mine', ...made.row })
      .select(),
  )
  seriesId = theirs.seriesId
  must(
    await admin.from('profiles').update({ disabled_at: new Date().toISOString() }).eq('owner_id', person.id).select(),
  )
})
afterAll(async () => {
  await removePerson(person)
  await removePerson(owner)
})

test('reads nothing, their own included', async () => {
  for (const table of [
    'series',
    'episodes',
    'notes',
    'marks',
    'progress',
    'tags',
    'mcp_tokens',
    'user_settings',
    'questions',
  ] as const)
    expect(must(await person.client.from(table).select('owner_id'))).toEqual([])
  expect(must(await person.client.from('profiles').select('username'))).toEqual([])
  expect(must(await admin.from('notes').select('id').eq('owner_id', person.id)).length).toBeGreaterThan(0)
})

test('writes nothing, and its functions refuse', async () => {
  const before = must(await admin.from('notes').select().eq('owner_id', person.id))
  expect(
    (await person.client.from('notes').insert({ episode_id: theirs.bareEpisodeId, at_seconds: 1, body_md: 'x' })).error
      ?.code,
  ).toBe('42501')
  await person.client.from('notes').update({ body_md: 'Changed' }).eq('owner_id', person.id)
  await person.client.from('notes').delete().eq('owner_id', person.id)
  await person.client.from('profiles').update({ username: 'still_here' }).eq('owner_id', person.id)
  expect(must(await admin.from('notes').select().eq('owner_id', person.id))).toEqual(before)
  expect((await admin.from('profiles').select('username').eq('owner_id', person.id).single()).data?.username).not.toBe(
    'still_here',
  )
  expect(must(await person.client.rpc('owns_series', { series_id: seriesId }))).toBe(false)
  expect(must(await person.client.rpc('is_app_owner'))).toBe(false)
  expect(must(await person.client.rpc('may_ask'))).toBe(false)
  const answered = await person.client.rpc('answer_question', {
    p_attempt_id: crypto.randomUUID(),
    p_question_id: theirs.bareQuestionId,
    p_response: 'x',
    p_is_correct: true,
    p_before: null,
    p_after: null,
  })
  expect(answered.error?.code).toBe('42501')
  expect(must(await person.client.rpc('search_all', { p_query: 'mine', p_limit: 50 }))).toEqual([])
})

test('is refused wherever the server uses its own key for them', async () => {
  as(person.client)
  expect(await isActive()).toBe(false)
  const asked = new Request('http://localhost', {
    method: 'POST',
    body: JSON.stringify({ kind: 'image', contentType: 'image/webp', bytes: 10 }),
  })
  const pending = async () => must(await admin.from('storage_deletions').select('id').eq('owner_id', person.id)).length
  const before = await pending()
  expect((await ticket(asked)).status).toBe(401)
  expect(await pending()).toBe(before)
  expect(await ownerOfToken(`Bearer ${token}`)).toBeNull()
  const series = must(
    await owner.client
      .from('series')
      .insert({ title: 'Shared', slug: `s-${crypto.randomUUID()}` })
      .select()
      .single(),
  )
  const invitation = await invite(owner, series.id, person.email)
  expect(await joinSignedIn(invitation.token)).toMatchObject({ ok: false })
  expect(
    must(await admin.from('series_members').select('accepted_at').eq('id', invitation.id).single()).accepted_at,
  ).toBeNull()
  // Someone who isn't disabled still gets in, so it is the disabling that refuses.
  const guest = await createGuest('guest')
  try {
    const other = await invite(owner, series.id, guest.email)
    as(guest.client)
    expect(await joinSignedIn(other.token)).toMatchObject({ ok: true })
  } finally {
    await removePerson(guest)
  }
})
