import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { all, cases, DENIED, makeEverything, tables, untyped, type Made, type Row } from './every-table'
import { admin, createGuest, createPerson, invite, letIn, must, removePerson, sql, type Person } from './helpers'

/**
 * Everyone there is, against every table and every function. The lists come from the database, so a new table or function
 * fails here until someone has decided what invited people may do with it.
 */
/** `disabled` was a member, until the admin disabled their account. */
const kinds = ['member', 'removed', 'invited', 'stranger', 'disabled'] as const
type Kind = (typeof kinds)[number]

/** What a member may read of the owner's. Everything else is nobody's business. */
const READABLE = ['series', 'episodes', 'episode_parts', 'materials', 'transcript_segments']
/** What a member may keep of their own beside the owner's episodes. */
const PERSONAL = ['progress', 'watch_log', 'notes', 'marks']
/** What everyone keeps in a library of their own, whatever they were invited to. */
const OWN_LIBRARY = ['series', 'tags', 'mcp_tokens']

let owner: Person
let shared: Made
/** Another series of the same owner, with everything in it too, that nobody is invited to. */
let other: Made
const people = {} as Record<Kind, Person>

beforeAll(async () => {
  owner = await createPerson('owner')
  await Promise.all(kinds.map(async (kind) => (people[kind] = await createGuest(kind))))
  shared = await makeEverything(owner)
  other = await makeEverything(owner)
  await letIn(owner, shared.seriesId, people.member)
  const { id } = await letIn(owner, shared.seriesId, people.removed)
  must(await owner.client.from('series_members').update({ removed_at: new Date().toISOString() }).eq('id', id).select())
  await invite(owner, shared.seriesId, people.invited.email)
  await letIn(owner, shared.seriesId, people.disabled)
  must(
    await admin
      .from('profiles')
      .update({ disabled_at: new Date().toISOString() })
      .eq('owner_id', people.disabled.id)
      .select(),
  )
})
afterAll(async () => {
  await removePerson(owner)
  for (const person of Object.values(people)) await removePerson(person)
})

describe.each(kinds)('%s', (kind) => {
  const client = () => untyped(people[kind].client)
  const isMember = kind === 'member'

  describe.each(tables)('$name', ({ name, key }) => {
    const item = cases[name]!
    const stored = async () => must(await all.from(name).select().eq('owner_id', owner.id).order(key)) as Row[]
    const reads = isMember && READABLE.includes(name)

    test(reads ? 'reads what is in the shared series, and only that' : "reads nothing of the owner's", async () => {
      const { data } = await client().from(name).select().eq('owner_id', owner.id)
      const seen = (data ?? []) as Row[]
      if (!reads) return expect(seen).toEqual([])
      const theirs = (row: Row, { seriesId, episodeId, bareEpisodeId }: Made) =>
        name === 'series'
          ? row.id === seriesId
          : row.series_id === seriesId || row.episode_id === episodeId || row.episode_id === bareEpisodeId
      const everything = await stored()
      expect(everything.filter((row) => theirs(row, other)).length).toBeGreaterThan(0)
      const inSeries = everything.filter((row) => theirs(row, shared)).map((row) => row.id)
      expect(inSeries.length).toBeGreaterThan(0)
      expect(seen.map((row) => row.id).toSorted()).toEqual(inSeries.toSorted())
    })

    test("can't add, change or delete anything in the owner's name", async () => {
      // Pending uploads are made for the attempt, so they come before the picture that is compared.
      const attempt = await item.another(owner.id, shared)
      const before = await stored()
      const added = await client()
        .from(name)
        .insert(attempt as never)
      expect(added.error?.code).toBe(DENIED)
      for (const row of before) {
        await client()
          .from(name)
          .update(item.change as never)
          .eq(key, row[key] as string)
        await client()
          .from(name)
          .delete()
          .eq(key, row[key] as string)
      }
      expect(await stored()).toEqual(before)
    })

    const keeps = (isMember && PERSONAL.includes(name)) || (kind !== 'disabled' && OWN_LIBRARY.includes(name))
    test(keeps ? 'keeps rows of their own' : 'has no rows of their own', async () => {
      // Everyone has settings.
      if (name === 'user_settings') return
      const me = people[kind].id
      const row = await item.another(me, shared)
      const { error } = await client()
        .from(name)
        .insert(row as never)
      if (!keeps) return expect(error?.code).toBe(DENIED)
      expect(error).toBeNull()
      const mine = () => client().from(name).select().eq('owner_id', me)
      expect(must(await mine())).toHaveLength(1)
      const changed = await client()
        .from(name)
        .update(item.change as never)
        .eq('owner_id', me)
      expect(changed.error).toBeNull()
      // A time comes back in the database's own way of writing it.
      const [kept] = must(await mine()) as Row[]
      for (const [column, value] of Object.entries(item.change))
        if (typeof value === 'string' && !Number.isNaN(Date.parse(value)))
          expect(Date.parse(kept![column] as string)).toBe(Date.parse(value))
        else expect(kept![column]).toEqual(value)
      // Nobody else sees it, the owner of the series included.
      expect(must(await untyped(owner.client).from(name).select().eq('owner_id', me))).toEqual([])
      // A token is revoked, as just now, and never deleted.
      if (name === 'mcp_tokens') return
      expect((await client().from(name).delete().eq('owner_id', me)).error).toBeNull()
      expect(must(await mine())).toEqual([])
      // A row of their own library is attached to nothing of the owner's.
      if (item.standsAlone) return
      const elsewhere = await client()
        .from(name)
        .insert((await item.another(me, other)) as never)
      expect(elsewhere.error?.code).toBe(DENIED)
    })
  })

  test("can't become the owner of the app", async () => {
    const mine = people[kind]
    expect((await mine.client.from('user_settings').insert({ is_owner: true })).error?.code).toBe(DENIED)
    await mine.client.from('user_settings').upsert({ owner_id: mine.id }, { ignoreDuplicates: true })
    const { error } = await mine.client.from('user_settings').update({ is_owner: true }).eq('owner_id', mine.id)
    expect(error?.code).toBe(DENIED)
  })
})

