// pnpm ingest <folder> --series <slug> [--create "<title>"] [--dry-run]
// Adds a folder of downloads to a series. Shrinks and splits what is too large to store. Safe to run again.
// For the person who uses it: docs/guides/ingest.md
import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { env } from '@/lib/env'
import { findByAddress, newSlug } from '@/lib/library/slug'
import { createAdminClient } from '@/lib/supabase/admin'
import { missingPrograms } from './ingest/ffmpeg'
import { table } from './ingest/plan'
import { ingest } from './ingest/run'
import { findPersonId } from './people'
import { Stop } from './stop'

const USAGE = `pnpm ingest <folder> --series <slug> [--create "<title>"] [--dry-run]

  --series   the last part of the series' address in the app
  --create   makes the series with this title if it isn't there yet
  --dry-run  says what would happen, and changes nothing`
const GUIDE = 'docs/guides/ingest.md'

function readArguments() {
  let parsed
  try {
    parsed = parseArgs({
      // pnpm hands over a separating -- as well.
      args: process.argv.slice(2).filter((argument) => argument !== '--'),
      allowPositionals: true,
      options: {
        series: { type: 'string' },
        create: { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
      },
    })
  } catch (error) {
    throw new Stop(`${(error as Error).message}\n\n${USAGE}`)
  }
  const { values, positionals } = parsed
  const [folder, ...more] = positionals
  if (!folder || more.length) throw new Stop(`Give one folder.\n\n${USAGE}`)
  const title = values.create?.trim()
  if (!values.series && !title) throw new Stop(`Say which series with --series or --create.\n\n${USAGE}`)
  if (values.create !== undefined && (!title || title.length > 300))
    throw new Stop('The title after --create must have between 1 and 300 characters.')
  if (values.series && title && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(values.series))
    throw new Stop('A new series can only have small letters, numbers and single dashes after --series.')
  // pnpm runs this in the project's own folder, wherever it was typed.
  return { folder: resolve(process.env.INIT_CWD ?? '.', folder), slug: values.series, title, dryRun: values['dry-run'] }
}

/** Everything that is missing, at once. Names only, never values. */
async function check(folder: string): Promise<string> {
  const problems: string[] = []
  const found = await stat(folder).catch(() => null)
  if (!found?.isDirectory()) problems.push(`There is no folder ${folder}`)
  const missing = await missingPrograms()
  if (missing.length) problems.push(`${missing.join(' and ')} can't be found. How to install it: ${GUIDE}`)
  let email: string | undefined
  try {
    email = env().INGEST_OWNER_EMAIL
    const cloudinary = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const
    const empty = env().STORAGE_DRIVER === 'cloudinary' ? cloudinary.filter((name) => !env()[name]) : []
    if (empty.length) problems.push(`These environment values are missing: ${empty.join(', ')}. See ${GUIDE}`)
  } catch (error) {
    problems.push((error as Error).message)
  }
  if (!email && !process.env.INGEST_OWNER_EMAIL)
    problems.push(`INGEST_OWNER_EMAIL is missing: the email address you sign in with. See ${GUIDE}`)
  if (problems.length) throw new Stop(problems.join('\n'))
  return email!
}

type Admin = ReturnType<typeof createAdminClient>

/** The series to add to, made if that was asked for. A dry run gives no id for one that isn't there yet. */
async function findSeries(admin: Admin, ownerId: string, args: ReturnType<typeof readArguments>) {
  const { slug, title, dryRun } = args
  const { data: all, error } = await admin
    .from('series')
    .select('id, slug, title')
    .eq('owner_id', ownerId)
    .order('position')
  if (error) throw new Stop(`Couldn't read your series: ${error.message}`)
  const { found, several } = slug ? findByAddress(all, slug) : { found: all.find((one) => one.title === title) }
  if (found) return found
  if (several) throw new Stop(`"${slug}" could be any of these: ${several.join(', ')}. Give the whole address.`)
  const taken = all.map((one) => one.slug)
  if (!title)
    throw new Stop(
      `You have no series "${slug}". ${taken.length ? `Yours are: ${taken.join(', ')}` : 'You have none yet'}.\n` +
        'To make it, add --create "<title>".',
    )
  // Addresses are unique across everyone, so a new one gets an ending, as in the app.
  if (dryRun) return { title, slug: newSlug(slug ?? title), id: null }
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error: problem } = await admin
      .from('series')
      .insert({ title, slug: newSlug(slug ?? title), owner_id: ownerId })
      .select('id, slug, title')
      .single()
    if (data) {
      console.log(`Made the series "${data.title}". Its address is ${data.slug}: use that next time.`)
      return data
    }
    if (problem.code !== '23505') throw new Stop(`The series wasn't made: ${problem.message}`)
  }
  throw new Stop("The series wasn't made. Run the same command again.")
}

async function main() {
  const args = readArguments()
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const email = await check(args.folder)
  const admin = createAdminClient()
  const ownerId = await findPersonId(admin, email)
  if (!ownerId)
    throw new Stop('No account has the address in INGEST_OWNER_EMAIL. Make it with pnpm owner:create <email>.')
  const series = await findSeries(admin, ownerId, args)
  console.log(`${args.dryRun ? 'Trying out' : 'Adding to'} "${series.title}" (${series.slug})`)

  const stop = new AbortController()
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(name, () => {
      // Stops ffmpeg and removes the temporary files before it returns.
      stop.abort()
      console.error('\nStopped. Run the same command again to go on.')
      process.exit(130)
    })

  const live = process.stdout.isTTY
  const wipe = () => live && process.stdout.write('\r\x1b[K')
  const rows = await ingest({
    folder: args.folder,
    ownerId,
    seriesId: series.id,
    dryRun: args.dryRun,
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
  })
  if (!rows.length) throw new Stop(`There are no videos or recordings in ${args.folder}`)
  console.log(`\n${table(rows)}`)
  if (rows.some((row) => row.result === 'failed')) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
