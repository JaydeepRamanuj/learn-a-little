// pnpm transcribe --series <slug> [--episode <n>] [--force] [--srt <file>] [--folder <folder>]
// Writes down what is said in the episodes of a series. For the person who uses it: docs/guides/transcribe.md
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { env } from '@/lib/env'
import { createAdminClient } from '@/lib/supabase/admin'
import { missingPrograms } from './ingest/ffmpeg'
import { findPersonId } from './people'
import { Stop } from './stop'
import { hear } from './transcribe/gemini'
import { transcribe } from './transcribe/run'

const USAGE = `pnpm transcribe --series <slug> [--episode <number>] [--force] [--srt <file>] [--folder <folder>]

  --series   the last part of the series' address in the app
  --episode  only this one, counted from 1. Otherwise every episode without a transcript
  --force    makes a transcript again, in place of the one that is there
  --srt      takes the lines from an SRT or VTT file, instead of listening
  --folder   the folder the videos were added from, so that they needn't be fetched from storage`
const GUIDE = 'docs/guides/transcribe.md'

function readArguments() {
  let parsed
  try {
    parsed = parseArgs({
      // pnpm hands over a separating -- as well.
      args: process.argv.slice(2).filter((argument) => argument !== '--'),
      options: {
        series: { type: 'string' },
        episode: { type: 'string' },
        force: { type: 'boolean', default: false },
        srt: { type: 'string' },
        folder: { type: 'string' },
      },
    })
  } catch (error) {
    throw new Stop(`${(error as Error).message}\n\n${USAGE}`)
  }
  const { series, episode, force, srt, folder } = parsed.values
  if (!series) throw new Stop(`Say which series with --series.\n\n${USAGE}`)
  if (episode !== undefined && !/^[1-9]\d{0,5}$/.test(episode))
    throw new Stop('--episode takes the number of the episode, counted from 1.')
  // pnpm runs this in the project's own folder, wherever it was typed.
  const from = (path: string | undefined) => path && resolve(process.env.INIT_CWD ?? '.', path)
  const paths = { subtitles: from(srt), folder: from(folder) }
  for (const path of Object.values(paths)) if (path && !existsSync(path)) throw new Stop(`There is nothing at ${path}`)
  return { series, episode: episode === undefined ? undefined : Number(episode), force, ...paths }
}

/** Everything that is missing, at once. Names only, never values. */
async function check(listens: boolean): Promise<string> {
  const { INGEST_OWNER_EMAIL: email, GEMINI_API_KEY: key } = env()
  const problems: string[] = []
  if (!email) problems.push('INGEST_OWNER_EMAIL is missing: the email address you sign in with.')
  if (listens && !key) problems.push('GEMINI_API_KEY is missing. It is free. Or give a file with --srt.')
  if (listens) {
    const missing = await missingPrograms()
    if (missing.length) problems.push(`${missing.join(' and ')} can't be found.`)
  }
  if (problems.length) throw new Stop(`${problems.join('\n')}\nSee ${GUIDE}`)
  return email!
}

const stop = new AbortController()

async function main() {
  const { series: slug, ...args } = readArguments()
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const email = await check(!args.subtitles)
  const admin = createAdminClient()
  const ownerId = await findPersonId(admin, email)
  if (!ownerId)
    throw new Stop('No account has the address in INGEST_OWNER_EMAIL. Make it with pnpm owner:create <email>.')
  const { data: all, error } = await admin.from('series').select('id, slug').eq('owner_id', ownerId).order('position')
  if (error) throw new Stop(`Couldn't read your series: ${error.message}`)
  const series = all.find((one) => one.slug === slug)
  if (!series)
    throw new Stop(
      `You have no series "${slug}". ${all.length ? `Yours are: ${all.map((one) => one.slug).join(', ')}` : 'You have none yet'}.`,
    )

  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(name, () => {
      // A second time: at once.
      if (stop.signal.aborted) process.exit(130)
      // Stops ffmpeg and removes the temporary files before it returns. What was sent to Google is deleted after that,
      // and then this ends with an error.
      stop.abort()
      console.error('\nStopped. Run the same command again to go on.')
    })

  const live = process.stdout.isTTY
  const wipe = () => live && process.stdout.write('\r\x1b[K')
  const key = env().GEMINI_API_KEY
  const outcomes = await transcribe({
    ...args,
    ownerId,
    seriesId: series.id,
    hear: key ? (hearing) => hear({ ...hearing, key }) : undefined,
    signal: stop.signal,
    say: (line) => {
      wipe()
      console.log(line)
    },
    progress: (text) => {
      if (!live) return
      wipe()
      process.stdout.write(text.slice(0, process.stdout.columns - 1))
    },
  }).finally(wipe)
  if (outcomes.includes('failed')) process.exitCode = 1
}

main().catch((error: unknown) => {
  if (stop.signal.aborted) process.exit(130)
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
