import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { all, cases, DENIED, makeEverything, tables, untyped, type Made, type Row } from './every-table'
import { admin, createGuest, createPerson, invite, letIn, must, removePerson, sql, type Person } from './helpers'

/**
 * Everyone there is, against every table and every function, for a series shared with everyone and for one that isn't.
 * The lists come from the database, so a new table or function fails here until someone has decided what people who
 * don't own a series may do with it.
 */
/**
 * `disabled` was a member, until the admin disabled their account. `viewer` wrote a note while the series was public,
 * and `saver` added it to their library then. Neither was shared with by name.
 */
const kinds = ['member', 'removed', 'invited', 'stranger', 'disabled', 'viewer', 'saver'] as const
type Kind = (typeof kinds)[number]
const visibilities = ['private', 'public'] as const
type Visibility = (typeof visibilities)[number]

/** What someone who may watch reads of the owner's. Everything else is nobody's business. */
const READABLE = ['series', 'episodes', 'episode_parts', 'materials', 'transcript_segments']
/** What someone who may watch keeps of their own beside the owner's episodes. */
const PERSONAL = ['progress', 'watch_log', 'notes', 'marks', 'series_saves']
/** What everyone keeps in a library of their own, whatever they were invited to. */
const OWN_LIBRARY = ['series', 'tags', 'mcp_tokens']

/** Who may watch it: those shared with by name, and everyone with an account while it is public. */
const watches = (kind: Kind, visibility: Visibility) =>
  kind === 'member' || (visibility === 'public' && kind !== 'disabled')
/** Whose library and search it is in. Being allowed to watch a public series puts it nowhere. */
const inLibrary = (kind: Kind, visibility: Visibility) =>
  kind === 'member' || (kind === 'saver' && visibility === 'public')

let owner: Person
let shared: Made
/** Shared's title, which no other test uses, to find it in Discover. */
const title = `Grid ${randomUUID()}`
/** Another series of the same owner, with everything in it too, that nobody is invited to. */
let other: Made
const people = {} as Record<Kind, Person>
const usernames = {} as Record<Kind, string>

const setVisibility = async (visibility: Visibility) =>
  must(await owner.client.from('series').update({ visibility }).eq('id', shared.seriesId).select('id'))

