import { createHash, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  pendingUpload,
  removePerson,
  signedOut,
  sql,
  type Person,
} from './helpers'

/**
 * Reads the list of tables from the database, so a new table is tested as soon as it exists.
 * Each table needs an entry in `cases`; without one its test fails and says so.
 */
interface Case {
  /** Prepares one row that belongs to `owner`. Its key is `id`, or `owner_id` where that is the key. */
  row: (owner: Person, made: Made) => Promise<unknown>
  /** A valid row in the owner's name that could be added beside theirs. */
  another: (ownerId: string, made: Made) => Promise<Row>
  /** Columns someone else would like to change. */
  change: Row
  /** A second person may have a row of their own here, attached to nothing of the owner's. */
  standsAlone?: true
  /** Only the server touches this table, so not even the owner can read it through the API. */
  serverOnly?: true
}
type Row = Record<string, unknown>
interface Made {
  seriesId: string
  /** Has one part, origin details, progress, watch time, a note, a mark, a tag and a material. */
  episodeId: string
  /** Has nothing attached, so that a second row can be added without breaking a unique rule. */
  bareEpisodeId: string
  tagId: string
  /** Neither has been answered. The first gets an answer and comes back, the second stays bare. */
  questionId: string
  bareQuestionId: string
}

const cases: Record<string, Case> = {
  series: {
    row: async () => {},
    another: async (owner_id) => ({ owner_id, title: 'Another', slug: `s-${randomUUID()}` }),
    change: { title: 'Taken' },
    standsAlone: true,
  },
  episodes: {
    row: async () => {},
    another: async (owner_id, made) => ({ owner_id, series_id: made.seriesId, title: 'Another', kind: 'video' }),
    change: { title: 'Taken' },
  },
  episode_parts: {
    row: async () => {},
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      part_index: 1,
      storage_id: await pendingUpload(owner_id),
      duration_seconds: 10,
      bytes: 10,
    }),
    change: { duration_seconds: 1 },
  },
  episode_origins: {
    row: async (owner, made) =>
      must(
        await owner.client
          .from('episode_origins')
          .insert({ episode_id: made.episodeId, prompt: 'Explain it' })
          .select(),
      ),
    another: async (owner_id, made) => ({ owner_id, episode_id: made.bareEpisodeId, prompt: 'Another' }),
    change: { prompt: 'Taken' },
  },
  progress: {
    row: async (owner, made) =>
      must(
        await owner.client
          .from('progress')
          .insert({ episode_id: made.episodeId, position_seconds: 5, recorded_at: new Date().toISOString() })
          .select(),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      position_seconds: 1,
      recorded_at: new Date().toISOString(),
    }),
    change: { position_seconds: 1 },
  },
  watch_log: {
    row: async (owner, made) =>
      must(
        await owner.client
          .from('watch_log')
          .insert({ episode_id: made.episodeId, day: '2026-01-05', seconds_watched: 5 })
          .select(),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      day: '2026-01-05',
      seconds_watched: 1,
    }),
    change: { seconds_watched: 1 },
  },
  notes: {
    row: async (owner, made) =>
      must(
        await owner.client
          .from('notes')
          .insert({ episode_id: made.episodeId, at_seconds: 5, body_md: 'Mine' })
          .select(),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      at_seconds: 1,
      body_md: 'Another',
    }),
    change: { body_md: 'Taken' },
  },
  marks: {
    row: async (owner, made) =>
      must(await owner.client.from('marks').insert({ episode_id: made.episodeId, at_seconds: 5 }).select()),
    another: async (owner_id, made) => ({ owner_id, episode_id: made.bareEpisodeId, at_seconds: 1 }),
    change: { reason: 'Taken' },
  },
  materials: {
    row: async (owner, made) =>
      must(
        await owner.client
          .from('materials')
          .insert([
            { series_id: made.seriesId, kind: 'link', title: 'Paper', url: 'https://example.com' },
            { episode_id: made.episodeId, kind: 'markdown', title: 'Summary', body_md: 'Mine' },
          ])
          .select(),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      kind: 'pdf',
      title: 'Another',
      storage_id: await pendingUpload(owner_id),
    }),
    change: { title: 'Taken' },
  },
  tags: {
    row: async (owner) => must(await owner.client.from('tags').insert({ name: 'Mine' }).select()),
    another: async (owner_id) => ({ owner_id, name: `Another ${randomUUID()}` }),
    change: { name: 'Taken' },
    standsAlone: true,
  },
  episode_tags: {
    row: async (owner, made) =>
      must(await owner.client.from('episode_tags').insert({ episode_id: made.episodeId, tag_id: made.tagId }).select()),
    another: async (owner_id, made) => ({ owner_id, episode_id: made.bareEpisodeId, tag_id: made.tagId }),
    change: { tag_id: randomUUID() },
  },
  transcript_segments: {
    // Only the laptop script writes these, so not even the owner can through the API.
    row: async (owner, made) =>
      must(
        await admin.rpc('replace_transcript', {
          p_owner_id: owner.id,
          p_episode_id: made.episodeId,
          p_segments: [{ start_seconds: 1, end_seconds: 2, text: 'Mine' }],
        }),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      start_seconds: 1,
      end_seconds: 2,
      text: 'Another',
    }),
    change: { text: 'Taken' },
  },
  questions: {
    // Only Claude writes these, through the MCP server. The two rows are made below, because others need them.
    row: async () => {},
    another: async (owner_id, made) => ({
      owner_id,
      episode_id: made.bareEpisodeId,
      kind: 'short',
      prompt: 'Another?',
      answer: 'Yes',
      explanation: 'Because',
      at_seconds: 1,
      position: 0,
    }),
    change: { answer: 'Taken' },
  },
  attempts: {
    row: async (owner, made) =>
      must(
        await admin
          .from('attempts')
          .insert({ owner_id: owner.id, question_id: made.questionId, response: 'Mine', is_correct: false })
          .select(),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      question_id: made.bareQuestionId,
      response: 'Another',
      is_correct: true,
    }),
    change: { is_correct: true },
  },
  review_items: {
    row: async (owner, made) =>
      must(
        await admin
          .from('review_items')
          .insert({ owner_id: owner.id, question_id: made.questionId, step: 1, due_on: '2026-01-06' })
          .select(),
      ),
    another: async (owner_id, made) => ({
      owner_id,
      question_id: made.bareQuestionId,
      step: 1,
      due_on: '2026-01-06',
    }),
    change: { due_on: '2030-01-01' },
  },
  mcp_tokens: {
    row: async (owner) => must(await owner.client.from('mcp_tokens').insert(token('Mine')).select()),
    another: async (owner_id) => ({ owner_id, ...token('Another') }),
    change: { revoked_at: '2026-01-05T00:00:00Z' },
    standsAlone: true,
  },
  transcript_chunks: {
    row: async (owner, made) =>
      must(await admin.from('transcript_chunks').insert(chunk(owner.id, made.episodeId)).select()),
    another: async (owner_id, made) => chunk(owner_id, made.episodeId),
    change: { text: 'Taken' },
  },
  user_settings: {
    row: async (owner) => must(await owner.client.from('user_settings').insert({ timezone: 'Asia/Kolkata' }).select()),
    another: async (owner_id) => ({ owner_id }),
    change: { weekly_goal_minutes: 1 },
    standsAlone: true,
  },
  storage_usage: {
    row: async (owner) =>
      must(
        await owner.client
          .from('storage_usage')
          .insert({ payload: { creditsUsed: 1 }, fetched_at: new Date().toISOString() })
          .select(),
      ),
    another: async (owner_id) => ({ owner_id, payload: {}, fetched_at: new Date().toISOString() }),
    change: { payload: {} },
    standsAlone: true,
  },
  storage_deletions: {
    row: async (owner) => pendingUpload(owner.id),
    another: async (owner_id) => ({
      owner_id,
      storage_id: `test/${randomUUID()}`,
      not_before: new Date().toISOString(),
    }),
    change: { not_before: '2020-01-01T00:00:00Z' },
    serverOnly: true,
  },
}

