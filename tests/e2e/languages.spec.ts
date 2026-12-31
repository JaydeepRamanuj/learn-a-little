import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { admin, createSeries, must, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, takenOver, test } from './library-person'

/** What may stay in Latin letters: the app's name, others' names, and keys and units. */
const KEPT = /Learn-a-little|Claude|English|JPEG|PNG|Esc|Enter|Space|[KMG]B/g

/** The words on screen that are still English. What the test itself wrote in is in Gujarati or Devanagari. */
async function english(page: Page) {
  return page.evaluate((kept) => {
    const found: string[] = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const around = node.parentElement!
      if (around.closest('script, style, [data-time-zone]') || !around.checkVisibility()) continue
      const text = node.nodeValue!.replace(new RegExp(kept, 'g'), '')
      if (/[A-Za-z]{3}/.test(text)) found.push(text.trim())
    }
    return found
  }, KEPT.source)
}

const set = async (person: Person, change: Record<string, unknown>) =>
  must(
    await admin
      .from('user_settings')
      .update(change as never)
      .eq('owner_id', person.id)
      .select(),
  )

for (const [language, library] of [
  ['hi', 'मेरे वीडियो'],
  ['gu', 'મારા વીડિયો'],
] as const)
  test(`the screens people use are in ${language}, with what they wrote left as it is`, async ({ page, person }) => {
    const folder = mkdtempSync(join(tmpdir(), 'languages-'))
    try {
      const series = await createSeries(person, 'ध्यान')
      const episode = await addEpisode(person, series.id, 'पहला', [makeVideo(folder, { seconds: 6 })], 'video')
      must(await person.client.from('notes').insert({ episode_id: episode, at_seconds: 1, body_md: 'बात' }).select())
      must(await person.client.from('marks').insert({ episode_id: episode, at_seconds: 2 }).select())
      await set(person, { language })
      for (const address of ['/', `/series/${series.slug}`, `/watch/${episode}`, '/how-to', '/review', '/nowhere']) {
        await page.goto(address)
        await takenOver(page)
        await expect(page.locator('html')).toHaveAttribute('lang', language)
        await expect.poll(() => english(page), address).toEqual([])
      }
      await page.goto('/')
      await expect(page.getByRole('navigation').getByRole('link', { name: library }).first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

test('the language is chosen in Settings, and kept for signing in', async ({ page, person }) => {
  await page.goto('/settings')
  await takenOver(page)
  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'ગુજરાતી' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'gu')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('સેટિંગ્સ')
  expect(must(await admin.from('user_settings').select('language').eq('owner_id', person.id))[0]?.language).toBe('gu')

  await page.context().clearCookies({ name: /^sb-/ })
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'અંદર આવો' })).toBeVisible()
})
