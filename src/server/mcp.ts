import 'server-only'
import type { CallToolResult, McpServer, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { INSTRUCTIONS } from '@/lib/mcp/instructions'
import { asPage } from '@/lib/mcp/pages'
import { checkQuiz, LONGEST, MOST_QUESTIONS, type Question } from '@/lib/mcp/quiz'
import { bearerOf } from '@/lib/mcp/token'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashOf } from '@/lib/token-hash'
import { CAPTURED_COLUMNS, capturedOf } from './capture'
import { transcriptLines } from './transcript-rows'

// Everything here skips row-level security. Every query names the owner, also in the tables it reads along.

/** Whose token this is. Null when it is missing, unknown or revoked, without saying which. */
export async function ownerOfToken(authorization: string | null): Promise<string | null> {
  const token = bearerOf(authorization)
  if (!token) return null
  const supabase = createAdminClient()
  // The hash of 32 random bytes can't be guessed piece by piece, so looking it up gives nothing away.
  const { data, error } = await supabase
    .from('mcp_tokens')
    .select('id, owner_id, last_used_at')
    .eq('token_hash', hashOf(token))
    .is('revoked_at', null)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  // The secret key skips the database's own check of disabled accounts.
  const { data: profile, error: unread } = await supabase
    .from('profiles')
    .select('disabled_at')
    .eq('owner_id', data.owner_id)
    .maybeSingle()
  if (unread) throw unread
  if (!profile || profile.disabled_at) return null
  // One conversation asks many times. A minute is close enough.
  if (!data.last_used_at || Date.now() - Date.parse(data.last_used_at) > 60_000) {
    const { error: notNoted } = await supabase
      .from('mcp_tokens')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', data.id)
      .eq('owner_id', data.owner_id)
    if (notNoted) console.error('The last use of a token could not be noted', notNoted)
  }
  return data.owner_id
}

const answer = (text: string): CallToolResult => ({ content: [{ type: 'text', text }] })
const refuse = (text: string): CallToolResult => ({ content: [{ type: 'text', text }], isError: true })
const NO_EPISODE = refuse('There is no episode with this id. Call list_episodes to find it.')
const NO_SERIES = refuse('There is no series with this slug. Call list_episodes without one to see them all.')
const paged = (about: string, blocks: string[], page: number) => {
  const text = asPage(about, blocks, page)
  return text ? answer(text) : refuse(`There is no page ${page}. Start with page 1.`)
}

/** The database gives no more rows than this in one answer. */
const ROWS = 1000

async function hasSeries(ownerId: string, slug: string) {
  const { data, error } = await createAdminClient()
    .from('series')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('slug', slug)
    .maybeSingle()
  if (error) throw error
  return !!data
}

async function episodeRows(ownerId: string, slug: string | undefined, from: number) {
  let query = createAdminClient()
    .from('episodes')
    .select(
      `id, title, position, duration_seconds, series!inner (id, title, slug, position),
       transcript_segments (count), notes (count), marks (count), questions (count)`,
    )
    .eq('owner_id', ownerId)
    .eq('series.owner_id', ownerId)
    .eq('transcript_segments.owner_id', ownerId)
    .eq('notes.owner_id', ownerId)
    .eq('marks.owner_id', ownerId)
    .is('marks.resolved_at', null)
    .eq('questions.owner_id', ownerId)
    .is('questions.retired_at', null)
  if (slug) query = query.eq('series.slug', slug)
  const { data, error } = await query.order('id').range(from, from + ROWS - 1)
  if (error) throw error
  return data
}

export async function listEpisodes(ownerId: string, slug: string | undefined, page: number) {
  if (slug && !(await hasSeries(ownerId, slug))) return NO_SERIES
  const rows: Awaited<ReturnType<typeof episodeRows>> = []
  for (;;) {
    const more = await episodeRows(ownerId, slug, rows.length)
    rows.push(...more)
    if (more.length < ROWS) break
  }
  if (rows.length === 0) return answer('There are no episodes yet. They are added in the app.')
  rows.sort((a, b) => a.series.position - b.series.position || a.position - b.position)
  const numbers = new Map<string, number>()
  const lines = rows.map((row) => {
    const number = (numbers.get(row.series.id) ?? 0) + 1
    numbers.set(row.series.id, number)
    return JSON.stringify({
      episode_id: row.id,
      series: row.series.title,
      series_slug: row.series.slug,
      number,
      title: row.title,
      duration_seconds: row.duration_seconds,
      has_transcript: row.transcript_segments[0]!.count > 0,
      notes: row.notes[0]!.count,
      open_unclear_moments: row.marks[0]!.count,
      quiz_questions: row.questions[0]!.count,
    })
  })
  return paged(`${rows.length} episodes, one on each line, in the order they are watched.`, lines, page)
}