const chunk = (owner_id: string, episode_id: string) => ({
  owner_id,
  episode_id,
  start_seconds: 0,
  end_seconds: 1,
  text: 'Said',
  embedding: JSON.stringify(Array.from({ length: 768 }, () => 0.1)),
})
const token = (name: string) => ({
  name,
  token_hash: createHash('sha256').update(randomUUID()).digest('hex'),
  last_four: 'abcd',
})

const DENIED = '42501' // the database's own code for "not allowed", from a missing grant or a policy

const tables = await sql<{ name: string; secured: boolean; key: string }>(`
  select c.relname as name, c.relrowsecurity as secured,
    case when exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'id' and not a.attisdropped)
      then 'id' else 'owner_id' end as key
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  order by 1`)

// The names come from the database, so these clients can't be typed by table.
type Untyped = ReturnType<typeof createClient>
const untyped = (client: unknown) => client as Untyped
const all = untyped(admin)

let owner: Person
let second: Person
let made: Made

beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
  const series = await createSeries(owner)
  const episodeId = await createEpisode(owner, series.id)
  const question = { owner_id: owner.id, episode_id: episodeId, kind: 'short', answer: 'Yes', explanation: 'Because' }
  const questions = must(
    await admin
      .from('questions')
      .insert([
        { ...question, prompt: 'One?', at_seconds: 1, position: 0 },
        { ...question, prompt: 'Two?', at_seconds: 2, position: 1 },
      ])
      .select('id'),
  )
  made = {
    seriesId: series.id,
    episodeId,
    questionId: questions[0]!.id,
    bareQuestionId: questions[1]!.id,
    bareEpisodeId: await createEpisode(owner, series.id),
    tagId: must(await owner.client.from('tags').insert({ name: 'On an episode' }).select('id').single()).id,
  }
  for (const item of Object.values(cases)) await item.row(owner, made)
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