/** How each function answers someone who isn't the owner. `member` where a member gets something else. */
type Answer = 'refused' | 'nothing' | unknown
const calls: Record<
  string,
  { args: () => Record<string, unknown>; others: Answer; member?: Answer; disabled?: Answer }
> = {
  owns_series: { args: () => ({ series_id: shared.seriesId }), others: false },
  owns_episode: { args: () => ({ episode_id: shared.episodeId }), others: false },
  can_view_series: { args: () => ({ series_id: shared.seriesId }), others: false, member: true },
  can_view_episode: { args: () => ({ episode_id: shared.episodeId }), others: false, member: true },
  is_app_owner: { args: () => ({}), others: false },
  is_active: { args: () => ({}), others: true, disabled: false },
  may_ask: { args: () => ({}), others: false },
  // Not even a member, until the owner turns it on.
  is_shown_notes: { args: () => ({ episode_id: shared.episodeId, author: owner.id }), others: false },
  create_episode: {
    args: () => ({
      p_series_id: shared.seriesId,
      p_title: 'Mine',
      p_kind: 'video',
      p_parts: [{ storage_id: 'x', duration_seconds: 1, bytes: 1 }],
    }),
    others: 'refused',
  },
  // They have none, so the list is wrong before anything else.
  reorder_series: { args: () => ({ p_ids: [shared.seriesId] }), others: 'refused' },
  reorder_episodes: {
    args: () => ({ p_series_id: shared.seriesId, p_ids: [shared.bareEpisodeId, shared.episodeId] }),
    others: 'refused',
  },
  save_progress: {
    args: () => ({ p_episode_id: shared.episodeId, p_position: 3, p_recorded_at: new Date().toISOString() }),
    others: 'refused',
    member: 'nothing',
  },
  log_watch: {
    args: () => ({ p_episode_id: shared.episodeId, p_day: '2026-01-05', p_seconds: 1 }),
    others: 'refused',
    member: 'nothing',
  },
  tag_episode: { args: () => ({ p_episode_id: shared.episodeId, p_name: 'Mine' }), others: 'refused' },
  // Only words. It reads nothing.
  search_words: { args: () => ({ p_text: 'one' }), others: "'one':1" },
  search_all: { args: () => ({ p_query: 'mine', p_limit: 50 }), others: 'nothing', member: 'the transcript' },
  answer_question: {
    args: () => ({
      p_attempt_id: randomUUID(),
      p_question_id: shared.bareQuestionId,
      p_response: 'x',
      p_is_correct: true,
      p_before: null,
      p_after: null,
    }),
    others: 'refused',
  },
  match_chunks: {
    args: () => ({
      p_series_id: shared.seriesId,
      p_embedding: JSON.stringify(Array.from({ length: 768 }, () => 0.1)),
      p_limit: 50,
    }),
    others: 'nothing',
  },
}

const functions = await sql<{ name: string; open: boolean }>(`
  select p.proname as name, has_function_privilege('authenticated', p.oid, 'execute') as open
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype order by 1`)

test('every function anyone signed in may call is in the grid, and the rest are closed', () => {
  expect(functions.filter(({ open }) => open).map(({ name }) => name)).toEqual(Object.keys(calls).toSorted())
  expect(functions.filter(({ open }) => !open).map(({ name }) => name)).toEqual([
    'accept_invitation',
    'account_exists',
    'give_back_code',
    'read_invitation',
    'replace_chunks',
    'replace_transcript',
    'save_quiz',
    'take_code',
    'weak_questions',
  ])
})

describe.each(kinds)('%s calls', (kind) => {
  test.each(Object.keys(calls))('%s', async (name) => {
    const { args, others, member, disabled } = calls[name]!
    const wanted =
      kind === 'member' && member !== undefined
        ? member
        : kind === 'disabled' && disabled !== undefined
          ? disabled
          : others
    const { data, error } = await untyped(people[kind].client).rpc(name as never, args() as never)
    if (wanted === 'refused') return expect(['42501', '22023']).toContain(error?.code)
    expect(error).toBeNull()
    if (wanted === 'the transcript')
      expect(data).toMatchObject([{ kind: 'transcript', episode_id: shared.episodeId, snippet: 'Mine' }])
    else if (wanted === 'nothing') expect(data ?? []).toEqual([])
    else expect(data).toEqual(wanted)
  })

  test('changed nothing of the owner', async () => {
    const order = must(await admin.from('episodes').select('id').eq('series_id', shared.seriesId).order('position'))
    expect(order.map(({ id }) => id)).toEqual([shared.episodeId, shared.bareEpisodeId])
  })
})
