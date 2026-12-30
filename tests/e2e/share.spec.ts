import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Browser, type Page } from '@playwright/test'
import { admin, createGuest, createSeries, invite, letIn, must, removePerson, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, signIn, test } from './library-person'
import { button, isPlaying, reaches } from './watching'

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

let folder: string
let video: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'share-'))
  video = makeVideo(folder, { name: 'one.mp4', seconds: 6 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

/** A shared series, and another one that nobody else may know of. */
async function twoSeries(owner: Person) {
  const [shared, secret] = [await createSeries(owner, 'Agents'), await createSeries(owner, 'Salaries')]
  const episode = await addEpisode(owner, shared.id, 'Tools', [video], 'video')
  await addEpisode(owner, secret.id, 'Negotiating', [video], 'video')
  return { shared, secret, episode }
}
/** Somebody else's phone or laptop, of the same size as this one. */
async function otherDevice(browser: Browser, page: Page) {
  const context = await browser.newContext({ viewport: page.viewportSize(), serviceWorkers: 'block' })
  return context.newPage()
}
const idOf = async (email: string) =>
  must(await admin.from('series_members').select('user_id').eq('invited_email', email).single()).user_id

test('someone goes from the link to watching, with notes of their own and nothing to change', async ({
  page,
  browser,
  person,
}) => {
  const { shared, secret, episode } = await twoSeries(person)
  const email = `new-${randomUUID()}@example.com`
  await page.goto(`/series/${shared.slug}`)
  await page.getByRole('button', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog', { name: 'Share this series' })
  await dialog.getByLabel('Invite by email').fill(email)
  await dialog.getByRole('button', { name: 'Invite', exact: true }).click()
  const row = dialog.getByRole('listitem').filter({ hasText: email })
  await expect(row.getByText('Invited')).toBeVisible()
  const link = (await row.getByRole('status').getByText('/join/').textContent())!

  const theirs = await otherDevice(browser, page)
  try {
    await theirs.goto(link)
    await expect(theirs.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible()
    await expect(theirs.getByLabel('Email')).toHaveValue(email)
    await theirs.getByLabel('Choose a password').fill('a long password')
    // Twice at once must be the same as once.
    await theirs.getByRole('button', { name: 'Start watching' }).dblclick()
    await theirs.waitForURL(`**/series/${shared.slug}`)

    // Nothing here changes what belongs to the owner.
    const main = theirs.getByRole('main')
    await expect(main.getByRole('link', { name: 'Play episode 1' })).toBeVisible()
    // The top bar's Add episodes is for their own library.
    for (const name of ['Add episodes', 'Share', 'Edit', 'Delete', 'Edit tags', 'Change order'])
      await expect(main.getByRole('button', { name, exact: true })).toBeHidden()
    await expect(main.getByRole('tab', { name: 'Ask' })).toBeHidden()
    await main.getByRole('button', { name: 'More for Tools' }).click()
    await expect(theirs.getByRole('menuitem')).toHaveText(['Download'])
    await theirs.keyboard.press('Escape')

    await main.getByRole('link', { name: 'Play episode 1' }).click()
    await isPlaying(theirs)
    await reaches(theirs, 0.5)
    await expect(button(theirs, 'Save frame')).toBeHidden()
    await expect(theirs.getByRole('button', { name: 'Where this came from' })).toBeHidden()
    await theirs.getByRole('textbox', { name: 'New note' }).fill('Mine alone')
    await theirs.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(theirs.getByRole('listitem').filter({ hasText: 'Mine alone' })).toBeVisible()
    await expect
      .poll(async () => must(await admin.from('notes').select('body_md').eq('episode_id', episode)))
      .toEqual([{ body_md: 'Mine alone' }])
    await theirs.getByRole('tab', { name: 'Materials' }).click()
    await expect(theirs.getByText('No materials yet.')).toBeVisible()

    await theirs.goto('/')
    // Beside what is shared with them, they have a library of their own.
    await expect(theirs.getByRole('heading', { name: 'Your series' })).toBeVisible()
    await expect(theirs.getByText('Salaries')).toBeHidden()
    await expect(theirs.getByRole('main').getByRole('button', { name: 'New series' })).toBeVisible()
    await theirs.goto('/settings')
    await expect(theirs.getByRole('heading', { name: 'Weekly goal' })).toBeVisible()
    await expect(theirs.getByRole('heading', { name: 'Claude' })).toBeVisible()
    // The storage covers everyone's files, and inviting by email is the admin's.
    await expect(theirs.getByRole('heading', { name: 'Storage' })).toBeHidden()
    await expect(theirs.getByRole('heading', { name: 'People' })).toBeHidden()
    await theirs.goto(`/series/${secret.slug}`)
    await expect(theirs.getByRole('heading', { name: 'Library' })).toBeHidden()
    await expect(theirs.getByRole('heading', { level: 1 })).toHaveText(/not|n’t|n't/)
    // Questions are the owner's own, so a shared episode has none for them.
    await theirs.goto(`/quiz/${episode}`)
    await expect(theirs.getByRole('heading', { level: 1, name: 'No quiz yet' })).toBeVisible()

    // The link is used. Its owner is taken to the series, anyone else learns nothing.
    await theirs.goto(link)
    await theirs.waitForURL(`**/series/${shared.slug}`)
    const stranger = await otherDevice(browser, page)
    await stranger.goto(link)
    await expect(stranger.getByRole('heading', { name: "This invitation doesn't work" })).toBeVisible()
    await expect(stranger.getByText('Agents')).toBeHidden()
    await stranger.context().close()

    await page.reload()
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(row.getByText('Can watch')).toBeVisible()
  } finally {
    await theirs.context().close()
    const id = await idOf(email)
    if (id) await removePerson({ id })
  }
})

test('the owner shows their notes, and later removes someone, whose download goes too', async ({
  page,
  browser,
  person,
}) => {
  const { shared, episode } = await twoSeries(person)
  must(
    await person.client
      .from('notes')
      .insert({ episode_id: episode, at_seconds: 2, body_md: 'Owner **wrote** this' })
      .select(),
  )
  const guest = await createGuest('guest')
  await letIn(person, shared.id, guest)
  const theirs = await otherDevice(browser, page)
  try {
    await signIn(theirs, guest)
    await theirs.goto(`/watch/${episode}`)
    await expect(theirs.getByText('No notes yet.')).toBeVisible()
    await expect(theirs.getByText('Owner wrote this')).toBeHidden()

    await page.goto(`/series/${shared.slug}`)
    await page.getByRole('button', { name: 'Share' }).click()
    const row = page.getByRole('dialog').getByRole('listitem').filter({ hasText: guest.email })
    await row.getByRole('switch', { name: 'Show them my notes' }).click()
    await expect
      .poll(async () => must(await admin.from('series_members').select('show_owner_notes').eq('user_id', guest.id)))
      .toEqual([{ show_owner_notes: true }])

    await theirs.reload()
    const shown = theirs.getByRole('region', { name: 'The owner’s notes' })
    await expect(shown.getByText('Owner wrote this')).toBeVisible()
    await expect(shown.getByRole('button')).toHaveCount(1) // its time, and no menu
    await theirs.goto(`/series/${shared.slug}`)
    await theirs.getByRole('tab', { name: 'Notes' }).click()
    await expect(shown.getByText('Owner wrote this')).toBeVisible()

    await theirs.getByRole('tab', { name: 'Episodes' }).click()
    await theirs.getByRole('button', { name: 'More for Tools' }).click()
    await theirs.getByRole('menuitem', { name: 'Download' }).click()
    await theirs.getByRole('dialog').getByRole('button', { name: 'Download' }).click()
    await expect(theirs.getByText('On this device', { exact: true })).toBeVisible()
    // How to make a transcript is for the owner, without a connection too.
    await theirs.goto(`/offline#${episode}`)
    await theirs.getByRole('tab', { name: 'Transcript' }).click()
    await expect(theirs.getByText('No transcript yet.')).toBeVisible()
    await expect(theirs.getByText('pnpm transcribe')).toBeHidden()

    must(
      await guest.client.from('notes').insert({ episode_id: episode, at_seconds: 3, body_md: 'The guest’s' }).select(),
    )
    await row.getByRole('button', { name: `Remove ${guest.email}` }).click()
    const sure = page.getByRole('alertdialog')
    await expect(sure).toContainText('keeps working until you delete the file')
    await sure.getByRole('button', { name: 'Remove' }).click()
    await expect(row).toBeHidden()

    // What they wrote is kept, so deleting still says that it goes.
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'More for Tools' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('So are the notes that others keep in it.')
    await page.getByRole('button', { name: 'Keep it' }).click()
    await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toContainText('So are the notes that others keep in it.')
    await page.getByRole('button', { name: 'Keep it' }).click()

    await theirs.goto('/')
    await expect(theirs.getByText('Your library is empty')).toBeVisible()
    await expect
      .poll(() =>
        theirs.evaluate(async () => {
          const names = (await indexedDB.databases()).map(({ name }) => name!)
          let left = 0
          for (const name of names) {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const asked = indexedDB.open(name)
              asked.onsuccess = () => resolve(asked.result)
              asked.onerror = () => reject(asked.error)
            })
            for (const store of db.objectStoreNames)
              left += await new Promise<number>((resolve) => {
                const asked = db.transaction(store).objectStore(store).count()
                asked.onsuccess = () => resolve(asked.result)
              })
            db.close()
          }
          return left
        }),
      )
      .toBe(0)
    await theirs.goto(`/watch/${episode}`)
    await expect(theirs.getByRole('heading', { name: 'Tools' })).toBeHidden()
  } finally {
    await theirs.context().close()
    await removePerson(guest)
  }
})

test('an invitation can be renewed and taken back, by keyboard too, and is only for the one invited', async ({
  page,
  browser,
  person,
}) => {
  const { shared } = await twoSeries(person)
  const guest = await createGuest('guest')
  const theirs = await otherDevice(browser, page)
  try {
    await page.goto(`/series/${shared.slug}`)
    await page.getByRole('button', { name: 'Share' }).click()
    const dialog = page.getByRole('dialog', { name: 'Share this series' })
    await dialog.getByLabel('Invite by email').fill(guest.email)
    await page.keyboard.press('Enter')
    const link = dialog.getByRole('status').getByText('/join/')
    const first = (await link.textContent())!
    await dialog.getByRole('button', { name: `Make a new link for ${guest.email}` }).press('Enter')
    await expect(link).not.toHaveText(first)
    const second = (await link.textContent())!

    // The owner opens it themselves: it isn't for them.
    const mine = await page.context().newPage()
    await mine.goto(second)
    await expect(mine.getByText('you are signed in as')).toBeVisible()
    await mine.close()

    await theirs.goto(first)
    await expect(theirs.getByRole('heading', { name: "This invitation doesn't work" })).toBeVisible()
    await theirs.goto(second)
    await theirs.getByLabel('Password').fill('not my password')
    await theirs.getByRole('button', { name: 'Sign in and watch' }).click()
    await expect(theirs.getByText("This isn't the password of that account.")).toBeVisible()
    await signIn(theirs, guest)
    await theirs.goto(second)
    await expect(theirs.getByRole('button', { name: 'Start watching' })).toBeVisible()

    await dialog.getByRole('button', { name: `Remove ${guest.email}` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Take it back' }).click()
    await expect(dialog.getByText(guest.email)).toBeHidden()
    await expect(dialog.getByLabel('Invite by email')).toBeFocused()

    await theirs.getByRole('button', { name: 'Start watching' }).click()
    await expect(theirs.getByText("This invitation doesn't work any more.")).toBeVisible()
  } finally {
    await theirs.context().close()
    await removePerson(guest)
  }
})

test('someone whose account was made meanwhile is asked for its password, not for a new one', async ({
  page,
  browser,
  person,
}) => {
  const series = await createSeries(person, 'Agents')
  const email = `new-${randomUUID()}@example.com`
  const { token } = await invite(person, series.id, email)
  const theirs = await otherDevice(browser, page)
  await theirs.goto(`/join/${token}`)
  await theirs.getByLabel('Choose a password').fill('another long password')
  const made = await admin.auth.admin.createUser({ email, password: 'a long password', email_confirm: true })
  if (made.error) throw made.error
  try {
    await theirs.getByRole('button', { name: 'Start watching' }).click()
    await expect(theirs.getByText("This isn't the password of that account.")).toBeVisible()
    await expect(theirs.getByText('You already have an account here.')).toBeVisible()
    await theirs.getByLabel('Password').fill('a long password')
    await theirs.getByRole('button', { name: 'Sign in and watch' }).click()
    await theirs.waitForURL(`**/series/${series.slug}`)
  } finally {
    await theirs.context().close()
    await removePerson(made.data.user)
  }
})
