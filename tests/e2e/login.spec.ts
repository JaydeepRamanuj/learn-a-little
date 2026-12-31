import { expect, test } from '@playwright/test'
import { fillIn, OWNER, signIn } from './people'

test('a signed-out visitor is sent to login, and then back to where they were going', async ({ page }) => {
  await page.goto('/?from=bookmark')
  await expect(page).toHaveURL(/\/login\?next=%2F%3Ffrom%3Dbookmark$/)
  await fillIn(page, OWNER)
  await expect(page).toHaveURL('/?from=bookmark')
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
})

test('a wrong password is explained, and the address stays filled in', async ({ page }) => {
  await page.goto('/login')
  await fillIn(page, { ...OWNER, password: 'not-the-password' })
  await expect(page.getByText("That email and password don't match")).toBeVisible()
  await expect(page.getByLabel('Email')).toHaveValue(OWNER.email)
  await expect(page).toHaveURL('/login')
})

test('an unknown address gets the same message, so nobody can find out who has an account', async ({ page }) => {
  await page.goto('/login')
  await fillIn(page, { email: 'nobody@example.com', password: 'local-password' })
  await expect(page.getByText("That email and password don't match")).toBeVisible()
})

test('no connection is explained, and signing in works once it is back', async ({ page, context }) => {
  await page.goto('/login')
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await fillIn(page, OWNER)
  await expect(page.getByText("Couldn't reach Learn-a-little")).toBeVisible()
  await context.setOffline(false)
  await fillIn(page, OWNER)
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
})

for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example', '/.//evil.example']) {
  test(`next=${next} leads to the library, not to another site`, async ({ page, baseURL }) => {
    await page.goto(`/login?next=${encodeURIComponent(next)}`)
    await fillIn(page, OWNER)
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    expect(page.url()).toBe(`${baseURL}/`)
    // Someone already signed in follows the same rule.
    await page.goto(`/login?next=${encodeURIComponent(next)}`)
    await expect(page).toHaveURL('/')
  })
}

test('signing out asks first, “Stay signed in” stays, and after it the library is closed again', async ({ page }) => {
  await signIn(page)
  const question = page.getByRole('alertdialog', { name: 'Sign out on this device?' })
  await page.getByRole('button', { name: 'Your account' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  // Nothing is lost by it, and it says what it does all the same.
  await expect(question).toContainText('Anything kept here for watching offline is removed from it.')
  await expect(question).not.toContainText('saved yet')
  await question.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(question).toBeHidden()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeAttached()
  await page.getByRole('button', { name: 'Your account' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await question.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL('/login')
  await page.goto('/')
  await expect(page).toHaveURL('/login')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeHidden()
})
