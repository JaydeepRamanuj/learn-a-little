import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { makeVideo } from '../helpers/media'
import { seriesAction, test } from './library-person'
import { button, isPlaying, noteBox, reaches, seconds } from './watching'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'study-'))
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

test('an episode is studied without another app: watched, written about, found again and taken out', async ({
  page,
  person,
}, info) => {
  test.setTimeout(60_000)
  expect(person.id).toBeTruthy()
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))

  await page.getByRole('main').getByRole('button', { name: 'New series' }).click()
  await page.getByLabel('Title').fill('Building AI agents')
  await page.getByRole('button', { name: 'Create series' }).click()
  await page.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
  await page
    .getByLabel('Videos or audio', { exact: true })
    .setInputFiles([makeVideo(folder, { name: '1 - Tools.mp4', seconds: 30 })])
  const adding = page.getByRole('dialog', { name: 'Add episodes' })
  await adding.getByRole('button', { name: 'Close' }).last().click()
  await page.getByRole('link', { name: '1. Tools' }).click()

  await isPlaying(page)
  await reaches(page, 2)
  await (await noteBox(page, info)).fill('A tool has a **name** and a schema')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await button(page, 'Save frame to notes').click()
  await expect(page.getByRole('tabpanel', { name: 'Notes' }).getByRole('listitem')).toHaveCount(2)
  // Nothing to say about the picture.
  await expect(page.getByRole('textbox', { name: /^Note at/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await button(page, "Didn't get this").click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByRole('tab', { name: /Unclear/ })).toContainText('1')
  await button(page, 'Pause').click()

  await page.goto('/')
  await page.getByRole('button', { name: /^Search/ }).click()
  await page.getByRole('combobox', { name: 'Search' }).fill('schema na')
  const found = page.getByRole('dialog', { name: 'Search' }).getByRole('option')
  await expect(found).toHaveCount(1)
  const at = Number(/0:(\d\d)/.exec((await found.textContent())!)![1])
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Tools' })).toBeVisible()
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(at)
  expect(await seconds(page)).toBeLessThan(at + 4)

  await page.getByRole('main').getByRole('link', { name: 'Building AI agents' }).click()
  const saving = page.waitForEvent('download')
  await seriesAction(page, 'Export notes')
  const text = readFileSync(await (await saving).path(), 'utf8')
  for (const part of [
    '# Building AI agents',
    '## 1. Tools',
    'A tool has a **name**',
    'Picture from the video',
    '### Still unclear',
  ])
    expect(text).toContain(part)
  expect(problems).toEqual([])
})
