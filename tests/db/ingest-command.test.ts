import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test, vi } from 'vitest'
import { ingestFolder } from '../helpers/ingest-folder'
import { makeBusyVideo, pad } from '../helpers/media'
import { admin, must } from './helpers'

const here = ingestFolder()

describe('the command', () => {
  const episodes = async () => must(await admin.from('episodes').select('id').eq('series_id', here.series.id))
  const env = (rest: Partial<NodeJS.ProcessEnv> = {}) => ({
    ...process.env,
    INGEST_OWNER_EMAIL: here.person.email,
    ...rest,
  })
  const ingestCommand = (args: string[], rest?: Partial<NodeJS.ProcessEnv>) =>
    spawnSync('pnpm', ['--silent', 'ingest', ...args], { env: env(rest), encoding: 'utf8' })

  test('makes the series, shrinks what is over 95 MB, and ends with a table', async () => {
    here.put('1 - Large.mp4', here.busy)
    pad(join(here.folder, '1 - Large.mp4'), 95_000_001)
    here.put('2 - Small.mp4')
    const name = `made-${randomUUID().slice(0, 8)}`
    const first = ingestCommand([here.folder, '--series', name, '--create', 'Made here'])
    expect(first.stderr).toBe('')
    expect(first.stdout).toMatch(/uploaded +1 - Large\.mp4/)
    expect(first.status).toBe(0)
    const all = must(
      await admin
        .from('series')
        .select('slug, title, episodes (title, episode_parts (bytes))')
        .eq('owner_id', here.person.id)
        .eq('title', 'Made here')
        .order('position', { referencedTable: 'episodes' })
        .single(),
    )
    // Addresses are unique across everyone, so it got an ending, and says which.
    expect(all.slug).toMatch(new RegExp(`^${name}-[a-z2-9]{4}$`))
    expect(first.stdout).toContain(`Its address is ${all.slug}`)
    expect(all).toMatchObject({ title: 'Made here', episodes: [{ title: 'Large' }, { title: 'Small' }] })
    expect(all.episodes[0]!.episode_parts[0]!.bytes).toBeLessThan(here.busyBytes)
    for (const secret of [process.env.SUPABASE_SECRET_KEY!, here.person.email])
      expect(first.stdout).not.toContain(secret)

    const again = ingestCommand([here.folder, '--create', 'Made here'])
    expect(again.stdout).toMatch(/skipped +1 - Large\.mp4/)
    expect(again.status).toBe(0)
    // The name without its ending finds it too.
    const byName = ingestCommand([here.folder, '--series', name])
    expect(byName.stdout).toContain(`(${all.slug})`)
    expect(byName.stdout).toMatch(/skipped +2 - Small\.mp4/)
    expect(byName.status).toBe(0)
    expect(
      must(await admin.from('series').select('id').eq('owner_id', here.person.id).eq('title', 'Made here')),
    ).toHaveLength(1)
  })

  /** A place to look for programs that has only what pnpm itself needs. */
  function withoutFfmpeg() {
    const programs = join(here.folder, 'programs')
    mkdirSync(programs)
    for (const name of ['node', 'pnpm', 'sh', 'env', 'sed', 'dirname', 'uname', 'basename']) {
      const path = spawnSync('which', [name], { encoding: 'utf8' }).stdout.trim()
      if (path) symlinkSync(path, join(programs, name))
    }
    return programs
  }

  test('says what is wrong before any work starts', async () => {
    here.put('1.mp4')
    const empty = join(here.folder, 'empty')
    mkdirSync(empty)
    const cases: [string[], Partial<NodeJS.ProcessEnv>, RegExp][] = [
      [[], {}, /pnpm ingest <folder>/],
      [[here.folder], {}, /--series/],
      [[here.folder, '--serie', 'x'], {}, /--serie/],
      [[join(here.folder, 'nowhere'), '--series', here.series.slug], {}, /no folder/i],
      [[empty, '--series', here.series.slug], {}, /no videos/i],
      [[here.folder, '--series', 'not-there'], {}, new RegExp(`${here.series.slug}[^]*--create`)],
      [[here.folder, '--series', 'Not A Slug', '--create', 'x'], {}, /small letters/],
      [
        [here.folder, '--series', here.series.slug],
        { INGEST_OWNER_EMAIL: '', SUPABASE_SECRET_KEY: '' },
        /SUPABASE_SECRET_KEY[^]*INGEST_OWNER_EMAIL|INGEST_OWNER_EMAIL[^]*SUPABASE_SECRET_KEY/,
      ],
      [
        [here.folder, '--series', here.series.slug],
        { STORAGE_DRIVER: 'cloudinary', CLOUDINARY_API_SECRET: '' },
        /CLOUDINARY_API_SECRET/,
      ],
      [[here.folder, '--series', here.series.slug], { INGEST_OWNER_EMAIL: 'nobody@example.com' }, /owner:create/],
      [[here.folder, '--series', here.series.slug], { PATH: withoutFfmpeg() }, /ffmpeg[^]*docs\/guides\/ingest\.md/],
    ]
    await Promise.all(
      cases.map(async ([args, rest, message]) => {
        const child = spawn('pnpm', ['--silent', 'ingest', ...args], { env: env(rest) })
        let text = ''
        child.stderr.on('data', (data) => (text += data))
        const status = await new Promise((resolve) => child.on('close', resolve))
        expect([status, text]).toEqual([1, expect.stringMatching(message)])
        expect(text).not.toMatch(/ at .*\.ts:/)
      }),
    )
    expect(await episodes()).toEqual([])
  })

  test('Ctrl-C stops it and clears up', async () => {
    makeBusyVideo(here.folder, '1.mp4', 300)
    pad(join(here.folder, '1.mp4'), 95_000_001)
    const child = spawn('pnpm', ['--silent', 'ingest', here.folder, '--series', here.series.slug], {
      env: env(),
      detached: true,
    })
    const closed = new Promise((resolve) => child.on('close', resolve))
    await vi.waitUntil(() => here.temporaryFiles().some((name) => name.endsWith('.mp4')), {
      timeout: 40_000,
      interval: 50,
    })
    // As a terminal does it: everything in the group gets it.
    process.kill(-child.pid!, 'SIGINT')
    await closed
    await vi.waitUntil(() => here.temporaryFiles().length === 0, { timeout: 5_000 })
    // Nothing goes on working in the background.
    await vi.waitUntil(() => spawnSync('pgrep', ['-g', String(child.pid)]).status === 1, { timeout: 5_000 })
    expect(await episodes()).toEqual([])
  })
})
