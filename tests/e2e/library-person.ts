import { test as base, type Page } from '@playwright/test'
import { createLocalDriver } from '@/lib/storage/local'
import { admin, createPerson, must, removePerson, type Person } from '../db/helpers'
import type { AssetKind } from '@/lib/storage'

/** The files stored for a person: those in use, and those waiting to be deleted. */
export async function filesOf(person: Person) {
  const [parts, posters, frames, materials, waiting] = await Promise.all([
    admin.from('episode_parts').select('storage_id').eq('owner_id', person.id),
    admin.from('episodes').select('poster_storage_id').eq('owner_id', person.id).not('poster_storage_id', 'is', null),
    admin.from('notes').select('frame_storage_id').eq('owner_id', person.id).not('frame_storage_id', 'is', null),
    admin.from('materials').select('storage_id').eq('owner_id', person.id).not('storage_id', 'is', null),
    admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id),
  ])
  return [
    ...must(parts).map((row) => row.storage_id),
    ...must(posters).map((row) => row.poster_storage_id!),
    ...must(frames).map((row) => row.frame_storage_id!),
    ...must(materials).map((row) => row.storage_id!),
    ...must(waiting).map((row) => row.storage_id),
  ]
}
export const stored = createLocalDriver('.local-storage')

/** An episode whose files are really there. One file for each path. */
export async function addEpisode(person: Person, seriesId: string, title: string, paths: string[], kind: AssetKind) {
  const parts = await Promise.all(paths.map((path) => stored.uploadFile({ path, kind })))
  must(
    await admin
      .from('storage_deletions')
      .insert(
        parts.map(({ storageId }) => ({
          storage_id: storageId,
          owner_id: person.id,
          not_before: new Date(Date.now() + 86_400_000).toISOString(),
        })),
      )
      .select(),
  )
  return must(
    await person.client.rpc('create_episode', {
      p_series_id: seriesId,
      p_title: title,
      p_kind: kind,
      p_parts: parts.map((part) => ({
        storage_id: part.storageId,
        duration_seconds: part.durationSeconds,
        bytes: part.bytes,
      })),
    }),
  )
}

/** The part of React's own notes that says whether it has taken over a page. */
interface ReactRoot {
  current: { memoizedState: { isDehydrated: boolean } | null }
}

export async function signIn(page: Page, person: Person) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(person.email)
  await page.getByLabel('Password').fill(person.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('heading', { level: 1, name: 'Library' }).waitFor()
  await takenOver(page)
}

/** A page that was just loaded can be seen before React has taken it over, and a press in between is lost. */
export async function takenOver(page: Page) {
  await page.waitForFunction(() => {
    const key = Object.keys(document).find((one) => one.startsWith('__reactContainer$'))
    if (!key) return false
    const root = (document as unknown as Record<string, { stateNode: ReactRoot }>)[key]!.stateNode
    return root.current.memoizedState?.isDehydrated === false
  })
}

/** Signs in as someone new, because other tests need the seeded people to have an empty library. */
export const test = base.extend<{ person: Person }>({
  person: async ({ page }, provide) => {
    const person = await createPerson('reader')
    await signIn(page, person)
    await provide(person)
    const files = await filesOf(person)
    await removePerson(person)
    // Rows that tests make directly name files that were never there.
    await Promise.all(files.filter((file) => file.startsWith('local/')).map((file) => stored.remove(file)))
  },
})

/**
 * Presses one of the owner's buttons at the top of a series page: on a laptop the button itself, on a phone the item in
 * the menu that holds them.
 */
export async function seriesAction(page: Page, name: 'Add episodes' | 'Share' | 'Export notes' | 'Edit' | 'Delete') {
  if (page.viewportSize()!.width < 768) {
    await page.getByRole('button', { name: 'More for this series' }).click()
    await page.getByRole('menuitem', { name }).click()
  } else if (name === 'Export notes') await page.getByRole('main').getByRole('link', { name }).click()
  else await page.getByRole('main').getByRole('button', { name, exact: true }).first().click()
}
