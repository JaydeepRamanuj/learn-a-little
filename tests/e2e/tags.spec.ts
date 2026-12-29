import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { admin, createEpisode, createSeries, must, type Person } from '../db/helpers'
import { test } from './library-person'

const rows = (page: Page) => page.getByRole('tabpanel').getByRole('list').first().locator('> li')
const row = (page: Page, title: string) => rows(page).filter({ hasText: title })
const picker = (page: Page) => page.getByRole('dialog', { name: /^Tags of/ })
const input = (page: Page) => picker(page).getByRole('combobox')
const option = (page: Page, name: string | RegExp) => picker(page).getByRole('option', { name })
const filter = (page: Page) => page.getByRole('group', { name: 'Show only episodes with this tag' })

async function series(person: Person, titles = ['Tools', 'Memory', 'Planning']) {
  const made = await createSeries(person, 'Agents')
  const ids: string[] = []
  for (const title of titles) ids.push(await createEpisode(person, made.id, [60], title))
  return { ...made, ids }
}
async function openTags(page: Page, title: string) {
  // One that is still closing gives the focus back, and that closes the menu again.
  await expect(picker(page)).toBeHidden()
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Tags' }).click()
  await expect(input(page)).toBeFocused()
}
const tagged = async (person: Person) =>
  must(await admin.from('episode_tags').select('episodes (title), tags (name)').eq('owner_id', person.id))
    .map(({ episodes, tags }) => `${episodes.title}: ${tags.name}`)
    .toSorted()

