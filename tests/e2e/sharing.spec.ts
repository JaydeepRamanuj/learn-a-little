import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { admin, createGuest, createSeries, must, removePerson, type Person } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { addEpisode, seriesAction, signIn } from './library-person'

let folder: string
let video: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'sharing-'))
  video = makeVideo(folder, { name: 'one.mp4', seconds: 3 })
})
test.afterAll(() => rmSync(folder, { recursive: true, force: true }))

const usernameOf = async (person: Person) =>
  must(await admin.from('profiles').select('username').eq('owner_id', person.id).single()).username

/** Somebody else's phone or laptop, of the same size as this one, signed in as them. */
async function deviceOf(browser: Browser, page: Page, person: Person) {
  const context = await browser.newContext({ viewport: page.viewportSize(), serviceWorkers: 'block' })
  const theirs = await context.newPage()
  await signIn(theirs, person)
  return theirs
}

test('a series shared by username, then with everyone, then private again, comes and goes on both sides', async ({
  page,
  browser,
}) => {
  // None of them is the admin, so nobody can invite by email.
  const [sharer, friend, stranger] = await Promise.all([
    createGuest('sharer'),
    createGuest('friend'),
    createGuest('stranger'),
  ])
  try {
    const title = `Rivers ${Date.now()}`
    const series = await createSeries(sharer, title)
    await addEpisode(sharer, series.id, 'Deltas', [video], 'video')
    const [sharerName, friendName] = [await usernameOf(sharer), await usernameOf(friend)]

    await signIn(page, sharer)
    await page.goto(`/series/${series.slug}`)
    await seriesAction(page, 'Share')
    const dialog = page.getByRole('dialog', { name: 'Share this series' })
    await expect(dialog.getByLabel('Invite by email')).toBeHidden()
    await dialog.getByLabel('Share with someone').pressSequentially(friendName.slice(0, 9))
    await page.getByRole('option', { name: friendName }).click()
    const row = dialog.getByRole('list', { name: 'People' }).getByRole('listitem').filter({ hasText: friendName })
    await expect(row.getByText('Can watch')).toBeVisible()
    // Ready for the next one.
    await expect(dialog.getByLabel('Share with someone')).toBeFocused()
    await expect(dialog).not.toContainText(friend.email)

    const friends = await deviceOf(browser, page, friend)
    const strangers = await deviceOf(browser, page, stranger)
    const shared = friends.getByRole('region', { name: 'Shared with you' })
    await expect(shared.getByRole('link', { name: new RegExp(title) })).toContainText(`by ${sharerName}`)
    await shared.getByRole('link', { name: new RegExp(title) }).click()
    await expect(friends.getByText(`Shared with you by ${sharerName}`)).toBeVisible()
    await expect(friends.getByRole('button', { name: 'Leave' })).toBeVisible()

    // Not public yet: nobody else finds it.
    await strangers.goto(`/discover?q=${sharerName}`)
    await expect(strangers.getByText(`Nothing matches “${sharerName}”`)).toBeVisible()

    const everyone = dialog.getByRole('switch', { name: 'Everyone with an account' })
    await everyone.click()
    const sure = page.getByRole('alertdialog', { name: 'Share with everyone?' })
    await expect(sure).toContainText('keeps working until you delete the file')
    await sure.getByRole('button', { name: 'Share with everyone' }).click()
    await expect(sure).toBeHidden()
    await expect(everyone).toBeChecked()

    await strangers.reload()
    const card = strangers
      .getByRole('list', { name: 'Shared with everyone' })
      .getByRole('link', { name: new RegExp(title) })
    await expect(card).toContainText(`by ${sharerName}`)
    await expect(card).toContainText('1 episode · 1 min')
    await card.click()
    await expect(strangers.getByText(`Shared with everyone by ${sharerName}`)).toBeVisible()
    // Not in their library until they add it.
    await strangers.getByRole('button', { name: 'Add to my library' }).click()
    await expect(strangers.getByRole('button', { name: 'Remove from my library' })).toBeVisible()
    await strangers.getByRole('link', { name: 'Library' }).first().click()
    await expect(
      strangers.getByRole('region', { name: 'Shared with you' }).getByRole('link', { name: new RegExp(title) }),
    ).toBeVisible()

    // Private again: gone for the stranger at once, and still there for the friend it was shared with by name.
    await everyone.click()
    await expect(everyone).not.toBeChecked()
    await strangers.reload()
    await expect(strangers.getByRole('main').getByText('Your library is empty')).toBeVisible()
    await strangers.goto(`/discover?q=${sharerName}`)
    await expect(strangers.getByText(`Nothing matches “${sharerName}”`)).toBeVisible()
    await strangers.goto(`/series/${series.slug}`)
    await expect(strangers.getByRole('heading', { name: title })).toBeHidden()

    await friends.reload()
    await friends.getByRole('button', { name: 'Leave' }).click()
    const leave = friends.getByRole('alertdialog')
    await expect(leave).toContainText('Your notes are kept')
    await leave.getByRole('button', { name: 'Leave' }).click()
    await friends.waitForURL((url) => url.pathname === '/')
    await expect(friends.getByRole('main').getByText('Your library is empty')).toBeVisible()
    await page.reload()
    await seriesAction(page, 'Share')
    await expect(page.getByRole('dialog', { name: 'Share this series' })).not.toContainText(friendName)
  } finally {
    for (const person of [sharer, friend, stranger]) await removePerson(person)
  }
})
