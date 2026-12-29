// pnpm embed --series <slug> [--episode <n>] [--force]
// Makes the transcripts of a series ready for questions. For the person who uses it: docs/guides/transcribe.md
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { env } from '@/lib/env'
import { createAdminClient } from '@/lib/supabase/admin'
import { prepareSeries } from './embed/run'
import { findSeries } from './series'
import { Stop } from './stop'
import { terminal } from './terminal'

const USAGE = `pnpm embed --series <slug> [--episode <number>] [--force]

  --series   the last part of the series' address in the app
  --episode  only this one, counted from 1. Otherwise every episode with a transcript that isn't ready
  --force    makes it again, in place of what is there`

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
      },
    })
  } catch (error) {
    throw new Stop(`${(error as Error).message}\n\n${USAGE}`)
  }
  const { series, episode, force } = parsed.values
  if (!series) throw new Stop(`Say which series with --series.\n\n${USAGE}`)
  if (episode !== undefined && !/^[1-9]\d{0,5}$/.test(episode))
    throw new Stop('--episode takes the number of the episode, counted from 1.')
  return { slug: series, episode: episode === undefined ? undefined : Number(episode), force }
}

const { signal, say, busy, wipe } = terminal()

async function main() {
  const { slug, ...args } = readArguments()
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const { INGEST_OWNER_EMAIL: email, GEMINI_API_KEY: key } = env()
  if (!email || !key)
    throw new Stop(
      [
        !email && 'INGEST_OWNER_EMAIL is missing: the email address you sign in with.',
        !key && 'GEMINI_API_KEY is missing. It is free.',
        'See docs/guides/transcribe.md',
      ]
        .filter(Boolean)
        .join('\n'),
    )
  const series = await findSeries(createAdminClient(), email, slug)
  const outcomes = await prepareSeries({ ...args, ...series, key, signal, say, busy }).finally(wipe)
  if (outcomes.includes('failed')) process.exitCode = 1
}

main().catch((error: unknown) => {
  if (signal.aborted) process.exit(130)
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