beforeAll(async () => {
  owner = await createPerson('owner')
  await Promise.all(kinds.map(async (kind) => (people[kind] = await createGuest(kind))))
  for (const { owner_id, username } of must(
    await admin
      .from('profiles')
      .select('owner_id, username')
      .in(
        'owner_id',
        kinds.map((kind) => people[kind].id),
      ),
  ))
    usernames[kinds.find((kind) => people[kind].id === owner_id)!] = username
  shared = await makeEverything(owner)
  other = await makeEverything(owner)
  must(await owner.client.from('series').update({ title }).eq('id', shared.seriesId).select('id'))
  await letIn(owner, shared.seriesId, people.member)
  const { id } = await letIn(owner, shared.seriesId, people.removed)
  must(await owner.client.from('series_members').update({ removed_at: new Date().toISOString() }).eq('id', id).select())
  await invite(owner, shared.seriesId, people.invited.email)
  await letIn(owner, shared.seriesId, people.disabled)
  await setVisibility('public')
  must(
    await people.viewer.client
      .from('notes')
      .insert({ episode_id: shared.episodeId, at_seconds: 3, body_md: 'Seen in public' })
      .select('id'),
  )
  must(await people.saver.client.from('series_saves').insert({ series_id: shared.seriesId }).select('id'))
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

/** How each function answers someone who isn't the owner. */
type Answer = 'refused' | 'nothing' | 'the transcript' | 'the series' | unknown
const calls: Record<
  string,
  { args: () => Record<string, unknown>; answer: (kind: Kind, visibility: Visibility) => Answer }
> = {
  owns_series: { args: () => ({ series_id: shared.seriesId }), answer: () => false },
  owns_episode: { args: () => ({ episode_id: shared.episodeId }), answer: () => false },
  can_view_series: { args: () => ({ series_id: shared.seriesId }), answer: watches },
  can_view_episode: { args: () => ({ episode_id: shared.episodeId }), answer: watches },
  in_my_library: { args: () => ({ series_id: shared.seriesId }), answer: inLibrary },
  my_library: {
    args: () => ({}),
    answer: (kind, visibility) => (inLibrary(kind, visibility) ? 'the series' : 'nothing'),
  },
  discover_series: {
    args: () => ({ p_query: title, p_offset: 0 }),
    answer: (kind, visibility) => (watches(kind, visibility) && visibility === 'public' ? 'the series' : 'nothing'),
  },
  is_app_owner: { args: () => ({}), answer: () => false },
  is_active: { args: () => ({}), answer: (kind) => kind !== 'disabled' },
  may_ask: { args: () => ({}), answer: () => false },
  // Not even a member, until the owner turns it on.
  is_shown_notes: { args: () => ({ episode_id: shared.episodeId, author: owner.id }), answer: () => false },
  others_keep_notes: { args: () => ({ p_series_id: shared.seriesId }), answer: () => false },
  share_with: {
    args: () => ({ p_series_id: shared.seriesId, p_username: usernames.stranger }),
    answer: () => 'refused',
  },
  // Of a series nobody was let into, so that the member stays one.
  leave_series: {
    args: () => ({ p_series_id: other.seriesId }),
    answer: (kind) => (kind === 'disabled' ? 'refused' : 'nothing'),
  },
  create_episode: {
    args: () => ({
      p_series_id: shared.seriesId,
      p_title: 'Mine',
      p_kind: 'video',
      p_parts: [{ storage_id: 'x', duration_seconds: 1, bytes: 1 }],
    }),
    answer: () => 'refused',
  },
  // They have none, so the list is wrong before anything else.
  reorder_series: { args: () => ({ p_ids: [shared.seriesId] }), answer: () => 'refused' },
  reorder_episodes: {
    args: () => ({ p_series_id: shared.seriesId, p_ids: [shared.bareEpisodeId, shared.episodeId] }),
    answer: () => 'refused',
  },
  save_progress: {
    args: () => ({ p_episode_id: shared.episodeId, p_position: 3, p_recorded_at: new Date().toISOString() }),
    answer: (kind, visibility) => (watches(kind, visibility) ? 'nothing' : 'refused'),
  },
  log_watch: {
    args: () => ({ p_episode_id: shared.episodeId, p_day: '2026-01-05', p_seconds: 1 }),
    answer: (kind, visibility) => (watches(kind, visibility) ? 'nothing' : 'refused'),
  },
  tag_episode: { args: () => ({ p_episode_id: shared.episodeId, p_name: 'Mine' }), answer: () => 'refused' },
  // A transcript of someone else's episode, and pieces for questions without Ask.
  save_transcript: {
    args: () => ({ p_episode_id: shared.episodeId, p_segments: [{ start_seconds: 1, end_seconds: 2, text: 'Mine' }] }),
    answer: () => 'refused',
  },
  save_chunks: {
    args: () => ({ p_episode_id: shared.episodeId, p_transcript_at: new Date().toISOString(), p_chunks: [] }),
    answer: () => 'refused',
  },
  // Only words. It reads nothing.
  search_words: { args: () => ({ p_text: 'one' }), answer: () => "'one':1" },
  search_all: {
    args: () => ({ p_query: 'mine', p_limit: 50 }),
    answer: (kind, visibility) => (inLibrary(kind, visibility) ? 'the transcript' : 'nothing'),
  },
  answer_question: {
    args: () => ({
      p_attempt_id: randomUUID(),
      p_question_id: shared.bareQuestionId,
      p_response: 'x',
      p_is_correct: true,
      p_before: null,
      p_after: null,
    }),
    answer: () => 'refused',
  },
  match_chunks: {
    args: () => ({
      p_series_id: shared.seriesId,
      p_embedding: JSON.stringify(Array.from({ length: 768 }, () => 0.1)),
      p_limit: 50,
    }),
    answer: () => 'nothing',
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

describe.each(visibilities)('a %s series', (visibility) => {
  beforeAll(() => setVisibility(visibility))

  test('a note written while it was public is out of reach while it is private, and back when it is public', async () => {
    const { data } = await people.viewer.client.from('notes').select('body_md').eq('owner_id', people.viewer.id)
    expect(data).toEqual(visibility === 'public' ? [{ body_md: 'Seen in public' }] : [])
    expect(must(await admin.from('notes').select('body_md').eq('owner_id', people.viewer.id))).toEqual([
      { body_md: 'Seen in public' },
    ])
  })

  describe.each(kinds)('%s', (kind) => {
    const client = () => untyped(people[kind].client)
    const sees = watches(kind, visibility)

    describe.each(tables)('$name', ({ name, key }) => {
      const item = cases[name]!
      const stored = async () => must(await all.from(name).select().eq('owner_id', owner.id).order(key)) as Row[]
      const reads = sees && READABLE.includes(name)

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

      // What is shared by name is in the library already, so it isn't added as well.
      const keeps =
        (sees && PERSONAL.includes(name) && !(name === 'series_saves' && kind === 'member')) ||
        (kind !== 'disabled' && OWN_LIBRARY.includes(name))
      test(keeps ? 'keeps rows of their own' : 'has no rows of their own', async () => {
        // Everyone has settings.
        if (name === 'user_settings') return
        const me = people[kind].id
        const mine = () => client().from(name).select().eq('owner_id', me)
        if (kind === 'saver' && name === 'series_saves') {
          // Saved once, and kept while it is private.
          expect(must(await mine())).toHaveLength(1)
          const again = await client()
            .from(name)
            .insert((await item.another(me, shared)) as never)
          // Once is enough: it is in their library already.
          return expect(again.error?.code).toBe(DENIED)
        }
        if (!keeps) {
          const { error } = await client()
            .from(name)
            .insert((await item.another(me, shared)) as never)
          return expect(error?.code).toBe(DENIED)
        }
        const before = must(await mine()) as Row[]
        const { data: added, error } = await client()
          .from(name)
          .insert((await item.another(me, shared)) as never)
          .select(key)
          .maybeSingle()
        expect(error).toBeNull()
        const id = (added as unknown as Row)[key] as string
        const it = () => client().from(name).select().eq(key, id)
        expect(must(await mine())).toHaveLength(before.length + 1)
        if (Object.keys(item.change).length) {
          const changed = await client()
            .from(name)
            .update(item.change as never)
            .eq(key, id)
          expect(changed.error).toBeNull()
          // A time comes back in the database's own way of writing it.
          const [kept] = must(await it()) as Row[]
          for (const [column, value] of Object.entries(item.change))
            if (typeof value === 'string' && !Number.isNaN(Date.parse(value)))
              expect(Date.parse(kept![column] as string)).toBe(Date.parse(value))
            else expect(kept![column]).toEqual(value)
        }
        // Nobody else sees it, the owner of the series included.
        expect(must(await untyped(owner.client).from(name).select().eq('owner_id', me))).toEqual([])
        // A token is revoked, as just now, and never deleted.
        if (name === 'mcp_tokens') return
        expect((await client().from(name).delete().eq(key, id)).error).toBeNull()
        expect(must(await mine())).toHaveLength(before.length)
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

  describe.each(kinds)('%s calls', (kind) => {
    test.each(Object.keys(calls))('%s', async (name) => {
      const { args, answer } = calls[name]!
      const wanted = answer(kind, visibility)
      const { data, error } = await untyped(people[kind].client).rpc(name as never, args() as never)
      if (wanted === 'refused') return expect(['42501', '22023']).toContain(error?.code)
      expect(error).toBeNull()
      if (wanted === 'the transcript')
        expect(data).toMatchObject([{ kind: 'transcript', episode_id: shared.episodeId, snippet: 'Mine' }])
      else if (wanted === 'the series')
        expect((data as unknown as Row[]).map((row) => row.id)).toEqual([shared.seriesId])
      else if (wanted === 'nothing') expect(data ?? []).toEqual([])
      else expect(data).toEqual(wanted)
    })

    test('changed nothing of the owner', async () => {
      const order = must(await admin.from('episodes').select('id').eq('series_id', shared.seriesId).order('position'))
      expect(order.map(({ id }) => id)).toEqual([shared.episodeId, shared.bareEpisodeId])
    })
  })
})
