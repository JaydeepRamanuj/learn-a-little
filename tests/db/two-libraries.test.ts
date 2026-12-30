import { Client as McpClient, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { GET as exportSeries } from '@/app/api/export/[slug]/route'
import { POST as mcp } from '@/app/api/mcp/route'
import { GET as offline } from '@/app/api/offline/route'
import { POST as ticket } from '@/app/api/uploads/ticket/route'
import { newToken } from '@/lib/mcp/token'
import { discover } from '@/server/discover'
import { listSeries } from '@/server/library'
import { addToLibrary, removeFromLibrary } from '@/server/saves'
import { search } from '@/server/search'
import { makeToken } from '@/server/tokens'
import { all, cases, DENIED, makeEverything, tables, untyped, type Made, type Row } from './every-table'
import { admin, createGuest, createPerson, must, removePerson, type Person } from './helpers'

/**
 * Two people, neither of them the admin, each with a full library: a series with a row in every table a person may
 * keep. Neither sees, changes or reaches anything of the other's, through the API, MCP, export, search or the device
 * copies. The admin runs the app and reads no one's library either.
 */
const request = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }))
vi.mock('next/navigation', () => ({ redirect: () => {}, notFound: () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const names = ['first', 'second', 'admin'] as const
type Name = (typeof names)[number]
const people = {} as Record<Name, Person>
const made = {} as Record<Name, Made>
const slugs = {} as Record<Name, string>
const claude = {} as Record<Name, McpClient>

async function connect(person: Person) {
  const { token, row } = newToken()
  must(
    await person.client
      .from('mcp_tokens')
      .insert({ name: 'Claude', ...row })
      .select('id'),
  )
  const client = new McpClient({ name: 'test', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://learn.test/api/mcp'), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (url, init) => mcp(new Request(url, init)),
    }),
  )
  return client
}

beforeAll(async () => {
  ;[people.first, people.second, people.admin] = await Promise.all([
    createGuest('first'),
    createGuest('second'),
    createPerson('admin'),
  ])
  for (const name of names) {
    // Made when someone first changes a setting.
    await people[name].client.from('user_settings').upsert({ owner_id: people[name].id }, { ignoreDuplicates: true })
    made[name] = await makeEverything(people[name], name === 'admin')
    slugs[name] = must(await admin.from('series').select('slug').eq('id', made[name].seriesId).single()).slug
    claude[name] = await connect(people[name])
  }
})
afterAll(async () => {
  for (const name of names) await claude[name]?.close()
  for (const name of names) await removePerson(people[name])
})

/** Whether this person keeps rows in this table. */
const keeps = (name: Name, table: string) => name === 'admin' || !cases[table]!.adminOnly

describe.each(names)('%s', (name) => {
  test.each(tables.filter(({ name: table }) => keeps(name, table) && !cases[table]!.serverOnly))(
    'keeps their own rows of $name and reads them',
    async ({ name: table }) => {
      const { columns } = cases[table]!
      const stored = must(await all.from(table).select('owner_id').eq('owner_id', people[name].id))
      expect(stored.length).toBeGreaterThan(0)
      const { data, error } = await untyped(people[name].client)
        .from(table)
        .select(columns ?? '*')
        .eq('owner_id', people[name].id)
      expect(error).toBeNull()
      expect(data).toHaveLength(stored.length)
    },
  )
})

test('someone who isn’t the admin may upload and let their own Claude in', async () => {
  request.client = people.first.client
  const asked = new Request('http://localhost', {
    method: 'POST',
    body: JSON.stringify({ kind: 'image', contentType: 'image/webp', bytes: 10 }),
  })
  const answer = await ticket(asked)
  expect(answer.status).toBe(201)
  const { storageId } = (await answer.json()) as { storageId: string }
  expect(must(await admin.from('storage_deletions').select('owner_id').eq('storage_id', storageId))).toEqual([
    { owner_id: people.first.id },
  ])
  expect(await makeToken('On my laptop')).toMatchObject({ ok: true })
})

/** Who tries, and whose library they try. */
const pairs = [
  ['first', 'second'],
  ['second', 'first'],
  ['admin', 'first'],
  ['first', 'admin'],
] as const

describe.each(pairs)('%s against %s', (reader, victim) => {
  const client = () => untyped(people[reader].client)
  const owned = tables.filter(({ name }) => keeps(victim, name))
  const stored = async (table: string, key: string) =>
    must(await all.from(table).select().eq('owner_id', people[victim].id).order(key)) as Row[]

  describe.each(owned)('$name', ({ name: table, key }) => {
    const item = cases[table]!

    test('reads none of it', async () => {
      // Everyone reads everyone's username, and nothing else of it.
      if (item.columns) return
      const { data } = await client().from(table).select().eq('owner_id', people[victim].id)
      expect(data ?? []).toEqual([])
    })

    test("can't add, change or delete anything of it", async () => {
      const before = await stored(table, key)
      const added = await client()
        .from(table)
        .insert((await item.another(people[victim].id, made[victim])) as never)
      expect(added.error?.code).toBe(DENIED)
      for (const row of before) {
        await client()
          .from(table)
          .update(item.change as never)
          .eq(key, row[key] as string)
        await client()
          .from(table)
          .delete()
          .eq(key, row[key] as string)
      }
      expect(await stored(table, key)).toEqual(before)
    })

    test("can't attach a row of their own to it", async () => {
      if (item.standsAlone || item.serverOnly) return
      const { error } = await client()
        .from(table)
        .insert((await item.another(people[reader].id, made[victim])) as never)
      expect(error?.code).toBe(DENIED)
    })
  })

  test("doesn't own, see or add to the other's series", async () => {
    const { seriesId, episodeId } = made[victim]
    expect(must(await people[reader].client.rpc('owns_series', { series_id: seriesId }))).toBe(false)
    expect(must(await people[reader].client.rpc('can_view_series', { series_id: seriesId }))).toBe(false)
    expect(must(await people[reader].client.rpc('can_view_episode', { episode_id: episodeId }))).toBe(false)
    const episode = await people[reader].client.rpc('create_episode', {
      p_series_id: seriesId,
      p_title: 'Mine',
      p_kind: 'video',
      p_parts: [{ storage_id: 'x', duration_seconds: 1, bytes: 1 }],
    })
    expect(['42501', '22023']).toContain(episode.error?.code)
    const chunks = await people[reader].client.rpc('match_chunks', {
      p_series_id: seriesId,
      p_embedding: JSON.stringify(Array.from({ length: 768 }, () => 0.1)),
      p_limit: 50,
    })
    expect(chunks.data ?? []).toEqual([])
  })

  test('finds only their own in a search', async () => {
    // Every library has a note and a transcript line that say "Mine".
    const found = must(await people[reader].client.rpc('search_all', { p_query: 'mine', p_limit: 50 }))
    expect(found.length).toBeGreaterThan(0)
    const others = [made[victim].episodeId, made[victim].bareEpisodeId]
    expect(found.filter((row) => others.includes(row.episode_id))).toEqual([])
    request.client = people[reader].client
    const results = await search('mine')
    const episodes = [...results.episodes, ...results.notes, ...results.transcripts].map((item) => item.episodeId)
    expect(episodes.length).toBeGreaterThan(0)
    expect(episodes.filter((id) => others.includes(id))).toEqual([])
  })

  test("gets no export, and no copy for a device, of the other's", async () => {
    request.client = people[reader].client
    const theirs = await exportSeries(new Request('http://localhost'), {
      params: Promise.resolve({ slug: slugs[victim] }),
    })
    expect(theirs.status).toBe(404)
    const own = await exportSeries(new Request('http://localhost'), {
      params: Promise.resolve({ slug: slugs[reader] }),
    })
    expect(own.status).toBe(200)
    const copies = await offline(
      new Request(`http://localhost/api/offline?episodes=${made[victim].episodeId},${made[reader].episodeId}`),
    )
    expect((await copies.json()).map((copy: { id: string }) => copy.id)).toEqual([made[reader].episodeId])
  })

  test("their Claude lists only their own episodes, and can't read the other's", async () => {
    const result = await claude[reader].callTool({ name: 'list_episodes', arguments: {} })
    const text = (result.content as { text: string }[])[0]!.text
    expect(text).toContain(made[reader].episodeId)
    expect(text).not.toContain(made[victim].episodeId)
    const context = await claude[reader].callTool({
      name: 'get_episode_context',
      arguments: { episode_id: made[victim].episodeId },
    })
    expect(context.isError).toBe(true)
    const quiz = await claude[reader].callTool({
      name: 'save_quiz',
      arguments: {
        episode_id: made[victim].bareEpisodeId,
        questions: [{ kind: 'short', prompt: 'Mine?', answer: 'Yes', explanation: 'Because', at_seconds: 1 }],
      },
    })
    expect(quiz.isError).toBe(true)
    expect(
      must(await admin.from('questions').select('id').eq('owner_id', people[reader].id).eq('prompt', 'Mine?')),
    ).toEqual([])
  })
})

test('a series shared with everyone is found in Discover, and is in a library and its search only once added', async () => {
  const { seriesId, episodeId } = made.first
  const share = async (visibility: 'public' | 'private') =>
    must(await people.first.client.from('series').update({ visibility }).eq('id', seriesId).select('id'))
  const { username } = must(await admin.from('profiles').select('username').eq('owner_id', people.first.id).single())
  request.client = people.second.client
  const library = async () => (await listSeries()).map(({ id }) => id)
  const found = async () => {
    const results = await search('mine')
    return [...results.episodes, ...results.notes, ...results.transcripts].map((item) => item.episodeId)
  }
  const discovered = async () => (await discover({ query: username })).series.map(({ id }) => id)
  const copies = async () =>
    (await (await offline(new Request(`http://localhost/api/offline?episodes=${episodeId}`))).json()).map(
      (copy: { id: string }) => copy.id,
    )

  expect(await discovered()).toEqual([])
  await share('public')
  try {
    expect(await discovered()).toEqual([seriesId])
    expect(await library()).not.toContain(seriesId)
    expect(await found()).not.toContain(episodeId)
    // It can be watched, and kept on the device, without adding it.
    expect(await copies()).toEqual([episodeId])

    expect(await addToLibrary(seriesId)).toEqual({ ok: true, data: undefined })
    // A second click is the same as one.
    expect(await addToLibrary(seriesId)).toEqual({ ok: true, data: undefined })
    expect(await library()).toContain(seriesId)
    expect(await found()).toContain(episodeId)
    // Their own come first.
    expect((await library()).at(0)).toBe(made.second.seriesId)

    await share('private')
    expect(await discovered()).toEqual([])
    expect(await library()).not.toContain(seriesId)
    expect(await found()).not.toContain(episodeId)
    expect(await copies()).toEqual([])
    // Kept, for when it is public again.
    await share('public')
    expect(await library()).toContain(seriesId)

    expect(await removeFromLibrary(seriesId)).toEqual({ ok: true, data: undefined })
    expect(await library()).not.toContain(seriesId)
    expect(await discovered()).toEqual([seriesId])
  } finally {
    await share('private')
  }
})

test('nobody adds their own series, or one they may not see, to their library', async () => {
  request.client = people.first.client
  // Their own is in their library already, so nothing is added.
  await addToLibrary(made.first.seriesId)
  expect(await addToLibrary(made.second.seriesId)).toMatchObject({ ok: false })
  const saved = must(await admin.from('series_saves').select('series_id').eq('owner_id', people.first.id))
  expect(saved).not.toContainEqual({ series_id: made.first.seriesId })
  expect(saved).not.toContainEqual({ series_id: made.second.seriesId })
})
