import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Browser, type Page } from '@playwright/test'
import { newCode } from '@/lib/people/code'
import { admin, createGuest, must, removePerson } from '../db/helpers'
import { makeVideo } from '../helpers/media'
import { signIn, takenOver, test } from './library-person'

async function otherDevice(browser: Browser, page: Page) {
  const context = await browser.newContext({ viewport: page.viewportSize(), serviceWorkers: 'block' })
  return context.newPage()
}
const accountOf = async (email: string) => {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 })
  return data.users.find((user) => user.email === email)
}

test('a friend with a code makes an account, signs out and signs in again', async ({ page, browser, person }) => {
  const { code, code_hash } = newCode()
  must(
    await admin
      .from('invite_codes')
      .insert({
        owner_id: person.id,
        code_hash,
        max_uses: 1,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .select(),
  )
  const email = `friend-${randomUUID()}@example.com`
  const username = `f_${randomUUID().slice(0, 8)}`
  const friend = await otherDevice(browser, page)
  try {
    await friend.goto('/login')
    await friend.getByRole('link', { name: 'I have a code' }).click()
    await expect(friend.getByRole('heading', { level: 1, name: 'Make an account' })).toBeVisible()
    // Typed as it was heard: small letters and spaces.
    await friend.getByLabel('Invite code').fill(code.toLowerCase().replaceAll('-', ' '))
    await friend.getByLabel('Email').fill(email)
    await friend.getByLabel('Username').fill(username)
    await friend.getByLabel('Choose a password').fill('a long password')
    await friend.getByRole('button', { name: 'Make my account' }).click()
    await expect(friend.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    await takenOver(friend)

    await friend.getByRole('button', { name: 'Your account' }).click()
    await friend.getByRole('menuitem', { name: 'Sign out' }).click()
    await friend.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click()
    await expect(friend).toHaveURL(/\/login$/)
    await friend.getByLabel('Email').fill(email)
    await friend.getByLabel('Password').fill('a long password')
    await friend.getByRole('button', { name: 'Sign in' }).click()
    await expect(friend.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()

    // A library of their own, with a first episode uploaded from this device.
    await expect(friend.getByRole('main').getByText('Your library is empty')).toBeVisible()
    await friend.getByRole('main').getByRole('button', { name: 'New series' }).click()
    await friend.getByLabel('Title').fill('Physics')
    await friend.getByRole('button', { name: 'Create series' }).click()
    await expect(friend).toHaveURL(/\/series\/physics-[a-z2-9]{4}$/)
    const address = new URL(friend.url()).pathname
    await friend.getByRole('tabpanel').getByRole('button', { name: 'Add episodes' }).click()
    const dialog = friend.getByRole('dialog', { name: 'Add episodes' })
    // The browser reads the file from its folder while it sends it.
    const folder = mkdtempSync(join(tmpdir(), 'first-'))
    try {
      await friend
        .getByLabel('Videos or audio', { exact: true })
        .setInputFiles(makeVideo(folder, { name: '1 - Motion.mp4' }))
      await expect(dialog.getByText('Added', { exact: true })).toBeVisible()
    } finally {
      rmSync(folder, { recursive: true })
    }
    await dialog.getByRole('button', { name: 'Close' }).last().click()
    await expect(friend.getByRole('tabpanel').getByRole('link', { name: '1. Motion' })).toBeVisible()
    // The admin runs the app, and sees neither.
    await page.goto('/')
    await expect(page.getByRole('main')).not.toContainText('Physics')
    await page.goto(address)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/not|n’t|n't/)

    await friend.goto('/settings')
    await expect(friend.getByLabel('Username')).toHaveValue(username)
    await expect(friend.getByRole('link', { name: 'Manage people' })).toBeHidden()
    // The People screen doesn't exist for them.
    await friend.goto('/people')
    await expect(friend.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible()

    // The code was for one account.
    const stranger = await otherDevice(browser, page)
    await stranger.goto(`/register?code=${code}`)
    await expect(stranger.getByLabel('Invite code')).toHaveValue(code)
    await stranger.getByLabel('Email').fill(`other-${randomUUID()}@example.com`)
    await stranger.getByLabel('Username').fill(`o_${randomUUID().slice(0, 8)}`)
    await stranger.getByLabel('Choose a password').fill('a long password')
    await stranger.getByRole('button', { name: 'Make my account' }).click()
    await expect(stranger.getByText("This code doesn't work. Ask for a new one.")).toBeVisible()
    await stranger.context().close()
  } finally {
    await friend.context().close()
    await removePerson(await accountOf(email))
  }
})

test('the admin makes a code, and disables an account that is open elsewhere', async ({ page, browser, person }) => {
  void person
  const friend = await createGuest('friend')
  const theirs = await otherDevice(browser, page)
  try {
    await page.goto('/settings')
    await page.getByRole('link', { name: 'Manage people' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible()

    await page.getByLabel('Who it is for').fill('A friend')
    await page.getByRole('button', { name: '5', exact: true }).click()
    await page.getByRole('button', { name: '30 days' }).click()
    await page.getByRole('button', { name: 'Make a code' }).click()
    const shown = page.getByRole('status').filter({ hasText: 'Your new code' })
    await expect(shown.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)).toBeVisible()
    const codes = page.getByRole('list', { name: 'Codes' })
    await expect(codes.getByRole('listitem').filter({ hasText: 'A friend' })).toContainText(
      '0 of 5 used · ends in 30 days',
    )

    await signIn(theirs, friend)
    const row = page.getByRole('list', { name: 'People' }).getByRole('listitem').filter({ hasText: friend.email })
    await page.reload()
    await row.getByRole('button', { name: /^Disable/ }).click()
    const sure = page.getByRole('alertdialog')
    await expect(sure).toContainText('keeps working until the file is deleted')
    await sure.getByRole('button', { name: 'Disable' }).click()
    await expect(row.getByText('Disabled')).toBeVisible()

    // The page they have open was made before. Whatever they do next signs them out.
    await theirs.getByRole('link', { name: 'Settings' }).first().click()
    await expect(theirs).toHaveURL(/\/login\?disabled=1$/)
    await expect(theirs.getByText('This account is turned off')).toBeVisible()
    await theirs.getByLabel('Email').fill(friend.email)
    await theirs.getByLabel('Password').fill(friend.password)
    await theirs.getByRole('button', { name: 'Sign in' }).click()
    await expect(theirs.getByText('This account is turned off')).toBeVisible()

    await row.getByRole('button', { name: /^Enable/ }).click()
    await expect(row.getByText('Disabled')).toBeHidden()
    await signIn(theirs, friend)
  } finally {
    await theirs.context().close()
    await removePerson(friend)
  }
})

test('a reset link sets a new password once', async ({ page, browser, person }) => {
  void person
  const friend = await createGuest('forgot')
  const theirs = await otherDevice(browser, page)
  try {
    await page.goto('/people')
    const row = page.getByRole('list', { name: 'People' }).getByRole('listitem').filter({ hasText: friend.email })
    await row.getByRole('button', { name: /^Reset password/ }).click()
    const link = (await row.locator('code').textContent())!
    expect(link).toMatch(/\/reset\/[\w-]{43}$/)

    await theirs.goto(link)
    await expect(theirs.getByRole('heading', { level: 1, name: 'Choose a new password' })).toBeVisible()
    await theirs.getByLabel('New password').fill('a new long password')
    await theirs.getByRole('button', { name: 'Save and sign in' }).click()
    await expect(theirs.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    await theirs.goto(link)
    await expect(theirs.getByRole('heading', { level: 1, name: "This link doesn't work" })).toBeVisible()
  } finally {
    await theirs.context().close()
    await removePerson(friend)
  }
})

test('anyone changes their username and password in Settings', async ({ page, person }) => {
  await page.goto('/settings')
  const name = `me_${randomUUID().slice(0, 8)}`
  await page.getByLabel('Username').fill(name)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Your username is saved.')).toBeVisible()
  await page.getByLabel('Current password').fill('not it at all')
  await page.getByLabel('New password').fill('a new long password')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('This isn’t your current password.')).toBeVisible()
  await page.getByLabel('Current password').fill(person.password)
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Your password is changed.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Username')).toHaveValue(name)
})
