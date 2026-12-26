import { test as base } from '@playwright/test'
import { createLocalDriver } from '@/lib/storage/local'
import { admin, createPerson, must, removePerson, type Person } from '../db/helpers'

/** The files stored for a person: those in use, and those waiting to be deleted. */
export async function filesOf(person: Person) {
  const [parts, posters, waiting] = await Promise.all([
    admin.from('episode_parts').select('storage_id').eq('owner_id', person.id),
    admin.from('episodes').select('poster_storage_id').eq('owner_id', person.id).not('poster_storage_id', 'is', null),
    admin.from('storage_deletions').select('storage_id').eq('owner_id', person.id),
  ])
  return [
    ...must(parts).map((row) => row.storage_id),
    ...must(posters).map((row) => row.poster_storage_id!),
    ...must(waiting).map((row) => row.storage_id),
  ]
}
export const stored = createLocalDriver('.local-storage')

/** Signs in as someone new, because other tests need the seeded people to have an empty library. */
export const test = base.extend<{ person: Person }>({
  person: async ({ page }, provide) => {
    const person = await createPerson('reader')
    await page.goto('/login')
    await page.getByLabel('Email').fill(person.email)
    await page.getByLabel('Password').fill(person.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { level: 1, name: 'Library' }).waitFor()
    await provide(person)
    const files = await filesOf(person)
    await removePerson(person)
    // Rows that tests make directly name files that were never there.
    await Promise.all(files.filter((file) => file.startsWith('local/')).map((file) => stored.remove(file)))
  },
})
