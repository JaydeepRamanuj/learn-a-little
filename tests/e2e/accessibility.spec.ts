import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import type { AxeResults, RunOptions } from 'axe-core'
import { admin, createSeries, must } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, test } from './library-person'

const axe = 'node_modules/axe-core/axe.min.js'

let folder: string
let video: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'accessibility-'))
  video = makeVideo(folder, { seconds: 6 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

/** What a machine can find: names, roles, contrast. It says nothing about whether a page makes sense. */
async function problems(page: Page) {
  await page.addScriptTag({ path: axe })
  return page.evaluate(async () => {
    const { run } = (window as unknown as { axe: { run: (on: Document, how: RunOptions) => Promise<AxeResults> } }).axe
    const { violations } = await run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
    })
    return violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`)
  })
}

for (const [colorScheme, contrast] of [
  ['light', false],
  ['dark', false],
  ['light', true],
  ['dark', true],
] as const)
  test(`every page has names, roles and contrast for everyone, in ${colorScheme}${contrast ? ', stronger' : ''}`, async ({
    page,
    person,
  }) => {
    must(await admin.from('user_settings').update({ high_contrast: contrast }).eq('owner_id', person.id).select())
    const series = await createSeries(person, 'Agents')
    const episode = await addEpisode(person, series.id, 'Tools', [video], 'video')
    must(await person.client.from('notes').insert({ episode_id: episode, at_seconds: 1, body_md: 'A note' }).select())
    must(await person.client.from('marks').insert({ episode_id: episode, at_seconds: 2, reason: 'Why?' }).select())
    must(
      await admin.rpc('save_quiz', {
        p_owner_id: person.id,
        p_episode_id: episode,
        p_questions: [
          { kind: 'choice', prompt: 'Why?', options: ['One', 'Two'], answer: '0', explanation: 'So.', at_seconds: 1 },
        ],
      }),
    )
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    for (const [address, there] of [
      ['/', page.getByRole('heading', { name: 'Your series' })],
      [`/series/${series.slug}`, page.getByRole('link', { name: '1. Tools' })],
      [`/watch/${episode}`, page.getByRole('listitem').filter({ hasText: 'A note' })],
      [`/quiz/${episode}`, page.getByRole('heading', { name: 'Why?' })],
      ['/how-to', page.getByRole('heading', { name: 'How to use' })],
      ['/settings', page.getByRole('heading', { name: 'Weekly goal' })],
    ] as const) {
      await page.goto(address)
      await expect(there).toBeVisible()
      expect(await problems(page), address).toEqual([])
    }
  })
