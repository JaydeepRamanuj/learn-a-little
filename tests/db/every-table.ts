import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { afterAll } from 'vitest'
import { hashOf } from '@/lib/token-hash'
import {
  admin,
  createEpisode,
  createGuest,
  createSeries,
  invite,
  must,
  pendingUpload,
  removePerson,
  sql,
  type Person,
} from './helpers'

/**
 * Reads the list of tables from the database, so a new table is tested as soon as it exists.
 * Each table needs an entry in `cases`; without one its test fails and says so.
 */
export interface Case {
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
  /** Everyone signed in reads these columns of everyone's rows, and no other column of anyone's. */
  columns?: string
  /** Only the admin keeps rows here: what runs the app, not what is in a library. */
  adminOnly?: true
}
export type Row = Record<string, unknown>
export interface Made {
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

export const cases: Record<string, Case> = {
  series: {
    row: async () => {},
    another: async (owner_id) => ({ owner_id, title: 'Another', slug: `s-${randomUUID()}` }),
    change: { title: 'Taken' },
    standsAlone: true,
  },
  series_saves: {
    // Nobody saves their own series, so this is one of someone else's, shared with everyone.
    row: async (owner) => {
      const series_id = await somePublicSeries()
      // makeEverything may be called twice for one person, and a series is added once.
      const saved = must(await owner.client.from('series_saves').select('id').eq('series_id', series_id))
      if (!saved.length) must(await owner.client.from('series_saves').insert({ series_id }).select())
    },
    another: async (owner_id, made) => ({ owner_id, series_id: made.seriesId }),
    // There is nothing to change in a save: it is there or it isn't.
    change: {},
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
    row: async (owner) =>
      must(
        await owner.client
          .from('tags')
          .insert({ name: `Mine ${randomUUID()}` })
          .select(),
      ),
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
  series_members: {
    row: async (owner, made) => invite(owner, made.seriesId, `invited-${randomUUID()}@example.com`),
    another: async (owner_id, made) => ({
      owner_id,
      series_id: made.seriesId,
      invited_email: `another-${randomUUID()}@example.com`,
      token_hash: hashOf(randomUUID()),
    }),
    change: { show_owner_notes: true },
    // Inviting by email is the admin's; people will share by username.
    adminOnly: true,
  },
  user_settings: {
    // Made with the account.
    row: async () => {},
    another: async (owner_id) => ({ owner_id }),
    change: { weekly_goal_minutes: 1 },
    standsAlone: true,
  },
  storage_usage: {
    row: async (owner) =>
      must(
        await owner.client
          .from('storage_usage')
          .upsert({ payload: { creditsUsed: 1 }, fetched_at: new Date().toISOString() })
          .select(),
      ),
    another: async (owner_id) => ({ owner_id, payload: {}, fetched_at: new Date().toISOString() }),
    change: { payload: {} },
    standsAlone: true,
    adminOnly: true,
  },
  profiles: {
    // Made with the account.
    row: async () => {},
    another: async (owner_id) => ({ owner_id, username: `x_${randomUUID().slice(0, 8)}` }),
    change: { username: 'taken_name' },
    standsAlone: true,
    columns: 'owner_id, username',
  },
  invite_codes: {
    row: async (owner) => must(await owner.client.from('invite_codes').insert(code()).select()),
    another: async (owner_id) => ({ owner_id, ...code() }),
    change: { revoked_at: '2026-01-05T00:00:00Z' },
    standsAlone: true,
    adminOnly: true,
  },
  password_resets: {
    row: async (owner) =>
      must(
        await admin
          .from('password_resets')
          .insert({ owner_id: owner.id, token_hash: hashOf(randomUUID()) })
          .select(),
      ),
    another: async (owner_id) => ({ owner_id, token_hash: hashOf(randomUUID()) }),
    change: { used_at: '2026-01-05T00:00:00Z' },
    serverOnly: true,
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
const code = () => ({
  code_hash: hashOf(randomUUID()),
  max_uses: 1,
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
})
const token = (name: string) => ({
  name,
  token_hash: hashOf(randomUUID()),
  last_four: 'abcd',
})

let publisher: Promise<{ person: Person; seriesId: string }> | undefined
/** A series of someone else's that everyone with an account may watch and add. One for each test file. */
export async function somePublicSeries() {
  publisher ??= (async () => {
    const person = await createGuest('publisher')
    const series = await createSeries(person, `Public ${randomUUID()}`)
    must(await person.client.from('series').update({ visibility: 'public' }).eq('id', series.id).select('id'))
    return { person, seriesId: series.id }
  })()
  return (await publisher).seriesId
}
afterAll(async () => {
  if (publisher) await removePerson((await publisher).person)
})

export const DENIED = '42501' // the database's own code for "not allowed", from a missing grant or a policy

export const tables = await sql<{ name: string; secured: boolean; key: string }>(`
  select c.relname as name, c.relrowsecurity as secured,
    case when exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'id' and not a.attisdropped)
      then 'id' else 'owner_id' end as key
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  order by 1`)

// The names come from the database, so these clients can't be typed by table.
type Untyped = ReturnType<typeof createClient>
export const untyped = (client: unknown) => client as Untyped
export const all = untyped(admin)

/** A series of this person with a row in every table, or in every table but the admin's when `asAdmin` is false. */
export async function makeEverything(owner: Person, asAdmin = true): Promise<Made> {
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
  const made: Made = {
    seriesId: series.id,
    episodeId,
    questionId: questions[0]!.id,
    bareQuestionId: questions[1]!.id,
    bareEpisodeId: await createEpisode(owner, series.id),
    tagId: must(
      await owner.client
        .from('tags')
        .insert({ name: `On an episode ${randomUUID()}` })
        .select('id')
        .single(),
    ).id,
  }
  for (const item of Object.values(cases)) if (asAdmin || !item.adminOnly) await item.row(owner, made)
  return made
}
