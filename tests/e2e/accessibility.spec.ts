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
async function problems(page: Page, { menuOpen = false } = {}) {
  await page.addScriptTag({ path: axe })
  return page.evaluate(async (menuOpen) => {
    const { run } = (window as unknown as { axe: { run: (on: Document, how: RunOptions) => Promise<AxeResults> } }).axe
    const { violations } = await run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
      // An open menu floats over the page, outside its landmarks, as every popup menu does. The rest is checked.
      rules: menuOpen ? { region: { enabled: false } } : {},
    })
    return violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`)
  }, menuOpen)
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
      ['/discover', page.getByRole('heading', { level: 1, name: 'Discover' })],
      ['/how-to', page.getByRole('heading', { name: 'How to use' })],
      ['/settings', page.getByRole('heading', { name: 'Weekly goal' })],
      ['/people', page.getByRole('heading', { name: 'Invite codes' })],
    ] as const) {
      await page.goto(address)
      await expect(there).toBeVisible()
      expect(await problems(page), address).toEqual([])
    }
  })

for (const colorScheme of ['light', 'dark'] as const)
  test(`the pages for signing in, making an account and a new password pass too, in ${colorScheme}`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ colorScheme, reducedMotion: 'reduce', serviceWorkers: 'block' })
    try {
      for (const [address, there] of [
        ['/login', page.getByRole('heading', { name: 'Sign in' })],
        ['/register?code=ABCD-EFGH-JKLM', page.getByRole('heading', { name: 'Make an account' })],
        [`/reset/${'a'.repeat(43)}`, page.getByRole('heading', { name: "This link doesn't work" })],
      ] as const) {
        await page.goto(address)
        await expect(there).toBeVisible()
        expect(await problems(page), address).toEqual([])
      }
    } finally {
      await page.close()
    }
  })

for (const colorScheme of ['light', 'dark'] as const)
  test(`the dialogs and sheets for writing while watching have names, roles and contrast, in ${colorScheme}`, async ({
    page,
    person,
  }, info) => {
    const series = await createSeries(person, 'Agents')
    const episode = await addEpisode(person, series.id, 'Tools', [video], 'video')
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.goto(`/watch/${episode}`)
    await page.getByRole('main').getByRole('button', { name: "Didn't get this", exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'What wasn’t clear?' })).toBeVisible()
    expect(await problems(page), 'Didn’t get this').toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('main').getByRole('button', { name: 'Full screen', exact: true }).click()
    // Paused they are shown, playing they come with a tap. After signing in the browser may let it play by itself.
    const leave = page.getByRole('button', { name: 'Leave full screen' })
    await expect(async () => {
      if (!(await leave.isVisible()))
        await page.locator('[data-full] [data-status] .cursor-pointer').click({ position: { x: 20, y: 20 } })
      await expect(leave).toBeVisible({ timeout: 1000 })
    }).toPass()
    expect(await problems(page), 'Full screen').toEqual([])
    await page.getByRole('button', { name: 'Leave full screen' }).click()
    if (info.project.name !== 'phone') return
    await page.getByRole('main').getByRole('button', { name: 'Note', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'New note' })).toBeVisible()
    expect(await problems(page), 'Note').toEqual([])
  })

for (const colorScheme of ['light', 'dark'] as const)
  test(`the install card, the menus of a series and asking before signing out have names, roles and contrast, in ${colorScheme}`, async ({
    page,
    person,
  }, info) => {
    const series = await createSeries(person, 'Agents')
    await addEpisode(person, series.id, 'Tools', [video], 'video')
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.reload()
    await page.evaluate(() => {
      const offer = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void> }
      offer.prompt = async () => {}
      window.dispatchEvent(offer)
    })
    await expect(page.getByRole('region', { name: 'Install Learn-a-little' })).toBeVisible()
    expect(await problems(page), 'Install card').toEqual([])

    await page.goto(`/series/${series.slug}`)
    await page.getByRole('button', { name: 'Picture of this series' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    expect(await problems(page, { menuOpen: true }), 'Picture menu').toEqual([])
    await page.keyboard.press('Escape')
    if (info.project.name === 'phone') {
      await page.getByRole('button', { name: 'More for this series' }).click()
      await expect(page.getByRole('menu')).toBeVisible()
      expect(await problems(page, { menuOpen: true }), 'Series menu').toEqual([])
      await page.keyboard.press('Escape')
    }
    await page.getByRole('button', { name: 'Your account' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page.getByRole('alertdialog', { name: 'Sign out on this device?' })).toBeVisible()
    expect(await problems(page), 'Sign out').toEqual([])
  })