const at = (seconds: number) => `[${Math.floor(seconds)}]`

export async function episodeContext(ownerId: string, episodeId: string, page: number) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('episodes')
    .select(`title, duration_seconds, series!inner (title), ${CAPTURED_COLUMNS}`)
    .eq('id', episodeId)
    .eq('owner_id', ownerId)
    .eq('notes.owner_id', ownerId)
    .eq('marks.owner_id', ownerId)
    .maybeSingle()
  if (error) throw error
  if (!data) return NO_EPISODE
  const transcript = await transcriptLines(supabase, episodeId, ownerId)

  const items = capturedOf(data, ownerId)
  const unclear = items.filter((item) => item.type === 'mark' && !item.cleared)
  const notes = items.filter((item) => item.type === 'note' && item.kind === 'note')
  // Two devices may each have written one at the same time. The newest counts.
  const recap = data.notes
    .filter((note) => note.kind === 'recap')
    .toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]

  const blocks = [
    `# ${data.title}`,
    `Series: ${data.series.title}`,
    '',
    '## Moments the person did not understand, still open',
    ...unclear.map(
      (item) => `${at(item.at)} ${item.type === 'mark' && item.reason ? item.reason : '(no reason given)'}`,
    ),
    ...(unclear.length ? [] : ['(none)']),
    '',
    '## What the person says they learned',
    recap?.body_md ?? '(nothing written)',
    '',
    '## Notes the person took',
    ...notes.map((item) => `${at(item.at)} ${item.type === 'note' ? item.body : ''}`),
    ...(notes.length ? [] : ['(none)']),
    '',
    '## Transcript',
    ...transcript.map((line) => `${at(line.start)} ${line.text}`),
    ...(transcript.length ? [] : ['(there is none)']),
  ]
  return paged(
    `One episode, ${data.duration_seconds} seconds long. Numbers in square brackets are seconds from its start, for at_seconds.`,
    blocks,
    page,
  )
}

export async function weakAreas(ownerId: string, slug: string | undefined, page: number) {
  if (slug && !(await hasSeries(ownerId, slug))) return NO_SERIES
  const supabase = createAdminClient()
  let marks = supabase
    .from('marks')
    .select('at_seconds, reason, episodes!inner (id, title, owner_id, series!inner (title, slug))', { count: 'exact' })
    .eq('owner_id', ownerId)
    .eq('episodes.owner_id', ownerId)
    .is('resolved_at', null)
  if (slug) marks = marks.eq('episodes.series.slug', slug)
  const [weak, open] = await Promise.all([
    supabase.rpc('weak_questions', { p_owner_id: ownerId, p_series_slug: slug, p_limit: 20 }),
    marks.order('created_at', { ascending: false }).limit(50),
  ])
  if (weak.error) throw weak.error
  if (open.error) throw open.error
  const blocks = [
    '## Questions often answered wrong, the worst first',
    ...weak.data.map((one) =>
      JSON.stringify({
        episode_id: one.episode_id,
        series: one.series_title,
        episode: one.episode_title,
        at_seconds: one.at_seconds,
        question: one.prompt,
        right_answer:
          one.kind === 'choice' && Array.isArray(one.options) ? one.options[Number(one.answer)] : one.answer,
        times_asked: one.times_asked,
        times_wrong: one.times_wrong,
      }),
    ),
    ...(weak.data.length ? [] : ['(none)']),
    '',
    '## Moments that are still unclear, the newest first',
    ...open.data.map((mark) =>
      JSON.stringify({
        episode_id: mark.episodes.id,
        series: mark.episodes.series.title,
        episode: mark.episodes.title,
        at_seconds: mark.at_seconds,
        reason: mark.reason,
      }),
    ),
    ...(open.data.length ? [] : ['(none)']),
  ]
  const total = open.count ?? open.data.length
  const cut = total > open.data.length ? ` Of ${total} unclear moments, the newest ${open.data.length} are here.` : ''
  return paged(`What this person finds hard.${cut}`, blocks, page)
}

const REFUSED = '42501'