test('tags are made, used again, taken off, and narrow the list', async ({ page, person }) => {
  const { slug } = await series(person)
  await page.goto(`/series/${slug}`)
  await expect(page.getByRole('button', { name: 'Edit tags' })).toHaveCount(0)

  await openTags(page, 'Tools')
  await expect(picker(page).getByText('No tags yet')).toBeVisible()
  await page.keyboard.type('RAG')
  await expect(option(page, 'Make “RAG”')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(option(page, 'RAG (on this episode)')).toBeVisible()
  await expect(input(page)).toHaveValue('')
  await page.keyboard.type('Basics')
  await option(page, 'Make “Basics”').click()
  await expect(option(page, 'Basics (on this episode)')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker(page)).toBeHidden()
  await expect(page.getByRole('button', { name: 'More for Tools' })).toBeFocused()
  await expect(row(page, 'Tools').getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText([
    'Basics',
    'RAG',
  ])

  // An existing one is offered instead of made again, whatever its capitals.
  await openTags(page, 'Memory')
  await page.keyboard.type('rag')
  await expect(picker(page).getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(option(page, 'RAG (on this episode)')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => tagged(person)).toEqual(['Memory: RAG', 'Tools: Basics', 'Tools: RAG'])

  await filter(page).getByRole('button', { name: 'RAG' }).click()
  await expect(rows(page)).toHaveCount(2)
  await expect(page.getByText('2 of 3 episodes')).toBeVisible()
  // Episodes keep their numbers.
  await expect(row(page, 'Memory')).toContainText('2. Memory')
  await filter(page).getByRole('button', { name: 'Basics' }).click()
  await expect(rows(page)).toHaveCount(1)

  // Its last tag here goes: the row stays until the box is closed, and then the list is whole again.
  await openTags(page, 'Tools')
  await option(page, 'Basics (on this episode)').click()
  await expect(filter(page).getByRole('button', { name: 'Basics' })).toHaveCount(0)
  await expect(picker(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(3)

  await filter(page).getByRole('button', { name: 'RAG' }).click()
  await expect(rows(page)).toHaveCount(2)
  await openTags(page, 'Memory')
  await option(page, 'RAG (on this episode)').click()
  await expect(page.getByText('1 of 3 episodes')).toBeVisible()
  await expect(rows(page)).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(1)
  // Pressing it again shows all.
  await filter(page).getByRole('button', { name: 'RAG' }).click()
  await expect(rows(page)).toHaveCount(3)
})

test('a tag is renamed everywhere, and deleting it first says how many episodes use it', async ({ page, person }) => {
  const { slug, ids } = await series(person)
  const elsewhere = await createEpisode(person, (await createSeries(person, 'Other')).id, [60], 'Elsewhere')
  for (const id of [ids[0]!, ids[1]!, elsewhere])
    must(await person.client.rpc('tag_episode', { p_episode_id: id, p_name: 'RAG' }))
  must(await person.client.rpc('tag_episode', { p_episode_id: ids[0]!, p_name: 'Basics' }))
  await page.goto(`/series/${slug}`)
  await page.getByRole('button', { name: 'Edit tags' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tags', exact: true })
  await expect(dialog.getByRole('listitem')).toHaveText([/Basics.*1 episode$/, /RAG.*3 episodes$/])

  await dialog.getByRole('button', { name: 'Rename RAG' }).click()
  const name = dialog.getByRole('textbox', { name: 'New name for RAG' })
  await expect(name).toBeFocused()
  await name.fill('basics')
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('You already have a tag called “basics”.')).toBeVisible()
  // Escape leaves the name, not the list.
  await page.keyboard.press('Escape')
  await expect(name).toBeHidden()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Rename RAG' }).click()
  await name.fill('Retrieval')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Retrieval' })).toBeVisible()

  await dialog.getByRole('button', { name: 'Delete Retrieval' }).click()
  const question = page.getByRole('alertdialog', { name: 'Delete “Retrieval”?' })
  await expect(question).toContainText('3 episodes use it')
  await question.getByRole('button', { name: 'Keep it' }).click()
  await expect(question).toBeHidden()
  await dialog.getByRole('button', { name: 'Delete Retrieval' }).click()
  await question.getByRole('button', { name: 'Delete tag' }).click()
  await expect(dialog.getByRole('listitem')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(3)
  expect(await tagged(person)).toEqual(['Tools: Basics'])
})

test('the box for tags is quick to use, and never brings back what was over', async ({ page, person }) => {
  const { slug } = await series(person)
  await page.goto(`/series/${slug}`)
  await openTags(page, 'Tools')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/series/**', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue().catch(() => {})
  })
  // The next name is begun before the first one is saved.
  await page.keyboard.type('RAG')
  await page.keyboard.press('Enter')
  await expect(input(page)).toHaveValue('')
  await page.keyboard.type('Bas')
  release()
  await expect(option(page, 'Make “Bas”')).toBeVisible()
  await expect(filter(page).getByRole('button', { name: 'RAG' })).toBeVisible()
  await expect(input(page)).toHaveValue('Bas')
  await page.keyboard.press('Escape')

  // Narrowed to a tag that then goes: that is over, also when the tag comes back.
  await filter(page).getByRole('button', { name: 'RAG' }).click()
  await expect(rows(page)).toHaveCount(1)
  await openTags(page, 'Tools')
  await option(page, 'RAG (on this episode)').click()
  await expect(filter(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(3)
  await openTags(page, 'Memory')
  await option(page, 'RAG').click()
  await expect(filter(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker(page)).toBeHidden()
  await expect(rows(page)).toHaveCount(3)

  // Without any tag left the list says so, and doesn't open by itself when there is one again.
  await page.getByRole('button', { name: 'Edit tags' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tags', exact: true })
  await dialog.getByRole('button', { name: 'Delete RAG' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete tag' }).click()
  await expect(dialog.getByText('No tags left')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await openTags(page, 'Planning')
  await page.keyboard.type('New')
  await page.keyboard.press('Enter')
  await expect(option(page, 'New (on this episode)')).toBeVisible()
  await expect(dialog).toBeHidden()
})

test('a tag that could not be saved is not shown as if it were', async ({ page, person }) => {
  const { slug, ids } = await series(person)
  must(await person.client.rpc('tag_episode', { p_episode_id: ids[0]!, p_name: 'RAG' }))
  await page.goto(`/series/${slug}`)
  await openTags(page, 'Memory')
  await page.route('**/series/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await option(page, 'RAG').click()
  await expect(picker(page).getByRole('alert')).toContainText("Couldn't reach Learn-a-little")
  await expect(option(page, 'RAG (on this episode)')).toHaveCount(0)
  // Nor when the box is closed before that is known.
  await page.unrouteAll()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/series/**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await held
    await route.abort()
  })
  await option(page, 'RAG').click()
  await expect(option(page, 'RAG (on this episode)')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker(page)).toBeHidden()
  release()
  await expect(page.getByText("The tags of “Memory” weren't saved")).toBeVisible()
  expect(await tagged(person)).toEqual(['Tools: RAG'])
})

test('the notes of a series are saved as one file', async ({ page, person }) => {
  const { slug, ids } = await series(person, ['Tools *and* calls', 'Memory'])
  must(
    await person.client
      .from('notes')
      .insert({ episode_id: ids[0]!, at_seconds: 12, body_md: 'क्षमता matters' })
      .select('id'),
  )
  await page.goto(`/series/${slug}`)
  const saving = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Export notes' }).click()
  const file = await saving
  expect(file.suggestedFilename()).toBe(`${slug}-notes.md`)
  expect(readFileSync(await file.path(), 'utf8')).toBe(
    '# Agents\n\n## 1. Tools \\*and\\* calls\n\n### Notes\n\n- **0:12** क्षमता matters\n\n## 2. Memory\n\nNo notes yet.\n',
  )
  // Still on the same page.
  await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible()
})
