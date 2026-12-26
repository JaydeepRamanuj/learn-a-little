import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { admin, createSeries, must } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { inFront } from '../helpers/player-page'
import { test } from './library-person'
import { button, isPlaying, pictureAt, reaches, seconds } from './watching'

let folder: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'ingest-watch-'))
  // At 50 pictures a second the script's copy can be cut every 5 seconds.
  makeVideo(folder, { name: '01 - One long talk.mp4', seconds: 10, rate: 50 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

test('an episode that the laptop script had to split plays on through its joins', async ({ page, person }) => {
  const series = await createSeries(person, 'Agents')
  const options = { folder, ownerId: person.id, seriesId: series.id, limit: 100_000, firstPart: 5, shortestPart: 5 }
  const output = execFileSync(
    'pnpm',
    ['exec', 'tsx', '--conditions=react-server', 'tests/helpers/run-ingest.ts', JSON.stringify(options)],
    { encoding: 'utf8', env: { ...process.env, STORAGE_DRIVER: 'local' } },
  )
  expect(JSON.parse(output)).toMatchObject([{ result: 'uploaded', note: expect.stringContaining('2 parts') }])
  const parts = must(
    await admin.from('episode_parts').select('start_seconds').eq('owner_id', person.id).order('part_index'),
  )
  const join = parts[1]!.start_seconds

  await page.goto(`/series/${series.slug}`)
  await page
    .getByRole('link', { name: /One long talk/ })
    .first()
    .click()
  await isPlaying(page)
  const first = (await inFront(page)).src
  await reaches(page, join + 0.5)
  await button(page, 'Pause').click()
  // Nothing was lost or repeated: the picture still belongs to the time on the page.
  await pictureAt(page, await seconds(page))
  expect((await inFront(page)).src).not.toBe(first)
})