test('there are tables to check', () => expect(tables.length).toBeGreaterThanOrEqual(14))

test('every table has row-level security, an owner and a creation time', async () => {
  expect(tables.filter((table) => !table.secured)).toEqual([])
  const columns = await sql<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns
     where table_schema = 'public' and column_name in ('owner_id', 'created_at') and is_nullable = 'NO'`,
  )
  expect(columns).toHaveLength(tables.length * 2)
})

test('a signed-out visitor has no privilege on any table and can call no function', async () => {
  const privileges = await sql(`
    select c.relname, p.privilege
    from pg_class c, unnest(array['select','insert','update','delete','truncate','references','trigger']) p(privilege)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m')
      and has_table_privilege('anon', c.oid, p.privilege)`)
  expect(privileges).toEqual([])
  const functions = await sql(`
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')`)
  expect(functions).toEqual([])
})

test('every function has a fixed search path', async () => {
  const loose = await sql(`
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not coalesce(p.proconfig @> array['search_path=""'], false)`)
  expect(loose).toEqual([])
})

describe.each(tables)('$name', ({ name, key }) => {
  const item = () => {
    const found = cases[name]
    if (!found) throw new Error(`Add "${name}" to the cases in this file, so that its access rules are tested.`)
    return found
  }
  const stored = async () => must(await all.from(name).select().eq('owner_id', owner.id).order(key)) as Row[]
  const attackers = [
    ['a second person', () => untyped(second.client)],
    ['a signed-out visitor', () => untyped(signedOut())],
  ] as const

  test('the owner sees their own row', async () => {
    expect((await stored()).length).toBeGreaterThan(0)
    const { data, error } = await untyped(owner.client).from(name).select()
    if (item().serverOnly) expect(error?.code).toBe(DENIED)
    else expect(data?.length).toBe((await stored()).length)
  })

  describe.each(attackers)('%s', (_, attacker) => {
    test('sees nothing', async () => {
      const { data } = await attacker().from(name).select()
      expect(data ?? []).toEqual([])
    })

    test("can't add a row in the owner's name", async () => {
      const before = await stored()
      const { error } = await attacker()
        .from(name)
        .insert((await item().another(owner.id, made)) as never)
      expect(error?.code).toBe(DENIED)
      expect(await stored()).toEqual(before)
    })

    test("can't change anything", async () => {
      const before = await stored()
      await attacker()
        .from(name)
        .update(item().change as never)
        .eq('owner_id', owner.id)
      for (const row of before)
        await attacker()
          .from(name)
          .update(item().change as never)
          .eq(key, row[key] as string)
      expect(await stored()).toEqual(before)
    })

    test("can't delete anything", async () => {
      const before = await stored()
      await attacker().from(name).delete().eq('owner_id', owner.id)
      for (const row of before)
        await attacker()
          .from(name)
          .delete()
          .eq(key, row[key] as string)
      expect(await stored()).toEqual(before)
    })
  })

  test("a second person can't attach a row of their own to the owner's things", async () => {
    if (item().standsAlone) return
    const { error } = await untyped(second.client)
      .from(name)
      .insert((await item().another(second.id, made)) as never)
    expect(error?.code).toBe(DENIED)
    if (item().serverOnly) return
    expect(must(await all.from(name).select().eq('owner_id', second.id))).toHaveLength(0)
  })

  test('the row used in the attempts is a valid one', async () => {
    // Otherwise the attempts above could be failing for a reason that has nothing to do with access.
    if (key === 'owner_id') return // the owner already has their only row
    const added = must(
      await all
        .from(name)
        .insert((await item().another(owner.id, made)) as never)
        .select()
        .single(),
    ) as Row
    must(
      await all
        .from(name)
        .delete()
        .eq(key, added[key] as string)
        .select(),
    )
  })
})