export async function saveQuiz(ownerId: string, input: { episode_id?: unknown; questions?: unknown }) {
  const episodeId = z.uuid().safeParse(input.episode_id)
  if (!episodeId.success) return refuse('episode_id is missing or is not an id. Call list_episodes to find it.')
  const supabase = createAdminClient()
  const { data: episode, error } = await supabase
    .from('episodes')
    .select('duration_seconds')
    .eq('id', episodeId.data)
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (error) throw error
  if (!episode) return NO_EPISODE

  const quiz = checkQuiz(input.questions, episode.duration_seconds)
  if (!quiz.ok)
    return refuse(
      `Nothing was saved. Put this right, then send the whole quiz again:\n${quiz.problems.map((one) => `- ${one}.`).join('\n')}`,
    )
  const saved = await supabase.rpc('save_quiz', {
    p_owner_id: ownerId,
    p_episode_id: episodeId.data,
    p_questions: quiz.questions.map((one) => ({ ...one })),
  })
  // Deleted a moment ago.
  if (saved.error?.code === REFUSED) return NO_EPISODE
  if (saved.error) throw saved.error
  const right = (one: Question) => (one.options ? one.options[Number(one.answer)] : one.answer)
  return answer(
    [
      `Saved. The quiz has ${saved.data} ${saved.data === 1 ? 'question' : 'questions'}, and takes the place of any older one.`,
      'These are the right answers as they were saved. If one is not what you meant, send the whole quiz again:',
      ...quiz.questions.map((one, index) => `${index + 1}. ${right(one)}`),
    ].join('\n'),
  )
}

const page = z.number().int().min(1).max(10_000).default(1).describe('Which page, when the answer said there are more')
const series_slug = z.string().max(200).optional().describe('Only this series. Leave it out for all of them')

const quizShape = z.object({
  episode_id: z.uuid().describe('From list_episodes'),
  questions: z
    .array(
      z.object({
        kind: z.enum(['choice', 'short']),
        prompt: z.string().max(LONGEST.prompt).describe('The question'),
        options: z
          .array(z.string().max(LONGEST.option))
          .min(2)
          .max(5)
          .optional()
          .describe('For "choice" only: 2 to 5 options, one of them right'),
        answer: z
          .string()
          .max(LONGEST.answer)
          .describe(
            'For "choice": the place of the right option, counted from 0, as text ("0" is the first). For "short": a model answer',
          ),
        explanation: z
          .string()
          .max(LONGEST.explanation)
          .describe('Why, in two or three sentences. Shown after answering'),
        at_seconds: z
          .number()
          .min(0)
          .describe('Where the passage that explains it starts, in seconds from the start of the episode'),
      }),
    )
    .min(1)
    .max(MOST_QUESTIONS),
})
/** Tells Claude the shape, but lets everything through: `checkQuiz` names the question that is wrong, and this can't. */
const quizInput: StandardSchemaWithJSON<Record<string, unknown>> = {
  '~standard': {
    version: 1,
    vendor: 'learn-a-little',
    validate: (value) =>
      typeof value === 'object' && value !== null
        ? { value: value as Record<string, unknown> }
        : { issues: [{ message: 'Send an object with episode_id and questions' }] },
    jsonSchema: quizShape['~standard'].jsonSchema,
  },
}

/** Says nothing about what went wrong inside; that is in the log. */
async function safely(work: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await work()
  } catch (error) {
    console.error('An MCP tool failed', error)
    return refuse("This didn't work. Try again in a moment.")
  }
}

/** All that Claude can do, for one owner. */
export function addTools(server: McpServer, ownerId: string) {
  const reads = { readOnlyHint: true, openWorldHint: false }
  server.registerTool(
    'get_instructions',
    {
      title: 'How to write a quiz',
      description: 'How this app works and how to write good questions for it. Read this before writing a quiz.',
      inputSchema: z.object({}),
      annotations: reads,
    },
    async () => answer(INSTRUCTIONS),
  )
  server.registerTool(
    'list_episodes',
    {
      title: 'List episodes',
      description: 'The episodes and their ids, and which of them have a transcript, notes, unclear moments or a quiz.',
      inputSchema: z.object({ series_slug, page }),
      annotations: reads,
    },
    (input) => safely(() => listEpisodes(ownerId, input.series_slug, input.page)),
  )
  server.registerTool(
    'get_episode_context',
    {
      title: 'Read an episode',
      description:
        "One episode: its transcript with times, the person's notes, what they say they learned, and the moments they didn't understand.",
      inputSchema: z.object({ episode_id: z.uuid().describe('From list_episodes'), page }),
      annotations: reads,
    },
    (input) => safely(() => episodeContext(ownerId, input.episode_id, input.page)),
  )
  server.registerTool(
    'save_quiz',
    {
      title: 'Save a quiz',
      description:
        "Saves a quiz for an episode, all of it or nothing. It takes the place of the episode's older quiz. Call get_instructions first.",
      inputSchema: quizInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (input) => safely(() => saveQuiz(ownerId, input)),
  )
  server.registerTool(
    'get_weak_areas',
    {
      title: 'What is still hard',
      description: 'Questions this person often answers wrong, and moments they still find unclear.',
      inputSchema: z.object({ series_slug, page }),
      annotations: reads,
    },
    (input) => safely(() => weakAreas(ownerId, input.series_slug, input.page)),
  )
}
